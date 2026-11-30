<?php

namespace App\Console\Commands;

use App\Services\PointsService;
use Illuminate\Console\Command;

/**
 * Tính lại điểm học từ lịch sử daily_activity (contract mục 6.5). Migration đã chạy một lần;
 * lệnh này để chạy lại khi cần, không cộng trùng (UNIQUE (user_id, reason, ref)).
 */
class BackfillPoints extends Command
{
    protected $signature = 'points:backfill {--user= : Chỉ tính cho một user_id}';

    protected $description = 'Tính lại điểm học từ lịch sử ôn tập (chạy lại không cộng trùng)';

    public function handle(PointsService $points): int
    {
        $result = $points->backfill($this->option('user') ? (int) $this->option('user') : null);
        $this->info("Đã xét {$result['users']} người dùng, ghi mới {$result['rows']} dòng sổ điểm.");

        return self::SUCCESS;
    }
}
