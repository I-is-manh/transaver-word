<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Sinh lịch dịp lễ (bảng seasonal_events) cho các năm trong config('themes.season_years')
 * từ bản sao seasons.events (database/seeders/data/seasons.php). Contract mục 6.5.
 *
 * Chạy lại an toàn: upsert theo key ("teachers-day-2026"), không đụng cột enabled
 * (dịp admin đã tắt vẫn tắt). Được gọi trong migration tạo bảng, nên DB mới đã có lịch.
 */
class SeasonalEventSeeder extends Seeder
{
    public function run(): void
    {
        $rows = self::rows();
        $now = now();

        foreach ($rows as $row) {
            DB::table('seasonal_events')->upsert(
                [$row + ['enabled' => true, 'created_at' => $now, 'updated_at' => $now]],
                ['key'],
                ['theme', 'name', 'starts_on', 'ends_on', 'greeting', 'updated_at'],
            );
        }
    }

    /**
     * Các lần diễn ra của mọi dịp trong khoảng năm cấu hình.
     *
     * @return list<array{key: string, theme: string, name: string, starts_on: string, ends_on: string, greeting: string}>
     */
    public static function rows(): array
    {
        [$from, $to] = config('themes.season_years');
        $events = require __DIR__.'/data/seasons.php';
        $rows = [];

        foreach ($events as $e) {
            for ($year = $from; $year <= $to; $year++) {
                if ($e['rule'] === 'fixed') {
                    $start = Carbon::parse("{$year}-{$e['start']}");
                    $end = Carbon::parse("{$year}-{$e['end']}");
                    // Dịp cố định vắt qua năm mới (end < start) kết thúc vào năm sau.
                    if ($end->lt($start)) {
                        $end->addYear();
                    }
                } else {
                    $anchor = $e['anchor_dates'][(string) $year] ?? null;
                    if ($anchor === null) {
                        throw new \RuntimeException("Dịp {$e['theme']} thiếu anchor_dates cho năm {$year}.");
                    }
                    $start = Carbon::parse($anchor)->subDays($e['days_before']);
                    $end = Carbon::parse($anchor)->addDays($e['days_after']);
                }

                $rows[] = [
                    'key' => "{$e['theme']}-{$year}",
                    'theme' => $e['theme'],
                    'name' => $e['name'],
                    'starts_on' => $start->toDateString(),
                    'ends_on' => $end->toDateString(),
                    'greeting' => $e['greeting'],
                ];
            }
        }

        return $rows;
    }
}
