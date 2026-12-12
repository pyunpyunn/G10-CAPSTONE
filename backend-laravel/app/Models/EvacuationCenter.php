<?php

namespace App\Models;

use App\Support\RequestSchema as Schema;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class EvacuationCenter extends Model
{
    protected $table = 'evacuation_centers';
    protected $primaryKey = 'evacuation_center_id';
    public $incrementing = false;
    protected $fillable = ['name', 'latitude', 'longitude', 'capacity', 'status', 'osm_address'];

    protected function casts(): array
    {
        return [
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
            'capacity' => 'integer',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
            'deleted_at' => 'datetime',
        ];
    }

    public function units(): HasMany
    {
        return $this->hasMany(AccommodationUnit::class, 'center_id', 'evacuation_center_id');
    }

    public function records(): HasMany
    {
        return $this->hasMany(EvacuationRecord::class, 'center_id', 'evacuation_center_id');
    }

    public function events(): BelongsToMany
    {
        return $this->belongsToMany(
            DisasterEvent::class,
            'event_center_history',
            'evacuation_center_id',
            'event_id'
        )->withTimestamps();
    }

    public function getCurrentEventIdAttribute(): ?string
    {
        if (array_key_exists('current_event_id', $this->attributes)) {
            return $this->attributes['current_event_id'];
        }
        if (! Schema::hasTable('event_center_history') || ! Schema::hasTable('disaster_events')) {
            return null;
        }

        return DB::table('event_center_history as ech')
            ->join('disaster_events as de', 'de.event_id', '=', 'ech.event_id')
            ->where('ech.evacuation_center_id', $this->evacuation_center_id)
            ->whereNull('de.ended_at')
            ->when(Schema::hasColumn('disaster_events', 'deleted_at'), fn ($q) => $q->whereNull('de.deleted_at'))
            ->orderByDesc('de.started_at')
            ->value('ech.event_id');
    }

    public function getCurrentOccupancyAttribute(): int
    {
        if (array_key_exists('current_occupancy', $this->attributes) && $this->attributes['current_occupancy'] !== null) {
            return (int) $this->attributes['current_occupancy'];
        }
        if (! Schema::hasTable('evacuation_records')) {
            return 0;
        }

        $query = DB::table('evacuation_records as er')
            ->leftJoin('disaster_events as de', 'de.event_id', '=', 'er.event_id')
            ->where('er.center_id', $this->evacuation_center_id)
            ->where(function ($q): void {
                $q->whereNull('er.event_id')
                    ->orWhere(function ($active): void {
                        $active->whereNull('de.ended_at');
                        if (Schema::hasColumn('disaster_events', 'deleted_at')) {
                            $active->whereNull('de.deleted_at');
                        }
                    });
            });

        if (Schema::hasTable('household_statuses') && Schema::hasColumn('evacuation_records', 'household_status_id')) {
            $query->join('household_statuses as hs', 'hs.status_id', '=', 'er.household_status_id')
                ->where('hs.status_key', 'evacuated');
        } elseif (Schema::hasColumn('evacuation_records', 'household_status_id')) {
            $query->where('er.household_status_id', 2);
        }

        return (int) $query->sum('er.evacuated_count');
    }

    /**
     * Subquery yielding one active event_id per evacuation_center_id from event_center_history.
     */
    public static function activeEventSubquery(): ?Builder
    {
        if (! Schema::hasTable('event_center_history') || ! Schema::hasTable('disaster_events')) {
            return null;
        }

        return DB::table('event_center_history as ech')
            ->join('disaster_events as de_act', 'de_act.event_id', '=', 'ech.event_id')
            ->whereNull('de_act.ended_at')
            ->when(Schema::hasColumn('disaster_events', 'deleted_at'), fn ($q) => $q->whereNull('de_act.deleted_at'))
            ->groupBy('ech.evacuation_center_id')
            ->selectRaw('ech.evacuation_center_id, MAX(ech.event_id) as event_id');
    }

    /**
     * Subquery yielding live current_occupancy per center_id from active evacuation_records.
     */
    public static function occupancySubquery(): ?Builder
    {
        if (! Schema::hasTable('evacuation_records') || ! Schema::hasColumn('evacuation_records', 'evacuated_count')) {
            return null;
        }

        $query = DB::table('evacuation_records as er')
            ->leftJoin('disaster_events as de_occ', 'de_occ.event_id', '=', 'er.event_id')
            ->where(function ($q): void {
                $q->whereNull('er.event_id')
                    ->orWhere(function ($active): void {
                        $active->whereNull('de_occ.ended_at');
                        if (Schema::hasColumn('disaster_events', 'deleted_at')) {
                            $active->whereNull('de_occ.deleted_at');
                        }
                    });
            });

        if (Schema::hasTable('household_statuses') && Schema::hasColumn('evacuation_records', 'household_status_id')) {
            $query->join('household_statuses as hs_occ', 'hs_occ.status_id', '=', 'er.household_status_id')
                ->where('hs_occ.status_key', 'evacuated');
        } elseif (Schema::hasColumn('evacuation_records', 'household_status_id')) {
            $query->where('er.household_status_id', 2);
        }

        return $query
            ->groupBy('er.center_id')
            ->selectRaw('er.center_id, COALESCE(SUM(er.evacuated_count), 0) as current_occupancy');
    }

    /**
     * Filter evacuation_centers to those assigned to $eventId or not assigned to any other active event.
     */
    public static function applyEventOrAvailableFilter(object $query, ?string $eventId, string $centerColumn = 'evacuation_centers.evacuation_center_id'): void
    {
        if (! $eventId) {
            return;
        }

        if (Schema::hasColumn('evacuation_centers', 'current_event_id')) {
            $query->where(function ($where) use ($eventId): void {
                $where->where('current_event_id', $eventId)
                    ->orWhereNull('current_event_id');
            });

            return;
        }

        if (! Schema::hasTable('event_center_history') || ! Schema::hasTable('disaster_events')) {
            return;
        }

        $query->whereNotExists(function ($sub) use ($eventId, $centerColumn): void {
            $sub->selectRaw('1')
                ->from('event_center_history as ech_other')
                ->join('disaster_events as de_other', 'de_other.event_id', '=', 'ech_other.event_id')
                ->whereColumn('ech_other.evacuation_center_id', $centerColumn)
                ->where('ech_other.event_id', '<>', $eventId)
                ->whereNull('de_other.ended_at');
            if (Schema::hasColumn('disaster_events', 'deleted_at')) {
                $sub->whereNull('de_other.deleted_at');
            }
        });
    }
}
