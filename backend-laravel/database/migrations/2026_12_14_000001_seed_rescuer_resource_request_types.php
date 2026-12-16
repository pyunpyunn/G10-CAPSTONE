<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const RESOURCE_TYPES = [
        ['type_key' => 'food', 'type_label' => 'Food', 'category' => 'resource'],
        ['type_key' => 'water', 'type_label' => 'Water', 'category' => 'resource'],
        ['type_key' => 'medical_supplies', 'type_label' => 'Medical Supplies', 'category' => 'resource'],
        ['type_key' => 'rescue_equipment', 'type_label' => 'Rescue Equipment', 'category' => 'resource'],
        ['type_key' => 'clothing', 'type_label' => 'Clothing', 'category' => 'resource'],
        ['type_key' => 'shelter_materials', 'type_label' => 'Shelter Materials', 'category' => 'resource'],
        ['type_key' => 'transport_vehicles', 'type_label' => 'Transport Vehicles', 'category' => 'resource'],
        ['type_key' => 'personnel', 'type_label' => 'Personnel', 'category' => 'personnel'],
    ];

    public function up(): void
    {
        if (! Schema::hasTable('resource_request_types')) {
            throw new \RuntimeException('The resource_request_types table must exist before its catalog can be seeded.');
        }

        foreach (self::RESOURCE_TYPES as $type) {
            $existingTypes = DB::table('resource_request_types')->where('type_key', $type['type_key']);
            if ($existingTypes->exists()) {
                $existingTypes->update([
                    'type_label' => $type['type_label'],
                    'category' => $type['category'],
                ]);
                continue;
            }

            $values = $type;
            foreach ([
                'resource_type' => $type['type_label'],
                'item_name' => $type['type_label'],
                'quantity' => 0,
                'unit' => 'units',
            ] as $column => $value) {
                if (Schema::hasColumn('resource_request_types', $column)) {
                    $values[$column] = $value;
                }
            }

            DB::table('resource_request_types')->insert($values);
        }
    }

    public function down(): void
    {
        // Catalog rows are reference data and may already be used by resource requests.
    }
};
