<?php

namespace App\Services\Mobile;

use App\Models\ResourceRequest;
use App\Models\ResourceRequestStatus;
use App\Support\RequestSchema as Schema;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class RescuerMobileResourceRequestWorkflow
{
    public function __construct(private RescuerMobileSupport $support) {}

    public function store(Request $request): JsonResponse
    {
        if (! Schema::hasTable('resource_requests')) {
            return $this->missingTableResponse('resource_requests');
        }

        $evacRules = ['required_without:location', 'nullable', 'string', 'max:255'];
        if (Schema::hasTable('evacuation_centers')) {
            $evacRules[] = Rule::exists('evacuation_centers', 'evacuation_center_id');
        }

        $urgencyRules = ['nullable', 'string', 'max:50'];
        if (Schema::hasTable('urgency_levels') && Schema::hasColumn('resource_requests', 'urgency_id')) {
            $urgencyRules[] = Rule::exists('urgency_levels', 'urgency_key');
        }

        $validated = $request->validate([
            'evacuation_center_id' => $evacRules,
            'location' => ['required_without:evacuation_center_id', 'nullable', 'string', 'min:3', 'max:255'],
            'cluster' => ['nullable', 'string', 'max:100'],
            'category' => ['required_without:request_category', 'nullable', Rule::in(['resource', 'personnel', 'vehicle'])],
            'request_category' => ['required_without:category', 'nullable', Rule::in(['resource', 'personnel', 'vehicle'])],
            'resource_type' => ['required', 'string', 'min:2', 'max:100'],
            'item_name' => ['nullable', 'string', 'max:150'],
            'quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'unit' => ['required', 'string', 'min:2', 'max:50'],
            'description' => ['required', 'string', 'min:5', 'max:1000'],
            'urgency_key' => $urgencyRules,
        ], [
            'evacuation_center_id.required_without' => 'Evacuation center location is required.',
            'evacuation_center_id.exists' => 'Select a valid evacuation center.',
            'location.required_without' => 'Location is required.',
            'category.required_without' => 'Request type is required.',
            'request_category.required_without' => 'Request type is required.',
            'resource_type.required' => 'Need/category is required.',
            'quantity.required' => 'Quantity is required.',
            'unit.required' => 'Unit is required.',
            'description.required' => 'Reason or field note is required.',
        ]);

        $user = $request->user();
        $responder = $this->support->responderForUser($user);
        $activeEvent = $this->support->activeEvent();
        $now = now();
        $requestId = $this->nextRequestId();

        $evacuationCenterId = trim((string) ($validated['evacuation_center_id'] ?? '')) ?: null;
        $destinationLabel = trim((string) ($validated['location'] ?? '')) ?: null;

        if (Schema::hasTable('evacuation_centers')) {
            if ($evacuationCenterId) {
                $centerName = DB::table('evacuation_centers')
                    ->where('evacuation_center_id', $evacuationCenterId)
                    ->value('name');
                if ($centerName) {
                    $destinationLabel = $centerName;
                }
            } elseif ($destinationLabel) {
                $matchedId = DB::table('evacuation_centers')
                    ->whereRaw('LOWER(TRIM(name)) = ?', [strtolower($destinationLabel)])
                    ->value('evacuation_center_id');
                if ($matchedId) {
                    $evacuationCenterId = $matchedId;
                }
            }
        }

        $typeId = ResourceRequest::resolveTypeId(
            null,
            $validated['resource_type'] ?? null,
            $validated['category'] ?? $validated['request_category'] ?? null
        );
        $itemName = $validated['item_name'] ?? null;
        if (($itemName === null || trim((string) $itemName) === '') && ! empty($validated['resource_type'])) {
            $itemName = $validated['resource_type'];
        }

        ResourceRequest::create($this->support->filterColumns('resource_requests', [
            'request_id' => $requestId,
            'request_source' => 'rescuer_mobile',
            'source_reference' => $activeEvent->event_id ?? null,
            'destination' => $destinationLabel,
            'evacuation_center_id' => $evacuationCenterId,
            'requested_by' => $user?->user_id,
            'handled_by' => $user?->user_id,
            'resource_type_id' => $typeId,
            'resource_type' => $validated['resource_type'],
            'category' => $validated['category'] ?? $validated['request_category'] ?? null,
            'item_name' => $itemName,
            'quantity' => $validated['quantity'],
            'unit' => $validated['unit'] ?? null,
            'description' => $this->description($validated),
            'status_id' => $this->statusId('needs_validation'),
            'validation_status' => 'needs_validation',
            'created_at' => $now,
            'updated_at' => $now,
        ]));

        $this->support->writeAuditLog($request, 'mobile_resource_request', 'resource_requests', $requestId, $validated);

        return response()->json([
            'message' => 'Resource request submitted for HQ validation.',
            'data' => ['request_id' => $requestId],
        ], 201);
    }

    public function cancel(Request $request, string $requestId): JsonResponse
    {
        if (! Schema::hasTable('resource_requests')) {
            return $this->missingTableResponse('resource_requests');
        }

        $query = ResourceRequest::query()->where('request_id', $requestId);

        if (Schema::hasColumn('resource_requests', 'handled_by')) {
            $query->where('handled_by', $request->user()?->user_id);
        }

        $resourceRequest = $query->first();

        if (! $resourceRequest) {
            return response()->json(['message' => 'Resource request was not found for your account.'], 404);
        }

        if (($resourceRequest->validation_status ?? '') !== 'needs_validation') {
            return response()->json(['message' => 'Only requests still waiting for validation can be cancelled from mobile.'], 409);
        }

        ResourceRequest::query()
            ->where('request_id', $requestId)
            ->update($this->support->filterColumns('resource_requests', [
                'validation_status' => 'cancelled',
                'status_id' => $this->statusId('cancelled'),
                'updated_at' => now(),
            ]));

        $this->support->writeAuditLog($request, 'mobile_cancel_resource_request', 'resource_requests', $requestId, [
            'validation_status' => 'cancelled',
        ]);

        return response()->json(['message' => 'Resource request cancelled.']);
    }

    private function nextRequestId(): string
    {
        do {
            $requestId = 'RR-'.now()->format('Y').'-'.strtoupper(Str::random(6));
        } while (Schema::hasTable('resource_requests') && ResourceRequest::query()->where('request_id', $requestId)->exists());

        return $requestId;
    }

    private function statusId(string $statusKey): ?int
    {
        if (! Schema::hasTable('resource_request_status')) {
            return null;
        }

        $id = ResourceRequestStatus::query()->where('status_key', $statusKey)->value('status_id');
        if ($id !== null) {
            return (int) $id;
        }

        if ($statusKey === 'needs_validation') {
            $pendingId = ResourceRequestStatus::query()->where('status_key', 'pending')->value('status_id');
            return $pendingId !== null ? (int) $pendingId : null;
        }

        return null;
    }

    private function description(array $validated): ?string
    {
        $description = trim((string) ($validated['description'] ?? ''));

        return $description !== '' ? $description : null;
    }

    private function missingTableResponse(string $table): JsonResponse
    {
        return response()->json([
            'message' => 'The required '.$table.' table is not available in the current database.',
        ], 503);
    }
}
