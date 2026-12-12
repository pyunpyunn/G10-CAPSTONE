<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Address extends Model
{
    use SoftDeletes;

    protected $primaryKey = 'address_id';

    public $incrementing = false;

    protected $fillable = [
        'street', 'barangay_id', 'sitio_id', 'house_number', 'purok_id', 'zipcode_id',
        'is_apartment', 'building_name', 'floor_number', 'unit_number', 'room_number', 'landmark',
    ];

    public function households(): HasMany
    {
        return $this->hasMany(Household::class, 'address_id', 'address_id');
    }

    public function barangay(): BelongsTo
    {
        return $this->belongsTo(Barangay::class, 'barangay_id', 'barangay_id');
    }

    public function sitio(): BelongsTo
    {
        return $this->belongsTo(Sitio::class, 'sitio_id', 'sitio_id');
    }

    public function purok(): BelongsTo
    {
        return $this->belongsTo(Purok::class, 'purok_id', 'purok_id');
    }

    public function getPurokSitioAttribute(): ?string
    {
        return $this->sitio?->sitio_name ?? $this->purok?->purok_name;
    }

    public function getBarangayNameAttribute(): ?string
    {
        return $this->barangay?->barangay_name;
    }

    public function getFullAddressAttribute(): ?string
    {
        $parts = array_filter([
            $this->attributes['house_number'] ?? null,
            $this->attributes['street'] ?? null,
            $this->purok_sitio,
            $this->barangay_name,
        ]);

        return $parts !== [] ? implode(', ', $parts) : null;
    }
}


