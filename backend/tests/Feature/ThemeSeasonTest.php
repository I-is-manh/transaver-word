<?php

namespace Tests\Feature;

use App\Actions\CreateUser;
use App\Models\SeasonalEvent;
use App\Models\User;
use App\Support\UserSettings;
use Database\Seeders\SeasonalEventSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** Theme đã chọn, theme theo dịp, lịch dịp (contract mục 6.1, 6.2, 6.5). */
class ThemeSeasonTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-11-14 03:00:00'); // 10:00 giờ Việt Nam
        $this->user = app(CreateUser::class)->handle(['email' => 'manh@example.com', 'password' => 'password123', 'timezone' => 'Asia/Ho_Chi_Minh']);
        $this->actingAs($this->user, 'sanctum');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function activeAt(string $utc, ?User $user = null): array
    {
        Carbon::setTestNow($utc);
        if ($user) {
            $this->actingAs($user, 'sanctum');
        }

        return $this->getJson('/api/settings')->assertOk()->json('active_theme');
    }

    // ---------- lịch dịp (seeder) ----------

    public function test_seeder_generates_2026_to_2030_from_seasons_events(): void
    {
        $this->assertSame(25, SeasonalEvent::count());

        $expect = [
            'teachers-day-2026' => ['2026-11-17', '2026-11-21'],
            'halloween-2027' => ['2027-10-25', '2027-11-01'],
            'christmas-2030' => ['2030-12-18', '2030-12-26'],
            'tet-2026' => ['2026-02-10', '2026-02-22'],     // 17/02 −7 … +5
            'tet-2027' => ['2027-01-30', '2027-02-11'],
            'tet-2028' => ['2028-01-19', '2028-01-31'],
            'mid-autumn-2028' => ['2028-09-28', '2028-10-04'], // 03/10 −5 … +1
        ];
        foreach ($expect as $key => [$start, $end]) {
            $e = SeasonalEvent::where('key', $key)->firstOrFail();
            $this->assertSame([$start, $end], [$e->starts_on->toDateString(), $e->ends_on->toDateString()], $key);
            $this->assertTrue($e->enabled);
        }
        $this->assertSame('Ngày Nhà giáo Việt Nam', SeasonalEvent::where('key', 'teachers-day-2026')->value('name'));
    }

    public function test_seeder_rerun_does_not_duplicate_or_reenable(): void
    {
        SeasonalEvent::where('key', 'halloween-2026')->update(['enabled' => false]);

        (new SeasonalEventSeeder)->run();

        $this->assertSame(25, SeasonalEvent::count());
        $this->assertFalse(SeasonalEvent::where('key', 'halloween-2026')->value('enabled'));
    }

    // ---------- ActiveTheme theo ngày ----------

    public function test_active_theme_around_teachers_day(): void
    {
        // 16/11 19:00 giờ VN → chưa tới dịp
        $this->assertSame(['theme' => 'teal', 'reason' => 'chosen', 'event' => null], $this->activeAt('2026-11-16 12:00:00'));

        // 17/11 00:30 giờ VN (server vẫn là 16/11 UTC) → ngày đầu dịp
        $this->assertSame([
            'theme' => 'teachers-day', 'reason' => 'season',
            'event' => [
                'key' => 'teachers-day-2026', 'theme' => 'teachers-day', 'name' => 'Ngày Nhà giáo Việt Nam',
                'starts_on' => '2026-11-17', 'ends_on' => '2026-11-21',
                'greeting' => 'Tri ân thầy cô nhân ngày 20/11.', 'greeting_seen' => false,
            ],
        ], $this->activeAt('2026-11-16 17:30:00'));

        // 21/11 23:59 giờ VN → ngày cuối, vẫn trong dịp
        $this->assertSame('teachers-day', $this->activeAt('2026-11-21 16:59:00')['theme']);

        // 22/11 00:00 giờ VN → hết dịp
        $this->assertSame('chosen', $this->activeAt('2026-11-21 17:00:00')['reason']);
    }

    public function test_season_does_not_overwrite_chosen_theme(): void
    {
        $this->patchJson('/api/settings', ['theme' => 'sea'])->assertOk();

        Carbon::setTestNow('2026-11-20 03:00:00');
        $res = $this->getJson('/api/settings')->assertOk();
        $res->assertJsonPath('settings.theme', 'sea')->assertJsonPath('active_theme.theme', 'teachers-day');

        Carbon::setTestNow('2026-11-22 03:00:00');
        $this->getJson('/api/settings')->assertJsonPath('active_theme', ['theme' => 'sea', 'reason' => 'chosen', 'event' => null]);
    }

    public function test_seasonal_theme_off_keeps_chosen(): void
    {
        Carbon::setTestNow('2026-11-20 03:00:00');
        $this->patchJson('/api/settings', ['seasonal_theme' => false, 'theme' => 'mist'])->assertOk()
            ->assertJsonPath('settings.seasonal_theme', false)
            ->assertJsonPath('active_theme', ['theme' => 'mist', 'reason' => 'chosen', 'event' => null]);

        $this->patchJson('/api/settings', ['seasonal_theme' => true])->assertOk()
            ->assertJsonPath('active_theme.theme', 'teachers-day');
    }

    public function test_tet_across_new_year(): void
    {
        $active = $this->activeAt('2027-02-01 03:00:00');
        $this->assertSame('tet', $active['theme']);
        $this->assertSame(['tet-2027', '2027-01-30', '2027-02-11'], [$active['event']['key'], $active['event']['starts_on'], $active['event']['ends_on']]);

        // 30/12/2026 không phải dịp nào
        $this->assertSame('chosen', $this->activeAt('2026-12-30 03:00:00')['reason']);
        // 25/12 → Giáng sinh
        $this->assertSame('christmas', $this->activeAt('2026-12-25 03:00:00')['theme']);
    }

    public function test_active_theme_uses_user_timezone(): void
    {
        $honolulu = app(CreateUser::class)->handle(['email' => 'hi@example.com', 'password' => 'password123', 'timezone' => 'Pacific/Honolulu']);

        // 17/11 05:00 UTC: Việt Nam đã 17/11 nhưng Honolulu (UTC−10) còn 16/11 19:00
        $this->assertSame('teachers-day', $this->activeAt('2026-11-17 05:00:00')['theme']);
        $this->assertSame(['theme' => 'teal', 'reason' => 'chosen', 'event' => null], $this->activeAt('2026-11-17 05:00:00', $honolulu));

        // 10:00 UTC → Honolulu sang 17/11 00:00
        $this->assertSame('teachers-day', $this->activeAt('2026-11-17 10:00:00', $honolulu)['theme']);

        // Đổi múi giờ qua PATCH thì tính lại ngay
        Carbon::setTestNow('2026-11-17 05:00:00');
        $this->patchJson('/api/settings', ['timezone' => 'Asia/Tokyo'])->assertJsonPath('active_theme.theme', 'teachers-day');
    }

    public function test_disabled_event_is_ignored(): void
    {
        SeasonalEvent::where('key', 'teachers-day-2026')->update(['enabled' => false]);

        $this->assertSame('chosen', $this->activeAt('2026-11-20 03:00:00')['reason']);
    }

    // ---------- PATCH theme ----------

    public function test_patch_theme_motion_and_defaults(): void
    {
        $this->getJson('/api/settings')->assertJsonPath('settings.theme', 'teal')
            ->assertJsonPath('settings.motion', true)->assertJsonPath('settings.seasonal_theme', true);

        foreach (['sea', 'mist', 'teal'] as $id) {
            $this->patchJson('/api/settings', ['theme' => $id])->assertOk()
                ->assertJsonPath('settings.theme', $id)
                ->assertJsonPath('active_theme', ['theme' => $id, 'reason' => 'chosen', 'event' => null]);
        }

        $this->patchJson('/api/settings', ['motion' => false])->assertOk()->assertJsonPath('settings.motion', false);
        $this->assertSame('user', UserSettings::sources($this->user->fresh())['motion']);
    }

    public function test_patch_theme_errors(): void
    {
        // Premium chưa mở khóa → 403 errors.theme
        $this->patchJson('/api/settings', ['theme' => 'autumn'])->assertForbidden()
            ->assertJsonPath('errors.theme.0', 'Bạn chưa mở khóa theme này.');

        // Theme dịp hoặc không tồn tại → 422 errors.theme
        $this->patchJson('/api/settings', ['theme' => 'teachers-day'])->assertUnprocessable()->assertJsonValidationErrors('theme');
        $this->patchJson('/api/settings', ['theme' => 'neon'])->assertUnprocessable()->assertJsonValidationErrors('theme');
        $this->patchJson('/api/settings', ['theme' => 5])->assertUnprocessable()->assertJsonValidationErrors('theme');
        $this->patchJson('/api/settings', ['motion' => 'yes'])->assertUnprocessable()->assertJsonValidationErrors('motion');

        // Lỗi theme không làm lưu các trường khác trong cùng request
        $this->patchJson('/api/settings', ['theme' => 'autumn', 'daily_new_words' => 20])->assertForbidden();
        $this->getJson('/api/settings')->assertJsonPath('settings.daily_new_words', 7)->assertJsonPath('settings.theme', 'teal');
    }

    public function test_invalid_stored_theme_falls_back_to_teal(): void
    {
        UserSettings::put($this->user, ['theme' => 'starry'], 'user'); // premium, chưa mở
        $this->getJson('/api/settings')->assertJsonPath('settings.theme', 'teal')->assertJsonPath('active_theme.theme', 'teal');

        UserSettings::put($this->user, ['theme' => 'removed-theme'], 'user');
        $this->getJson('/api/settings')->assertJsonPath('settings.theme', 'teal');
    }

    // ---------- GET /seasons ----------

    public function test_seasons_is_public_and_covers_this_and_next_year(): void
    {
        $this->app['auth']->forgetGuards();
        SeasonalEvent::where('key', 'halloween-2027')->update(['enabled' => false]);

        $events = $this->withHeaders(['Authorization' => ''])->getJson('/api/seasons')->assertOk()->json('events');

        $this->assertSame(
            ['tet-2026', 'mid-autumn-2026', 'halloween-2026', 'teachers-day-2026', 'christmas-2026',
                'tet-2027', 'mid-autumn-2027', 'teachers-day-2027', 'christmas-2027'],
            array_column($events, 'key'),
        );
        $this->assertSame(['key', 'theme', 'name', 'starts_on', 'ends_on', 'greeting'], array_keys($events[0]));
    }

    // ---------- lời chào ----------

    public function test_greeting_seen(): void
    {
        Carbon::setTestNow('2026-11-18 03:00:00');
        $this->getJson('/api/settings')->assertJsonPath('active_theme.event.greeting_seen', false);

        $this->postJson('/api/seasons/teachers-day-2026/greeting-seen')->assertNoContent();
        $this->postJson('/api/seasons/teachers-day-2026/greeting-seen')->assertNoContent();

        $res = $this->getJson('/api/settings')->assertJsonPath('active_theme.event.greeting_seen', true);
        $this->assertArrayNotHasKey('seen_greetings', $res->json('settings'));
        $this->assertSame(['teachers-day-2026'], UserSettings::stored($this->user->fresh(), 'seen_greetings'));

        // Dịp năm sau là một dịp khác, lời chào chưa xem
        Carbon::setTestNow('2027-11-18 03:00:00');
        $this->getJson('/api/settings')->assertJsonPath('active_theme.event.key', 'teachers-day-2027')
            ->assertJsonPath('active_theme.event.greeting_seen', false);

        $this->postJson('/api/seasons/teachers-day-2099/greeting-seen')->assertNotFound();
    }

    public function test_greeting_seen_requires_auth(): void
    {
        $this->app['auth']->forgetGuards();
        $this->withHeaders(['Authorization' => ''])->postJson('/api/seasons/teachers-day-2026/greeting-seen')->assertUnauthorized();
    }
}
