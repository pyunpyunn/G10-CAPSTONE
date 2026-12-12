<?php

namespace App\Queries;

use App\Models\AuditLog;
use App\Models\DisasterBroadcast;
use App\Models\ResourceRequest;
use App\Support\RequestSchema as Schema;
use Illuminate\Http\Request;
use Illuminate\Support\LazyCollection;

class NotificationQuery
{
    public function feedSources(): array
    {
        // Eloquent collections and their models must stay outside the shared serialized cache.
        $sources = $this->sourceRecords();
        app(\App\Services\Web\NotificationArchive::class)->sync($sources);
        return $sources;
    }

    public function sourceRecords(bool $history = false): array
    {
        return [
            'advisories' => Schema::hasTable('official_advisories') ? \Illuminate\Support\Facades\DB::table('official_advisories')->whereNotNull('fingerprint')->whereNotNull('created_at')->select(['advisory_id as id', 'source', 'fingerprint', 'title', 'body', 'source_url', 'created_at'])->orderByDesc('created_at')->when(! $history, fn ($q) => $q->limit(100))->get() : collect(),
            'requests' => Schema::hasTable('resource_requests') ? ResourceRequest::query()
                ->from('resource_requests as rr')
                ->leftJoin('resource_request_types as rrt', 'rrt.type_id', '=', 'rr.resource_type_id')
                ->when(ResourceRequest::latestValidationSubquery(), fn ($q, $sub) => $q->leftJoinSub($sub, 'rv_latest', 'rv_latest.request_id', '=', 'rr.request_id'))
                ->whereNotNull('rr.created_at')
                ->where(fn ($q) => $q->whereNull('rr.validation_status')->orWhereIn('rr.validation_status', ['needs_validation', 'pending']))
                ->select([
                    'rr.request_id',
                    'rr.request_source',
                    'rr.source_reference',
                    'rrt.category as category',
                    'rr.resource_type_id',
                    'rr.destination',
                    'rr.evacuation_center_id',
                    'rr.requested_by',
                    'rr.handled_by',
                    \Illuminate\Support\Facades\DB::raw('COALESCE(rrt.type_label, rr.item_name) as resource_type'),
                    'rr.item_name',
                    'rr.quantity',
                    'rr.unit',
                    'rr.description',
                    'rr.status_id',
                    'rr.validation_status',
                    \Illuminate\Support\Facades\DB::raw(Schema::hasTable('request_validations') ? 'rv_latest.validation_notes' : 'NULL as validation_notes'),
                    \Illuminate\Support\Facades\DB::raw(Schema::hasTable('request_validations') ? 'COALESCE(rv_latest.validated_by_user_id, rr.handled_by) as validated_by_user_id' : 'rr.handled_by as validated_by_user_id'),
                    \Illuminate\Support\Facades\DB::raw(Schema::hasTable('request_validations') ? 'rv_latest.validated_at' : 'NULL as validated_at'),
                    'rr.released_for_tracking_at',
                    'rr.tracking_reference',
                    'rr.created_at',
                    'rr.updated_at',
                ])
                ->orderByDesc('rr.created_at')
                ->get() : collect(),
            'broadcasts' => Schema::hasTable('disaster_broadcasts') ? DisasterBroadcast::query()->with('severity')->whereNotNull('sent_at')->orderByDesc('sent_at')->when(! $history, fn ($q) => $q->limit(200))->get() : collect(),
            'audit' => Schema::hasTable('audit_logs') ? AuditLog::query()->whereNotNull('created_at')->where('reference_table', 'responder_assignments')->whereIn('module', ['rescue_dispatch', 'rescuer_mobile'])->whereIn('action', ['create_dispatch', 'update_dispatch', 'complete_dispatch', 'mobile_update_assignment'])->orderByDesc('created_at')->when(! $history, fn ($q) => $q->limit(200))->get() : collect(),
        ];
    }

    public function savedViewRows(Request $request): ?LazyCollection
    {
        if (! Schema::hasTable('audit_logs') || ! $request->user()) {
            return null;
        }

        return AuditLog::query()->where('user_id', $request->user()->user_id)->where('module', 'notifications')
            ->whereIn('action', ['mark_read', 'delete_selected', 'clear_all'])
            ->select(['audit_log_id', 'action', 'new_values', 'created_at'])->lazyById(500, 'audit_log_id');
    }
}
