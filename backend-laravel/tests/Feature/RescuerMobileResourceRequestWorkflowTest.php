<?php

namespace Tests\Feature;

use App\Models\ResourceRequest;
use App\Services\Mobile\RescuerMobileResourceRequestWorkflow;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class RescuerMobileResourceRequestWorkflowTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('users', function (Blueprint $table): void {
            $table->string('user_id')->primary();
        });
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
        (require database_path('migrations/2026_12_14_000001_seed_rescuer_resource_request_types.php'))->up();
        Schema::create('resource_requests', function (Blueprint $table): void {
            $table->string('request_id')->primary();
            $table->string('request_source')->nullable();
            $table->string('source_reference')->nullable();
            $table->string('category', 30)->nullable();
            $table->string('evacuation_center_id')->nullable();
            $table->string('requested_by')->nullable();
            $table->foreign('requested_by')->references('user_id')->on('users');
            $table->string('handled_by')->nullable();
            $table->unsignedInteger('resource_type_id');
            $table->string('resource_type')->nullable();
            $table->string('item_name')->nullable();
            $table->integer('quantity')->nullable();
            $table->string('unit')->nullable();
            $table->text('description')->nullable();
            $table->string('destination')->nullable();
            $table->integer('urgency_id')->nullable();
            $table->integer('status_id')->nullable();
            $table->string('validation_status')->nullable();
            $table->timestamps();
        });
        Schema::create('evacuation_centers', function (Blueprint $table): void {
            $table->string('evacuation_center_id')->primary();
            $table->string('name');
        });
        Schema::create('resource_request_status', function (Blueprint $table): void {
            $table->increments('status_id');
            $table->string('status_key');
        });
        Schema::create('urgency_levels', function (Blueprint $table): void {
            $table->increments('urgency_id');
            $table->string('urgency_key');
        });

        DB::table('evacuation_centers')->insert([
            ['evacuation_center_id' => 'EC-2026-001', 'name' => 'Mambaling Barangay Hall'],
        ]);
        DB::table('resource_request_status')->insert([
            ['status_id' => 1, 'status_key' => 'needs_validation'],
            ['status_id' => 2, 'status_key' => 'cancelled'],
        ]);
        DB::table('urgency_levels')->insert([
            ['urgency_id' => 1, 'urgency_key' => 'low'],
            ['urgency_id' => 2, 'urgency_key' => 'medium'],
            ['urgency_id' => 3, 'urgency_key' => 'high'],
        ]);
    }

    public function test_store_keeps_success_contract_and_persists_evacuation_center_and_clean_description(): void
    {
        $userId = 'USR-RESCUER-TEST-1';
        DB::table('users')->insert(['user_id' => $userId]);
        $request = Request::create('/api/v1/rescuer/resource-requests', 'POST', [
            'evacuation_center_id' => 'EC-2026-001',
            'category' => 'resource',
            'resource_type' => 'Water',
            'item_name' => 'Drinking water',
            'quantity' => 5,
            'unit' => 'packs',
            'description' => 'Family supply',
            'urgency_key' => 'high',
        ]);
        $request->setUserResolver(fn () => (object) [
            'user_id' => $userId,
            'full_name' => 'Test Rescuer',
            'username' => 'test.rescuer',
        ]);

        $response = app(RescuerMobileResourceRequestWorkflow::class)->store($request);
        $requestId = $response->getData(true)['data']['request_id'];

        $this->assertSame(201, $response->getStatusCode());
        $this->assertSame([
            'message' => 'Resource request submitted for HQ validation.',
            'data' => ['request_id' => $requestId],
        ], $response->getData(true));
        $this->assertMatchesRegularExpression('/^RR-\d{4}-[A-Z0-9]{6}$/', $requestId);
        $this->assertDatabaseHas('resource_requests', [
            'request_id' => $requestId,
            'request_source' => 'rescuer_mobile',
            'category' => 'resource',
            'evacuation_center_id' => 'EC-2026-001',
            'destination' => 'Mambaling Barangay Hall',
            'requested_by' => $userId,
            'resource_type' => 'Water',
            'urgency_id' => 3,
            'status_id' => 1,
            'validation_status' => 'needs_validation',
            'description' => 'Family supply',
        ]);
    }

    public function test_store_accepts_personnel_request_without_cluster_or_need_type(): void
    {
        $request = Request::create('/api/v1/rescuer/resource-requests', 'POST', [
            'evacuation_center_id' => 'EC-2026-001',
            'category' => 'personnel',
            'resource_type' => 'Personnel',
            'item_name' => 'Search and rescue team',
            'quantity' => 3,
            'unit' => 'persons',
            'description' => 'Assist with evacuation',
        ]);

        $response = app(RescuerMobileResourceRequestWorkflow::class)->store($request);
        $requestId = $response->getData(true)['data']['request_id'];

        $this->assertSame(201, $response->getStatusCode());
        $this->assertDatabaseHas('resource_requests', [
            'request_id' => $requestId,
            'category' => 'personnel',
            'evacuation_center_id' => 'EC-2026-001',
            'resource_type' => 'Personnel',
            'item_name' => 'Search and rescue team',
            'quantity' => 3,
            'unit' => 'persons',
            'description' => 'Assist with evacuation',
        ]);
    }

    public function test_store_accepts_manual_location_without_evacuation_center_id(): void
    {
        $address = '123 Example Road, Cebu City';
        $request = Request::create('/api/v1/rescuer/resource-requests', 'POST', [
            'location' => $address,
            'category' => 'resource',
            'resource_type' => 'Water',
            'item_name' => 'Drinking water',
            'quantity' => 5,
            'unit' => 'packs',
            'description' => 'Family supply',
        ]);

        $response = app(RescuerMobileResourceRequestWorkflow::class)->store($request);
        $requestId = $response->getData(true)['data']['request_id'];

        $this->assertSame(201, $response->getStatusCode());
        $this->assertDatabaseHas('resource_requests', [
            'request_id' => $requestId,
            'evacuation_center_id' => null,
            'destination' => $address,
        ]);
    }

    public function test_store_persists_selected_resource_type_in_resource_requests(): void
    {
        $request = Request::create('/api/v1/rescuer/resource-requests', 'POST', [
            'location' => 'Mambaling Barangay Hall',
            'category' => 'resource',
            'resource_type' => 'Food',
            'item_name' => 'Family food packs',
            'quantity' => 10,
            'unit' => 'packs',
            'description' => 'Food support for displaced families.',
        ]);

        $response = app(RescuerMobileResourceRequestWorkflow::class)->store($request);
        $requestId = $response->getData(true)['data']['request_id'];

        $this->assertSame(201, $response->getStatusCode());
        $this->assertDatabaseHas('resource_requests', [
            'request_id' => $requestId,
            'category' => 'resource',
            'resource_type_id' => DB::table('resource_request_types')->where('type_key', 'food')->value('type_id'),
            'resource_type' => 'Food',
            'item_name' => 'Family food packs',
        ]);
    }

    public function test_mobile_resource_type_options_resolve_to_catalog_ids(): void
    {
        foreach ([
            'Food' => 'resource',
            'Water' => 'resource',
            'Medical Supplies' => 'resource',
            'Rescue Equipment' => 'resource',
            'Clothing' => 'resource',
            'Shelter Materials' => 'resource',
            'Transport Vehicles' => 'resource',
            'Personnel' => 'personnel',
        ] as $label => $category) {
            $this->assertNotNull(ResourceRequest::resolveTypeId(null, $label, $category), $label);
        }
    }

    public function test_cancel_keeps_not_found_conflict_and_success_contracts(): void
    {
        $workflow = app(RescuerMobileResourceRequestWorkflow::class);

        $notFound = $workflow->cancel(Request::create('/api/v1/rescuer/resource-requests/MISSING', 'PATCH'), 'MISSING');
        $this->assertSame(404, $notFound->getStatusCode());
        $this->assertSame(['message' => 'Resource request was not found for your account.'], $notFound->getData(true));

        $resourceTypeId = DB::table('resource_request_types')->where('type_key', 'water')->value('type_id');

        DB::table('resource_requests')->insert([
            'request_id' => 'RR-CANCEL-1',
            'resource_type_id' => $resourceTypeId,
            'handled_by' => null,
            'validation_status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $conflict = $workflow->cancel(Request::create('/api/v1/rescuer/resource-requests/RR-CANCEL-1', 'PATCH'), 'RR-CANCEL-1');
        $this->assertSame(409, $conflict->getStatusCode());
        $this->assertSame(['message' => 'Only requests still waiting for validation can be cancelled from mobile.'], $conflict->getData(true));

        DB::table('resource_requests')->insert([
            'request_id' => 'RR-CANCEL-2',
            'resource_type_id' => $resourceTypeId,
            'handled_by' => null,
            'validation_status' => 'needs_validation',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $cancelled = $workflow->cancel(Request::create('/api/v1/rescuer/resource-requests/RR-CANCEL-2', 'PATCH'), 'RR-CANCEL-2');

        $this->assertSame(200, $cancelled->getStatusCode());
        $this->assertSame(['message' => 'Resource request cancelled.'], $cancelled->getData(true));
        $this->assertDatabaseHas('resource_requests', [
            'request_id' => 'RR-CANCEL-2',
            'validation_status' => 'cancelled',
            'status_id' => 2,
        ]);
    }
}


