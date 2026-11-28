<?php

namespace Tests\Feature;

use App\Actions\CreateUser;
use App\Models\Deck;
use App\Models\User;
use App\Models\UserWord;
use App\Models\WordContext;
use App\Services\PointsService;
use App\Support\UserSettings;
use Database\Seeders\AchievementSeeder;
use Database\Seeders\SuperAdminDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * SuperAdminDataSeeder: dữ liệu mẫu đủ mọi trường hợp cho superadmin, chạy lại được,
 * không đụng thông tin tài khoản và dữ liệu người khác.
 */
class SuperAdminDataSeederTest extends TestCase
{
    use RefreshDatabase;

    /**
     * KHÔNG bọc test trong transaction: seeder ghi hàng nghìn lượt ôn, mỗi lượt là một DB::transaction (savepoint).
     * Trong một transaction lớn, Postgres tràn bộ đệm subtransaction (> 64 savepoint) và mọi truy vấn chậm hẳn
     * (test từng chạy > 20 phút). Thay vào đó, tearDown chạy migrate:fresh để trả DB sạch cho các test sau.
     *
     * @var list<string|null>
     */
    protected array $connectionsToTransact = [];

    /** Test dùng tập nhỏ (3 từ mỗi tiếng + 3 từ khó, 3 đã biết, 3 thùng rác) để chạy nhanh; mốc 120 ngày giữ nguyên. */
    private const WORDS_PER_LANGUAGE = 3;

    protected function setUp(): void
    {
        parent::setUp();
        SuperAdminDataSeeder::$wordsPerLanguage = self::WORDS_PER_LANGUAGE;
    }

    protected function tearDown(): void
    {
        SuperAdminDataSeeder::$wordsPerLanguage = null;
        // Chỉ dọn DB test (phpunit.xml: transaver_test), không bao giờ chạm DB dev.
        $database = DB::connection()->getDatabaseName();
        if (! str_ends_with($database, '_test')) {
            throw new \RuntimeException("Từ chối migrate:fresh trên DB không phải DB test: {$database}");
        }
        $this->artisan('migrate:fresh');
        parent::tearDown();
    }

    /** Bộ dữ liệu đầy đủ (~300 từ) mà seeder dùng trên DB dev: kiểm tra tĩnh, không ghi DB. */
    public function test_full_word_data_is_complete_and_consistent(): void
    {
        $data = require database_path('seeders/data/superadmin_words.php');
        $demo = require database_path('seeders/data/demo_words.php');

        $byLang = array_map('count', $data['words']);
        $byLang['en'] += count($demo);
        $this->assertGreaterThanOrEqual(290, array_sum($byLang));
        $this->assertGreaterThanOrEqual(120, $byLang['en']);
        foreach (['ja', 'ko', 'zh-cn', 'fr', 'de', 'es', 'ru', 'th', 'it'] as $lang) {
            $this->assertGreaterThanOrEqual(15, $byLang[$lang], $lang);
        }

        $keys = array_map(fn ($w) => 'en|'.mb_strtolower($w[0]), $demo);
        $phrases = 0;
        $multi = 0;
        $domains = [];
        foreach ($data['words'] as $lang => $words) {
            foreach ($words as [$text, $phonetic, $pos, $meaning, $definition, $contexts]) {
                $key = $lang.'|'.mb_strtolower($text);
                $this->assertNotContains($key, $keys, "trùng: {$key}");
                $keys[] = $key;
                $this->assertNotSame('', $meaning);
                $phrases += $pos === 'phrase' ? 1 : 0;
                $multi += count($contexts) > 1 ? 1 : 0;
                foreach ($contexts as [$sentence, $site]) {
                    $this->assertNotFalse(mb_stripos($sentence, $text), "câu không chứa từ: {$key}");
                    if ($site !== null) {
                        $this->assertArrayHasKey($site, $data['sites'], $key);
                        $domains[parse_url($data['sites'][$site][0], PHP_URL_HOST)] = true;
                    }
                }
            }
        }
        $this->assertGreaterThan(20, $phrases);
        $this->assertGreaterThan(15, $multi);
        $this->assertGreaterThanOrEqual(10, count($domains));

        // Các danh sách từ khó / đã biết / thùng rác trỏ tới từ có thật
        $reflection = new \ReflectionClass(SuperAdminDataSeeder::class);
        foreach (['HARD', 'KNOWN', 'TRASH'] as $const) {
            foreach ($reflection->getConstant($const) as $key) {
                $this->assertContains($key, $keys, "{$const}: {$key}");
            }
        }
    }

    public function test_seeder_builds_full_dataset_idempotently_and_endpoints_work(): void
    {
        $this->seed(AchievementSeeder::class);

        $super = app(CreateUser::class)->handle([
            'email' => 'owner@example.com', 'name' => 'admin', 'password' => 'secret-pass-1', 'role' => User::ROLE_SUPERADMIN, 'timezone' => 'Asia/Ho_Chi_Minh',
        ]);
        UserSettings::put($super, ['theme' => 'map', 'appearance' => 'dark'], 'user');
        $identity = fn () => User::find($super->id)->only(['email', 'name', 'password', 'role', 'timezone']);
        $settingsBefore = DB::table('user_settings')->where('user_id', $super->id)->value('settings');
        $before = $identity();

        // Người dùng khác có dữ liệu riêng
        $other = app(CreateUser::class)->handle(['email' => 'other@example.com', 'password' => 'password123']);
        $otherWord = (new UserWord)->forceFill(['user_id' => $other->id, 'source_lang' => 'en', 'target_lang' => 'vi', 'text' => 'ephemeral', 'normalized_text' => 'ephemeral', 'meaning' => 'của tôi']);
        $otherWord->save();
        DB::table('daily_activity')->insert(['user_id' => $other->id, 'activity_date' => '2026-01-01', 'reviews_count' => 3, 'created_at' => now(), 'updated_at' => now()]);
        $otherSnapshot = fn () => [
            UserWord::withTrashed()->where('user_id', $other->id)->get(['id', 'text', 'meaning', 'fsrs_state'])->toArray(),
            DB::table('daily_activity')->where('user_id', $other->id)->get()->toArray(),
            DB::table('user_progress')->where('user_id', $other->id)->first(),
        ];
        $otherBefore = $otherSnapshot();

        $this->seed(SuperAdminDataSeeder::class);
        $firstRun = $this->summary($super);
        $this->seed(SuperAdminDataSeeder::class);

        // Chạy lại: cùng kết quả, không trùng
        $this->assertSame($firstRun, $this->summary($super));
        $this->assertSame($before, $identity());
        $this->assertSame($settingsBefore, DB::table('user_settings')->where('user_id', $super->id)->value('settings'));
        $this->assertEquals($otherBefore, $otherSnapshot());

        $s = $firstRun;

        // 1. Số từ và ngôn ngữ
        $this->assertGreaterThanOrEqual(10 * self::WORDS_PER_LANGUAGE - 10, $s['words_total']);
        foreach (['en', 'ja', 'ko', 'zh-cn', 'fr', 'de', 'es', 'ru', 'th', 'it'] as $lang) {
            $this->assertGreaterThanOrEqual(self::WORDS_PER_LANGUAGE - 2, $s['by_lang'][$lang] ?? 0, $lang);
        }
        $this->assertGreaterThan(0, $s['phrases']);
        $this->assertSame(0, UserWord::where('user_id', $super->id)->whereNull('dictionary_entry_id')->count());

        // 2. Ngữ cảnh
        $this->assertGreaterThan(0, $s['multi_context_words']);
        $this->assertGreaterThan(0, $s['contexts_without_url']);
        $this->assertGreaterThanOrEqual(10, $s['distinct_domains']);

        // 3. Trạng thái
        foreach (['new', 'learning_steps', 'review', 'mastered', 'known', 'hard', 'trash', 'overdue', 'not_due'] as $k) {
            $this->assertGreaterThan(0, $s['status'][$k], $k);
        }
        // "Đến hạn trong hôm nay" phụ thuộc lịch FSRS; với tập nhỏ của test có thể rơi hết vào quá hạn.
        // Tập đầy đủ trên DB dev có cả hai (đã kiểm tra khi chạy seeder).
        $this->assertGreaterThan(0, $s['status']['due_today'] + $s['status']['overdue']);

        // 4. Lịch sử
        $this->assertSame([1, 2, 3, 4], $s['ratings']);
        $this->assertSame(['cloze', 'dictation', 'flashcard', 'listening', 'mcq'], $s['exercise_types']);
        $this->assertGreaterThan(0, $s['finished_sessions']);
        $this->assertGreaterThan(0, $s['freeze_days']);
        $this->assertGreaterThan(0, $s['missed_days']);
        $this->assertGreaterThanOrEqual(30, $s['streak']['current']);
        $this->assertGreaterThan($s['streak']['current'], $s['streak']['longest']);
        $this->assertContains(2025, $s['saved_years']);
        $this->assertGreaterThanOrEqual(100, $s['study_days']); // 120 ngày − 16 ngày nghỉ theo kế hoạch

        // 5. Deck
        $this->assertSame(6, $s['decks']);
        $this->assertSame(1, $s['empty_decks']);
        $this->assertGreaterThan(0, DB::table('deck_words')->select('user_word_id')->groupBy('user_word_id')->havingRaw('COUNT(*) > 1')->count());

        // 6. Hệ quả: XP, huy hiệu (có cái chưa đạt), điểm khớp sổ
        $this->assertGreaterThan(0, $s['xp']);
        $this->assertGreaterThan(3, $s['achievements']);
        $this->assertLessThan(count(AchievementSeeder::ACHIEVEMENTS), $s['achievements']);
        $this->assertContains('streak_30', $s['achievement_codes']);
        $this->assertContains('sites_10', $s['achievement_codes']);
        $this->assertSame($s['ledger_sum'], $s['points']);
        $this->assertContains('milestone_7', $s['ledger_reasons']);
        $this->assertContains('milestone_30', $s['ledger_reasons']);
        $this->assertSame(0, app(PointsService::class)->backfill($super->id)['rows']);

        // Các endpoint chính
        $this->actingAs($super, 'sanctum');
        $deckId = Deck::where('user_id', $super->id)->where('name', '日本語 N3')->value('id');
        foreach ([
            '/api/words', '/api/words?lang=ja', '/api/words?hard=1', '/api/words?status=known', '/api/words/trash',
            '/api/words/languages', '/api/words/groups?by=day', '/api/words/groups?by=month', '/api/words/groups?by=year',
            '/api/words/highlight-list', '/api/stats/summary', '/api/stats/heatmap', '/api/stats/progress?days=90',
            '/api/achievements', '/api/reports/weekly', '/api/themes', '/api/decks', '/api/settings', '/api/today',
        ] as $url) {
            $res = $this->getJson($url);
            $this->assertSame(200, $res->status(), "{$url}: ".$res->getContent());
        }
        $this->assertCount(10, $this->getJson('/api/words/languages')->json('data'));
        $this->assertNotEmpty($this->getJson('/api/words/highlight-list')->json('words'));
        $this->assertContains('2025', array_column($this->getJson('/api/words/groups?by=year')->json('data'), 'key'));
        $this->assertGreaterThanOrEqual(10, count($this->getJson('/api/words/groups?by=month')->json('data')));

        foreach ([['mode' => 'daily'], ['mode' => 'hard'], ['mode' => 'deck', 'deck_id' => $deckId]] as $body) {
            $res = $this->postJson('/api/review/sessions', $body);
            $this->assertSame(201, $res->status(), json_encode($body).': '.$res->getContent());
            // Deck của tập nhỏ có thể chưa có từ đến hạn hôm nay; daily và hard luôn có thẻ.
            if ($body['mode'] !== 'deck') {
                $this->assertNotEmpty($res->json('cards'), json_encode($body));
            }
        }
        $this->getJson('/api/stats/summary')->assertJsonPath('streak.points_balance', $s['points']);
        $this->assertTrue(collect($this->getJson('/api/themes')->json('themes'))->every(fn ($t) => $t['unlocked']));
    }

    /** @return array<string, mixed> số liệu để so giữa hai lần chạy */
    private function summary(User $user): array
    {
        $id = $user->id;
        $words = UserWord::where('user_id', $id);
        $today = now('Asia/Ho_Chi_Minh')->startOfDay()->utc();
        $endOfToday = now('Asia/Ho_Chi_Minh')->endOfDay()->utc();
        $learning = fn () => UserWord::where('user_id', $id)->where('status', 'learning');
        $progress = DB::table('user_progress')->where('user_id', $id)->first();

        return [
            'words_total' => (clone $words)->count(),
            'by_lang' => (clone $words)->selectRaw('source_lang, COUNT(*) n')->groupBy('source_lang')->pluck('n', 'source_lang')->map(fn ($n) => (int) $n)->sortKeys()->all(),
            'phrases' => (clone $words)->where('kind', 'phrase')->count(),
            'multi_context_words' => DB::table('word_contexts')->where('user_id', $id)->select('user_word_id')->groupBy('user_word_id')->havingRaw('COUNT(*) > 1')->get()->count(),
            'contexts_without_url' => WordContext::where('user_id', $id)->whereNull('page_url')->count(),
            'distinct_domains' => (int) DB::table('word_contexts')->where('user_id', $id)->whereNotNull('page_url')
                ->selectRaw("COUNT(DISTINCT SUBSTRING(page_url FROM '^https?://(?:www\\.)?([^/:?#]+)')) AS n")->value('n'),
            'status' => [
                'new' => $learning()->where('fsrs_state', 0)->count(),
                'learning_steps' => $learning()->whereIn('fsrs_state', [1, 3])->count(),
                'review' => $learning()->where('fsrs_state', 2)->count(),
                'mastered' => $learning()->where('fsrs_state', 2)->where('stability', '>=', config('learning.mastered_stability'))->count(),
                'known' => UserWord::where('user_id', $id)->where('status', 'known')->count(),
                'hard' => $learning()->where('lapses', '>=', config('learning.hard_lapses'))->count(),
                'trash' => UserWord::onlyTrashed()->where('user_id', $id)->count(),
                'due_today' => $learning()->where('fsrs_state', '!=', 0)->whereBetween('due_at', [$today, $endOfToday])->count(),
                'overdue' => $learning()->where('fsrs_state', '!=', 0)->where('due_at', '<', $today)->count(),
                'not_due' => $learning()->where('fsrs_state', '!=', 0)->where('due_at', '>', $endOfToday)->count(),
            ],
            'ratings' => DB::table('review_logs')->where('user_id', $id)->distinct()->orderBy('rating')->pluck('rating')->map(fn ($r) => (int) $r)->all(),
            'exercise_types' => DB::table('review_logs')->where('user_id', $id)->distinct()->orderBy('exercise_type')->pluck('exercise_type')->all(),
            'review_logs' => DB::table('review_logs')->where('user_id', $id)->count(),
            'finished_sessions' => DB::table('review_sessions')->where('user_id', $id)->whereNotNull('ended_at')->count(),
            'study_days' => DB::table('daily_activity')->where('user_id', $id)->where('reviews_count', '>', 0)->count(),
            'freeze_days' => DB::table('daily_activity')->where('user_id', $id)->where('freeze_used', true)->count(),
            'missed_days' => 120 - DB::table('daily_activity')->where('user_id', $id)->where('activity_date', '>=', now('Asia/Ho_Chi_Minh')->subDays(120)->toDateString())
                ->where(fn ($q) => $q->where('reviews_count', '>', 0)->orWhere('freeze_used', true))->count(),
            'saved_years' => UserWord::withTrashed()->where('user_id', $id)->selectRaw("DISTINCT EXTRACT(YEAR FROM created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS y")->orderBy('y')->pluck('y')->map(fn ($y) => (int) $y)->all(),
            'streak' => ['current' => (int) $progress->current_streak, 'longest' => (int) $progress->longest_streak],
            'decks' => Deck::where('user_id', $id)->count(),
            'empty_decks' => Deck::where('user_id', $id)->whereDoesntHave('words')->count(),
            'xp' => (int) $progress->total_xp,
            'achievements' => DB::table('user_achievements')->where('user_id', $id)->count(),
            'achievement_codes' => DB::table('user_achievements')->join('achievements', 'achievements.id', '=', 'user_achievements.achievement_id')
                ->where('user_id', $id)->orderBy('code')->pluck('code')->all(),
            'points' => (int) $progress->points_balance,
            'ledger_sum' => (int) DB::table('streak_point_ledger')->where('user_id', $id)->sum('delta'),
            'ledger_reasons' => DB::table('streak_point_ledger')->where('user_id', $id)->distinct()->orderBy('reason')->pluck('reason')->all(),
        ];
    }
}
