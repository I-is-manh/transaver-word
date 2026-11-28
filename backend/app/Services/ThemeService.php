<?php

namespace App\Services;

use App\Models\SeasonalEvent;
use App\Models\User;
use App\Support\UserSettings;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Danh sách theme, theme người dùng được chọn, theme đang hiển thị thực tế (contract mục 6.5).
 * Logic ActiveTheme theo brand/themes/seasonal.js: dịp đang bật chứa "hôm nay theo users.timezone"
 * thì hiện theme dịp, ngược lại hiện theme người dùng chọn.
 */
class ThemeService
{
    public const TIER_FREE = 'free';

    public const TIER_PREMIUM = 'premium';

    public const TIER_SEASONAL = 'seasonal';

    public function __construct(
        private readonly DailyActivityRecorder $activity,
        private readonly PointsService $points,
    ) {}

    // ---------- danh mục ----------

    /** @return array<string, array{id: string, name: string, tier: string, price_points: int}> theo id */
    public static function catalog(): array
    {
        return array_column(config('themes.themes'), null, 'id');
    }

    /** @return array{id: string, name: string, tier: string, price_points: int}|null */
    public static function find(string $id): ?array
    {
        return self::catalog()[$id] ?? null;
    }

    public static function defaultTheme(): string
    {
        return config('themes.default');
    }

    // ---------- theme của người dùng ----------

    /** @return list<string> theme premium người dùng đã mở */
    public function unlockedIds(User $user): array
    {
        return DB::table('user_theme_unlocks')->where('user_id', $user->id)->pluck('theme_id')->all();
    }

    /**
     * Danh sách ThemeItem: free, premium theo giá tăng dần, seasonal.
     *
     * @return list<array<string, mixed>>
     */
    public function items(User $user): array
    {
        $unlocked = $this->unlockedIds($user);
        $today = $this->activity->today($user);
        $tierOrder = [self::TIER_FREE => 0, self::TIER_PREMIUM => 1, self::TIER_SEASONAL => 2];

        $themes = array_values(config('themes.themes'));
        $position = array_flip(array_column($themes, 'id'));
        usort($themes, fn ($a, $b) => [$tierOrder[$a['tier']], $a['tier'] === self::TIER_PREMIUM ? $a['price_points'] : 0, $position[$a['id']]]
            <=> [$tierOrder[$b['tier']], $b['tier'] === self::TIER_PREMIUM ? $b['price_points'] : 0, $position[$b['id']]]);

        return array_map(fn (array $t) => [
            'id' => $t['id'],
            'name' => $t['name'],
            'tier' => $t['tier'],
            'price_points' => (int) $t['price_points'],
            'unlocked' => $user->isSuperAdmin() || match ($t['tier']) {
                self::TIER_FREE => true,
                self::TIER_PREMIUM => in_array($t['id'], $unlocked, true),
                default => false,
            },
            'season' => $t['tier'] === self::TIER_SEASONAL ? $this->seasonInfo($t, $today) : null,
        ], $themes);
    }

    /**
     * Dịp đang diễn ra hoặc sắp tới gần nhất của một theme dịp (tính cả dịp đang diễn ra hôm nay).
     *
     * @return array{name: string, next_starts_on: string|null}
     */
    private function seasonInfo(array $theme, string $today): array
    {
        $next = SeasonalEvent::enabled()->where('theme', $theme['id'])->where('ends_on', '>=', $today)
            ->orderBy('starts_on')->first();
        $name = $next?->name ?? SeasonalEvent::where('theme', $theme['id'])->orderByDesc('starts_on')->value('name') ?? $theme['name'];

        return ['name' => $name, 'next_starts_on' => $next?->starts_on->toDateString()];
    }

    /**
     * Mở khóa theme premium bằng điểm học. Không đổi settings.theme.
     * Lỗi: free → 422; superadmin (đã dùng được mọi theme) → 409; seasonal → 422; đã mở → 409; thiếu điểm → 402
     * (contract mục 6.5). Theme không tồn tại: controller trả 404.
     */
    public function unlock(User $user, string $id): void
    {
        $theme = self::find($id);
        if ($theme['tier'] === self::TIER_FREE) {
            throw ValidationException::withMessages(['theme' => __('themes.not_unlockable')]);
        }
        if ($user->isSuperAdmin()) {
            throw ValidationException::withMessages(['theme' => __('themes.already_unlocked')])->status(409);
        }
        if ($theme['tier'] !== self::TIER_PREMIUM) {
            throw ValidationException::withMessages(['theme' => __('themes.not_unlockable')]);
        }

        DB::transaction(function () use ($user, $theme) {
            $progress = $this->points->lockProgress($user);

            if (DB::table('user_theme_unlocks')->where('user_id', $user->id)->where('theme_id', $theme['id'])->exists()) {
                throw ValidationException::withMessages(['theme' => __('themes.already_unlocked')])->status(409);
            }

            $price = (int) $theme['price_points'];
            $missing = $price - (int) $progress->points_balance;
            if ($missing > 0) {
                throw ValidationException::withMessages(['points' => __('themes.not_enough_points', ['missing' => $missing])])->status(402);
            }

            $this->points->record($user->id, PointsService::REASON_UNLOCK, 'theme:'.$theme['id'], -$price);
            DB::table('user_theme_unlocks')->insert([
                'user_id' => $user->id,
                'theme_id' => $theme['id'],
                'method' => 'points',
                'points_spent' => $price,
                'unlocked_at' => now(),
            ]);
        });
    }

    /**
     * Người dùng được đặt theme này làm lựa chọn của mình: free, premium đã mở; superadmin được mọi theme,
     * kể cả theme dịp (contract mục 6.5, "Superadmin dùng thử mọi theme"). Đang impersonate thì $user là
     * người bị impersonate nên áp quyền của họ.
     */
    public function isSelectable(User $user, string $id, ?array $unlocked = null): bool
    {
        $theme = self::find($id);
        if ($theme !== null && $user->isSuperAdmin()) {
            return true;
        }

        return match ($theme['tier'] ?? null) {
            self::TIER_FREE => true,
            self::TIER_PREMIUM => in_array($id, $unlocked ?? $this->unlockedIds($user), true),
            default => false,
        };
    }

    /** settings.theme, hoặc teal nếu không còn hợp lệ (theme bị bỏ, chưa mở khóa, giá trị lạ). */
    public function chosen(User $user): string
    {
        $theme = UserSettings::get($user, 'theme');

        return is_string($theme) && $this->isSelectable($user, $theme) ? $theme : self::defaultTheme();
    }

    // ---------- theme dịp ----------

    /**
     * Object ActiveTheme.
     *
     * @return array{theme: string, reason: string, event: array<string, mixed>|null}
     */
    public function active(User $user): array
    {
        $values = UserSettings::values($user);

        if ((bool) $values['seasonal_theme']) {
            $event = $this->eventOn($this->activity->today($user));
            if ($event) {
                return [
                    'theme' => $event->theme,
                    'reason' => 'season',
                    'event' => $event->toPublic() + ['greeting_seen' => in_array($event->key, $this->seenGreetings($user), true)],
                ];
            }
        }

        return ['theme' => $this->chosen($user), 'reason' => 'chosen', 'event' => null];
    }

    /** Dịp đang bật chứa ngày $date. Hai dịp chồng ngày (không nên có) thì lấy dịp bắt đầu muộn hơn. */
    public function eventOn(string $date): ?SeasonalEvent
    {
        return SeasonalEvent::enabled()->on($date)->orderByDesc('starts_on')->orderBy('id')->first();
    }

    /** @return list<string> key các dịp người dùng đã xem lời chào */
    public function seenGreetings(User $user): array
    {
        return array_values(array_filter((array) UserSettings::stored($user, 'seen_greetings', []), 'is_string'));
    }

    public function markGreetingSeen(User $user, string $key): void
    {
        $seen = $this->seenGreetings($user);
        if (! in_array($key, $seen, true)) {
            $seen[] = $key;
            UserSettings::put($user, ['seen_greetings' => $seen], 'system');
        }
    }
}
