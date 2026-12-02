<?php

namespace App\Queries;

use App\Models\ResourceRequest;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use App\Support\RequestSchema as Schema;

class RescuerMobileReadQuery
{
    public function resourceRequests(?string $userId, int $limit = 50): Collection
    {
        if (! Schema::hasTable('resource_requests')) return collect();
        $query = ResourceRequest::query()->from('resource_requests as rr');
        if (Schema::hasTable('evacuation_centers') && Schema::hasColumn('resource_requests', 'evacuation_center_id')) {
            $query->leftJoin('evacuation_centers as ec', 'ec.evacuation_center_id', '=', 'rr.evacuation_center_id')
                ->select(['rr.*', 'ec.name as evacuation_center_name']);
        } else {
            $query->select(['rr.*']);
        }
        return $query->orderByDesc('rr.created_at')->limit($limit)->get()->values();
    }

    public function checkIns(?int $responderId, int $limit = 20): Collection
    {
        if (! Schema::hasTable('responder_check_ins')) return collect();
        $query = DB::table('responder_check_ins');
        if ($responderId) $query->where('responder_id', $responderId);
        return $query->orderByDesc('checked_in_at')->limit($limit)->get()->values();
    }

    public function evacuationCenters(): Collection
    {
        if (! Schema::hasTable('evacuation_centers')) return collect();
        $query = DB::table('evacuation_centers');
        if (Schema::hasColumn('evacuation_centers', 'deleted_at')) $query->whereNull('deleted_at');
        $columns = array_values(array_filter(
            ['evacuation_center_id', 'name', 'latitude', 'longitude', 'capacity', 'current_occupancy', 'status'],
            fn (string $column) => Schema::hasColumn('evacuation_centers', $column)
        ));
        return $query->orderBy('name')->get($columns)->values();
    }
}


