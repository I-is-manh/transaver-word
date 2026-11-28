<?php

namespace Database\Seeders;

use App\Actions\SaveWord;
use App\Models\Deck;
use App\Models\DictionaryEntry;
use App\Models\ReviewSession;
use App\Models\User;
use App\Models\UserWord;
use App\Services\AchievementService;
use App\Services\ProgressService;
use App\Services\Review\ReviewService;
use App\Support\TextNormalizer;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Dữ liệu mẫu đầy đủ cho tài khoản superadmin, để thử mọi luồng của app: ~300 từ 10 thứ tiếng,
 * 120 ngày học giả lập (có ngày bỏ lỡ, thẻ đóng băng, streak hiện tại 33 và dài nhất 48), mọi trạng thái từ,
 * deck, huy hiệu, điểm học.
 *
 * Chạy riêng: php artisan db:seed --class=SuperAdminDataSeeder (KHÔNG nằm trong DatabaseSeeder).
 * Tìm tài khoản theo role = superadmin (không theo email). Chạy lại sẽ xóa dữ liệu học cũ của superadmin rồi sinh lại.
 * Không đụng mật khẩu, email, tên, role, cài đặt của tài khoản, không đụng dữ liệu người khác.
 * Bảng dictionary_entries dùng chung: chỉ thêm dòng còn thiếu (firstOrCreate), không sửa dòng đã có.
 *
 * Lưu từ qua SaveWord, ôn qua ReviewService (FSRS, streak, XP, điểm, huy hiệu thật) với Carbon::setTestNow
 * lùi về từng thời điểm, nên số liệu nhất quán. Không gọi mạng.
 */
class SuperAdminDataSeeder extends Seeder
{
    /** Số ngày học giả lập, kết thúc hôm qua. Hôm nay chưa ôn (để thử buổi ôn, nhắc học, điểm hôm nay). */
    private const DAYS = 120;

    /**
     * Chỉ dùng cho test: giữ tối đa N từ mỗi ngôn ngữ (cộng 3 từ đầu của HARD/KNOWN/TRASH) để chạy nhanh.
     * null = toàn bộ ~300 từ. Mốc thời gian 120 ngày giữ nguyên nên streak, đóng băng, mốc điểm không đổi.
     */
    public static ?int $wordsPerLanguage = null;

    /** Tỉ lệ từ lưu trước giai đoạn học (rải từ ~400 tới ~130 ngày trước, có cả năm trước): 60/300. */
    private const PRE_SHARE = 0.2;

    private const PRE_FROM_DAYS_AGO = 400;

    private const PRE_TO_DAYS_AGO = 130;

    /** Tỉ lệ từ lưu sau buổi ôn cuối (tối qua và sáng nay), còn là từ mới: 18/300. */
    private const LATE_SHARE = 0.06;

    /**
     * Ngày (0-based) không ôn. Dựng streak: ngày 0–49 học (10, 30 dùng thẻ đóng băng) → dài nhất 48;
     * 50–54 nghỉ → về 0; 55–66 học; 67–69 nghỉ; 70–80 học; 81–85 nghỉ; 86–119 học (105 dùng thẻ) → hiện tại 33.
     * Không có khoảng nghỉ ≥ 7 ngày nên huy hiệu "Trở lại" chưa đạt.
     */
    private const SKIPPED_DAYS = [10, 30, 50, 51, 52, 53, 54, 67, 68, 69, 81, 82, 83, 84, 85, 105];

    /** Từ hay quên (lang|text) → thành "từ khó". */
    private const HARD = [
        'en|juxtapose', 'en|quintessential', 'en|jeopardize', 'en|meticulous', 'en|procrastinate',
        'de|herausforderung', 'fr|épanouissement', 'ru|здоровье', 'th|เศรษฐกิจ', 'zh-cn|马马虎虎', 'ja|選挙',
    ];

    private const KNOWN = [
        'en|gratitude', 'en|frugal', 'en|benevolent', 'ko|감사합니다', 'ru|спасибо', 'th|ขอบคุณ',
        'it|buonanotte', 'zh-cn|朋友', 'de|bahnhof', 'es|ciudad',
    ];

    private const TRASH = ['en|ominous', 'en|latent', 'en|candid', 'en|under the weather', 'it|tempo', 'zh-cn|困难'];

    /** Host trong demo_words.php → khóa site trong superadmin_words.php. */
    private const DEMO_HOSTS = [
        'theguardian.com' => 'guardian', 'nytimes.com' => 'nytimes', 'nationalgeographic.com' => 'natgeo', 'bbc.com' => 'bbc',
        'economist.com' => 'economist', 'techcrunch.com' => 'techcrunch', 'medium.com' => 'medium', 'wired.com' => 'wired',
        'aeon.co' => 'aeon', 'theverge.com' => 'verge', 'reddit.com' => 'reddit', 'wikipedia.org' => 'enwiki',
    ];

    /** @var array<string, array{0: string, 1: string}> */
    private array $sites = [];

    /** Giờ thật lúc chạy seeder (Carbon::now() bị lùi trong lúc giả lập). */
    private Carbon $realNow;

    public function __construct(
        private readonly SaveWord $saveWord,
        private readonly ReviewService $review,
        private readonly ProgressService $progress,
        private readonly AchievementService $achievements,
    ) {}

    public function run(): void
    {
        $user = User::where('role', User::ROLE_SUPERADMIN)->orderBy('id')->first();
        if ($user === null) {
            $this->command?->warn('Không có tài khoản superadmin. Chạy SuperAdminSeeder trước.');

            return;
        }

        mt_srand(20261114);
        $this->realNow = Carbon::now();
        $words = $this->loadWords();
        $tz = $user->timezone ?: config('learning.default_timezone');
        $today = Carbon::now($tz)->startOfDay();
        $start = $today->copy()->subDays(self::DAYS);

        $this->reset($user);

        // Chia thời điểm lưu: trước giai đoạn học / trong 120 ngày / sau buổi ôn cuối.
        $preCount = (int) round(count($words) * self::PRE_SHARE);
        $lateCount = max(3, (int) round(count($words) * self::LATE_SHARE));
        $pre = array_slice($words, 0, $preCount);
        $late = array_slice($words, -$lateCount);
        $during = array_slice($words, $preCount, count($words) - $preCount - $lateCount);

        $savePlan = []; // ngày (0-based, âm = trước giai đoạn học) → danh sách từ
        foreach ($pre as $i => $w) {
            $daysAgo = self::PRE_FROM_DAYS_AGO - (int) floor($i * (self::PRE_FROM_DAYS_AGO - self::PRE_TO_DAYS_AGO) / $preCount);
            $savePlan[self::DAYS - $daysAgo][] = $w;
        }
        foreach ($during as $i => $w) {
            $savePlan[(int) floor($i * (self::DAYS - 3) / count($during))][] = $w;
        }
        ksort($savePlan);

        try {
            // Trước giai đoạn học: chỉ lưu từ.
            foreach ($savePlan as $d => $list) {
                if ($d < 0) {
                    $this->saveAll($user, $list, $start->copy()->addDays($d));
                }
            }

            $studyDay = 0;
            for ($d = 0; $d < self::DAYS; $d++) {
                $day = $start->copy()->addDays($d);
                $this->saveAll($user, $savePlan[$d] ?? [], $day);

                if (in_array($d, self::SKIPPED_DAYS, true)) {
                    continue;
                }
                $studyDay++;
                $isLast = $d === self::DAYS - 1;

                // Buổi ôn buổi tối; hôm qua chỉ ôn một phần → hôm nay có từ quá hạn và từ đang ở bước học.
                $this->at($day, 20, 0);
                $this->dailySession($user, $isLast ? 0.4 : 1.0);

                if (! $isLast) {
                    $this->at($day, 20, 40);
                    $this->dailySession($user, 1.0, onlyLearning: true);
                }
                if ($studyDay % 9 === 0) {
                    $this->at($day, 21, 15);
                    $this->hardSession($user);
                }
            }

            // Tối qua sau buổi ôn và sáng nay: lưu thêm, còn là từ mới.
            $yesterday = $start->copy()->addDays(self::DAYS - 1);
            foreach ($late as $i => $w) {
                $i < 10 ? $this->at($yesterday, 21, 30 + $i * 2) : $this->at($today, 7, ($i - 10) * 5);
                $this->saveOne($user, $w);
            }

            $this->at($today, 8, 30);
            $this->progress->streak($user->fresh()); // tính lại streak tới hôm nay
        } finally {
            Carbon::setTestNow();
        }

        $this->finishTouches($user);
    }

    // ---------- dữ liệu ----------

    /**
     * Từ đã trộn ngôn ngữ (thứ tự cố định theo seed).
     *
     * @return list<array{lang: string, text: string, phonetic: ?string, pos: ?string, meaning: string, definition: ?string, contexts: list<array{0: string, 1: ?string}>}>
     */
    private function loadWords(): array
    {
        $data = require __DIR__.'/data/superadmin_words.php';
        $this->sites = $data['sites'];
        $words = [];

        foreach (require __DIR__.'/data/demo_words.php' as [$text, $phonetic, $pos, $meaning, $definition, $sentence, $host]) {
            $contexts = [[$sentence, self::DEMO_HOSTS[$host] ?? null]];
            foreach ($data['demo_extra_contexts'][$text] ?? [] as $c) {
                $contexts[] = $c;
            }
            $words[] = ['lang' => 'en', 'text' => $text, 'phonetic' => $phonetic, 'pos' => $pos ?? (str_contains($text, ' ') ? 'phrase' : null),
                'meaning' => $meaning, 'definition' => $definition, 'contexts' => $contexts];
        }
        foreach ($data['words'] as $lang => $list) {
            foreach ($list as [$text, $phonetic, $pos, $meaning, $definition, $contexts]) {
                $words[] = compact('lang', 'text', 'phonetic', 'pos', 'meaning', 'definition', 'contexts');
            }
        }

        if (self::$wordsPerLanguage !== null) {
            // Mỗi nhóm giữ 3 từ là đủ để có trạng thái tương ứng.
            $forced = array_merge(array_slice(self::HARD, 0, 3), array_slice(self::KNOWN, 0, 3), array_slice(self::TRASH, 0, 3));
            $kept = [];
            $words = array_values(array_filter($words, function (array $w) use ($forced, &$kept) {
                $key = $w['lang'].'|'.TextNormalizer::word($w['text']);
                $kept[$w['lang']] ??= 0;
                if (in_array($key, $forced, true) || $kept[$w['lang']] < self::$wordsPerLanguage) {
                    $kept[$w['lang']]++;

                    return true;
                }

                return false;
            }));
        }

        // Trộn cố định (Fisher–Yates với mt_rand đã seed).
        for ($i = count($words) - 1; $i > 0; $i--) {
            $j = mt_rand(0, $i);
            [$words[$i], $words[$j]] = [$words[$j], $words[$i]];
        }

        return $words;
    }

    private function reset(User $user): void
    {
        DB::transaction(function () use ($user) {
            UserWord::withTrashed()->where('user_id', $user->id)->forceDelete();
            Deck::where('user_id', $user->id)->delete();
            ReviewSession::where('user_id', $user->id)->delete();
            DB::table('review_logs')->where('user_id', $user->id)->delete();
            DB::table('daily_activity')->where('user_id', $user->id)->delete();
            DB::table('user_achievements')->where('user_id', $user->id)->delete();
            DB::table('notification_logs')->where('user_id', $user->id)->delete();
            DB::table('streak_point_ledger')->where('user_id', $user->id)->delete();
            DB::table('user_theme_unlocks')->where('user_id', $user->id)->delete();
            DB::table('user_progress')->insertOrIgnore(['user_id' => $user->id, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('user_progress')->where('user_id', $user->id)->update([
                'current_streak' => 0, 'longest_streak' => 0, 'last_active_date' => null,
                'freezes_available' => 0, 'total_xp' => 0, 'points_balance' => 0,
            ]);
        });
    }

    private function at(Carbon $localDay, int $hour, int $minute): void
    {
        Carbon::setTestNow($localDay->copy()->setTime($hour, $minute)->utc());
    }

    // ---------- lưu từ ----------

    /** @param list<array<string, mixed>> $words */
    private function saveAll(User $user, array $words, Carbon $day): void
    {
        foreach ($words as $i => $w) {
            $this->at($day, 9 + ($i * 3) % 11, (17 * $i) % 60);
            $this->saveOne($user, $w);
        }
    }

    /** Lưu một từ qua luồng thật; câu thứ 2, 3 lưu sau đó vài ngày (như gặp lại từ trên trang khác). */
    private function saveOne(User $user, array $w): void
    {
        $normalized = TextNormalizer::word($w['text']);
        $entry = DictionaryEntry::firstOrCreate(
            ['lang' => $w['lang'], 'normalized_text' => $normalized],
            [
                'text' => $w['text'], 'found' => true, 'phonetic' => $w['phonetic'], 'audio_url' => null,
                'parts_of_speech' => $w['pos'] ? [$w['pos']] : null,
                'definitions' => $w['definition'] ? [['part_of_speech' => $w['pos'], 'definition' => $w['definition'], 'example' => null]] : null,
                'provider' => 'seed', 'fetched_at' => now(),
            ],
        );

        $savedAt = now();
        foreach ($w['contexts'] as $i => [$sentence, $siteKey]) {
            if ($i > 0) {
                $at = $savedAt->copy()->addDays(3 * $i)->addHours($i);
                // Câu sau rơi vào tương lai (từ lưu gần đây) thì bỏ.
                if ($at->gt($this->realNow)) {
                    break;
                }
                Carbon::setTestNow($at);
            }
            [$url, $title] = $siteKey !== null ? $this->sites[$siteKey] : [null, null];
            $loc = TextNormalizer::locateUtf16($sentence, $w['text']);

            $result = $this->saveWord->handle($user, [
                'text' => $w['text'], 'source_lang' => $w['lang'], 'target_lang' => 'vi', 'sentence' => $sentence,
                'word_offset' => $loc['offset'] ?? null, 'word_length' => $loc['length'] ?? null,
                'page_title' => $title, 'page_url' => $url !== null ? $this->encodeUrl($url) : null,
                'translation' => $w['meaning'],
            ]);
            $word = $result['word'];

            if ($i === 0) {
                $changes = [];
                // Ngôn ngữ chưa có từ điển trực tuyến: gắn entry soạn sẵn để có phiên âm, nghĩa tiếng Anh.
                if ($word->dictionary_entry_id === null && $entry->found) {
                    $changes['dictionary_entry_id'] = $entry->id;
                }
                if ($w['pos'] === 'phrase' && $word->kind !== UserWord::KIND_PHRASE) {
                    $changes['kind'] = UserWord::KIND_PHRASE;
                }
                if ($changes) {
                    UserWord::whereKey($word->id)->update($changes);
                }
            }
            $this->achievements->check($user, AchievementService::EVENT_WORD_SAVED);
        }
        Carbon::setTestNow($savedAt);
    }

    /** Mã hóa phần trăm các ký tự không phải ASCII như trình duyệt gửi (location.href). */
    private function encodeUrl(string $url): string
    {
        return (string) preg_replace_callback('/[^\x21-\x7E]+/u', fn ($m) => rawurlencode($m[0]), $url);
    }

    // ---------- ôn tập ----------

    private function dailySession(User $user, float $share, bool $onlyLearning = false): void
    {
        $due = $this->progress->dueQuery($user)->where('due_at', '<=', now())->orderBy('due_at')->orderBy('id')->get();
        if ($onlyLearning) {
            $due = $due->filter(fn (UserWord $w) => in_array((int) $w->fsrs_state, [1, 3], true))->values();
        }
        $new = $onlyLearning ? collect() : UserWord::ownedBy($user)->where('status', UserWord::STATUS_LEARNING)->where('fsrs_state', 0)
            ->orderBy('created_at')->orderBy('id')->limit($this->progress->newAllowanceToday($user))->get();

        $cards = $due->concat($new)->values();
        if ($share < 1.0) {
            $cards = $cards->take(max(1, (int) ceil($cards->count() * $share)));
        }
        $this->runSession($user, ReviewSession::MODE_DAILY, $cards);
    }

    private function hardSession(User $user): void
    {
        $started = $this->review->start($user, ReviewSession::MODE_HARD, null);
        $words = UserWord::whereIn('id', collect($started['cards'])->map(fn ($c) => $c['word']->resource->id))->orderBy('id')->get();
        $this->answerAll($user, $started['session'], $words);
    }

    /** @param Collection<int, UserWord> $cards */
    private function runSession(User $user, string $mode, Collection $cards): void
    {
        if ($cards->isEmpty()) {
            return;
        }
        $session = ReviewSession::create(['user_id' => $user->id, 'mode' => $mode, 'started_at' => now()]);
        $this->answerAll($user, $session, $cards);
    }

    /** @param Collection<int, UserWord> $cards */
    private function answerAll(User $user, ReviewSession $session, Collection $cards): void
    {
        if ($cards->isEmpty()) {
            $this->review->finish($user, $session->fresh());

            return;
        }
        foreach ($cards as $i => $word) {
            $word = $word->fresh();
            Carbon::setTestNow(now()->addSeconds(mt_rand(12, 40)));
            $type = $this->exerciseType($word, $i);
            $rating = $this->rating($word);
            $correct = $type === 'flashcard' ? null : $rating > 1;
            $answer = in_array($type, ['cloze', 'dictation'], true) ? ($correct ? $word->text : Str::limit($word->text, max(1, mb_strlen($word->text) - 2), '')) : null;

            $this->review->answer($user, $session, $word, [
                'client_uuid' => (string) Str::uuid(),
                'session_id' => $session->id,
                'user_word_id' => $word->id,
                'exercise_type' => $type,
                'rating' => $rating,
                'is_correct' => $correct,
                'answer' => $answer,
                // Như Front-end: flashcard và cloze gửi kèm câu đã dùng (luân phiên các câu của từ).
                'word_context_id' => in_array($type, ['flashcard', 'cloze'], true)
                    ? $word->contexts()->orderBy('id')->pluck('id')->get($i % max(1, $word->contexts()->count()))
                    : null,
            ]);
        }
        $this->review->finish($user, $session->fresh());
    }

    /**
     * Dạng bài theo luật chọn của server (contract mục 5.1) với mọi dạng đều bật: từ mới → flashcard;
     * stability < 7 → mcq/listening; còn lại cloze/dictation. Thỉnh thoảng flashcard để có đủ 4 mức tự chấm.
     */
    private function exerciseType(UserWord $word, int $i): string
    {
        if ((int) $word->fsrs_state === 0 || $i % 5 === 4) {
            return 'flashcard';
        }
        if ((float) $word->stability < (float) config('learning.exercise_stability_threshold')) {
            return $i % 3 === 2 ? 'listening' : 'mcq';
        }

        return $i % 3 === 2 ? 'dictation' : 'cloze';
    }

    /** Đánh giá giả lập: từ khó hay quên, từ khác phần lớn nhớ được. */
    private function rating(UserWord $word): int
    {
        if ((int) $word->fsrs_state === 0) {
            return mt_rand(1, 100) <= 15 ? 4 : 3;
        }
        $roll = mt_rand(1, 100);
        if (in_array($word->source_lang.'|'.$word->normalized_text, self::HARD, true)) {
            return $roll <= 55 ? 1 : ($roll <= 85 ? 2 : 3);
        }

        return $roll <= 7 ? 1 : ($roll <= 18 ? 2 : ($roll <= 85 ? 3 : 4));
    }

    // ---------- deck, đã biết, thùng rác ----------

    private function finishTouches(User $user): void
    {
        $all = UserWord::ownedBy($user)->get();
        $byKey = $all->keyBy(fn (UserWord $w) => $w->source_lang.'|'.$w->normalized_text);
        $ids = fn (array $keys) => collect($keys)->map(fn ($k) => $byKey[$k]->id ?? null)->filter()->values()->all();
        $langIds = fn (string $lang, int $limit) => $all->where('source_lang', $lang)->sortBy('id')->take($limit)->pluck('id')->all();

        $now = now();
        $decks = [
            ['日本語 N3', '#C2410C', $langIds('ja', 16)],
            ['한국어 기초', '#2F5BD3', $langIds('ko', 14)],
            ['IELTS Academic', '#0F6E66', $ids(['en|ubiquitous', 'en|mitigate', 'en|scrutiny', 'en|nuance', 'en|pragmatic', 'en|inevitable',
                'en|ambiguous', 'en|consensus', 'en|deteriorate', 'en|feasible', 'en|comprehensive', 'en|prevalent', 'en|rigorous',
                'en|threshold', 'en|catalyst', 'en|allocate', 'en|anticipate', 'en|juxtapose', 'en|meticulous'])],
            ['Du lịch châu Âu', '#7C3AED', $ids(['fr|boulangerie', 'fr|flâner', 'fr|dépaysement', 'de|bahnhof', 'de|fernweh', 'es|viaje',
                'es|sobremesa', 'es|ciudad', 'it|passeggiata', 'it|viaggio', 'it|città', 'it|dolce far niente', 'fr|patrimoine'])],
            ['Từ khó cần ôn', '#DB2777', $ids(self::HARD)],
            ['Để dành', '#B45309', []],
        ];
        foreach ($decks as $i => [$name, $color, $wordIds]) {
            $deck = Deck::create(['user_id' => $user->id, 'name' => $name, 'color' => $color]);
            DB::table('deck_words')->insertOrIgnore(array_map(
                fn ($id) => ['deck_id' => $deck->id, 'user_word_id' => $id, 'added_at' => $now->copy()->subDays(20 - $i)],
                $wordIds,
            ));
        }

        UserWord::whereIn('id', $ids(self::KNOWN))->update(['status' => UserWord::STATUS_KNOWN]);

        // Thùng rác (xóa vài ngày trước, chưa tới hạn tự xóa hẳn)
        foreach ($ids(self::TRASH) as $i => $id) {
            DB::table('user_words')->where('id', $id)->update(['deleted_at' => $now->copy()->subDays(1 + $i)]);
        }
    }
}
