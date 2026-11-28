<?php

use Database\Seeders\SeasonalEventSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Lịch dịp lễ (contract mục 6.5). Mỗi dòng là một lần diễn ra, ví dụ teachers-day-2026.
        Schema::create('seasonal_events', function (Blueprint $table) {
            $table->id();
            $table->string('key', 50)->unique();
            $table->string('theme', 30)->comment('Theme có tier = seasonal trong config/themes.php');
            $table->string('name', 100);
            $table->date('starts_on')->comment('Gồm ngày này');
            $table->date('ends_on')->comment('Gồm ngày này');
            $table->string('greeting', 255);
            $table->boolean('enabled')->default(true);
            $table->timestamps();
            $table->index(['starts_on', 'ends_on']);
        });

        // Dữ liệu lịch là một phần của schema: DB mới (kể cả DB test) có ngay lịch 2026–2030.
        (new SeasonalEventSeeder)->run();
    }

    public function down(): void
    {
        Schema::dropIfExists('seasonal_events');
    }
};
