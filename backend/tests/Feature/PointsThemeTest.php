<?php

namespace Tests\Feature;

use App\Actions\CreateUser;
use App\Models\ReviewSession;
use App\Models\User;
use App\Models\UserWord;
use App\Models\WordContext;
use App\Services\PointsService;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Điểm học, sổ điểm, mở khóa theme (contract mục 5.6, 6.5). */
class PointsThemeTest extends TestCase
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

    // ---------- tiện ích ----------

    /** Ôn một thẻ vào ngày $localDate (giờ Việt Nam) qua API thật. */
    private function studyOn(string $localDate, ?User $user = null): void
    {
        $user ??= $this->user;
        Carbon::setTestNow(Carbon::parse("{$localDate} 10:00", 'Asia/Ho_Chi_Minh')->utc());
        $text = 'w'.Str::random(8);
        $word = (new UserWord)->forceFill([
            'user_id' => $user->id, 'source_lang' => 'en', 'target_lang' => 'vi', 'text' => $text, 'normalized_text' => $text,
            'meaning' => 'nghĩa', 'fsrs_state' => 2, 'stability' => 3, 'difficulty' => 5, 'reps' => 3,
            'due_at' => now()->subHour(), 'last_review_at' => now()->subDays(3), 'scheduled_days' => 3,
        ]);
        $word->save();
        WordContext::create(['user_word_id' => $word->id, 'user_id' => $user->id, 'sentence' => "A {$text}.", 'sentence_hash' => hash('sha256', $text)]);
        $session = ReviewSession::create(['user_id' => $user->id, 'mode' => 'daily', 'started_at' => now()]);

        $this->actingAs($user, 'sanctum')->postJson('/api/review/answer', [
            'client_uuid' => (string) Str::uuid(), 'session_id' => $session->id, 'user_word_id' => $word->id,
            'exercise_type' => 'flashcard', 'rating' => 3, 'is_correct' => null, 'answer' => null, 'word_context_id' => null,
        ])->assertOk();
    }

    /** @return list<string> "reason|ref|delta" theo thứ tự */
    private function ledger(?User $user = null): array
    {
        return DB::table('streak_point_ledger')->where('user_id', ($user ?? $this->user)->id)
            ->orderBy('reason')->orderBy('ref')->get()
            ->map(fn ($r) => "{$r->reason}|{$r->ref}|{$r->delta}")->all();
    }

    private function balance(?User $user = null): int
    {
        return app(PointsService::class)->balance(($user ?? $this->user)->fresh());
    }

    private function giveFreshPoints(int $points): void
    {
        app(PointsService::class)->record($this->user->id, PointsService::REASON_ADMIN, 'test-'.Str::random(6), $points);
    }

    private function activity(string $date, int $reviews, bool $freeze = false, int $saved = 0): void
    {
        DB::table('daily_activity')->insert([
            'user_id' => $this->user->id, 'activity_date' => $date, 'reviews_count' => $reviews,
            'freeze_used' => $freeze, 'words_saved' => $saved, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    // ---------- cộng điểm khi ôn ----------

    public function test_first_review_of_day_awards_one_point_once(): void
    {
        $this->getJson('/api/stats/summary')->assertOk()->assertJsonPath('streak.points_balance', 0);

        $this->studyOn('2026-11-14');
        $this->studyOn('2026-11-14');

        $this->assertSame(['daily|2026-11-14|1'], $this->ledger());
        $this->getJson('/api/stats/summary')->assertJsonPath('streak.points_balance', 1)->assertJsonPath('streak.current', 1);
    }

    public function test_answer_response_streak_has_points_balance(): void
    {
        $this->studyOn('2026-11-14');
        Carbon::setTestNow('2026-11-14 04:00:00');
        $session = ReviewSession::create(['user_id' => $this->user->id, 'mode' => 'daily', 'started_at' => now()]);
        $word = UserWord::where('user_id', $this->user->id)->firstOrFail();

        $this->postJson('/api/review/answer', [
            'client_uuid' => (string) Str::uuid(), 'session_id' => $session->id, 'user_word_id' => $word->id,
            'exercise_type' => 'flashcard', 'rating' => 3,
        ])->assertOk()->assertJsonPath('streak.points_balance', 1);
    }

    public function test_milestone_freeze_and_reset(): void
    {
        foreach (range(1, 7) as $d) {
            $this->studyOn(sprintf('2026-11-%02d', $d));     // ngày 7: chạm mốc 7, được 1 thẻ đóng băng
        }
        // 08/11 bỏ lỡ → dùng thẻ (không điểm); 09, 10 học; 11–12 bỏ lỡ, hết thẻ → về 0; 13 học lại
        $this->studyOn('2026-11-09');
        $this->studyOn('2026-11-10');
        $this->studyOn('2026-11-13');

        $daily = array_map(fn ($d) => "daily|2026-11-{$d}|1", ['01', '02', '03', '04', '05', '06', '07', '09', '10', '13']);
        $this->assertSame(array_merge($daily, ['milestone_7|2026-11-07|5']), $this->ledger());
        $this->assertSame(15, $this->balance());
        $this->assertTrue((bool) DB::table('daily_activity')->where('user_id', $this->user->id)->where('activity_date', '2026-11-08')->value('freeze_used'));

        $this->getJson('/api/stats/summary')->assertJsonPath('streak.current', 1)->assertJsonPath('streak.points_balance', 15);
    }

    public function test_ledger_unique_blocks_double_award(): void
    {
        $points = app(PointsService::class);
        $this->assertTrue($points->record($this->user->id, 'daily', '2026-11-14', 1));
        $this->assertFalse($points->record($this->user->id, 'daily', '2026-11-14', 1));
        $this->assertSame(1, $this->balance());
    }

    // ---------- tính lại từ lịch sử ----------

    public function test_backfill_matches_live_awarding_and_is_idempotent(): void
    {
        foreach (range(1, 7) as $d) {
            $this->studyOn(sprintf('2026-11-%02d', $d));
        }
        foreach (['09', '10', '13'] as $d) {
            $this->studyOn("2026-11-{$d}");
        }
        $other = app(CreateUser::class)->handle(['email' => 'b@example.com', 'password' => 'password123', 'timezone' => 'Asia/Ho_Chi_Minh']);
        $this->studyOn('2026-11-13', $other);

        $live = $this->ledger();
        DB::table('streak_point_ledger')->delete();
        DB::table('user_progress')->update(['points_balance' => 0]);

        Artisan::call('points:backfill');
        $this->assertSame($live, $this->ledger());
        $this->assertSame(15, $this->balance());
        $this->assertSame(['daily|2026-11-13|1'], $this->ledger($other));

        // Chạy lại: không cộng trùng
        $this->assertSame(['users' => 2, 'rows' => 0], app(PointsService::class)->backfill());
        $this->assertSame(15, $this->balance());
    }

    public function test_backfill_milestone_30_gaps_and_freeze_rows(): void
    {
        Carbon::setTestNow('2026-12-31 03:00:00');
        $day = Carbon::parse('2026-10-01');
        for ($i = 1; $i <= 30; $i++, $day->addDay()) {
            $this->activity($day->toDateString(), 5);       // 01/10 – 30/10: 30 ngày liên tiếp
        }
        $this->activity('2026-10-31', 0, freeze: true);       // thẻ đóng băng: giữ streak, không điểm
        $this->activity('2026-11-01', 3, freeze: true);       // có lượt ôn nhưng là ngày đóng băng: không điểm
        $this->activity('2026-11-02', 4);                     // streak 31
        $this->activity('2026-11-03', 0, saved: 2);           // chỉ lưu từ, không ôn → đứt streak
        foreach (range(4, 10) as $d) {
            $this->activity(sprintf('2026-11-%02d', $d), 1);  // streak mới 1…7 → mốc 7 lần nữa
        }

        app(PointsService::class)->backfill();

        // 30 + 1 + 7 ngày học; mốc 7 (07/10), 30 (30/10), 7 (10/11)
        $this->assertSame(38 + 5 + 15 + 5, $this->balance());
        $ledger = $this->ledger();
        $this->assertContains('milestone_7|2026-10-07|5', $ledger);
        $this->assertContains('milestone_30|2026-10-30|15', $ledger);
        $this->assertContains('milestone_7|2026-11-10|5', $ledger);
        $this->assertNotContains('daily|2026-10-31|1', $ledger);
        $this->assertNotContains('daily|2026-11-01|1', $ledger);
        $this->assertNotContains('daily|2026-11-03|1', $ledger);
    }

    public function test_backfill_keeps_spent_points_in_balance(): void
    {
        $this->giveFreshPoints(40);
        $this->postJson('/api/themes/grid/unlock')->assertOk()->assertJsonPath('points_balance', 10);
        $this->activity('2026-11-01', 2);
        DB::table('user_progress')->update(['points_balance' => 999]); // lệch số dư

        app(PointsService::class)->backfill();

        $this->assertSame(40 - 30 + 1, $this->balance());
    }

    // ---------- GET /themes ----------

    public function test_list_themes_order_and_shape(): void
    {
        $res = $this->getJson('/api/themes')->assertOk()->assertJsonPath('points_balance', 0);
        $themes = $res->json('themes');

        $this->assertSame(
            ['teal', 'sea', 'mist', 'grid', 'ocean', 'autumn', 'sakura', 'firefly', 'starry', 'map', 'tet', 'mid-autumn', 'halloween', 'teachers-day', 'christmas'],
            array_column($themes, 'id'),
        );
        $byId = array_column($themes, null, 'id');
        $this->assertSame(['id' => 'teal', 'name' => 'Teal Mực', 'tier' => 'free', 'price_points' => 0, 'unlocked' => true, 'season' => null], $byId['teal']);
        $this->assertSame(['id' => 'autumn', 'name' => 'Mùa Thu', 'tier' => 'premium', 'price_points' => 50, 'unlocked' => false, 'season' => null], $byId['autumn']);
        $this->assertSame(['name' => 'Ngày Nhà giáo Việt Nam', 'next_starts_on' => '2026-11-17'], $byId['teachers-day']['season']);
        $this->assertFalse($byId['teachers-day']['unlocked']);
        $this->assertSame('2027-10-25', $byId['halloween']['season']['next_starts_on']);
        $this->assertSame('2027-01-30', $byId['tet']['season']['next_starts_on']);

        // Đang trong dịp: next_starts_on là ngày bắt đầu của dịp hiện tại
        Carbon::setTestNow('2026-11-19 03:00:00');
        $this->assertSame('2026-11-17', array_column($this->getJson('/api/themes')->json('themes'), null, 'id')['teachers-day']['season']['next_starts_on']);
    }

    // ---------- mở khóa ----------

    public function test_unlock_errors(): void
    {
        $this->postJson('/api/themes/neon/unlock')->assertNotFound();
        $this->postJson('/api/themes/teal/unlock')->assertUnprocessable()->assertJsonValidationErrors('theme');
        $this->postJson('/api/themes/tet/unlock')->assertUnprocessable()->assertJsonValidationErrors('theme');

        $this->giveFreshPoints(42);
        $this->postJson('/api/themes/autumn/unlock')->assertStatus(402)
            ->assertJsonPath('errors.points.0', 'Còn thiếu 8 điểm.')
            ->assertJsonPath('message', 'Còn thiếu 8 điểm.');
        $this->assertSame(42, $this->balance());
        $this->assertSame(0, DB::table('user_theme_unlocks')->count());
    }

    public function test_unlock_then_select(): void
    {
        $this->giveFreshPoints(42);

        $res = $this->postJson('/api/themes/grid/unlock')->assertOk()->assertJsonPath('points_balance', 12);
        $this->assertTrue(array_column($res->json('themes'), null, 'id')['grid']['unlocked']);
        $this->assertContains('unlock_theme|theme:grid|-30', $this->ledger());
        $row = DB::table('user_theme_unlocks')->where('user_id', $this->user->id)->first();
        $this->assertSame(['grid', 'points', 30], [$row->theme_id, $row->method, $row->points_spent]);

        // Không tự áp dụng
        $this->getJson('/api/settings')->assertJsonPath('settings.theme', 'teal');

        // Mở lại → 409, không trừ điểm
        $this->postJson('/api/themes/grid/unlock')->assertStatus(409)->assertJsonValidationErrors('theme');
        $this->assertSame(12, $this->balance());

        // Giờ chọn được
        $this->patchJson('/api/settings', ['theme' => 'grid'])->assertOk()
            ->assertJsonPath('settings.theme', 'grid')->assertJsonPath('active_theme.theme', 'grid');
        $this->patchJson('/api/settings', ['theme' => 'ocean'])->assertForbidden();

        $this->getJson('/api/stats/summary')->assertJsonPath('streak.points_balance', 12);
    }

    public function test_gift_unlock_counts_and_lost_unlock_falls_back_to_teal(): void
    {
        DB::table('user_theme_unlocks')->insert(['user_id' => $this->user->id, 'theme_id' => 'map', 'method' => 'gift', 'unlocked_at' => now()]);
        $this->patchJson('/api/settings', ['theme' => 'map'])->assertOk()->assertJsonPath('settings.theme', 'map');
        $this->postJson('/api/themes/map/unlock')->assertStatus(409);

        DB::table('user_theme_unlocks')->delete();
        $this->getJson('/api/settings')->assertJsonPath('settings.theme', 'teal')->assertJsonPath('active_theme.theme', 'teal');
    }

    public function test_unlock_method_check_constraint(): void
    {
        $this->expectException(QueryException::class);
        DB::table('user_theme_unlocks')->insert(['user_id' => $this->user->id, 'theme_id' => 'map', 'method' => 'purchase', 'unlocked_at' => now()]);
    }

    public function test_themes_require_auth(): void
    {
        $this->app['auth']->forgetGuards();
        $this->withHeaders(['Authorization' => ''])->getJson('/api/themes')->assertUnauthorized();
        $this->withHeaders(['Authorization' => ''])->postJson('/api/themes/grid/unlock')->assertUnauthorized();
    }
}
