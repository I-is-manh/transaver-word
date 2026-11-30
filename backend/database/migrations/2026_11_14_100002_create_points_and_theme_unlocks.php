<?php

use App\Services\PointsService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Số dư điểm học (contract mục 5.6, 6.5): luôn bằng tổng delta trong streak_point_ledger.
        Schema::table('user_progress', function (Blueprint $table) {
            $table->integer('points_balance')->default(0)->after('total_xp');
        });

        // Sổ điểm, chỉ thêm. ref NOT NULL để UNIQUE chặn được cộng trùng (NULL không bị UNIQUE so sánh).
        Schema::create('streak_point_ledger', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->integer('delta');
            $table->string('reason', 30)->comment('daily | milestone_7 | milestone_30 | milestone_100 | unlock_theme | admin_adjust');
            $table->string('ref', 64)->comment('Ngày YYYY-MM-DD, hoặc theme:<id>');
            $table->timestamp('created_at')->useCurrent();
            $table->unique(['user_id', 'reason', 'ref']);
            $table->index(['user_id', 'created_at']);
        });

        Schema::create('user_theme_unlocks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('theme_id', 30);
            $table->string('method', 10)->comment('points | gift');
            $table->integer('points_spent')->nullable();
            $table->timestamp('unlocked_at')->useCurrent();
            $table->unique(['user_id', 'theme_id']);
        });
        DB::statement("ALTER TABLE user_theme_unlocks ADD CONSTRAINT user_theme_unlocks_method_check CHECK (method IN ('points', 'gift'))");

        // Tính lại một lần từ lịch sử daily_activity cho mọi user cũ. Chạy lại (php artisan points:backfill) không cộng trùng.
        app(PointsService::class)->backfill();
    }

    public function down(): void
    {
        Schema::dropIfExists('user_theme_unlocks');
        Schema::dropIfExists('streak_point_ledger');
        Schema::table('user_progress', function (Blueprint $table) {
            $table->dropColumn('points_balance');
        });
    }
};
