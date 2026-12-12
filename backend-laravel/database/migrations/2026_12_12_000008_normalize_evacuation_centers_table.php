<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('evacuation_centers')) {
            return;
        }

        if (Schema::hasColumn('evacuation_centers', 'current_event_id') && Schema::hasTable('event_center_history')) {
            $activeLinks = DB::table('evacuation_centers')
                ->whereNotNull('current_event_id')
                ->get(['evacuation_center_id', 'current_event_id']);

            foreach ($activeLinks as $row) {
                $exists = DB::table('event_center_history')
                    ->where('event_id', $row->current_event_id)
                    ->where('evacuation_center_id', $row->evacuation_center_id)
                    ->exists();

                if (! $exists) {
                    DB::table('event_center_history')->insert([
                        'event_id' => $row->current_event_id,
                        'evacuation_center_id' => $row->evacuation_center_id,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }
            }
        }

        if (Schema::hasColumn('evacuation_centers', 'created_at')) {
            DB::table('evacuation_centers')
                ->whereNull('created_at')
                ->update(['created_at' => now()]);
        }

        $driver = DB::getDriverName();
        if ($driver === 'mysql' && Schema::hasColumn('evacuation_centers', 'current_event_id')) {
            $fks = DB::select(
                "SELECT CONSTRAINT_NAME
                 FROM information_schema.KEY_COLUMN_USAGE
                 WHERE TABLE_SCHEMA = DATABASE()
                   AND TABLE_NAME = 'evacuation_centers'
                   AND COLUMN_NAME = 'current_event_id'
                   AND REFERENCED_TABLE_NAME IS NOT NULL"
            );

            foreach ($fks as $fk) {
                DB::statement("ALTER TABLE `evacuation_centers` DROP FOREIGN KEY `{$fk->CONSTRAINT_NAME}`");
            }
        }

        $dropCols = array_values(array_filter([
            'current_event_id',
            'center_type',
            'current_occupancy',
            'contact_person',
            'contact_number',
            'notes',
        ], fn (string $col) => Schema::hasColumn('evacuation_centers', $col)));

        if ($dropCols !== []) {
            Schema::table('evacuation_centers', function (Blueprint $table) use ($dropCols): void {
                $table->dropColumn($dropCols);
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('evacuation_centers')) {
            return;
        }

        Schema::table('evacuation_centers', function (Blueprint $table): void {
            if (! Schema::hasColumn('evacuation_centers', 'current_event_id')) {
                $table->string('current_event_id', 255)->nullable();
            }
            if (! Schema::hasColumn('evacuation_centers', 'center_type')) {
                $table->string('center_type', 80)->nullable();
            }
            if (! Schema::hasColumn('evacuation_centers', 'current_occupancy')) {
                $table->integer('current_occupancy')->nullable()->default(0);
            }
            if (! Schema::hasColumn('evacuation_centers', 'contact_person')) {
                $table->string('contact_person', 150)->nullable();
            }
            if (! Schema::hasColumn('evacuation_centers', 'contact_number')) {
                $table->string('contact_number', 30)->nullable();
            }
            if (! Schema::hasColumn('evacuation_centers', 'notes')) {
                $table->text('notes')->nullable();
            }
        });
    }
};
