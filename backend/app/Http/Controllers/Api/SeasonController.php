<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SeasonalEvent;
use App\Services\ThemeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;

/** Lịch dịp lễ và lời chào dịp (contract mục 6.5). */
class SeasonController extends Controller
{
    public function __construct(private readonly ThemeService $themes) {}

    /**
     * Công khai. Các dịp đang bật có ngày nằm trong năm nay hoặc năm sau (năm theo UTC), để client
     * tự tính theme dịp theo ngày trên máy khi chưa đăng nhập hoặc offline.
     */
    public function index(): JsonResponse
    {
        $year = Carbon::now('UTC')->year;
        $from = "{$year}-01-01";
        $to = ($year + 1).'-12-31';

        $events = SeasonalEvent::enabled()
            ->where('ends_on', '>=', $from)
            ->where('starts_on', '<=', $to)
            ->orderBy('starts_on')->orderBy('id')
            ->get()
            ->map(fn (SeasonalEvent $e) => $e->toPublic())
            ->values();

        return response()->json(['events' => $events]);
    }

    /** Đánh dấu đã xem lời chào của một dịp. Gọi lại vẫn 204. */
    public function greetingSeen(Request $request, string $key): Response
    {
        abort_unless(SeasonalEvent::where('key', $key)->exists(), 404);

        $this->themes->markGreetingSeen($request->user(), $key);

        return response()->noContent();
    }
}
