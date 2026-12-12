<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('addresses')) {
            return;
        }

        $columnsToDrop = array_values(array_filter(
            ['street_address', 'barangay_name', 'purok_sitio', 'zip_code', 'full_address'],
            fn (string $col): bool => Schema::hasColumn('addresses', $col)
        ));

        if (! empty($columnsToDrop)) {
            Schema::table('addresses', function (Blueprint $table) use ($columnsToDrop): void {
                $table->dropColumn($columnsToDrop);
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('addresses')) {
            return;
        }

        Schema::table('addresses', function (Blueprint $table): void {
            if (! Schema::hasColumn('addresses', 'street_address')) $table->integer('street_address')->nullable();
            if (! Schema::hasColumn('addresses', 'barangay_name')) $table->string('barangay_name', 255)->nullable();
            if (! Schema::hasColumn('addresses', 'purok_sitio')) $table->string('purok_sitio', 255)->nullable();
            if (! Schema::hasColumn('addresses', 'zip_code')) $table->string('zip_code', 50)->nullable();
            if (! Schema::hasColumn('addresses', 'full_address')) $table->string('full_address', 500)->nullable();
        });
    }
};
