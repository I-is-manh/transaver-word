<?php

namespace Tests\Feature;

use App\Actions\CreateUser;
use App\Models\User;
use App\Services\PointsService;
use App\Support\UserSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Superadmin dùng thử mọi theme (contract mục 6.5, v0.21). */
class SuperAdminThemeTest extends TestCase
{
    use RefreshDatabase;

    private User $super;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-11-14 03:00:00'); // 10:00 giờ Việt Nam
        $make = fn (string $email, string $role) => app(CreateUser::class)->handle(['email' => $email, 'password' => 'password123', 'role' => $role, 'timezone' => 'Asia/Ho_Chi_Minh']);
        $this->super = $make('super@example.com', User::ROLE_SUPERADMIN);
        $this->user = $make('manh@example.com', User::ROLE_USER);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Gọi API bằng token thật. */
    private function as(User|string $who): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken(is_string($who) ? $who : $who->createToken('web')->plainTextToken);
    }

    public function test_superadmin_sees_every_theme_unlocked_with_real_balance(): void
    {
        app(PointsService::class)->record($this->super->id, PointsService::REASON_ADMIN, 'seed', 7);

        $res = $this->as($this->super)->getJson('/api/themes')->assertOk()->assertJsonPath('points_balance', 7);
        $this->assertSame(array_fill(0, 15, true), array_column($res->json('themes'), 'unlocked'));
        // season vẫn trả cho theme dịp
        $this->assertSame('2026-11-17', array_column($res->json('themes'), null, 'id')['teachers-day']['season']['next_starts_on']);
    }

    public function test_superadmin_unlock_is_409_without_spending(): void
    {
        app(PointsService::class)->record($this->super->id, PointsService::REASON_ADMIN, 'seed', 100);

        $this->as($this->super)->postJson('/api/themes/autumn/unlock')->assertStatus(409)->assertJsonValidationErrors('theme');
        $this->as($this->super)->postJson('/api/themes/christmas/unlock')->assertStatus(409)->assertJsonValidationErrors('theme');
        $this->as($this->super)->postJson('/api/themes/teal/unlock')->assertUnprocessable();
        $this->as($this->super)->postJson('/api/themes/neon/unlock')->assertNotFound();

        $this->assertSame(100, app(PointsService::class)->balance($this->super));
        $this->assertSame(1, DB::table('streak_point_ledger')->where('user_id', $this->super->id)->count());
        $this->assertSame(0, DB::table('user_theme_unlocks')->count());
    }

    public function test_superadmin_selects_premium_and_seasonal_themes(): void
    {
        $this->as($this->super)->patchJson('/api/settings', ['theme' => 'autumn'])->assertOk()
            ->assertJsonPath('settings.theme', 'autumn')
            ->assertJsonPath('active_theme', ['theme' => 'autumn', 'reason' => 'chosen', 'event' => null]);

        // 14/11: chưa vào dịp nào → theme dịp đã chọn hiện với reason chosen
        $this->as($this->super)->patchJson('/api/settings', ['theme' => 'christmas'])->assertOk()
            ->assertJsonPath('settings.theme', 'christmas')
            ->assertJsonPath('active_theme', ['theme' => 'christmas', 'reason' => 'chosen', 'event' => null]);

        // 20/11: dịp đang diễn ra thắng
        Carbon::setTestNow('2026-11-20 03:00:00');
        $this->as($this->super)->getJson('/api/settings')->assertOk()
            ->assertJsonPath('settings.theme', 'christmas')
            ->assertJsonPath('active_theme.theme', 'teachers-day')
            ->assertJsonPath('active_theme.reason', 'season');

        // Tắt theme dịp → theme đã chọn
        $this->as($this->super)->patchJson('/api/settings', ['seasonal_theme' => false])->assertOk()
            ->assertJsonPath('active_theme', ['theme' => 'christmas', 'reason' => 'chosen', 'event' => null]);
    }

    public function test_regular_user_rules_unchanged(): void
    {
        $this->as($this->user)->patchJson('/api/settings', ['theme' => 'autumn'])->assertForbidden()->assertJsonValidationErrors('theme');
        $this->as($this->user)->patchJson('/api/settings', ['theme' => 'christmas'])->assertUnprocessable()->assertJsonValidationErrors('theme');
        $this->as($this->user)->patchJson('/api/settings', ['theme' => 'neon'])->assertUnprocessable();
        $this->as($this->user)->postJson('/api/themes/christmas/unlock')->assertUnprocessable();

        $themes = $this->as($this->user)->getJson('/api/themes')->json('themes');
        $this->assertSame(3, count(array_filter(array_column($themes, 'unlocked'))));
    }

    public function test_losing_superadmin_falls_back_to_teal_keeping_db_value(): void
    {
        $this->as($this->super)->patchJson('/api/settings', ['theme' => 'christmas'])->assertOk();

        $this->super->forceFill(['role' => User::ROLE_USER])->save();

        $this->as($this->super)->getJson('/api/settings')->assertOk()
            ->assertJsonPath('settings.theme', 'teal')
            ->assertJsonPath('active_theme', ['theme' => 'teal', 'reason' => 'chosen', 'event' => null]);
        $this->assertSame('christmas', UserSettings::get($this->super->fresh(), 'theme'));

        // Lấy lại quyền → theme cũ quay lại
        $this->super->forceFill(['role' => User::ROLE_SUPERADMIN])->save();
        $this->as($this->super)->getJson('/api/settings')->assertJsonPath('settings.theme', 'christmas');
    }

    public function test_impersonation_uses_target_user_rights(): void
    {
        $token = $this->as($this->super)->postJson("/api/admin/users/{$this->user->id}/impersonate")->assertCreated()->json('token');

        $this->as($token)->patchJson('/api/settings', ['theme' => 'christmas'])->assertUnprocessable()->assertJsonValidationErrors('theme');
        $this->as($token)->patchJson('/api/settings', ['theme' => 'autumn'])->assertForbidden();
        $themes = $this->as($token)->getJson('/api/themes')->assertOk()->json('themes');
        $this->assertFalse(array_column($themes, null, 'id')['christmas']['unlocked']);
        $this->as($token)->patchJson('/api/settings', ['theme' => 'sea'])->assertOk()->assertJsonPath('settings.theme', 'sea');
    }
}
