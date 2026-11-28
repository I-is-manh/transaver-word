<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PointsService;
use App\Services\ThemeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Danh sách theme và mở khóa bằng điểm học (contract mục 6.5). */
class ThemeController extends Controller
{
    public function __construct(
        private readonly ThemeService $themes,
        private readonly PointsService $points,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->respond($request);
    }

    public function unlock(Request $request, string $id): JsonResponse
    {
        abort_if(ThemeService::find($id) === null, 404);

        $this->themes->unlock($request->user(), $id);

        return $this->respond($request);
    }

    private function respond(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'themes' => $this->themes->items($user),
            'points_balance' => $this->points->balance($user),
        ]);
    }
}
