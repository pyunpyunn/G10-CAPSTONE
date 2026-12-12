<?php

namespace App\Models;

use App\Support\RequestSchema as Schema;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

class Role extends Model
{
    protected $primaryKey = 'role_id';

    public $timestamps = false;

    protected $fillable = [
        'role_key',
        'role_name',
        'base_role_key',
    ];

    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'role_id', 'role_id');
    }

    public function permissions(): BelongsToMany
    {
        return $this->belongsToMany(
            Permission::class,
            'role_permissions',
            'role_id',
            'permission_id',
            'role_id',
            'permission_id'
        );
    }

    public function hasPermission(string $permissionKey): bool
    {
        return $this->resolvedPermissions()->contains('permission_key', $permissionKey);
    }

    /**
     * Normalized web module keys resolved from role_permissions (category = 'web_module').
     *
     * @return array<int, string>|null
     */
    public function getWebModulesAttribute(): ?array
    {
        if (! $this->usesNormalizedPermissions()) {
            if (! array_key_exists('web_modules', $this->attributes) || $this->attributes['web_modules'] === null) {
                return null;
            }
            $raw = $this->attributes['web_modules'];
            return is_string($raw) ? (json_decode($raw, true) ?: []) : (array) $raw;
        }

        $perms = $this->resolvedPermissions();
        if (empty($this->attributes['base_role_key']) && $perms->isEmpty()) {
            return null;
        }

        return $perms
            ->where('category', 'web_module')
            ->map(fn (Permission $p): string => preg_replace('/^module:/', '', (string) $p->permission_key))
            ->values()
            ->all();
    }

    public function getCanManagePersonnelAttribute(): ?bool
    {
        if (! $this->usesNormalizedPermissions()) {
            if (! array_key_exists('can_manage_personnel', $this->attributes) || $this->attributes['can_manage_personnel'] === null) {
                return null;
            }
            return (bool) $this->attributes['can_manage_personnel'];
        }

        $perms = $this->resolvedPermissions();
        if (empty($this->attributes['base_role_key']) && $perms->isEmpty()) {
            return null;
        }

        return $perms->contains('permission_key', 'capability:manage_personnel');
    }

    public function getCanApproveRequestsAttribute(): ?bool
    {
        if (! $this->usesNormalizedPermissions()) {
            if (! array_key_exists('can_approve_requests', $this->attributes) || $this->attributes['can_approve_requests'] === null) {
                return null;
            }
            return (bool) $this->attributes['can_approve_requests'];
        }

        $perms = $this->resolvedPermissions();
        if (empty($this->attributes['base_role_key']) && $perms->isEmpty()) {
            return null;
        }

        return $perms->contains('permission_key', 'capability:approve_requests');
    }

    private function usesNormalizedPermissions(): bool
    {
        return Schema::hasTable('permissions') && Schema::hasTable('role_permissions');
    }

    private function resolvedPermissions(): Collection
    {
        if (! $this->exists || ! $this->usesNormalizedPermissions()) {
            return collect();
        }

        if (! $this->relationLoaded('permissions')) {
            $this->load('permissions');
        }

        return $this->getRelation('permissions');
    }
}
