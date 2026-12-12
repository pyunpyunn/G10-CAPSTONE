<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('household_members')) {
            return;
        }

        $columnsToDrop = array_values(array_filter(
            ['name', 'sex', 'gender', 'relation', 'civil_status', 'education_level', 'special_needs', 'legacy_member_id'],
            fn (string $col): bool => Schema::hasColumn('household_members', $col)
        ));

        if (! empty($columnsToDrop)) {
            Schema::table('household_members', function (Blueprint $table) use ($columnsToDrop): void {
                $table->dropColumn($columnsToDrop);
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('household_members')) {
            return;
        }

        Schema::table('household_members', function (Blueprint $table): void {
            if (! Schema::hasColumn('household_members', 'name')) $table->string('name', 255)->nullable();
            if (! Schema::hasColumn('household_members', 'sex')) $table->string('sex', 1)->nullable();
            if (! Schema::hasColumn('household_members', 'gender')) $table->string('gender', 20)->nullable();
            if (! Schema::hasColumn('household_members', 'relation')) $table->string('relation', 50)->nullable();
            if (! Schema::hasColumn('household_members', 'civil_status')) $table->string('civil_status', 50)->nullable();
            if (! Schema::hasColumn('household_members', 'education_level')) $table->string('education_level', 100)->nullable();
            if (! Schema::hasColumn('household_members', 'special_needs')) $table->string('special_needs', 50)->nullable();
            if (! Schema::hasColumn('household_members', 'legacy_member_id')) $table->string('legacy_member_id', 255)->nullable();
        });
    }
};
