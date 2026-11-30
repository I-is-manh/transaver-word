<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserProgress;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Điểm học để đổi theme (contract mục 6.5). Sổ streak_point_ledger chỉ thêm, UNIQUE (user_id, reason, ref)
 * chống cộng trùng; số dư user_progress.points_balance cập nhật cùng transaction với dòng sổ.
 */
class PointsService
{
    public const REASON_DAILY = 'daily';

    public const REASON_UNLOCK = 'unlock_theme';

    public const REASON_ADMIN = 'admin_adjust';

    public static function milestoneReason(int $days): string
    {
        return "milestone_{$days}";
    }

    /**
     * Ghi một dòng sổ và cập nhật số dư. Dòng (user, reason, ref) đã có thì bỏ qua.
     *
     * @return bool true nếu đã ghi (lần đầu)
     */
    public function record(int $userId, string $reason, string $ref, int $delta, ?Carbon $at = null): bool
    {
        return DB::transaction(function () use ($userId, $reason, $ref, $delta, $at) {
            $inserted = DB::selectOne(
                'INSERT INTO streak_point_ledger (user_id, delta, reason, ref, created_at)
                 VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT (user_id, reason, ref) DO NOTHING
                 RETURNING id',
                [$userId, $delta, $reason, $ref, $at ?? now()],
            );
            if ($inserted === null) {
                return false;
            }

            DB::table('user_progress')->where('user_id', $userId)->increment('points_balance', $delta);

            return true;
        });
    }

    /**
     * Điểm cho một ngày vừa được tính vào streak: +1, cộng thêm thưởng mốc nếu current chạm 7/30/100.
     * Gọi ngay sau khi streak đã tăng (ProgressService::recordStudyDay), trong cùng transaction.
     *
     * @return int số dòng sổ đã ghi mới
     */
    public function awardStudyDay(int $userId, string $date, int $currentStreak, ?Carbon $at = null): int
    {
        $written = (int) $this->record($userId, self::REASON_DAILY, $date, (int) config('learning.points.daily'), $at);

        $bonus = config('learning.points.milestones')[$currentStreak] ?? null;
        if ($bonus !== null) {
            $written += (int) $this->record($userId, self::milestoneReason($currentStreak), $date, (int) $bonus, $at);
        }

        return $written;
    }

    public function balance(User $user): int
    {
        return (int) DB::table('user_progress')->where('user_id', $user->id)->value('points_balance');
    }

    // ---------- tính lại từ lịch sử ----------

    /**
     * Cộng điểm cho mọi ngày học trong daily_activity (ngày có lượt ôn, không phải ngày dùng thẻ đóng băng)
     * và các mốc streak đã chạm, dựng lại streak theo đúng luật của ProgressService. Chạy lại không cộng trùng.
     * Sau đó đặt số dư = tổng sổ.
     *
     * @return array{users: int, rows: int}
     */
    public function backfill(?int $onlyUserId = null): array
    {
        $users = DB::table('daily_activity')->select('user_id')->distinct()
            ->when($onlyUserId, fn ($q) => $q->where('user_id', $onlyUserId))
            ->orderBy('user_id')->pluck('user_id');

        $rows = 0;
        foreach ($users as $userId) {
            DB::transaction(function () use ($userId, &$rows) {
                // Người dùng cũ có thể thiếu dòng user_progress.
                DB::table('user_progress')->insertOrIgnore(['user_id' => $userId, 'created_at' => now(), 'updated_at' => now()]);

                $days = DB::table('daily_activity')
                    ->where('user_id', $userId)
                    ->where(fn ($q) => $q->where('reviews_count', '>', 0)->orWhere('freeze_used', true))
                    ->orderBy('activity_date')
                    ->get(['activity_date', 'reviews_count', 'freeze_used', 'created_at']);

                $streak = 0;
                $prev = null;
                foreach ($days as $day) {
                    $date = Carbon::parse($day->activity_date);
                    // Có ngày trống không học, không dùng thẻ → streak đã về 0.
                    if ($prev !== null && ! $prev->copy()->addDay()->isSameDay($date)) {
                        $streak = 0;
                    }
                    $prev = $date;

                    // Ngày dùng thẻ đóng băng: giữ streak, không cộng, không có điểm.
                    if ($day->freeze_used) {
                        continue;
                    }

                    $streak++;
                    $at = $day->created_at ? Carbon::parse($day->created_at) : $date->copy();
                    $rows += $this->awardStudyDay($userId, $date->toDateString(), $streak, $at);
                }

                $this->resyncBalance($userId);
            });
        }

        return ['users' => $users->count(), 'rows' => $rows];
    }

    /** Đặt lại points_balance = tổng delta trong sổ. */
    public function resyncBalance(int $userId): void
    {
        DB::table('user_progress')->where('user_id', $userId)->update([
            'points_balance' => (int) DB::table('streak_point_ledger')->where('user_id', $userId)->sum('delta'),
        ]);
    }

    /** Khóa dòng user_progress (tạo nếu thiếu) để đọc/trừ số dư an toàn. */
    public function lockProgress(User $user): UserProgress
    {
        DB::table('user_progress')->insertOrIgnore(['user_id' => $user->id, 'created_at' => now(), 'updated_at' => now()]);

        return UserProgress::where('user_id', $user->id)->lockForUpdate()->firstOrFail();
    }
}
