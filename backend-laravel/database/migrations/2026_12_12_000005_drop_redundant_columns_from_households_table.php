<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('households')) {
            return;
        }

        if (DB::getDriverName() === 'mysql') {
            $dbName = DB::getDatabaseName();
            $idx = DB::selectOne(
                "SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'households' AND COLUMN_NAME = 'household_code' LIMIT 1",
                [$dbName]
            );
            if ($idx) {
                DB::statement("ALTER TABLE `households` DROP INDEX `{$idx->INDEX_NAME}`");
            }
        }

        $columnsToDrop = array_values(array_filter(
            ['household_code', 'household_number', 'member_count'],
            fn (string $col): bool => Schema::hasColumn('households', $col)
        ));

        if (! empty($columnsToDrop)) {
            Schema::table('households', function (Blueprint $table) use ($columnsToDrop): void {
                $table->dropColumn($columnsToDrop);
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('households')) {
            return;
        }

        Schema::table('households', function (Blueprint $table): void {
            if (! Schema::hasColumn('households', 'household_code')) {
                $table->string('household_code', 255)->nullable();
            }
            if (! Schema::hasColumn('households', 'household_number')) {
                $table->string('household_number', 255)->nullable();
            }
            if (! Schema::hasColumn('households', 'member_count')) {
                $table->unsignedInteger('member_count')->default(0);
            }
        });
    }
};
