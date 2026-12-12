<?php

namespace App\Queries;

use App\Presenters\HouseholdMobilePresenter;
use App\Services\Shared\BarangayProfileService;
use Illuminate\Support\Facades\DB;
use App\Support\RequestSchema as Schema;
use Illuminate\Support\Str;

class HouseholdMobileReadQuery
{
    public function __construct(private HouseholdMobilePresenter $presenter) {}

    public function householdRecord(string $householdId): ?object
    {
        if (! Schema::hasTable('households')) {
            return null;
        }

        $query = DB::table('households as h')
            ->where('h.household_id', $householdId);

        if (Schema::hasColumn('households', 'deleted_at')) {
            $query->whereNull('h.deleted_at');
        }

        $columns = [
            $this->optionalColumnSelect('households', 'household_id', 'household_id', 'h'),
            $this->optionalColumnSelect('households', 'household_code', 'household_code', 'h'),
            $this->optionalColumnSelect('households', 'household_name', 'household_name', 'h'),
            $this->optionalColumnSelect('households', 'household_number', 'household_number', 'h'),
            $this->optionalColumnSelect('households', 'contact_number', 'contact_number', 'h'),
            $this->optionalColumnSelect('households', 'emergency_contact', 'emergency_contact', 'h'),
            $this->optionalColumnSelect('households', 'member_count', 'member_count', 'h'),
        ];

        if (Schema::hasTable('addresses') && Schema::hasColumn('households', 'address_id') && Schema::hasColumn('addresses', 'address_id')) {
            $query->leftJoin('addresses as a', 'a.address_id', '=', 'h.address_id');
            $columns[] = $this->optionalColumnSelect('addresses', 'full_address', 'full_address', 'a');
            $hasPurok = Schema::hasTable('puroks') && Schema::hasColumn('addresses', 'purok_id')
                && Schema::hasColumn('puroks', 'sitio_id');
            if ($hasPurok) $query->leftJoin('puroks as p', 'p.purok_id', '=', 'a.purok_id');
            $sitioId = $hasPurok
                ? (Schema::hasColumn('addresses', 'sitio_id') ? 'COALESCE(p.sitio_id, a.sitio_id)' : 'p.sitio_id')
                : (Schema::hasColumn('addresses', 'sitio_id') ? 'a.sitio_id' : null);
            $columns[] = $sitioId ? DB::raw($sitioId.' as sitio_id') : DB::raw('NULL as sitio_id');
            $columns[] = $this->optionalColumnSelect('addresses', 'purok_sitio', 'purok_sitio', 'a');
            $columns[] = $this->optionalColumnSelect('addresses', 'barangay_name', 'barangay_name', 'a');
            $columns[] = $this->optionalColumnSelect('addresses', 'city_municipality', 'city_municipality', 'a');
            $columns[] = $this->optionalColumnSelect('addresses', 'province', 'province', 'a');
            if (Schema::hasTable('sitios') && $sitioId !== null
                && Schema::hasColumn('sitios', 'sitio_id') && Schema::hasColumn('sitios', 'sitio_name')) {
                $query->leftJoin('sitios as s', 's.sitio_id', '=', DB::raw($sitioId));
                $columns[] = 's.sitio_name as sitio_name';
            } else {
                $columns[] = DB::raw('NULL as sitio_name');
            }
        } else {
            $columns[] = DB::raw('NULL as full_address');
            $columns[] = DB::raw('NULL as sitio_id');
            $columns[] = DB::raw('NULL as purok_sitio');
            $columns[] = DB::raw('NULL as barangay_name');
            $columns[] = DB::raw('NULL as city_municipality');
            $columns[] = DB::raw('NULL as province');
            $columns[] = DB::raw('NULL as sitio_name');
        }

        $record = $query->first($columns);
        if ($record && Schema::hasTable('barangays') && Schema::hasColumn('addresses', 'barangay_id')) {
            $barangayId = DB::table('households as h')->join('addresses as a', 'a.address_id', '=', 'h.address_id')
                ->where('h.household_id', $householdId)->value('a.barangay_id');
            if ($barangayId) $record->barangay_name = DB::table('barangays')->where('barangay_id', $barangayId)->value('barangay_name') ?: $record->barangay_name;
        }
        if ($record) {
            $record->purok_sitio = $record->purok_sitio ?: $record->sitio_name;
            $record->full_address = app(HouseholdAddressQuery::class)->forHouseholds([$householdId])->get($householdId);
        }
        return $record;
    }

    public function mambalingSitioOptions(): array
    {
        $profiles = app(BarangayProfileService::class);
        $profile = $profiles->current();
        $barangayId = (int) ($profile['barangay_id'] ?? 0);
        if (! $profiles->isMambalingProfile($profile) || $barangayId < 1
            || ! Schema::hasTable('sitios')
            || ! Schema::hasColumn('sitios', 'sitio_id')
            || ! Schema::hasColumn('sitios', 'sitio_name')
            || ! Schema::hasColumn('sitios', 'barangay_id')) return [];

        return DB::table('sitios')
            ->where('barangay_id', $barangayId)
            ->orderBy('sitio_name')
            ->get(['sitio_id', 'sitio_name'])
            ->map(fn (object $sitio): array => [
                'sitio_id' => (int) $sitio->sitio_id,
                'sitio_name' => $sitio->sitio_name,
            ])->all();
    }

    public function activeEvent(): ?array
    {
        if (! Schema::hasTable('disaster_events')) {
            return null;
        }

        $query = DB::table('disaster_events as de');
        $columns = ['de.event_id', 'de.name', 'de.started_at'];

        if (Schema::hasColumn('disaster_events', 'deleted_at')) {
            $query->whereNull('de.deleted_at');
        }

        if (Schema::hasColumn('disaster_events', 'ended_at')) {
            $query->whereNull('de.ended_at');
        }

        if (Schema::hasTable('disaster_types')) {
            $query->leftJoin('disaster_types as dt', 'dt.type_id', '=', 'de.type_id');
            $columns[] = 'dt.type_name';
        } else {
            $columns[] = DB::raw('NULL as type_name');
        }

        if (Schema::hasTable('severity_levels')) {
            $query->leftJoin('severity_levels as sl', 'sl.severity_id', '=', 'de.severity_level_id');
            $columns[] = 'sl.severity_key';
            $columns[] = 'sl.severity_label';
        } else {
            $columns[] = DB::raw('NULL as severity_key');
            $columns[] = DB::raw('NULL as severity_label');
        }

        $event = $query->orderByDesc('de.started_at')->first($columns);

        if (! $event) {
            return null;
        }

        return [
            'event_id' => $event->event_id,
            'name' => $event->name,
            'type' => $event->type_name ?? 'Disaster event',
            'severity_key' => $event->severity_key,
            'severity' => $event->severity_label ?? 'Unspecified',
            'started_at' => $event->started_at,
            'message' => 'Follow HQ broadcasts and update your household status when needed.',
            'additional_info' => 'Keep your evacuation QR ready and keep mobile devices charged.',
        ];
    }

    public function devices(string $householdId)
    {
        if (! Schema::hasTable('device_tokens')) {
            return collect();
        }

        $query = DB::table('device_tokens as dt')
            ->where('dt.household_id', $householdId);

        $columns = [
            $this->optionalColumnSelect('device_tokens', 'id', 'id', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'household_id', 'household_id', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'member_id', 'member_id', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'device_uuid', 'device_uuid', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'device_name', 'device_name', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'platform', 'platform', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'battery_level', 'battery_level', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'signal_strength', 'signal_strength', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'last_latitude', 'last_latitude', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'last_longitude', 'last_longitude', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'last_location_label', 'last_location_label', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'last_location_accuracy_m', 'last_location_accuracy_m', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'last_location_at', 'last_location_at', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'last_seen_at', 'last_seen_at', 'dt'),
            $this->optionalColumnSelect('device_tokens', 'is_active', 'is_active', 'dt'),
        ];

        $memberJoinColumn = null;

        if (Schema::hasTable('household_members')) {
            $memberJoinColumn = Schema::hasColumn('household_members', 'member_id')
                ? 'member_id'
                : (Schema::hasColumn('household_members', 'id') ? 'id' : null);
        }

        if (Schema::hasTable('household_members') && Schema::hasColumn('device_tokens', 'member_id') && $memberJoinColumn) {
            $query->leftJoin('household_members as hm', "hm.{$memberJoinColumn}", '=', 'dt.member_id');
            $columns[] = $this->firstExistingColumnSelect('household_members', ['name', 'full_name'], 'member_name', 'hm');
            $columns[] = $this->optionalColumnSelect('household_members', 'first_name', 'first_name', 'hm');
            $columns[] = $this->optionalColumnSelect('household_members', 'last_name', 'last_name', 'hm');
            $columns[] = $this->firstExistingColumnSelect('household_members', ['relation', 'relationship'], 'relation', 'hm');
        } else {
            $columns[] = DB::raw('NULL as member_name');
            $columns[] = DB::raw('NULL as first_name');
            $columns[] = DB::raw('NULL as last_name');
            $columns[] = DB::raw('NULL as relation');
        }

        $orderColumn = Schema::hasColumn('device_tokens', 'last_seen_at') ? 'dt.last_seen_at' : 'dt.id';

        return $query
            ->orderByDesc($orderColumn)
            ->get($columns)
            ->map(fn (object $device): array => [
                'id' => $device->id,
                'device_uuid' => $device->device_uuid,
                'member_id' => $device->member_id,
                'member_name' => $this->presenter->personName($device->member_name, $device->first_name, $device->last_name, 'Household user'),
                'device_name' => $device->device_name ?: 'Household mobile',
                'platform' => $this->presenter->label($device->platform ?: 'mobile'),
                'battery_level' => $device->battery_level,
                'signal_strength' => $device->signal_strength,
                'last_location_label' => $device->last_location_label ?: 'No location yet',
                'latitude' => $device->last_latitude,
                'longitude' => $device->last_longitude,
                'last_seen_at' => $device->last_seen_at,
                'last_seen_label' => $this->presenter->dateLabel($device->last_seen_at),
                'is_active' => (bool) ($device->is_active ?? true),
            ])
            ->values();
    }

    public function geotag(string $householdId): ?array
    {
        if (! Schema::hasTable('geotagged_locations')) {
            return null;
        }

        $columns = [
            $this->optionalColumnSelect('geotagged_locations', 'location_id', 'location_id'),
            $this->optionalColumnSelect('geotagged_locations', 'household_id', 'household_id'),
            $this->optionalColumnSelect('geotagged_locations', 'latitude', 'latitude'),
            $this->optionalColumnSelect('geotagged_locations', 'longitude', 'longitude'),
            $this->optionalColumnSelect('geotagged_locations', 'location_label', 'location_label'),
            $this->optionalColumnSelect('geotagged_locations', 'accuracy_m', 'accuracy_m'),
            $this->optionalColumnSelect('geotagged_locations', 'geotag_source', 'geotag_source'),
            $this->optionalColumnSelect('geotagged_locations', 'is_verified', 'is_verified'),
            $this->optionalColumnSelect('geotagged_locations', 'created_at', 'created_at'),
            $this->optionalColumnSelect('geotagged_locations', 'updated_at', 'updated_at'),
        ];

        $query = DB::table('geotagged_locations')
            ->where('household_id', $householdId)
            ->whereNotNull('latitude')
            ->whereNotNull('longitude')
            ->whereBetween('latitude', [-90, 90])->whereBetween('longitude', [-180, 180])
            ->when(Schema::hasColumn('geotagged_locations', 'deleted_at'), fn ($q) => $q->whereNull('deleted_at'));

        if (Schema::hasColumn('geotagged_locations', 'updated_at')) {
            $query->orderByDesc('updated_at');
        } elseif (Schema::hasColumn('geotagged_locations', 'created_at')) {
            $query->orderByDesc('created_at');
        } elseif (Schema::hasColumn('geotagged_locations', 'location_id')) {
            $query->orderByDesc('location_id');
        }

        $row = $query->first($columns);

        if (! $row || ! $row->latitude || ! $row->longitude) {
            return null;
        }

        return [
            'location_id' => $row->location_id,
            'household_id' => $row->household_id,
            'latitude' => (float) $row->latitude,
            'longitude' => (float) $row->longitude,
            'location_label' => $row->location_label ?: 'Household geotag',
            'accuracy_m' => $row->accuracy_m !== null ? (float) $row->accuracy_m : null,
            'geotag_source' => $row->geotag_source ?: 'household_mobile',
            'is_verified' => (bool) ($row->is_verified ?? false),
            'updated_at' => $row->updated_at ?: $row->created_at,
            'updated_label' => $this->presenter->dateLabel($row->updated_at ?: $row->created_at),
        ];
    }

    public function evacuationCenters(?string $eventId, ?float $originLat = null, ?float $originLng = null): array
    {
        if (
            ! Schema::hasTable('evacuation_centers')
            || ! Schema::hasColumn('evacuation_centers', 'latitude')
            || ! Schema::hasColumn('evacuation_centers', 'longitude')
        ) {
            return [];
        }

        $query = DB::table('evacuation_centers as ec')
            ->whereNotNull('ec.latitude')
            ->whereNotNull('ec.longitude');

        if (Schema::hasColumn('evacuation_centers', 'deleted_at')) {
            $query->whereNull('ec.deleted_at');
        }

        \App\Models\EvacuationCenter::applyEventOrAvailableFilter($query, $eventId, 'ec.evacuation_center_id');

        $columns = [
            $this->optionalColumnSelect('evacuation_centers', 'evacuation_center_id', 'evacuation_center_id', 'ec'),
            $this->optionalColumnSelect('evacuation_centers', 'name', 'name', 'ec'),
            $this->optionalColumnSelect('evacuation_centers', 'latitude', 'latitude', 'ec'),
            $this->optionalColumnSelect('evacuation_centers', 'longitude', 'longitude', 'ec'),
            $this->optionalColumnSelect('evacuation_centers', 'capacity', 'capacity', 'ec'),
            $this->optionalColumnSelect('evacuation_centers', 'status', 'status', 'ec'),
            $this->optionalColumnSelect('evacuation_centers', 'osm_address', 'osm_address', 'ec'),
            DB::raw('NULL as center_type'),
            DB::raw('NULL as contact_number'),
        ];

        if ($occupancies = \App\Models\EvacuationCenter::occupancySubquery()) {
            $query->leftJoinSub($occupancies, 'ec_occ', 'ec_occ.center_id', '=', 'ec.evacuation_center_id');
            $columns[] = DB::raw('COALESCE(ec_occ.current_occupancy, 0) as current_occupancy');
        } else {
            $columns[] = DB::raw('0 as current_occupancy');
        }

        $centers = $query
            ->get($columns)
            ->map(function (object $center) use ($originLat, $originLng): array {
                $capacity = $center->capacity !== null ? (int) $center->capacity : null;
                $occupancy = $center->current_occupancy !== null ? (int) $center->current_occupancy : null;
                $latitude = (float) $center->latitude;
                $longitude = (float) $center->longitude;
                $vacancy = $capacity !== null && $occupancy !== null ? max($capacity - $occupancy, 0) : null;
                $status = strtolower(trim($center->status ?: 'active'));
                $distanceKm = ($originLat !== null && $originLng !== null)
                    ? $this->distanceKm($originLat, $originLng, $latitude, $longitude)
                    : null;

                return [
                    'evacuation_center_id' => $center->evacuation_center_id,
                    'name' => $center->name ?: 'Evacuation center',
                    'latitude' => $latitude,
                    'longitude' => $longitude,
                    'distance_km' => $distanceKm,
                    'capacity' => $capacity,
                    'current_occupancy' => $occupancy,
                    'vacancy' => $vacancy,
                    'route_available' => $vacancy !== null && $vacancy > 0
                        && in_array($status, ['active', 'open', 'available'], true)
                        && is_numeric($center->latitude) && is_numeric($center->longitude)
                        && abs($latitude) <= 90 && abs($longitude) <= 180,
                    'status' => $center->status ?: 'active',
                    'center_type' => $center->center_type ?: 'Evacuation center',
                    'address' => $center->osm_address,
                    'contact_number' => $center->contact_number,
                ];
            })
            ->values()
            ->all();

        if ($originLat !== null && $originLng !== null) {
            usort($centers, fn (array $a, array $b): int => ($a['distance_km'] ?? PHP_FLOAT_MAX) <=> ($b['distance_km'] ?? PHP_FLOAT_MAX));
        } else {
            usort($centers, fn (array $a, array $b): int => strcmp($a['name'], $b['name']));
        }

        return $centers;
    }

    public function recentAlerts(?string $eventId, ?string $householdId = null): array
    {
        if (! $eventId || ! Schema::hasTable('disaster_broadcasts')) {
            return [];
        }

        $householdPurok = null;
        if ($householdId && Schema::hasTable('households') && Schema::hasTable('addresses')
            && Schema::hasColumn('households', 'address_id') && Schema::hasTable('sitios')) {
            $householdPurok = DB::table('households as h')
                ->leftJoin('addresses as a', 'a.address_id', '=', 'h.address_id')
                ->leftJoin('sitios as s', 's.sitio_id', '=', 'a.sitio_id')
                ->where('h.household_id', $householdId)
                ->value('s.sitio_name');
        }

        $columns = ['broadcast_id', 'broadcast_title', 'message', 'scope_type', 'sent_at', 'created_at'];
        if (Schema::hasColumn('disaster_broadcasts', 'direct_impact_puroks_json')) $columns[] = 'direct_impact_puroks_json';
        if (Schema::hasColumn('disaster_broadcasts', 'allowed_statuses')) $columns[] = 'allowed_statuses';

        return DB::table('disaster_broadcasts')
            ->where('disaster_id', $eventId)
            ->orderByDesc('sent_at')
            ->orderByDesc('created_at')
            ->limit(30)
            ->get($columns)
            ->filter(function (object $row) use ($householdId, $householdPurok): bool {
                if (($row->scope_type ?? '') !== 'selected_puroks') return true;
                if (! $householdId || ! $householdPurok) return false;

                $areas = json_decode((string) ($row->direct_impact_puroks_json ?? ''), true);
                if (! is_array($areas)) $areas = [];
                if ($areas === []) {
                    $metadata = json_decode((string) ($row->allowed_statuses ?? ''), true);
                    $areas = is_array($metadata) ? ($metadata['puroks'] ?? []) : [];
                }

                return in_array($householdPurok, array_column($areas, 'name'), true);
            })
            ->take(10)
            ->map(fn (object $row): array => [
                'broadcast_id' => $row->broadcast_id,
                'title' => $row->broadcast_title ?: 'Disaster alert',
                'message' => $row->message,
                'estimated_duration' => $this->broadcastDuration($row->allowed_statuses ?? null),
                'scope_type' => $row->scope_type,
                'sent_at' => $row->sent_at ? date('M d, Y g:i A', strtotime($row->sent_at)) : null,
            ])
            ->values()
            ->all();
    }

    private function broadcastDuration(?string $metadata): ?string
    {
        $decoded = json_decode($metadata ?? '', true);
        $duration = is_array($decoded) ? ($decoded['duration'] ?? null) : null;
        return is_string($duration) && trim($duration) !== '' ? trim($duration) : null;
    }

    public function distanceKm(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $earthRadius = 6371;
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;

        return round($earthRadius * (2 * atan2(sqrt($a), sqrt(1 - $a))), 2);
    }

    public function members(string $householdId, $devices, ?string $eventId = null)
    {
        $devicesByMember = collect($devices)
            ->filter(fn (array $device): bool => ! empty($device['member_id']))
            ->groupBy('member_id')
            ->map(fn ($memberDevices) => $memberDevices->first());
        $statusesByMember = $this->memberStatusRows($householdId, $eventId);

        if (! Schema::hasTable('household_members')) {
            return collect();
        }

        $memberColumns = [
            $this->firstExistingColumnSelect('household_members', ['member_id', 'id'], 'member_id', 'hm'),
            $this->firstExistingColumnSelect('household_members', ['name', 'full_name'], 'name', 'hm'),
            $this->optionalColumnSelect('household_members', 'first_name', 'first_name', 'hm'),
            $this->optionalColumnSelect('household_members', 'middle_name', 'middle_name', 'hm'),
            $this->optionalColumnSelect('household_members', 'last_name', 'last_name', 'hm'),
            $this->firstExistingColumnSelect('household_members', ['relation', 'relationship'], 'relation', 'hm'),
            $this->optionalColumnSelect('household_members', 'relationship_id', 'relationship_id', 'hm'),
            $this->optionalColumnSelect('household_members', 'age', 'age', 'hm'),
            $this->optionalColumnSelect('household_members', 'birth_date', 'birth_date', 'hm'),
            $this->firstExistingColumnSelect('household_members', ['gender', 'sex'], 'gender', 'hm'),
            $this->optionalColumnSelect('household_members', 'special_needs', 'special_needs', 'hm'),
        ];

        $membersQuery = DB::table('household_members as hm')
            ->where('hm.household_id', $householdId)
            ->when(Schema::hasColumn('household_members', 'deleted_at'), fn ($query) => $query->whereNull('hm.deleted_at'));

        if (Schema::hasTable('relationships') && Schema::hasColumn('household_members', 'relationship_id')) {
            $membersQuery->leftJoin('relationships as rel', 'rel.relationship_id', '=', 'hm.relationship_id');
            $memberColumns[] = 'rel.relationship_label as relationship_title';
        }
        if (Schema::hasTable('genders') && Schema::hasColumn('household_members', 'gender_id')) {
            $membersQuery->leftJoin('genders as g', 'g.gender_id', '=', 'hm.gender_id');
            $memberColumns[] = 'g.gender_label as gender_title';
        }

        if (Schema::hasColumn('household_members', 'name')) {
            $membersQuery->orderBy('hm.name');
        } elseif (Schema::hasColumn('household_members', 'first_name')) {
            $membersQuery->orderBy('hm.first_name')->orderBy('hm.last_name');
        }

        $memberRows = $membersQuery->get($memberColumns);
        $members = $memberRows
            ->map(function (object $member) use ($devicesByMember, $statusesByMember): array {
                $device = $devicesByMember->get($member->member_id);
                $memberStatus = $statusesByMember[(string) $member->member_id] ?? null;

                return [
                    'member_id' => $member->member_id,
                    'name' => $member->name ?: trim(($member->first_name ?? '') . ' ' . ($member->last_name ?? '')),
                    'first_name' => $member->first_name ?? null,
                    'middle_name' => $member->middle_name ?? null,
                    'last_name' => $member->last_name ?? null,
                    'relationship' => ($member->relationship_title ?? null) ?: ($member->relation ?: 'Member'),
                    'relationship_id' => $member->relationship_id ?? null,
                    'age' => $member->age ?? null,
                    'birth_date' => $member->birth_date ?? null,
                    'gender' => ($member->gender_title ?? null) ?: ($member->gender ?? null),
                    'special_needs' => $member->special_needs ?? null,
                    'device' => $device ?: null,
                    'current_status' => $memberStatus,
                ];
            })
            ->values();

        return $members;
    }

    public function memberStatusRows(string $householdId, ?string $eventId): array
    {
        if (! Schema::hasTable('household_status_logs')) {
            return [];
        }

        $query = DB::table('household_status_logs as hsl')
            ->where('hsl.household_id', $householdId);

        if ($eventId && Schema::hasColumn('household_status_logs', 'disaster_id')) {
            $query->where('hsl.disaster_id', $eventId);
        }

        if (Schema::hasColumn('household_status_logs', 'source')) {
            $query->whereIn('hsl.source', ['household_member_mobile', 'trusted_household']);
        }

        $columns = [
            $this->optionalColumnSelect('household_status_logs', 'status_log_id', 'status_log_id', 'hsl'),
            $this->optionalColumnSelect('household_status_logs', 'notes', 'notes', 'hsl'),
            $this->optionalColumnSelect('household_status_logs', 'submitted_at', 'submitted_at', 'hsl'),
        ];

        if (Schema::hasTable('household_statuses')) {
            $query->leftJoin('household_statuses as hs', 'hs.status_id', '=', 'hsl.status_id');
            $columns[] = 'hs.status_id';
            $columns[] = 'hs.status_key';
            $columns[] = $this->householdStatusLabelSelect('hs', 'status_label');
        } else {
            $columns[] = DB::raw('NULL as status_id');
            $columns[] = DB::raw('NULL as status_key');
            $columns[] = DB::raw('NULL as status_label');
        }

        $orderColumn = Schema::hasColumn('household_status_logs', 'submitted_at')
            ? 'hsl.submitted_at'
            : 'hsl.status_log_id';

        return $query
            ->orderByDesc($orderColumn)
            ->orderByDesc('hsl.status_log_id')
            ->limit(200)
            ->get($columns)
            ->reduce(function (array $statuses, object $log): array {
                $notes = $this->decodeJson($log->notes ?? null);
                $memberId = $notes['member_id'] ?? null;

                if (! $memberId || isset($statuses[(string) $memberId])) {
                    return $statuses;
                }

                $displayStatusKey = $this->presenter->displayStatusKey($log->status_key, $notes);

                $statuses[(string) $memberId] = [
                    'status_log_id' => $log->status_log_id,
                    'member_id' => $memberId,
                    'member_name' => $notes['member_name'] ?? null,
                    'status_id' => $log->status_id,
                    'status_key' => $displayStatusKey,
                    'status_label' => $notes['mobile_status_label'] ?? $this->presenter->displayStatusLabel($displayStatusKey, $log->status_label),
                    'notes' => $notes['member_notes'] ?? null,
                    'submitted_at' => $log->submitted_at,
                    'submitted_label' => $this->presenter->dateLabel($log->submitted_at),
                ];

                return $statuses;
            }, []);
    }

    public function currentStatus(string $householdId, ?string $eventId): ?array
    {
        if (! $eventId || ! Schema::hasTable('household_disasters')) {
            return null;
        }

        if (Schema::hasColumn('household_disasters', 'current_status_id')) {
            $statusColumn = 'hd.current_status_id';
        } elseif (Schema::hasColumn('household_disasters', 'initial_status_id')) {
            $statusColumn = 'hd.initial_status_id';
        } else {
            return null;
        }

        $query = DB::table('household_disasters as hd')
            ->where('hd.disaster_id', $eventId)
            ->where('hd.household_id', $householdId);

        $columns = [
            $this->optionalColumnSelect('household_disasters', 'household_id', 'household_id', 'hd'),
            $this->optionalColumnSelect('household_disasters', 'last_status_notes', 'last_status_notes', 'hd'),
            $this->optionalColumnSelect('household_disasters', 'last_battery_level', 'last_battery_level', 'hd'),
            $this->optionalColumnSelect('household_disasters', 'last_reported_at', 'last_reported_at', 'hd'),
        ];

        if (Schema::hasTable('household_statuses')) {
            $query->leftJoin('household_statuses as hs', 'hs.status_id', '=', $statusColumn);
            $columns = array_merge($columns, [
                'hs.status_id',
                'hs.status_key',
                $this->householdStatusLabelSelect('hs', 'status_label'),
            ]);
        } else {
            $columns[] = DB::raw('NULL as status_id');
            $columns[] = DB::raw('NULL as status_key');
            $columns[] = DB::raw('NULL as status_label');
        }

        $row = $query->first($columns);

        if (! $row || ! $row->status_id) {
            return null;
        }

        $notes = $this->decodeJson($row->last_status_notes ?? null);
        $displayStatusKey = $this->presenter->displayStatusKey($row->status_key, $notes);

        return [
            'status_id' => $row->status_id,
            'status_key' => $displayStatusKey,
            'status_label' => $notes['mobile_status_label'] ?? $this->presenter->displayStatusLabel($displayStatusKey, $row->status_label),
            'notes' => $notes['user_notes'] ?? $row->last_status_notes,
            'battery_level' => $row->last_battery_level,
            'last_saved_at' => $row->last_reported_at,
            'last_saved_label' => $this->presenter->dateLabel($row->last_reported_at),
        ];
    }

    public function statusHistoryRows(string $householdId, ?string $eventId, ?string $memberId = null): array
    {
        if (! Schema::hasTable('household_status_logs')) {
            return [];
        }

        $query = DB::table('household_status_logs as hsl')
            ->where('hsl.household_id', $householdId)
            ->when($eventId && Schema::hasColumn('household_status_logs', 'disaster_id'), fn ($query) => $query->where('hsl.disaster_id', $eventId));

        $columns = [
            $this->optionalColumnSelect('household_status_logs', 'status_log_id', 'status_log_id', 'hsl'),
            $this->optionalColumnSelect('household_status_logs', 'source', 'source', 'hsl'),
            $this->optionalColumnSelect('household_status_logs', 'location_label', 'location_label', 'hsl'),
            $this->optionalColumnSelect('household_status_logs', 'battery_level', 'battery_level', 'hsl'),
            $this->optionalColumnSelect('household_status_logs', 'notes', 'notes', 'hsl'),
            $this->optionalColumnSelect('household_status_logs', 'submitted_at', 'submitted_at', 'hsl'),
        ];

        if (Schema::hasTable('household_statuses')) {
            $query->leftJoin('household_statuses as hs', 'hs.status_id', '=', 'hsl.status_id');
            $columns[] = 'hs.status_key';
            $columns[] = $this->householdStatusLabelSelect('hs', 'status_label');
        } else {
            $columns[] = DB::raw('NULL as status_key');
            $columns[] = DB::raw('NULL as status_label');
        }

        $orderColumn = Schema::hasColumn('household_status_logs', 'submitted_at')
            ? 'hsl.submitted_at'
            : 'hsl.status_log_id';

        return $query
            ->orderByDesc($orderColumn)
            ->limit(30)
            ->get($columns)
            ->reject(function (object $log) use ($memberId): bool {
                $notes = $this->decodeJson($log->notes ?? null);
                $reportType = $notes['report_type'] ?? null;

                return $reportType === 'household_member_rollup'
                    || ($reportType === 'member_status'
                        && (($log->source ?? null) !== 'household_member_mobile'
                            || $memberId === null
                            || (string) ($notes['member_id'] ?? '') !== $memberId));
            })
            ->map(function (object $log): array {
                $notes = $this->decodeJson($log->notes ?? null);
                $displayStatusKey = $this->presenter->displayStatusKey($log->status_key, $notes);

                return [
                    'status_log_id' => $log->status_log_id,
                    'status_key' => $displayStatusKey,
                    'status_label' => $notes['mobile_status_label'] ?? $this->presenter->displayStatusLabel($displayStatusKey, $log->status_label),
                    'location_label' => $log->location_label,
                    'battery_level' => $log->battery_level,
                    'notes' => $notes['user_notes'] ?? $log->notes,
                    'submitted_at' => $log->submitted_at,
                    'submitted_label' => $this->presenter->dateLabel($log->submitted_at),
                ];
            })
            ->values()
            ->all();
    }

    public function trustedRows(string $householdId): array
    {
        if (! Schema::hasTable('trusted_households')) {
            return [];
        }

        $activeEvent = $this->activeEvent();

        return DB::table('trusted_households as th')
            ->leftJoin('households as h', 'h.household_id', '=', 'th.trusted_household_id')
            ->where('th.requesting_household_id', $householdId)
            ->orderByDesc('th.created_at')
            ->get([
                'th.connection_id',
                'th.trusted_household_id',
                'th.reason',
                'th.validation_status',
                'th.member_relationships',
                'th.created_at',
                'h.household_name',
                DB::raw('h.household_id as household_code'),
            ])
            ->map(function (object $row) use ($activeEvent): array {
                $trustedHouseholdId = (string) $row->trusted_household_id;
                $isValidated = in_array(strtolower((string) ($row->validation_status ?? 'pending')), ['validated', 'approved'], true);
                $devices = $isValidated ? $this->devices($trustedHouseholdId) : collect();

                return [
                    'connection_id' => $row->connection_id,
                    'household_id' => $trustedHouseholdId,
                    'family_name' => $this->presenter->familyName($row->household_name ?? $row->household_code ?? $row->trusted_household_id),
                    'reason' => $row->reason,
                    'validation_status' => $row->validation_status ?? 'pending',
                    'member_relationships' => $this->decodeJson($row->member_relationships),
                    'current_status' => $isValidated ? $this->currentStatus($trustedHouseholdId, $activeEvent['event_id'] ?? null) : null,
                    'status_options' => $isValidated ? $this->statusOptions($trustedHouseholdId, $activeEvent['event_id'] ?? null) : [],
                    'members' => $isValidated ? $this->members($trustedHouseholdId, $devices, $activeEvent['event_id'] ?? null)->values() : [],
                    'devices' => $devices->values(),
                    'created_at' => $row->created_at,
                ];
            })
            ->values()
            ->all();
    }

    public function incomingTrustedRows(string $householdId): array
    {
        if (! Schema::hasTable('trusted_households')) {
            return [];
        }

        return DB::table('trusted_households as th')
            ->leftJoin('households as h', 'h.household_id', '=', 'th.requesting_household_id')
            ->where('th.trusted_household_id', $householdId)
            ->where('th.validation_status', 'pending')
            ->orderByDesc('th.created_at')
            ->get([
                'th.connection_id',
                'th.requesting_household_id',
                'th.reason',
                'th.member_relationships',
                'th.created_at',
                'h.household_name',
                DB::raw('h.household_id as household_code'),
            ])
            ->map(fn (object $row): array => [
                'connection_id' => $row->connection_id,
                'requesting_household_id' => $row->requesting_household_id,
                'family_name' => $this->presenter->familyName($row->household_name ?? $row->household_code ?? $row->requesting_household_id),
                'reason' => $row->reason,
                'member_relationships' => $this->decodeJson($row->member_relationships),
                'created_at' => $row->created_at,
                'created_label' => $this->presenter->dateLabel($row->created_at),
            ])
            ->values()
            ->all();
    }

    public function hasTrustedPin(string $householdId): bool
    {
        return Schema::hasTable('household_trusted_pins')
            && DB::table('household_trusted_pins')->where('household_id', $householdId)->exists();
    }

    public function statusOptions(?string $householdId = null, ?string $eventId = null): array
    {
        $options = [
            ['key' => 'safe', 'label' => 'Safe'], ['key' => 'evacuated', 'label' => 'Evacuated'],
            ['key' => 'unsafe', 'label' => 'Unsafe'], ['key' => 'needs_help', 'label' => 'Needs help'],
        ];
        $broadcastPresenter = app(\App\Presenters\DisasterBroadcastPresenter::class);
        $catalog = collect($broadcastPresenter->statusOptions())->keyBy('key');
        if ($eventId && Schema::hasTable('disaster_broadcasts')) {
            $purok = null;
            if ($householdId && Schema::hasTable('households') && Schema::hasTable('addresses') && Schema::hasColumn('households', 'address_id')) {
                $purok = DB::table('households as h')
                    ->join('addresses as a', 'a.address_id', '=', 'h.address_id')
                    ->leftJoin('sitios as s', 's.sitio_id', '=', 'a.sitio_id')
                    ->where('h.household_id', $householdId)
                    ->value('s.sitio_name');
            }
            foreach (DB::table('disaster_broadcasts')->where('disaster_id', $eventId)->orderByDesc('broadcast_id')->get() as $broadcast) {
                $metadata = json_decode($broadcast->allowed_statuses ?? '', true);
                $metadata = is_array($metadata) ? $metadata : [];
                $areas = $broadcastPresenter->decodeJsonArray($broadcast->direct_impact_puroks_json ?? null) ?: ($metadata['puroks'] ?? []);
                if (($broadcast->scope_type ?? 'barangay_wide') === 'selected_puroks' && ! in_array($purok, array_column($areas, 'name'), true)) continue;
                $keys = $broadcastPresenter->decodeJsonArray($broadcast->allowed_statuses_json ?? null) ?: ($metadata['statuses'] ?? []);
                if ($keys === [] && ! $metadata) $keys = array_filter(array_map('trim', explode(',', $broadcast->allowed_statuses ?? '')));
                if ($keys === []) continue;
                $snapshot = collect($broadcastPresenter->decodeJsonArray($broadcast->status_options_json ?? null))->keyBy('key');
                $options = array_map(fn ($key) => $snapshot->get($key) ?? $catalog->get($key) ?? [
                    'key' => $key, 'label' => ucwords(str_replace('_', ' ', $key)),
                ], array_values($keys));
                break;
            }
        }
        return array_map(function ($option) use ($catalog) {
            $option['safety_basis'] = \App\Support\StatusSafety::basis($option['key'], $option['safety_basis'] ?? $catalog->get($option['key'])['safety_basis'] ?? null);
            $option['status_id'] = $this->resolveStatus($option['key'], $option)['status_id'] ?? null;
            return $option;
        }, $options);
    }

    public function resolveStatus(string $mobileKey, ?array $selection = null): ?array
    {
        if (! Schema::hasTable('household_statuses')) {
            return null;
        }

        if (Schema::hasColumn('household_statuses', 'safety_basis')) {
            $original = DB::table('household_statuses')->where('status_key', $mobileKey)->first();
            if (! $original && ! $selection && ! in_array($mobileKey, ['safe', 'evacuated', 'unsafe', 'needs_help'], true)) return null;
            $basis = \App\Support\StatusSafety::basis($mobileKey, $selection['safety_basis'] ?? $original?->safety_basis);
            $canonicalKey = $mobileKey === 'evacuated' && $basis === 'safe' ? 'evacuated' : $basis;
            $canonical = DB::table('household_statuses')->where('status_key', $canonicalKey)->first();
            if (! $canonical) return null;
            return [
                'status_id' => $canonical->status_id, 'status_key' => $canonicalKey, 'safety_basis' => $basis,
                'status_label' => $selection['label'] ?? $original?->status_label ?? $original?->status_name ?? ucwords(str_replace('_', ' ', $mobileKey)),
            ];
        }
        $map = [
            'safe' => ['safe', 'active', 'returned'],
            'evacuated' => ['evacuated', 'relocated'],
            'unsafe' => ['unsafe', 'not_evacuated', 'displaced'],
            'needs_help' => ['needs_help', 'need_help', 'needs_assistance', 'injured', 'missing', 'not_evacuated', 'unsafe'],
        ];

        $candidates = $map[$mobileKey] ?? [$mobileKey];
        $orderSql = collect($candidates)
            ->values()
            ->map(fn (string $key, int $index): string => 'WHEN status_key = ? THEN '.$index)
            ->implode(' ');

        $row = DB::table('household_statuses')
            ->whereIn('status_key', $candidates)
            ->orderByRaw('CASE '.$orderSql.' ELSE 999 END', $candidates)
            ->orderBy('status_id')
            ->first([
                'status_id',
                'status_key',
                $this->householdStatusLabelSelect('household_statuses', 'status_label'),
            ]);

        if (! $row) {
            return null;
        }

        return [
            'status_id' => $row->status_id,
            'status_key' => $row->status_key,
            'status_label' => $row->status_label,
        ];
    }

    public function householdMember(string $householdId, string $memberId): ?object
    {
        $memberKeyColumn = $this->memberKeyColumn();

        if (! $memberKeyColumn) {
            return null;
        }

        return DB::table('household_members')
            ->where('household_id', $householdId)
            ->where($memberKeyColumn, $memberId)
            ->when(Schema::hasColumn('household_members', 'deleted_at'), fn ($query) => $query->whereNull('deleted_at'))
            ->first([
                $this->firstExistingColumnSelect('household_members', ['member_id', 'id'], 'member_id'),
                $this->firstExistingColumnSelect('household_members', ['name', 'full_name'], 'name'),
                $this->optionalColumnSelect('household_members', 'first_name', 'first_name'),
                $this->optionalColumnSelect('household_members', 'last_name', 'last_name'),
            ]);
    }

    public function resolveTrustedHouseholdId(string $value): ?string
    {
        $input = trim($value);

        if ($input === '' || ! Schema::hasTable('households')) {
            return null;
        }

        $candidates = collect([$input]);

        if (! Str::startsWith(Str::upper($input), 'HH-')) {
            $candidates->push('HH-' . $input);
        }

        if (Schema::hasTable('users')) {
            $userHouseholdId = DB::table('users')
                ->where('username', $input)
                ->value('household_id');

            if ($userHouseholdId) {
                $candidates->push((string) $userHouseholdId);
            }
        }

        $candidateValues = $candidates
            ->filter()
            ->unique()
            ->values()
            ->all();

        $query = DB::table('households')
            ->whereIn('household_id', $candidateValues);

        if (Schema::hasColumn('households', 'household_code')) {
            $query->orWhereIn('household_code', $candidateValues);
        }

        return $query->value('household_id');
    }

    public function memberKeyColumn(): ?string
    {
        if (! Schema::hasTable('household_members')) {
            return null;
        }

        if (Schema::hasColumn('household_members', 'member_id')) {
            return 'member_id';
        }

        if (Schema::hasColumn('household_members', 'id')) {
            return 'id';
        }

        return null;
    }

    public function memberForUser($user): ?object
    {
        $memberKeyColumn = $this->memberKeyColumn();
        if (! $memberKeyColumn || empty($user?->member_id)) return null;

        return DB::table('household_members')
            ->where($memberKeyColumn, $user->member_id)
            ->where('household_id', $user->household_id)
            ->when(Schema::hasColumn('household_members', 'deleted_at'), fn ($query) => $query->whereNull('deleted_at'))
            ->first([
                $this->firstExistingColumnSelect('household_members', ['name', 'full_name'], 'name'),
                $this->optionalColumnSelect('household_members', 'first_name', 'first_name'),
                $this->optionalColumnSelect('household_members', 'middle_name', 'middle_name'),
                $this->optionalColumnSelect('household_members', 'last_name', 'last_name'),
                $this->optionalColumnSelect('household_members', 'contact_number', 'contact_number'),
            ]);
    }

    public function hasGeotag(string $householdId): bool
    {
        return Schema::hasTable('geotagged_locations')
            && DB::table('geotagged_locations')->where('household_id', $householdId)->whereNotNull('latitude')->whereNotNull('longitude')->exists();
    }

    public function hasDevice(string $householdId, ?string $userId): bool
    {
        if (! Schema::hasTable('device_tokens')) return false;
        $query = DB::table('device_tokens')->where('household_id', $householdId);
        if ($userId && Schema::hasColumn('device_tokens', 'user_id')) $query->where('user_id', $userId);
        return $query->exists();
    }

    private function decodeJson(?string $value): array
    {
        if (! $value) {
            return [];
        }

        $decoded = json_decode($value, true);

        return is_array($decoded) ? $decoded : [];
    }

    private function optionalColumnSelect(string $table, string $column, string $alias, ?string $tableAlias = null)
    {
        if (Schema::hasColumn($table, $column)) {
            $prefix = $tableAlias ?: $table;

            return "{$prefix}.{$column} as {$alias}";
        }

        return DB::raw("NULL as {$alias}");
    }

    private function firstExistingColumnSelect(string $table, array $columns, string $alias, ?string $tableAlias = null)
    {
        foreach ($columns as $column) {
            if (Schema::hasColumn($table, $column)) {
                $prefix = $tableAlias ?: $table;

                return "{$prefix}.{$column} as {$alias}";
            }
        }

        return DB::raw("NULL as {$alias}");
    }

    private function householdStatusLabelSelect(string $tableAlias, string $alias)
    {
        if (Schema::hasColumn('household_statuses', 'status_label')) {
            return "{$tableAlias}.status_label as {$alias}";
        }

        if (Schema::hasColumn('household_statuses', 'status_name')) {
            return "{$tableAlias}.status_name as {$alias}";
        }

        return DB::raw("NULL as {$alias}");
    }
}
