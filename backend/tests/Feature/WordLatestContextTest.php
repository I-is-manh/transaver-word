<?php

namespace Tests\Feature;

use App\Actions\CreateUser;
use App\Models\User;
use App\Models\UserWord;
use App\Models\WordContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** BE-18: Word.latest_context (contract mục 3.1, v0.24). */
class WordLatestContextTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-11-26 03:00:00');
        Http::fake(['*' => Http::response([], 404)]); // từ điển ngoài: không tìm thấy
        $this->user = app(CreateUser::class)->handle(['email' => 'manh@example.com', 'password' => 'password123']);
        $this->actingAs($this->user, 'sanctum');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function word(string $text, array $attrs = []): UserWord
    {
        $w = (new UserWord)->forceFill(array_merge([
            'user_id' => $this->user->id, 'source_lang' => 'en', 'target_lang' => 'vi',
            'text' => $text, 'normalized_text' => $text, 'meaning' => 'nghĩa',
        ], $attrs));
        $w->save();

        return $w;
    }

    private function context(UserWord $w, string $sentence, string $at, array $attrs = []): WordContext
    {
        return WordContext::forceCreate(array_merge([
            'user_word_id' => $w->id, 'user_id' => $this->user->id,
            'sentence' => $sentence, 'sentence_hash' => hash('sha256', $sentence),
            'page_title' => 'BBC', 'page_url' => 'https://www.bbc.com/news/x',
            'created_at' => Carbon::parse($at),
        ], $attrs));
    }

    public function test_latest_context_is_newest_and_null_without_contexts(): void
    {
        $w = $this->word('ephemeral');
        $new = $this->context($w, 'Fame is ephemeral.', '2026-11-20 10:00');
        $this->context($w, 'Joy is ephemeral.', '2026-11-10 10:00'); // id lớn hơn nhưng cũ hơn
        $bare = $this->word('lonely');

        $this->getJson("/api/words/{$w->id}")->assertOk()
            ->assertJsonPath('word.latest_context.id', $new->id)
            ->assertJsonPath('word.latest_context.sentence', 'Fame is ephemeral.')
            ->assertJsonPath('word.latest_context.page_url', 'https://www.bbc.com/news/x')
            ->assertJsonStructure(['word' => ['latest_context' => [
                'id', 'sentence', 'word_offset', 'word_length', 'page_title', 'page_url', 'meaning', 'meaning_source', 'created_at',
            ]]]);

        $this->getJson("/api/words/{$bare->id}")->assertOk()->assertJsonPath('word.latest_context', null);

        $list = collect($this->getJson('/api/words')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame($new->id, $list[$w->id]['latest_context']['id']);
        $this->assertNull($list[$bare->id]['latest_context']);
    }

    public function test_tie_on_created_at_picks_highest_id(): void
    {
        $w = $this->word('ephemeral');
        $this->context($w, 'A ephemeral.', '2026-11-20 10:00');
        $b = $this->context($w, 'B ephemeral.', '2026-11-20 10:00');

        $this->getJson("/api/words/{$w->id}")->assertJsonPath('word.latest_context.id', $b->id);
    }

    public function test_post_patch_trash_restore_and_review_card_include_latest_context(): void
    {
        $saved = $this->postJson('/api/words', [
            'text' => 'serendipity', 'source_lang' => 'en', 'target_lang' => 'vi',
            'sentence' => 'Pure serendipity.', 'page_url' => 'https://www.theguardian.com/a',
        ])->assertCreated();
        $id = $saved->json('word.id');
        $saved->assertJsonPath('word.latest_context.id', $saved->json('context.id'));

        $this->patchJson("/api/words/{$id}", ['note' => 'hay'])->assertOk()
            ->assertJsonPath('word.latest_context.sentence', 'Pure serendipity.');

        $ctxId = $saved->json('context.id');
        $this->patchJson("/api/words/{$id}/contexts/{$ctxId}", ['meaning' => 'may mắn', 'meaning_source' => 'user'])->assertOk()
            ->assertJsonPath('word.latest_context.meaning', 'may mắn');

        $this->deleteJson("/api/words/{$id}")->assertNoContent();
        $trash = collect($this->getJson('/api/words/trash')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame($ctxId, $trash[$id]['latest_context']['id']);
        $this->postJson("/api/words/{$id}/restore")->assertOk()->assertJsonPath('word.latest_context.id', $ctxId);

        $card = $this->postJson('/api/review/sessions', ['mode' => 'daily'])->assertCreated()->json('cards.0');
        $this->assertSame($id, $card['word']['id']);
        $this->assertSame($ctxId, $card['word']['latest_context']['id']);
    }

    public function test_list_query_count_does_not_grow_with_words(): void
    {
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/words?per_page=20')->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };

        foreach (range(1, 2) as $i) {
            $this->context($this->word("w{$i}"), "Sentence w{$i}.", '2026-11-20 10:00');
        }
        $few = $count();

        foreach (range(3, 15) as $i) {
            $w = $this->word("w{$i}");
            $this->context($w, "Old w{$i}.", '2026-11-19 10:00');
            $this->context($w, "New w{$i}.", '2026-11-20 10:00');
        }
        $many = $count();

        $this->assertSame($few, $many);
    }
}
