<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('users') || ! Schema::hasColumn('users', 'name')) {
            return;
        }

        // 1. Backfill first_name / last_name for any row that only had name populated
        if (Schema::hasColumn('users', 'first_name') && Schema::hasColumn('users', 'last_name')) {
            $idColumn = Schema::hasColumn('users', 'user_id') ? 'user_id' : 'id';
            $rows = DB::table('users')
                ->whereNotNull('name')
                ->where('name', '!=', '')
                ->where(function ($q): void {
                    $q->whereNull('first_name')->orWhere('first_name', '');
                })
                ->where(function ($q): void {
                    $q->whereNull('last_name')->orWhere('last_name', '');
                })
                ->get([$idColumn, 'name']);

            foreach ($rows as $row) {
                $parts = preg_split('/\s+/', trim((string) $row->name), 2);
                DB::table('users')
                    ->where($idColumn, $row->{$idColumn})
                    ->update([
                        'first_name' => $parts[0] ?? null,
                        'last_name'  => $parts[1] ?? null,
                    ]);
            }
        }

        // 2. Drop redundant derived column users.name
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('name');
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('users') || Schema::hasColumn('users', 'name')) {
            return;
        }

        Schema::table('users', function (Blueprint $table): void {
            $table->string('name', 255)->nullable();
        });

        if (Schema::hasColumn('users', 'first_name') && Schema::hasColumn('users', 'last_name')) {
            $idColumn = Schema::hasColumn('users', 'user_id') ? 'user_id' : 'id';
            $rows = DB::table('users')->get([$idColumn, 'first_name', 'last_name']);
            foreach ($rows as $row) {
                $fullName = trim(($row->first_name ?? '').' '.($row->last_name ?? ''));
                DB::table('users')
                    ->where($idColumn, $row->{$idColumn})
                    ->update(['name' => $fullName !== '' ? $fullName : null]);
            }
        }
    }
};
