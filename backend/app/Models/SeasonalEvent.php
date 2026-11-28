<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** Một lần diễn ra của một dịp lễ (contract mục 6.5). */
class SeasonalEvent extends Model
{
    protected $fillable = ['key', 'theme', 'name', 'starts_on', 'ends_on', 'greeting', 'enabled'];

    protected function casts(): array
    {
        return ['starts_on' => 'date', 'ends_on' => 'date', 'enabled' => 'boolean'];
    }

    public function scopeEnabled(Builder $query): Builder
    {
        return $query->where('enabled', true);
    }

    /** Dịp đang bật có khoảng [starts_on, ends_on] chứa ngày $date (YYYY-MM-DD). */
    public function scopeOn(Builder $query, string $date): Builder
    {
        return $query->where('starts_on', '<=', $date)->where('ends_on', '>=', $date);
    }

    /** @return array{key: string, theme: string, name: string, starts_on: string, ends_on: string, greeting: string} */
    public function toPublic(): array
    {
        return [
            'key' => $this->key,
            'theme' => $this->theme,
            'name' => $this->name,
            'starts_on' => $this->starts_on->toDateString(),
            'ends_on' => $this->ends_on->toDateString(),
            'greeting' => $this->greeting,
        ];
    }
}
