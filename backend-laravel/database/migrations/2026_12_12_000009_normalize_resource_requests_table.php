<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('resource_requests')) {
            return;
        }

        if (Schema::hasColumn('resource_requests', 'resource_type') && Schema::hasTable('resource_request_types')) {
            $missingTypes = DB::table('resource_requests')
                ->whereNull('resource_type_id')
                ->whereNotNull('resource_type')
                ->get(['request_id', 'resource_type', 'item_name']);

            $otherId = DB::table('resource_request_types')->where('type_key', 'other')->value('type_id');

            foreach ($missingTypes as $row) {
                $lower = strtolower(trim((string) $row->resource_type));
                $matchedId = DB::table('resource_request_types')
                    ->whereRaw('LOWER(TRIM(type_label)) = ?', [$lower])
                    ->orWhereRaw('LOWER(TRIM(type_key)) = ?', [$lower])
                    ->value('type_id');

                $updates = ['resource_type_id' => $matchedId ?? $otherId];
                if (! $matchedId && empty($row->item_name) && Schema::hasColumn('resource_requests', 'item_name')) {
                    $updates['item_name'] = $row->resource_type;
                }
                if ($updates['resource_type_id'] !== null) {
                    DB::table('resource_requests')->where('request_id', $row->request_id)->update($updates);
                }
            }
        }

        if (Schema::hasColumn('resource_requests', 'validated_by_user_id') && Schema::hasColumn('resource_requests', 'handled_by')) {
            DB::table('resource_requests')
                ->whereNull('handled_by')
                ->whereNotNull('validated_by_user_id')
                ->update(['handled_by' => DB::raw('validated_by_user_id')]);
        }

        if (Schema::hasTable('request_validations') && Schema::hasColumn('resource_requests', 'validated_at')) {
            $unlogged = DB::table('resource_requests as rr')
                ->where(function ($q): void {
                    $q->whereNotNull('rr.validated_at')
                        ->orWhereNotNull('rr.validation_notes')
                        ->orWhereNotNull('rr.validated_by_user_id');
                })
                ->whereNotExists(function ($sub): void {
                    $sub->selectRaw('1')
                        ->from('request_validations as rv')
                        ->whereColumn('rv.request_id', 'rr.request_id');
                })
                ->get(['rr.request_id', 'rr.validation_status', 'rr.validated_by_user_id', 'rr.handled_by', 'rr.validation_notes', 'rr.validated_at']);

            foreach ($unlogged as $row) {
                $ts = $row->validated_at ?? now();
                DB::table('request_validations')->insert([
                    'request_id' => $row->request_id,
                    'validation_status' => $row->validation_status ?: 'verified',
                    'validator_user_id' => $row->validated_by_user_id ?? $row->handled_by,
                    'validation_notes' => $row->validation_notes,
                    'missing_information' => null,
                    'duplicate_request_id' => null,
                    'validated_at' => $ts,
                    'created_at' => $ts,
                    'updated_at' => $ts,
                ]);
            }
        }

        if (DB::getDriverName() === 'mysql') {
            $fks = DB::select(
                "SELECT CONSTRAINT_NAME
                 FROM information_schema.KEY_COLUMN_USAGE
                 WHERE TABLE_SCHEMA = DATABASE()
                   AND TABLE_NAME = 'resource_requests'
                   AND COLUMN_NAME IN ('validated_by_user_id', 'urgency_id')
                   AND REFERENCED_TABLE_NAME IS NOT NULL"
            );
            foreach ($fks as $fk) {
                DB::statement("ALTER TABLE `resource_requests` DROP FOREIGN KEY `{$fk->CONSTRAINT_NAME}`");
            }
        }

        $dropCols = array_values(array_filter([
            'urgency_id',
            'resource_type',
            'category',
            'validated_by_user_id',
            'validated_at',
            'validation_notes',
        ], fn (string $col) => Schema::hasColumn('resource_requests', $col)));

        if ($dropCols !== []) {
            Schema::table('resource_requests', function (Blueprint $table) use ($dropCols): void {
                $table->dropColumn($dropCols);
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('resource_requests')) {
            return;
        }

        Schema::table('resource_requests', function (Blueprint $table): void {
            if (! Schema::hasColumn('resource_requests', 'category')) {
                $table->string('category', 30)->nullable();
            }
            if (! Schema::hasColumn('resource_requests', 'resource_type')) {
                $table->string('resource_type', 100)->nullable();
            }
            if (! Schema::hasColumn('resource_requests', 'validation_notes')) {
                $table->text('validation_notes')->nullable();
            }
            if (! Schema::hasColumn('resource_requests', 'validated_by_user_id')) {
                $table->string('validated_by_user_id', 255)->nullable();
            }
            if (! Schema::hasColumn('resource_requests', 'validated_at')) {
                $table->dateTime('validated_at')->nullable();
            }
            if (! Schema::hasColumn('resource_requests', 'urgency_id')) {
                $table->integer('urgency_id')->nullable();
            }
        });
    }
};
