<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Household extends Model
{

    protected $primaryKey = 'household_id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = ['household_name', 'email', 'created_by', 'contact_number', 'emergency_contact', 'address_id'];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
            'deleted_at' => 'datetime',
        ];
    }

    public function getHouseholdCodeAttribute(): string
    {
        return (string) ($this->attributes['household_id'] ?? '');
    }

    public function getHouseholdNumberAttribute(): string
    {
        return (string) ($this->attributes['household_id'] ?? '');
    }

    public function getMemberCountAttribute(): int
    {
        if (array_key_exists('members_count', $this->attributes)) {
            return (int) $this->attributes['members_count'];
        }
        if ($this->relationLoaded('members')) {
            return $this->getRelation('members')->count();
        }
        return $this->exists ? $this->members()->whereNull('deleted_at')->count() : 0;
    }

    public function address(): BelongsTo
    {
        return $this->belongsTo(Address::class, 'address_id', 'address_id');
    }

    public function members(): HasMany
    {
        return $this->hasMany(HouseholdMember::class, 'household_id', 'household_id');
    }

    public function statusLogs(): HasMany
    {
        return $this->hasMany(HouseholdStatusLog::class, 'household_id', 'household_id')->latest('submitted_at');
    }

    public function disasterSnapshots(): HasMany
    {
        return $this->hasMany(HouseholdDisaster::class, 'household_id', 'household_id');
    }

    public function devices(): HasMany
    {
        return $this->hasMany(DeviceToken::class, 'household_id', 'household_id');
    }

    public function geotags(): HasMany
    {
        return $this->hasMany(GeotaggedLocation::class, 'household_id', 'household_id');
    }

    public function scopeSearch(Builder $query, ?string $term): Builder
    {
        $term = trim((string) $term);

        return $term === '' ? $query : $query->where(fn (Builder $q) => $q->where('household_name', 'like', "%{$term}%")->orWhere('household_id', 'like', "%{$term}%")->orWhere('contact_number', 'like', "%{$term}%"));
    }
}


