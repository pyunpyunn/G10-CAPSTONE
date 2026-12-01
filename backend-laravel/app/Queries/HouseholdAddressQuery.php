<?php

namespace App\Queries;

use App\Support\RequestSchema as Schema;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class HouseholdAddressQuery
{
    public function forHouseholds(array $ids): Collection
    {
        if (! $ids || ! Schema::hasTable('addresses') || ! Schema::hasColumn('households', 'address_id')) return collect();
        $query = DB::table('households as h')->leftJoin('addresses as a', 'a.address_id', '=', 'h.address_id');
        $columns = ['h.household_id'];
        $hasSitioJoin = false;
        foreach (['house_number', 'street', 'is_apartment', 'building_name', 'floor_number', 'unit_number', 'room_number', 'landmark'] as $column) {
            if (Schema::hasColumn('addresses', $column)) $columns[] = 'a.'.$column;
        }
        if (Schema::hasTable('puroks') && Schema::hasColumn('addresses', 'purok_id')) {
            $query->leftJoin('puroks as p', 'p.purok_id', '=', 'a.purok_id');
            $columns[] = 'p.purok_name';
            if (Schema::hasTable('sitios')) {
                $sitioId = Schema::hasColumn('addresses', 'sitio_id') ? DB::raw('COALESCE(p.sitio_id, a.sitio_id)') : 'p.sitio_id';
                $query->leftJoin('sitios as s', 's.sitio_id', '=', $sitioId);
                $columns[] = 's.sitio_name';
                $hasSitioJoin = true;
            }
        } elseif (Schema::hasTable('sitios') && Schema::hasColumn('addresses', 'sitio_id')) {
            $query->leftJoin('sitios as s', 's.sitio_id', '=', 'a.sitio_id');
            $columns[] = 's.sitio_name';
            $hasSitioJoin = true;
        }

        if (Schema::hasTable('barangays')) {
            $barangaySource = Schema::hasColumn('addresses', 'barangay_id') ? 'a.barangay_id' : null;
            if ($hasSitioJoin && Schema::hasColumn('sitios', 'barangay_id')) {
                $barangaySource = $barangaySource
                    ? DB::raw('COALESCE(a.barangay_id, s.barangay_id)')
                    : 's.barangay_id';
            }
            if ($barangaySource) {
                $query->leftJoin('barangays as b', 'b.barangay_id', '=', $barangaySource);
                $columns[] = 'b.barangay_name';
                if (Schema::hasTable('cities') && Schema::hasColumn('barangays', 'city_id')) {
                    $query->leftJoin('cities as c', 'c.city_id', '=', 'b.city_id');
                    $columns[] = 'c.city_name';
                    if (Schema::hasTable('provinces') && Schema::hasColumn('cities', 'province_id')) {
                        $query->leftJoin('provinces as province', 'province.province_id', '=', 'c.province_id');
                        $columns[] = 'province.province_name';
                    }
                }
            }
        }

        return $query->whereIn('h.household_id', $ids)->get($columns)->mapWithKeys(fn ($row) => [
            $row->household_id => implode(', ', array_filter([
                $row->house_number ?? null,
                ! empty($row->is_apartment) ? ($row->building_name ?? null) : null,
                ! empty($row->is_apartment) && ! empty($row->floor_number) ? 'Floor '.$row->floor_number : null,
                ! empty($row->is_apartment) && ! empty($row->unit_number) ? 'Unit '.$row->unit_number : null,
                ! empty($row->is_apartment) && ! empty($row->room_number) ? 'Room '.$row->room_number : null,
                $row->street ?? null, $row->purok_name ?? null, $row->sitio_name ?? null,
                $row->barangay_name ?? null, $row->city_name ?? null, $row->province_name ?? null,
                ! empty($row->landmark) ? 'Near '.$row->landmark : null,
            ])) ?: null,
        ]);
    }
}
