<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('resource_request_types')) {
            Schema::create('resource_request_types', function (Blueprint $table): void {
                $table->increments('type_id');
                $table->string('type_key', 60)->nullable();
                $table->string('type_label', 100)->nullable();
                $table->string('category', 30)->nullable();
                $table->string('resource_type', 100)->nullable();
                $table->string('item_name', 150)->nullable();
                $table->integer('quantity')->nullable();
                $table->string('unit', 50)->nullable();
                $table->string('storage_depot', 150)->nullable();
                $table->date('exp_date')->nullable();
            });
        }

        if (Schema::hasTable('resource_requests')) {
            Schema::table('resource_requests', function (Blueprint $table): void {
                if (! Schema::hasColumn('resource_requests', 'category')) {
                    $table->string('category', 30)->nullable()->after('source_reference');
                }
                if (! Schema::hasColumn('resource_requests', 'resource_type_id')) {
                    $table->integer('resource_type_id')->nullable()->after('handled_by');
                }
                if (! Schema::hasColumn('resource_requests', 'destination')) {
                    $table->string('destination', 255)->nullable()->after('description');
                }
            });

            if (Schema::hasColumn('resource_requests', 'request_category') && Schema::hasColumn('resource_requests', 'category')) {
                DB::table('resource_requests')
                    ->whereNull('category')
                    ->whereNotNull('request_category')
                    ->update(['category' => DB::raw('request_category')]);
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('resource_requests')) {
            Schema::table('resource_requests', function (Blueprint $table): void {
                if (Schema::hasColumn('resource_requests', 'destination')) {
                    $table->dropColumn('destination');
                }
                if (Schema::hasColumn('resource_requests', 'resource_type_id')) {
                    $table->dropColumn('resource_type_id');
                }
                if (Schema::hasColumn('resource_requests', 'category')) {
                    $table->dropColumn('category');
                }
            });
        }
    }
};
