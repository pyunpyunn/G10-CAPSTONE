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
        $columns = ['rr.*'];
        if (Schema::hasTable('resource_request_types')) {
            $query->leftJoin('resource_request_types as rrt', 'rrt.type_id', '=', 'rr.resource_type_id');
            $columns[] = DB::raw('COALESCE(rrt.type_label, rr.item_name) as resource_type');
            $columns[] = 'rrt.category as category';
        }
        if (Schema::hasTable('evacuation_centers') && Schema::hasColumn('resource_requests', 'evacuation_center_id')) {
            $query->leftJoin('evacuation_centers as ec', 'ec.evacuation_center_id', '=', 'rr.evacuation_center_id');
            $columns[] = 'ec.name as evacuation_center_name';
        }
        return $query->select($columns)->orderByDesc('rr.created_at')->limit($limit)->get()->values();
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
        $query = DB::table('evacuation_centers as ec');
        if (Schema::hasColumn('evacuation_centers', 'deleted_at')) $query->whereNull('ec.deleted_at');
        $columns = array_values(array_map(
            fn (string $column) => 'ec.'.$column,
            array_filter(
                ['evacuation_center_id', 'name', 'latitude', 'longitude', 'capacity', 'status'],
                fn (string $column) => Schema::hasColumn('evacuation_centers', $column)
            )
        ));
        if ($occupancies = \App\Models\EvacuationCenter::occupancySubquery()) {
            $query->leftJoinSub($occupancies, 'ec_occ', 'ec_occ.center_id', '=', 'ec.evacuation_center_id');
            $columns[] = DB::raw('COALESCE(ec_occ.current_occupancy, 0) as current_occupancy');
        } else {
            $columns[] = DB::raw('0 as current_occupancy');
        }
        return $query->orderBy('ec.name')->get($columns)->values();
    }
}


