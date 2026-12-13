<?php

namespace App\Models;

use App\Support\RequestSchema as Schema;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class ResourceRequest extends Model
{
    protected $table = 'resource_requests';

    protected $primaryKey = 'request_id';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'request_id',
        'request_source',
        'source_reference',
        'evacuation_center_id',
        'requested_by',
        'handled_by',
        'resource_type_id',
        'resource_type',
        'category',
        'item_name',
        'quantity',
        'unit',
        'description',
        'destination',
        'status_id',
        'validation_status',
        'released_for_tracking_at',
        'tracking_reference',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'resource_type_id' => 'integer',
            'status_id' => 'integer',
            'released_for_tracking_at' => 'datetime',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    public function status(): BelongsTo
    {
        return $this->belongsTo(ResourceRequestStatus::class, 'status_id', 'status_id');
    }

    public function resourceType(): BelongsTo
    {
        return $this->belongsTo(ResourceRequestType::class, 'resource_type_id', 'type_id');
    }

    public function evacuationCenter(): BelongsTo
    {
        return $this->belongsTo(EvacuationCenter::class, 'evacuation_center_id', 'evacuation_center_id');
    }

    public function handledBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by', 'user_id');
    }

    public function validatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by', 'user_id');
    }

    public function validationHistory(): HasMany
    {
        return $this->hasMany(RequestValidation::class, 'request_id', 'request_id');
    }

    public function getResourceTypeAttribute(): ?string
    {
        if (array_key_exists('resource_type', $this->attributes) && $this->attributes['resource_type'] !== null) {
            return $this->attributes['resource_type'];
        }

        $type = $this->resolveResourceTypeRelation();
        if ($type && $type->type_key === 'other' && ! empty($this->attributes['item_name'])) {
            return $this->attributes['item_name'];
        }

        return $type?->type_label ?? ($this->attributes['item_name'] ?? null);
    }

    public function getCategoryAttribute(): ?string
    {
        if (array_key_exists('category', $this->attributes) && $this->attributes['category'] !== null) {
            return $this->attributes['category'];
        }

        return $this->resolveResourceTypeRelation()?->category;
    }

    private function resolveResourceTypeRelation(): ?ResourceRequestType
    {
        if ($this->relationLoaded('resourceType')) {
            $loaded = $this->getRelation('resourceType');
            return $loaded instanceof ResourceRequestType ? $loaded : null;
        }

        if (empty($this->attributes['resource_type_id'])) {
            return null;
        }

        $related = $this->resourceType()->getResults();
        $this->setRelation('resourceType', $related);

        return $related instanceof ResourceRequestType ? $related : null;
    }

    public function getValidatedByUserIdAttribute(): ?string
    {
        if (array_key_exists('validated_by_user_id', $this->attributes)) {
            return $this->attributes['validated_by_user_id'];
        }

        return $this->attributes['handled_by'] ?? null;
    }

    public function getValidatedAtAttribute(): mixed
    {
        if (array_key_exists('validated_at', $this->attributes)) {
            return $this->attributes['validated_at'];
        }

        if (! Schema::hasTable('request_validations')) {
            return null;
        }

        return $this->validationHistory()->orderByDesc('validation_id')->value('validated_at');
    }

    public function getValidationNotesAttribute(): ?string
    {
        if (array_key_exists('validation_notes', $this->attributes)) {
            return $this->attributes['validation_notes'];
        }

        if (! Schema::hasTable('request_validations')) {
            return null;
        }

        return $this->validationHistory()->orderByDesc('validation_id')->value('validation_notes');
    }

    /**
     * Subquery returning latest validation metadata per request_id from request_validations.
     */
    public static function latestValidationSubquery(): ?Builder
    {
        if (! Schema::hasTable('request_validations')) {
            return null;
        }

        $latestIds = DB::table('request_validations')
            ->selectRaw('request_id, MAX(validation_id) as latest_validation_id')
            ->groupBy('request_id');

        return DB::table('request_validations as rv')
            ->joinSub($latestIds, 'rv_max', 'rv_max.latest_validation_id', '=', 'rv.validation_id')
            ->select([
                'rv.request_id',
                'rv.validator_user_id as validated_by_user_id',
                'rv.validated_at',
                'rv.validation_notes',
            ]);
    }

    /**
     * Resolve a normalized resource_type_id from an explicit id, label, or category.
     */
    public static function resolveTypeId(?int $typeId, ?string $label = null, ?string $category = null): ?int
    {
        if (! Schema::hasTable('resource_request_types')) {
            return $typeId;
        }

        if ($typeId && DB::table('resource_request_types')->where('type_id', $typeId)->exists()) {
            return $typeId;
        }

        $cleanLabel = strtolower(trim((string) $label));
        if ($cleanLabel !== '') {
            $matched = DB::table('resource_request_types')
                ->whereRaw('LOWER(TRIM(type_label)) = ?', [$cleanLabel])
                ->orWhereRaw('LOWER(TRIM(type_key)) = ?', [$cleanLabel])
                ->value('type_id');
            if ($matched) {
                return (int) $matched;
            }
        }

        $other = DB::table('resource_request_types')->where('type_key', 'other')->value('type_id');
        if ($other) {
            return (int) $other;
        }

        $cleanCategory = strtolower(trim((string) $category));
        if ($cleanCategory !== '') {
            $byCat = DB::table('resource_request_types')
                ->whereRaw('LOWER(TRIM(category)) = ?', [$cleanCategory])
                ->orderBy('type_id')
                ->value('type_id');
            if ($byCat) {
                return (int) $byCat;
            }
        }

        $fallback = DB::table('resource_request_types')->orderBy('type_id')->value('type_id');

        return $fallback ? (int) $fallback : null;
    }
}
