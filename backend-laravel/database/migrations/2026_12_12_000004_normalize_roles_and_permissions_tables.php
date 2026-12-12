<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const CANONICAL_PERMISSIONS = [
        ['permission_key' => 'module:dashboard', 'category' => 'web_module', 'label' => 'Dashboard'],
        ['permission_key' => 'module:geospatial_analytics', 'category' => 'web_module', 'label' => 'Geospatial & Analytics'],
        ['permission_key' => 'module:response_operations', 'category' => 'web_module', 'label' => 'Response Operations'],
        ['permission_key' => 'module:resources_requests', 'category' => 'web_module', 'label' => 'Resource Requests'],
        ['permission_key' => 'module:reports_documentation', 'category' => 'web_module', 'label' => 'Reports & Documentation'],
        ['permission_key' => 'module:personnel_access', 'category' => 'web_module', 'label' => 'Personnel & Access Management'],
        ['permission_key' => 'module:profile', 'category' => 'web_module', 'label' => 'Profile'],
        ['permission_key' => 'module:notifications', 'category' => 'web_module', 'label' => 'Notifications'],
        ['permission_key' => 'module:inquiries', 'category' => 'web_module', 'label' => 'Landing Inquiries'],
        ['permission_key' => 'module:field_assignments', 'category' => 'web_module', 'label' => 'Field Assignments'],
        ['permission_key' => 'capability:manage_personnel', 'category' => 'capability', 'label' => 'Manage Personnel'],
        ['permission_key' => 'capability:approve_requests', 'category' => 'capability', 'label' => 'Approve Requests'],
    ];

    public function up(): void
    {
        if (! Schema::hasTable('roles')) {
            return;
        }

        $isMysql = DB::getDriverName() === 'mysql';

        if (! Schema::hasTable('permissions')) {
            Schema::create('permissions', function (Blueprint $table) use ($isMysql): void {
                if ($isMysql) {
                    $table->charset = 'utf8mb4';
                    $table->collation = 'utf8mb4_0900_ai_ci';
                }

                $table->increments('permission_id');
                $table->string('permission_key', 100)->unique('uk_permissions_key');
                $table->string('category', 50)->index('idx_permissions_category');
                $table->string('label', 150);
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('role_permissions')) {
            Schema::create('role_permissions', function (Blueprint $table) use ($isMysql): void {
                if ($isMysql) {
                    $table->charset = 'utf8mb4';
                    $table->collation = 'utf8mb4_0900_ai_ci';
                }

                $table->integer('role_id');
                $table->unsignedInteger('permission_id');
                $table->timestamp('created_at')->nullable();

                $table->primary(['role_id', 'permission_id']);
                $table->index('permission_id', 'idx_role_permissions_permission');

                if (Schema::hasColumn('roles', 'role_id')) {
                    $table->foreign('role_id', 'fk_role_permissions_role')
                        ->references('role_id')
                        ->on('roles')
                        ->cascadeOnDelete()
                        ->cascadeOnUpdate();
                }

                $table->foreign('permission_id', 'fk_role_permissions_permission')
                    ->references('permission_id')
                    ->on('permissions')
                    ->cascadeOnDelete()
                    ->cascadeOnUpdate();
            });
        }

        $now = now();
        foreach (self::CANONICAL_PERMISSIONS as $perm) {
            DB::table('permissions')->updateOrInsert(
                ['permission_key' => $perm['permission_key']],
                [
                    'category'   => $perm['category'],
                    'label'      => $perm['label'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]
            );
        }

        $permIds = DB::table('permissions')->pluck('permission_id', 'permission_key')->all();

        if (Schema::hasColumn('roles', 'name') && Schema::hasColumn('roles', 'role_name')) {
            $rolesToSync = DB::table('roles')
                ->where(function ($q): void {
                    $q->whereNull('role_name')->orWhere('role_name', '');
                })
                ->whereNotNull('name')
                ->where('name', '!=', '')
                ->get(['role_id', 'name']);

            foreach ($rolesToSync as $r) {
                DB::table('roles')->where('role_id', $r->role_id)->update(['role_name' => $r->name]);
            }
        }

        $hasWebModules = Schema::hasColumn('roles', 'web_modules');
        $hasManage = Schema::hasColumn('roles', 'can_manage_personnel');
        $hasApprove = Schema::hasColumn('roles', 'can_approve_requests');

        if ($hasWebModules || $hasManage || $hasApprove) {
            $roles = DB::table('roles')->get();
            foreach ($roles as $role) {
                if ($hasWebModules && $role->web_modules !== null) {
                    $modules = is_string($role->web_modules) ? json_decode($role->web_modules, true) : (array) $role->web_modules;
                    if (is_array($modules)) {
                        foreach ($modules as $mod) {
                            $modKey = 'module:' . trim((string) $mod);
                            if (! isset($permIds[$modKey])) {
                                $permIds[$modKey] = DB::table('permissions')->insertGetId([
                                    'permission_key' => $modKey,
                                    'category'       => 'web_module',
                                    'label'          => ucwords(str_replace('_', ' ', (string) $mod)),
                                    'created_at'     => $now,
                                    'updated_at'     => $now,
                                ]);
                            }
                            DB::table('role_permissions')->updateOrInsert(
                                ['role_id' => $role->role_id, 'permission_id' => $permIds[$modKey]],
                                ['created_at' => $now]
                            );
                        }
                    }
                }

                if ($hasManage && (int) $role->can_manage_personnel === 1 && isset($permIds['capability:manage_personnel'])) {
                    DB::table('role_permissions')->updateOrInsert(
                        ['role_id' => $role->role_id, 'permission_id' => $permIds['capability:manage_personnel']],
                        ['created_at' => $now]
                    );
                }

                if ($hasApprove && (int) $role->can_approve_requests === 1 && isset($permIds['capability:approve_requests'])) {
                    DB::table('role_permissions')->updateOrInsert(
                        ['role_id' => $role->role_id, 'permission_id' => $permIds['capability:approve_requests']],
                        ['created_at' => $now]
                    );
                }
            }
        }

        $columnsToDrop = array_values(array_filter(
            ['name', 'web_modules', 'can_manage_personnel', 'can_approve_requests'],
            fn (string $col): bool => Schema::hasColumn('roles', $col)
        ));

        if (! empty($columnsToDrop)) {
            Schema::table('roles', function (Blueprint $table) use ($columnsToDrop): void {
                $table->dropColumn($columnsToDrop);
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('roles')) {
            return;
        }

        Schema::table('roles', function (Blueprint $table): void {
            if (! Schema::hasColumn('roles', 'name')) {
                $table->string('name', 255)->nullable();
            }
            if (! Schema::hasColumn('roles', 'web_modules')) {
                $table->json('web_modules')->nullable();
            }
            if (! Schema::hasColumn('roles', 'can_manage_personnel')) {
                $table->boolean('can_manage_personnel')->nullable();
            }
            if (! Schema::hasColumn('roles', 'can_approve_requests')) {
                $table->boolean('can_approve_requests')->nullable();
            }
        });

        $roles = DB::table('roles')->get(['role_id', 'role_name', 'base_role_key']);
        foreach ($roles as $r) {
            DB::table('roles')->where('role_id', $r->role_id)->update(['name' => $r->role_name]);
        }

        if (Schema::hasTable('role_permissions') && Schema::hasTable('permissions')) {
            $links = DB::table('role_permissions as rp')
                ->join('permissions as p', 'p.permission_id', '=', 'rp.permission_id')
                ->get(['rp.role_id', 'p.permission_key', 'p.category']);

            $byRole = $links->groupBy('role_id');

            foreach ($roles as $role) {
                $perms = $byRole->get($role->role_id, collect());
                if ($role->base_role_key === null && $perms->isEmpty()) {
                    continue;
                }
                $modules = $perms->where('category', 'web_module')
                    ->map(fn ($p) => preg_replace('/^module:/', '', (string) $p->permission_key))
                    ->values()
                    ->all();
                $canManage = $perms->contains('permission_key', 'capability:manage_personnel') ? 1 : 0;
                $canApprove = $perms->contains('permission_key', 'capability:approve_requests') ? 1 : 0;

                DB::table('roles')->where('role_id', $role->role_id)->update([
                    'web_modules'          => json_encode($modules),
                    'can_manage_personnel' => $canManage,
                    'can_approve_requests' => $canApprove,
                ]);
            }
        }

        Schema::dropIfExists('role_permissions');
        Schema::dropIfExists('permissions');
    }
};
