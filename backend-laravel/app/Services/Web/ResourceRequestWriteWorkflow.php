<?php

namespace App\Services\Web;

use App\Models\AuditLog;
use App\Models\ResourceRequest;
use App\Presenters\ResourceRequestPresenter;
use App\Queries\ResourceRequestQuery;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Support\RequestSchema as Schema;

class ResourceRequestWriteWorkflow
{
    public function __construct(private \App\Services\Shared\TrackingAidForwardingService $trackingAid, private ResourceRequestQuery $query, private ResourceRequestPresenter $presenter) {}

    public function create(Request $request, array $v, ?object $event): array
    {
        return DB::transaction(function () use ($request, $v, $event): array {
            $now = now();
            $id = $this->query->nextRequestId();
            $typeId = ResourceRequest::resolveTypeId(
                isset($v['resource_type_id']) ? (int) $v['resource_type_id'] : null,
                $v['resource_type'] ?? null,
                $v['category'] ?? null
            );
            $itemName = $v['item_name'] ?? null;
            if (($itemName === null || trim((string) $itemName) === '') && ! empty($v['resource_type']) && empty($v['resource_type_id'])) {
                $itemName = $v['resource_type'];
            }
            $values = [
                'request_id' => $id,
                'request_source' => $v['request_source'],
                'source_reference' => $v['source_reference'] ?? $event?->event_id ?? 'EVT-20260827-RTR1DM',
                'evacuation_center_id' => $v['evacuation_center_id'] ?? null,
                'requested_by' => $v['requested_by'],
                'handled_by' => $request->user()?->user_id,
                'resource_type_id' => $typeId,
                'item_name' => $itemName,
                'quantity' => (int) $v['quantity'],
                'unit' => $v['unit'] ?? 'units',
                'description' => $v['description'] ?? null,
                'destination' => $v['destination'] ?? null,
                'status_id' => $this->query->statusId('needs_validation'),
                'validation_status' => 'needs_validation',
                'released_for_tracking_at' => null,
                'tracking_reference' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ];
            if (Schema::hasColumn('resource_requests', 'resource_type')) {
                $values['resource_type'] = $v['resource_type'] ?? $itemName ?? 'Resource';
            }
            (new ResourceRequest())->forceFill($values)->save();
            $this->trackingAid->deductStock($itemName, $v['sku'] ?? null, (int) $v['quantity'], $id);
            $result = $this->format($this->query->find($id), true);
            $this->audit($request, 'create', $id, null, $result);

            return $result;
        });
    }

    public function update(Request $request, ResourceRequest $row, string $id, array $v): array
    {
        return DB::transaction(function () use ($request, $row, $id, $v): array {
            $old = $this->format($this->query->find($id), true);
            $oldQty = (int) $row->quantity;
            $newQty = (int) $v['quantity'];
            if ($newQty > $oldQty) {
                $this->trackingAid->deductStock($v['item_name'] ?? $row->item_name, $v['sku'] ?? null, $newQty - $oldQty, $id);
            } elseif ($newQty < $oldQty) {
                $this->trackingAid->restoreStock($v['item_name'] ?? $row->item_name, $v['sku'] ?? null, $oldQty - $newQty, $id);
            }
            $typeId = ResourceRequest::resolveTypeId(
                isset($v['resource_type_id']) ? (int) $v['resource_type_id'] : $row->resource_type_id,
                $v['resource_type'] ?? null,
                $v['category'] ?? null
            );
            $fill = [
                'request_source' => $v['request_source'],
                'source_reference' => $v['source_reference'] ?? null,
                'evacuation_center_id' => $v['evacuation_center_id'] ?? null,
                'requested_by' => $v['requested_by'],
                'resource_type_id' => $typeId,
                'item_name' => $v['item_name'] ?? null,
                'quantity' => $newQty,
                'unit' => $v['unit'] ?? 'units',
                'description' => $v['description'] ?? null,
                'destination' => $v['destination'] ?? $row->destination,
                'updated_at' => now(),
            ];
            $statusKey = null;
            if (! empty($v['validation_status'])) {
                $statusKey = $this->presenter->statusKey($v['validation_status']);
                $fill['validation_status'] = $statusKey;
                $fill['status_id'] = $this->query->statusId($statusKey) ?? $row->status_id;
            }
            $row->fill($fill);
            $row->save();
            if (array_key_exists('validation_notes', $v) && trim((string) ($v['validation_notes'] ?? '')) !== '') {
                $this->query->insertValidation(
                    $id,
                    $statusKey ?? ($row->validation_status ?: 'needs_validation'),
                    $request->user()?->user_id,
                    $v['validation_notes'],
                    null,
                    null,
                    now()
                );
            }
            $updated = $this->format($this->query->find($id), true);
            $this->audit($request, 'update', $id, $old, $updated);

            return $updated;
        }, 3);
    }

    public function validate(Request $request, string $id, object $row, array $v): array
    {
        return DB::transaction(function () use ($request, $id, $row, $v): array {
            $now = now();
            $status = $this->presenter->statusKey($v['validation_status']);
            $old = $this->format($row, true);
            ResourceRequest::query()->where('request_id', $id)->update([
                'validation_status' => $status,
                'handled_by' => $request->user()?->user_id,
                'status_id' => $this->query->statusId($status) ?? $row->status_id,
                'updated_at' => $now,
            ]);
            $this->trackingAid->syncRequestStatus($id, $status, $now);
            if ($status === 'cancelled' || $status === 'returned') {
                $this->trackingAid->restoreStock($row->item_name ?? null, null, (int) $row->quantity, $id);
            }
            $this->query->insertValidation($id, $status, $request->user()?->user_id, $v['validation_notes'] ?? null, $v['missing_information'] ?? null, $v['duplicate_request_id'] ?? null, $now);
            $result = $this->format($this->query->find($id), true);
            $this->audit($request, 'validate', $id, $old, $result);

            return $result;
        }, 3);
    }

    public function cancelRequest(Request $request, string $id, object $row, array $v): array
    {
        return DB::transaction(function () use ($request, $id, $row, $v): array {
            $now = now();
            $old = $this->format($row, true);
            $notes = $v['validation_notes'] ?? 'Request cancelled by HQ.';
            ResourceRequest::query()->where('request_id', $id)->update([
                'validation_status' => 'cancelled',
                'handled_by' => $request->user()?->user_id,
                'status_id' => $this->query->statusId('cancelled'),
                'updated_at' => $now,
            ]);
            $this->trackingAid->syncRequestStatus($id, 'cancelled', $now);
            $this->trackingAid->restoreStock($row->item_name ?? null, null, (int) $row->quantity, $id);
            $this->query->insertValidation($id, 'cancelled', $request->user()?->user_id, $notes, null, null, $now);
            $result = $this->format($this->query->find($id), true);
            $this->audit($request, 'cancel', $id, $old, $result);

            return $result;
        }, 3);
    }

    public function returnRequest(Request $request, string $id, object $row, array $v): array
    {
        return DB::transaction(function () use ($request, $id, $row, $v): array {
            $now = now();
            $old = $this->format($row, true);
            ResourceRequest::query()->where('request_id', $id)->update([
                'validation_status' => 'returned',
                'handled_by' => $request->user()?->user_id,
                'status_id' => $this->query->statusId('returned'),
                'updated_at' => $now,
            ]);
            $this->trackingAid->syncRequestStatus($id, 'returned', $now);
            $this->trackingAid->restoreStock($row->item_name ?? null, null, (int) $row->quantity, $id);
            $this->query->insertValidation($id, 'returned', $request->user()?->user_id, $v['validation_notes'], $v['missing_information'] ?? null, $v['duplicate_request_id'] ?? null, $now);
            $result = $this->format($this->query->find($id), true);
            $this->audit($request, 'return', $id, $old, $result);

            return $result;
        }, 3);
    }

    public function deductStock(?string $itemName, ?string $sku, int $quantity, ?string $id = null): array
    {
        return $this->trackingAid->deductStock($itemName, $sku, $quantity, $id);
    }

    public function restoreStock(?string $itemName, ?string $sku, int $quantity, ?string $id = null): array
    {
        return $this->trackingAid->restoreStock($itemName, $sku, $quantity, $id);
    }

    public function complete(Request $request, string $id, object $row, array $v): array
    {
        return DB::transaction(function () use ($request, $id, $row, $v): array {
            $now = now();
            $old = $this->format($row, true);
            ResourceRequest::query()->where('request_id', $id)->update([
                'validation_status' => 'fulfilled',
                'handled_by' => $request->user()?->user_id,
                'status_id' => $this->query->statusId('fulfilled'),
                'updated_at' => $now,
            ]);
            $this->trackingAid->syncRequestStatus($id, 'fulfilled', $now);
            $this->query->insertValidation($id, 'fulfilled', $request->user()?->user_id, $v['validation_notes'] ?? ($row->validation_notes ?? 'Request marked completed by HQ.'), null, null, $now);
            $result = $this->format($this->query->find($id), true);
            $this->audit($request, 'complete', $id, $old, $result);

            return $result;
        }, 3);
    }

    public function forward(Request $request, string $id, object $row, array $v): array
    {
        return DB::transaction(function () use ($request, $id, $row, $v): array {
            $now = now();
            $old = $this->format($row, true);
            $given = trim((string) ($v['tracking_reference'] ?? ''));
            $ref = $given !== '' ? $given : ($row->tracking_reference ?: $this->query->nextTrackingReference());
            $notes = $v['validation_notes'] ?? ($row->validation_notes ?? 'Verified request forwarded to TrackingAid.');
            $this->trackingAid->forwardRequest($row, $ref, $request->user(), $notes);
            ResourceRequest::query()->where('request_id', $id)->update([
                'validation_status' => 'forwarded',
                'handled_by' => $request->user()?->user_id,
                'status_id' => $this->query->statusId('forwarded'),
                'released_for_tracking_at' => $row->released_for_tracking_at ?: $now,
                'tracking_reference' => $ref,
                'updated_at' => $now,
            ]);
            $this->query->insertValidation($id, 'forwarded', $request->user()?->user_id, $notes, null, null, $now);
            $result = $this->format($this->query->find($id), true);
            $this->audit($request, 'forward', $id, $old, $result);

            return $result;
        }, 3);
    }

    public function auditExternal(Request $request, string $action, string $id, mixed $result): void
    {
        $this->audit($request, $action, $id, null, $result);
    }

    private function format(?object $row, bool $details = false): ?array
    {
        $history = $details && $row ? $this->query->validationHistory($row->request_id) : [];

        return $this->presenter->format($row, $details, $history);
    }

    private function audit(Request $r, string $action, string $id, mixed $old, mixed $new): void
    {
        if (! Schema::hasTable('audit_logs')) {
            return;
        }
        AuditLog::query()->create([
            'user_id' => $r->user()?->user_id,
            'role_key' => $r->user()?->role?->role_key,
            'module' => 'resources_requests',
            'action' => $action,
            'reference_table' => 'resource_requests',
            'reference_id' => $id,
            'old_values' => $old ? json_encode($old, JSON_UNESCAPED_SLASHES) : null,
            'new_values' => $new ? json_encode($new, JSON_UNESCAPED_SLASHES) : null,
            'ip_address' => $r->ip(),
            'user_agent' => substr((string) $r->userAgent(), 0, 255),
            'created_at' => now(),
        ]);
    }
}
