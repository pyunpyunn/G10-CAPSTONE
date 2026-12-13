<?php

namespace Tests\Feature;

use App\Services\Mobile\RescuerFieldReportWorkflow;
use App\Queries\RescuerAssignmentQuery;
use App\Services\Mobile\RescuerAssignmentWorkflow;
use App\Services\Mobile\RescuerMobileSupport;
use App\Services\Shared\RoutingService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;
use Mockery;
use Tests\TestCase;

class RescuerAssignmentFieldReportWorkflowTest extends TestCase
{
    use \Tests\Support\DispatchLifecycleFixture;
    protected function setUp(): void
    {
        parent::setUp();
        $this->createTables();
        (require database_path('migrations/2026_11_12_000003_add_missing_count_to_responder_field_reports.php'))->up();
        DB::table('disaster_events')->insert(['event_id' => 'EVT-1', 'name' => 'Flood response', 'started_at' => now()]);
        DB::table('household_statuses')->insert([
            ['status_id' => 1, 'status_key' => 'safe', 'status_label' => 'Safe'],
            ['status_id' => 2, 'status_key' => 'needs_help', 'status_label' => 'Needs help'],
        ]);
        DB::table('member_statuses')->insert([
            ['status_id' => 1, 'status_key' => 'safe', 'status_label' => 'Safe', 'is_active' => true],
            ['status_id' => 2, 'status_key' => 'injured', 'status_label' => 'Injured', 'is_active' => true],
        ]);
        (require database_path('migrations/2026_10_24_000001_add_field_report_catalogs.php'))->up();
        DB::table('responders')->insert([
            ['responder_id' => 5, 'user_id' => 'rescuer-5'],
            ['responder_id' => 6, 'user_id' => 'rescuer-6'],
        ]);
        DB::table('responder_assignments')->insert([
            'assignment_id' => 7,
            'responder_id' => 5,
            'disaster_id' => 'EVT-1',
            'household_id' => 'HH-4',
            'status' => 'dispatched',
        ]);
        DB::table('households')->insert(['household_id' => 'HH-4', 'household_name' => 'Rivera family']);
        DB::table('household_members')->insert([
            ['member_id' => 'M-1', 'household_id' => 'HH-4', 'first_name' => 'Alex', 'last_name' => 'Rivera', 'is_household_head' => true],
            ['member_id' => 'M-2', 'household_id' => 'HH-4', 'first_name' => 'Sam', 'last_name' => 'Rivera', 'is_household_head' => false],
        ]);
        DB::table('household_disasters')->insert([
            'household_disaster_id' => 1,
            'household_id' => 'HH-4',
            'disaster_id' => 'EVT-1',
            'initial_status_id' => 1,
            'current_status_id' => 1,
        ]);
    }

    public function test_assignment_report_saves_member_assessments_and_accepts_an_identical_retry(): void
    {
        DB::table('responder_assignments')->where('assignment_id', 7)->update(['status' => 'en-route']);
        $workflow = app(RescuerFieldReportWorkflow::class);
        $first = $workflow->store($this->request($this->validPayload()));
        $firstData = $first->getData(true)['data'];
        $second = $workflow->store($this->request($this->validPayload()));

        $this->assertSame(201, $first->getStatusCode());
        $this->assertSame(201, $second->getStatusCode());
        $this->assertSame($firstData['report_id'], $second->getData(true)['data']['report_id']);
        $this->assertDatabaseCount('responder_field_reports', 1);
        $this->assertDatabaseCount('responder_field_report_members', 2);
        $this->assertDatabaseCount('household_status_logs', 1);
        $this->assertDatabaseCount('member_disaster_statuses', 2);
        $this->assertDatabaseHas('responder_field_reports', [
            'assignment_id' => 7,
            'household_id' => 'HH-4',
            'incident_type' => 'flood',
            'status_log_id' => $firstData['status_log_id'],
        ]);
        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'en-route']);

        $differentPayload = $this->validPayload();
        $differentPayload['notes'] = 'A conflicting second report.';
        try {
            app(RescuerFieldReportWorkflow::class)->store($this->request($differentPayload));
            $this->fail('Expected a different report for the same assignment to be rejected.');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }

        $assignmentWorkflow = new RescuerAssignmentWorkflow(
            Mockery::mock(RoutingService::class),
            app(RescuerMobileSupport::class),
            app(RescuerAssignmentQuery::class),
        );
        $assignmentWorkflow->updateAssignmentStatus($this->request(['status' => 'on_scene']), 7);
        $completed = $assignmentWorkflow->updateAssignmentStatus($this->request(['status' => 'completed', 'household_id' => 'HH-4', 'household_status_key' => 'safe']), 7);
        $this->assertSame('completed', $completed['assignment']->status);
    }

    public function test_assigned_rescuer_can_correct_a_saved_field_report_without_creating_duplicate_records(): void
    {
        DB::table('responder_assignments')->where('assignment_id', 7)->update(['status' => 'on_scene']);
        $workflow = app(RescuerFieldReportWorkflow::class);
        $saved = $workflow->store($this->request($this->validPayload()))->getData(true)['data'];
        $correction = $this->validPayload();
        $correction['idempotency_key'] = 'field-report-correction-7';
        $correction['property_damage'] = 'major_damage';
        $correction['death_count'] = 0;
        $correction['injured_count'] = 0;
        $correction['missing_count'] = 0;
        $correction['notes'] = 'Correction: both household members are safe.';
        $correction['members'] = [
            ['member_id' => 'M-1', 'status_key' => 'safe'],
            ['member_id' => 'M-2', 'status_key' => 'safe'],
        ];

        $updated = $workflow->update($this->request($correction), (int) $saved['report_id'])->getData(true)['data'];
        $retried = $workflow->update($this->request($correction), (int) $saved['report_id'])->getData(true)['data'];

        $this->assertSame($saved['report_id'], $updated['report_id']);
        $this->assertSame($updated['report_id'], $retried['report_id']);
        $this->assertDatabaseCount('responder_field_reports', 1);
        $this->assertDatabaseCount('responder_field_report_members', 2);
        $this->assertDatabaseCount('household_status_logs', 1);
        $this->assertDatabaseHas('responder_field_reports', [
            'report_id' => $saved['report_id'],
            'property_damage' => 'major_damage',
            'death_count' => 0,
            'injured_count' => 0,
            'missing_count' => 0,
            'idempotency_key' => 'field-report-correction-7',
        ]);
        $this->assertDatabaseHas('responder_field_report_members', [
            'report_id' => $saved['report_id'],
            'member_id' => 'M-1',
            'status_key' => 'safe',
        ]);
        $this->assertDatabaseHas('member_disaster_statuses', [
            'disaster_id' => 'EVT-1',
            'member_id' => 'M-1',
            'status_id' => 1,
        ]);
        $this->assertDatabaseHas('household_status_logs', [
            'status_log_id' => $saved['status_log_id'],
            'status_id' => 1,
        ]);
        $savedDetails = $workflow->assignmentHousehold($this->request([]), 7)->getData(true)['data'];
        $this->assertSame($saved['report_id'], $savedDetails['saved_report_id']);
        $this->assertSame('Correction: both household members are safe.', $savedDetails['saved_notes']);
        $this->assertSame('safe', collect($savedDetails['members'])->firstWhere('member_id', 'M-1')['member_status']['key']);
    }

    public function test_rescuer_member_assessment_replaces_the_current_status_and_remains_in_report_history(): void
    {
        DB::table('member_statuses')->insert([
            'status_id' => 3, 'status_key' => 'unsafe', 'status_label' => 'Unsafe', 'is_active' => true,
        ]);
        DB::table('member_disaster_statuses')->insert([
            'disaster_id' => 'EVT-1',
            'household_id' => 'HH-4',
            'member_id' => 'M-1',
            'status_id' => 3,
            'report_source' => 'household',
            'reported_at' => now()->subMinute(),
        ]);
        DB::table('responder_assignments')->where('assignment_id', 7)->update(['status' => 'en-route']);

        $workflow = app(RescuerFieldReportWorkflow::class);
        $before = $workflow->assignmentHousehold($this->request([]), 7)->getData(true)['data'];
        $this->assertSame('unsafe', collect($before['members'])->firstWhere('member_id', 'M-1')['member_status']['key']);

        $payload = $this->validPayload();
        $payload['members'] = [
            ['member_id' => 'M-1', 'status_key' => 'safe'],
            ['member_id' => 'M-2', 'status_key' => 'safe'],
        ];
        $payload['injured_count'] = 0;
        $response = $workflow->store($this->request($payload));
        $reportId = $response->getData(true)['data']['report_id'];

        $this->assertDatabaseHas('member_disaster_statuses', [
            'disaster_id' => 'EVT-1',
            'household_id' => 'HH-4',
            'member_id' => 'M-1',
            'status_id' => 1,
            'report_source' => 'responder',
            'reported_by_user_id' => 'rescuer-5',
            'responder_id' => 5,
        ]);
        $this->assertDatabaseHas('responder_field_report_members', [
            'report_id' => $reportId,
            'member_id' => 'M-1',
            'status_id' => 1,
            'status_key' => 'safe',
        ]);
        $this->assertDatabaseHas('household_status_logs', [
            'household_id' => 'HH-4',
            'disaster_id' => 'EVT-1',
            'source' => 'responder_field_report',
        ]);
        $this->assertDatabaseHas('household_disasters', [
            'household_id' => 'HH-4',
            'disaster_id' => 'EVT-1',
            'current_status_id' => 1,
        ]);

        $after = $workflow->assignmentHousehold($this->request([]), 7)->getData(true)['data'];
        $this->assertSame('safe', collect($after['members'])->firstWhere('member_id', 'M-1')['member_status']['key']);
    }

    public function test_field_report_route_allows_assigned_rescuers_and_team_members_but_not_residents(): void
    {
        $route = app('router')->getRoutes()->match(Request::create('/api/v1/rescuer/field-reports', 'POST'));
        $roleMiddleware = array_values(array_filter($route->gatherMiddleware(), fn ($middleware) => str_starts_with($middleware, 'role:')));
        $deviceMiddleware = array_values(array_filter($route->gatherMiddleware(), fn ($middleware) => str_starts_with($middleware, 'mobile.device:')));
        $this->assertCount(1, $roleMiddleware);
        $this->assertContains('mobile.device:if-bound', $deviceMiddleware);
        $correctionRoute = app('router')->getRoutes()->match(Request::create('/api/v1/rescuer/field-reports/91', 'PATCH'));
        $this->assertSame('App\Http\Controllers\Api\RescuerMobileController@updateFieldReport', $correctionRoute->getActionName());
        $roles = explode(',', substr($roleMiddleware[0], 5));
        foreach (['rescuer', 'tl', 'tm', 'household_resident'] as $role) {
            $request = $this->request($this->validPayload());
            $user = new class($role) {
                public string $user_id = 'rescuer-5';
                public bool $is_active = true;
                public function getAttribute(string $key): mixed { return null; }
                public function __construct(private string $role) {}
                public function refresh(): static { return $this; }
                public function roleKey(): string { return $this->role; }
                public function assignedRoleKey(): string { return $this->role; }
            };
            $request->setUserResolver(fn () => $user);
            $response = app(\App\Http\Middleware\EnsureUserHasRole::class)->handle(
                $request, fn ($request) => app(RescuerFieldReportWorkflow::class)->store($request), ...$roles
            );
            $this->assertSame($role === 'household_resident' ? 403 : 201, $response->getStatusCode(), $role);
        }
        $this->assertDatabaseCount('responder_field_reports', 1);
    }

    public function test_admin_report_status_and_filter_follow_the_linked_dispatch_assignment(): void
    {
        app(RescuerFieldReportWorkflow::class)->store($this->request($this->validPayload()));
        $query = app(\App\Queries\RescuerFieldReportQuery::class);
        DB::table('responder_assignments')->where('assignment_id', 7)->update(['status' => 'en-route']);
        $page = $query->paginateAdmin(['event_id' => 'EVT-1', 'status' => 'en_route'], 20);
        $this->assertSame(1, $page->total());
        $data = (new \App\Http\Resources\RescuerMobileFieldReportResource($page->items()[0]))->resolve(Request::create('/'));
        $this->assertSame('en_route', $data['assignment_status']['key']);
        $this->assertSame('En route', $data['assignment_status']['label']);
        $this->assertSame(0, $query->paginateAdmin(['status' => 'completed'], 20)->total());
        DB::table('responder_assignments')->where('assignment_id', 7)->update(['status' => 'completed']);
        $this->assertSame(1, $query->paginateAdmin(['status' => 'completed'], 20)->total());
        $this->assertSame(0, $query->paginateAdmin(['status' => 'en_route'], 20)->total());
        $summary = collect($query->assignmentSummary('EVT-1')['rows'])->keyBy('key');
        $this->assertSame(1, $summary['completed']['count']);
        $this->assertSame(0, $summary['en_route']['count']);
        DB::table('responder_assignments')->where('assignment_id', 7)->update([
            'status' => 'on_scene',
            'route_notes' => json_encode(['responder_statuses' => [5 => 'completed', 6 => 'on_scene']]),
        ]);
        $this->assertSame(1, $query->paginateAdmin(['status' => 'completed'], 20)->total());
        $this->assertSame(0, $query->paginateAdmin(['status' => 'on_scene'], 20)->total());
        // Moving to a later household must not reopen this report's completed task.
        DB::table('responder_assignments')->where('assignment_id', 7)->update([
            'route_notes' => json_encode(['responder_statuses' => [5 => 'en_route', 6 => 'on_scene'],
                'completed_households' => [5 => ['HH-4']]]),
        ]);
        $completed = $query->paginateAdmin(['status' => 'completed'], 20);
        $this->assertSame(1, $completed->total());
        $data = (new \App\Http\Resources\RescuerMobileFieldReportResource($completed->items()[0]))->resolve(Request::create('/'));
        $this->assertSame('completed', $data['assignment_status']['key']);
        DB::table('responder_assignments')->where('assignment_id', 7)->delete();
        $unlinked = $query->paginateAdmin(['status' => 'unlinked'], 20);
        $this->assertSame(1, $unlinked->total());
        $data = (new \App\Http\Resources\RescuerMobileFieldReportResource($unlinked->items()[0]))->resolve(Request::create('/'));
        $this->assertSame('unlinked', $data['assignment_status']['key']);
    }

    public function test_admin_field_report_page_only_returns_reports_for_the_active_disaster(): void
    {
        app(RescuerFieldReportWorkflow::class)->store($this->request($this->validPayload()));
        $request = Request::create('/api/v1/field-reports', 'GET', ['event_id' => 'EVT-OTHER']);
        $active = app(RescuerFieldReportWorkflow::class)->fieldReportsAdmin($request);
        $this->assertSame(1, $active['reports_meta']['total']);
        $this->assertSame('EVT-1', (string) $active['active_event']->event_id);

        DB::table('disaster_events')->where('event_id', 'EVT-1')->update(['ended_at' => now()]);
        $closed = app(RescuerFieldReportWorkflow::class)->fieldReportsAdmin($request);
        $this->assertNull($closed['active_event']);
        $this->assertSame(0, $closed['reports_meta']['total']);
        $this->assertCount(0, $closed['reports']);
    }

    public function test_assignment_report_rejects_incomplete_or_foreign_member_assessments(): void
    {
        $payload = $this->validPayload();
        $payload['members'] = [['member_id' => 'M-1', 'status_key' => 'injured']];

        try {
            app(RescuerFieldReportWorkflow::class)->store($this->request($payload));
            $this->fail('Expected incomplete household member assessments to be rejected.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('members', $exception->errors());
        }

        $this->assertDatabaseCount('responder_field_reports', 0);
        $this->assertDatabaseCount('household_status_logs', 0);
    }

    public function test_assigned_household_details_are_limited_to_the_assignment_responder(): void
    {
        $workflow = app(RescuerFieldReportWorkflow::class);
        $response = $workflow->assignmentHousehold($this->request([]), 7);

        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame('HH-4', $response->getData(true)['data']['household']['household_id']);
        $this->assertSame(DB::table('household_statuses')->where('status_id', 1)->value('status_key'), $response->getData(true)['data']['household']['status_key']);
        $this->assertCount(2, $response->getData(true)['data']['members']);

        $notAssigned = $workflow->assignmentHousehold($this->request([], 'rescuer-6'), 7);
        $this->assertSame(404, $notAssigned->getStatusCode());

        $foreignReport = app(RescuerFieldReportWorkflow::class)->store($this->request($this->validPayload(), 'rescuer-6'));
        $this->assertSame(404, $foreignReport->getStatusCode());
    }

    public function test_household_cannot_be_completed_before_acceptance_and_arrival(): void
    {
        $workflow = new RescuerAssignmentWorkflow(
            Mockery::mock(RoutingService::class),
            app(RescuerMobileSupport::class),
            app(RescuerAssignmentQuery::class),
        );

        try {
            $workflow->updateAssignmentStatus($this->request(['status' => 'completed']), 7);
            $this->fail('Expected completion before acceptance and arrival to be rejected.');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }

        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'dispatched']);
    }

    public function test_safe_report_does_not_cancel_the_assignment_before_rescuer_completion(): void
    {
        $payload = $this->validPayload();
        $payload['members'] = [
            ['member_id' => 'M-1', 'status_key' => 'safe'],
            ['member_id' => 'M-2', 'status_key' => 'safe'],
        ];

        $payload['injured_count'] = 0;
        app(RescuerFieldReportWorkflow::class)->store($this->request($payload));

        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'dispatched']);
        $this->assertDatabaseHas('household_disasters', ['household_id' => 'HH-4', 'disaster_id' => 'EVT-1', 'current_status_id' => 1]);
    }

    public function test_migration_extends_legacy_report_table_without_removing_existing_rows(): void
    {
        Schema::dropIfExists('responder_field_report_members');
        Schema::dropIfExists('responder_field_reports');
        Schema::create('responder_field_reports', function (Blueprint $table): void {
            $table->integer('report_id')->primary();
            $table->unsignedInteger('responder_id');
            $table->string('disaster_id')->nullable();
            $table->string('household_id')->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        DB::table('responder_field_reports')->insert([
            'report_id' => 91,
            'responder_id' => 5,
            'disaster_id' => 'EVT-1',
            'household_id' => 'HH-4',
            'created_at' => now(),
        ]);

        $migration = require database_path('migrations/2026_10_17_000001_add_assignment_field_report_records.php');
        $migration->up();

        $this->assertTrue(Schema::hasColumn('responder_field_reports', 'assignment_id'));
        $this->assertTrue(Schema::hasTable('responder_field_report_members'));
        $this->assertDatabaseHas('responder_field_reports', ['report_id' => 91, 'household_id' => 'HH-4']);
    }

    public function test_area_dispatch_advances_households_and_keeps_other_rescuers_work_open(): void
    {
        (require database_path('migrations/2026_10_23_000001_allow_household_queue_field_reports.php'))->up();
        DB::table('households')->insert(['household_id' => 'HH-5', 'household_name' => 'Next family']);
        DB::table('household_members')->insert(['member_id' => 'M-3', 'household_id' => 'HH-5', 'first_name' => 'Next', 'last_name' => 'Member']);
        DB::table('responder_assignments')->where('assignment_id', 7)->update([
            'household_id' => null,
            'route_notes' => json_encode(['selected_responder_ids' => [5, 6], 'responder_households' => [5 => ['HH-4', 'HH-5'], 6 => ['HH-4']]]),
        ]);
        $reports = app(RescuerFieldReportWorkflow::class);
        $workflow = app(RescuerAssignmentWorkflow::class);
        $this->assertSame('HH-4', $reports->assignmentHousehold($this->request([]), 7)->getData(true)['data']['household']['household_id']);
        $reports->store($this->request($this->validPayload()));
        $this->arrive($workflow);
        $workflow->updateAssignmentStatus($this->request(['status' => 'completed', 'household_id' => 'HH-4', 'household_status_key' => 'safe']), 7);
        $this->assertSame('HH-5', $reports->assignmentHousehold($this->request([]), 7)->getData(true)['data']['household']['household_id']);
        try {
            $workflow->updateAssignmentStatus($this->request(['status' => 'completed', 'household_id' => 'HH-4']), 7);
            $this->fail('A stale completion must not advance another household.');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }
        $next = $this->validPayload();
        $next['household_id'] = 'HH-5';
        $next['idempotency_key'] = 'report-7-HH-5';
        $next['members'] = [['member_id' => 'M-3', 'status_key' => 'safe']];
        $next['injured_count'] = 0;
        $reports->store($this->request($next));
        $this->arrive($workflow);
        $workflow->updateAssignmentStatus($this->request(['status' => 'completed', 'household_id' => 'HH-5', 'household_status_key' => 'safe']), 7);
        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'dispatched', 'completed_at' => null]);
        $this->assertDatabaseHas('responders', ['responder_id' => 5, 'is_deployed' => false]);
        $this->assertDatabaseHas('responders', ['responder_id' => 6, 'is_deployed' => false]);
        $reports->store($this->request($this->validPayload(), 'rescuer-6'));
        $this->arrive($workflow, 'rescuer-6');
        $workflow->updateAssignmentStatus($this->request(['status' => 'completed', 'household_id' => 'HH-4', 'household_status_key' => 'safe'], 'rescuer-6'), 7);
        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'completed']);
        $this->assertDatabaseCount('responder_field_reports', 3);
    }

    public function test_last_household_completion_closes_dispatch_despite_an_empty_support_queue(): void
    {
        DB::table('responder_assignments')->where('assignment_id', 7)->update([
            'route_notes' => json_encode(['selected_responder_ids' => [5, 6],
                'responder_households' => [5 => ['HH-4'], 6 => []],
                'responder_statuses' => [5 => 'dispatched', 6 => 'on_scene']]),
        ]);
        DB::table('responders')->where('responder_id', 6)->update(['is_deployed' => true, 'duty_status' => 'deployed']);
        $workflow = app(RescuerAssignmentWorkflow::class);
        $this->arrive($workflow);
        $workflow->updateAssignmentStatus($this->request(['status' => 'completed',
            'household_id' => 'HH-4', 'household_status_key' => 'safe']), 7);
        $assignment = DB::table('responder_assignments')->where('assignment_id', 7)->first();
        $this->assertSame('completed', $assignment->status);
        $this->assertNotNull($assignment->completed_at);
        $notes = json_decode($assignment->route_notes, true);
        $this->assertSame('completed', $notes['responder_statuses'][6]);
        $this->assertDatabaseHas('responders', ['responder_id' => 6, 'is_deployed' => false, 'duty_status' => 'available']);
        $summary = app(\App\Queries\RescueDispatchQuery::class)->summary('EVT-1', []);
        $this->assertSame(1, $summary['completed']);
        $this->assertSame(0, $summary['active_units']);
    }

    public function test_two_accurate_gps_fixes_inside_the_arrival_radius_mark_only_that_responder_on_scene(): void
    {
        $workflow = $this->createArrivalWorkflow();
        $location = ['latitude' => 10.29022, 'longitude' => 123.88, 'accuracy_m' => 25];

        $workflow->storeLocation($this->request($location), 7);
        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'en_route']);

        $workflow->storeLocation($this->request($location), 7);

        $assignment = DB::table('responder_assignments')->where('assignment_id', 7)->first();
        $notes = json_decode($assignment->route_notes, true);
        $this->assertSame('on_scene', $notes['responder_statuses'][5]);
        $this->assertSame('accepted', $notes['responder_statuses'][6]);
        $this->assertSame('on_scene', $assignment->status);
        $this->assertNotNull($assignment->arrived_at);
        $this->assertArrayNotHasKey('arrival_geofence_checks', $notes);
        $this->assertDatabaseHas('audit_logs', [
            'action' => 'mobile_auto_arrival',
            'reference_table' => 'responder_assignments',
            'reference_id' => '7',
        ]);
    }

    public function test_arrival_confirmation_resets_for_inaccurate_or_outside_radius_fixes(): void
    {
        $workflow = $this->createArrivalWorkflow();
        $inside = ['latitude' => 10.29005, 'longitude' => 123.88005, 'accuracy_m' => 10];

        $workflow->storeLocation($this->request($inside), 7);
        $workflow->storeLocation($this->request(array_merge($inside, [
            'accuracy_m' => 30,
        ])), 7);
        $workflow->storeLocation($this->request($inside), 7);
        $workflow->storeLocation($this->request([
            'latitude' => 10.29023,
            'longitude' => 123.88,
            'accuracy_m' => 10,
        ]), 7);
        $workflow->storeLocation($this->request($inside), 7);
        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'en_route']);

        $workflow->storeLocation($this->request($inside), 7);

        $this->assertDatabaseHas('responder_assignments', ['assignment_id' => 7, 'status' => 'on_scene']);
    }

    public function test_arrival_geofence_does_not_change_an_assignment_until_the_responder_is_en_route(): void
    {
        $workflow = $this->createArrivalWorkflow('accepted');
        $location = ['latitude' => 10.29005, 'longitude' => 123.88005, 'accuracy_m' => 10];

        $workflow->storeLocation($this->request($location), 7);
        $workflow->storeLocation($this->request($location), 7);

        $assignment = DB::table('responder_assignments')->where('assignment_id', 7)->first();
        $notes = json_decode($assignment->route_notes, true);
        $this->assertSame('accepted', $assignment->status);
        $this->assertSame('accepted', $notes['responder_statuses'][5]);
        $this->assertArrayNotHasKey('arrival_geofence_checks', $notes);
    }

    public function test_web_ranking_dispatch_mobile_routes_optional_reports_and_queue_completion(): void
    {
        $this->lifecycleFixture();
        \Illuminate\Support\Facades\Bus::fake();
        config(['services.osrm.base_url' => 'https://routing.test']);
        \Illuminate\Support\Facades\Http::fake(['https://routing.test/*' => function ($request) {
            preg_match('~/driving/([^?]+)~', $request->url(), $match);
            $points = array_map(fn ($pair) => array_map('floatval', explode(',', $pair)), explode(';', $match[1]));
            return \Illuminate\Support\Facades\Http::response(['routes'=>[['distance'=>1000,'duration'=>120,
                'geometry'=>['coordinates'=>$points], 'legs'=>[['steps'=>[['name'=>'Test Road','distance'=>1000,
                    'maneuver'=>['type'=>'depart','location'=>$points[0]]]]]]]]]);
        }]);
        // Start with unsafe reports, not precomputed priority numbers.
        foreach (['HH-4','HH-5','HH-6'] as $id) {
            app(\App\Actions\UpdateHouseholdStatus::class)->apply('EVT-1', $id, 2, 'needs_help', 'test_household', 'Unsafe test data', null, null);
            DB::table('household_status_logs')->insert(['household_id'=>$id,'disaster_id'=>'EVT-1','status_id'=>2,'source'=>'household','submitted_at'=>now()]);
        }
        $before = app(\App\Queries\DashboardQuery::class)->getHouseholdSummary('EVT-1');
        $this->assertSame(3, $before['unsafe']);
        $ranked = app(\App\Queries\SitioPriorityQuery::class)->ranked('EVT-1');
        $this->assertSame(1, $ranked[0]['sitio_id']);
        $this->assertGreaterThan($ranked[1]['priority_score'], $ranked[0]['priority_score']);
        $web = $this->request(['sitio_id'=>1,'purok_id'=>1,'team_id'=>1,'selected_responder_ids'=>[5,6],
            'responder_count'=>2,'household_ids'=>['HH-4','HH-5','HH-6'],
            'household_groups'=>[['HH-4','HH-5'],['HH-6']], 'households_to_cover'=>3,
            'assigned_area'=>'Purok 1, Test Priority','priority_level'=>'critical','status'=>'dispatched']);
        $web->setUserResolver(fn () => (object)['user_id'=>'test-hq','role'=>(object)['role_key'=>'chair']]);
        $created = app(\App\Services\Web\RescueDispatchService::class)->store($web);
        $this->assertSame(201, $created->getStatusCode());
        $id = $created->getData(true)['data']['assignment_id'];
        $this->assertSame('queued', $created->getData(true)['data']['push_delivery']['status']);
        \Illuminate\Support\Facades\Bus::assertChained([\App\Jobs\SendDispatchPush::class]);
        $query = app(RescuerAssignmentQuery::class);
        $this->assertSame('HH-4', $query->list(5,10)->first()->household_id);
        $this->assertSame('HH-6', $query->list(6,10)->first()->household_id);
        $workflow = app(RescuerAssignmentWorkflow::class);
        $change = function ($status, $actor=5, $extra=[]) use ($workflow,$id) {
            return $workflow->updateAssignmentStatus($this->request(['status'=>$status]+$extra,'rescuer-'.$actor),$id);
        };
        $change('accepted',5,['latitude'=>10.28,'longitude'=>123.87]);
        $enRoute = $change('en_route',5,['latitude'=>10.281,'longitude'=>123.871]);
        $this->assertNull($enRoute['route']->route_polyline);
        \Illuminate\Support\Facades\Bus::assertDispatched(\App\Jobs\RefreshResponderRoadRoute::class,
            fn ($job) => $job->assignmentId === $id && (float) $job->start['latitude'] === 10.281);
        $this->assertCount(0, \Illuminate\Support\Facades\Http::recorded());
        $workflow->refreshPlannedRoadRoute($id, ['responder_id'=>5,'latitude'=>10.281,'longitude'=>123.871]);
        $route = $query->routeForAssignment($id, 5);
        $this->assertSame('HH-4',$route->household_id);
        $this->assertNotEmpty(json_decode($route->route_polyline,true));
        $routeCalls = count(\Illuminate\Support\Facades\Http::recorded());
        $fresh = $workflow->storeLocation($this->request(['latitude'=>10.282,'longitude'=>123.872,'refresh_route'=>true]),$id);
        $this->assertSame(200,$fresh->getStatusCode());
        $this->assertNotEmpty($fresh->getData(true)['data']['route']['coordinates']);
        $this->assertCount($routeCalls, \Illuminate\Support\Facades\Http::recorded(), 'GPS saves must not wait for external routing.');
        \Illuminate\Support\Facades\Bus::assertDispatched(\App\Jobs\RefreshResponderRoadRoute::class);
        $this->assertDatabaseHas('responder_routes',['assignment_id'=>$id,'responder_id'=>5,'start_latitude'=>10.281]);
        (new \App\Jobs\RefreshResponderRoadRoute($id,['responder_id'=>5,'latitude'=>10.282,'longitude'=>123.872]))->handle($workflow);
        $this->assertDatabaseHas('responder_routes',['assignment_id'=>$id,'responder_id'=>5,'start_latitude'=>10.282,'start_longitude'=>123.872]);
        try {
            $workflow->storeLocation($this->request(['latitude'=>10.1,'longitude'=>123.1,'recorded_at'=>now()->subSeconds(5)->toIso8601String()]),$id);
            $this->fail('An old GPS sample must not overwrite the live location.');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $error) {
            $this->assertSame(409,$error->getStatusCode());
        }
        $mapRoutes = app(\App\Queries\MappingQuery::class)->getDispatchRoutes('EVT-1');
        $this->assertCount(1,$mapRoutes);
        $this->assertSame(5,(int)$mapRoutes[0]['responder_id']);
        $filter = new \ReflectionMethod(\App\Services\Web\MappingService::class,'routesInsideBoundary');
        $this->assertCount(1,$filter->invoke(app(\App\Services\Web\MappingService::class),$mapRoutes,['barangay_id'=>1,'boundary'=>null]));
        $change('accepted',6,['latitude'=>10.28,'longitude'=>123.87]);
        $this->assertSame('en_route',$query->find($id,5)->status);
        $this->assertSame('accepted',$query->find($id,6)->status);
        $markers = app(\App\Queries\MappingQuery::class)->getRescueTeamMarkers('EVT-1');
        $this->assertCount(2,$markers);
        $this->assertEqualsCanonicalizing([5,6],array_column($markers,'responder_id'));
        $this->assertSame(10.282,collect($markers)->firstWhere('responder_id',5)['latitude']);
        (new \App\Jobs\RefreshResponderRoadRoute($id,['responder_id'=>5,'latitude'=>10.28,'longitude'=>123.87]))->handle($workflow);
        $this->assertDatabaseHas('responder_routes',['assignment_id'=>$id,'responder_id'=>5,'start_latitude'=>10.282]);
        $change('on_scene');
        // No field report: explicit safe confirmation still creates official status/history.
        $next = $change('completed',5,['household_id'=>'HH-4','household_status_key'=>'safe']);
        $this->assertSame('HH-5',$next['assignment']->household_id);
        $this->assertSame('dispatched',$next['assignment']->status);
        $this->assertNull($next['route']); // Never show the previous household's directions.
        $this->assertDatabaseCount('responder_field_reports',0);
        $this->assertDatabaseHas('household_disasters',['household_id'=>'HH-4','current_status_id'=>1,'needs_dispatch'=>false]);
        $middle = app(\App\Queries\DashboardQuery::class)->getHouseholdSummary('EVT-1');
        $this->assertSame(2,$middle['unsafe']); $this->assertSame(1,$middle['safe_total']);
        $change('accepted',5,['latitude'=>10.29,'longitude'=>123.88]);
        $secondRoute = $change('en_route',5,['latitude'=>10.29,'longitude'=>123.88]);
        $this->assertSame('HH-5',$secondRoute['route']->household_id);
        $this->assertNotSame($enRoute['route']->route_id,$secondRoute['route']->route_id);
        $change('on_scene');
        $report=$this->validPayload(); $report['assignment_id']=$id; $report['household_id']='HH-5';
        $report['members']=[['member_id'=>'M-3','status_key'=>'safe']]; $report['injured_count']=0;
        app(RescuerFieldReportWorkflow::class)->store($this->request($report));
        $this->assertDatabaseHas('member_disaster_statuses',['member_id'=>'M-3','status_id'=>1]);
        $this->assertDatabaseHas('household_disasters',['household_id'=>'HH-5','current_status_id'=>1]);
        $change('completed',5,['household_id'=>'HH-5','household_status_key'=>'safe']);
        $this->assertNull($query->find($id,5)->household_id);
        $this->assertSame('completed',$query->find($id,5)->status);
        $this->assertSame('accepted',$query->find($id,6)->status);
        $this->assertDatabaseHas('responders',['responder_id'=>5,'is_deployed'=>false]);
        $this->assertDatabaseHas('responders',['responder_id'=>6,'is_deployed'=>true]);
        $change('en_route',6,['latitude'=>10.28,'longitude'=>123.87]); $change('on_scene',6);
        $change('completed',6,['household_id'=>'HH-6','household_status_key'=>'safe']);
        $this->assertDatabaseHas('responder_assignments',['assignment_id'=>$id,'status'=>'completed']);
        $this->assertSame(0,app(\App\Queries\DashboardQuery::class)->getHouseholdSummary('EVT-1')['unsafe']);
        $this->assertSame(3,app(\App\Queries\DashboardQuery::class)->getHouseholdSummary('EVT-1')['safe_total']);
        $this->assertSame(3,app(\App\Queries\SitioPriorityQuery::class)->ranked('EVT-1')[0]['status_counts']['safe']);
        $coverage = app(\App\Queries\RescueDispatchQuery::class)->teamCoverage('EVT-1');
        $this->assertSame(100,$coverage[0]['coverage_percent']);
        $outcomes = app(\App\Queries\RescueDispatchQuery::class)->reportOutcomes(DB::table('responder_assignments')->where('assignment_id',$id)->first());
        $this->assertSame(3,$outcomes['safe_count']);
    }

    public function test_completion_without_status_confirmation_is_atomic_and_field_report_is_optional(): void
    {
        $workflow = app(RescuerAssignmentWorkflow::class);
        $this->arrive($workflow);
        try {
            $workflow->updateAssignmentStatus($this->request(['status'=>'completed','household_id'=>'HH-4']),7);
            $this->fail('An explicit household status is required.');
        } catch (ValidationException $error) {
            $this->assertArrayHasKey('household_status_key',$error->errors());
        }
        $this->assertDatabaseCount('household_status_logs',0);
        $this->assertDatabaseHas('responder_assignments',['assignment_id'=>7,'status'=>'on_scene']);
        DB::table('household_statuses')->insert(['status_id'=>3,'status_key'=>'evacuated','status_label'=>'Evacuated']);
        $workflow->updateAssignmentStatus($this->request(['status'=>'completed','household_id'=>'HH-4','household_status_key'=>'evacuated']),7);
        $this->assertDatabaseCount('responder_field_reports',0);
        $this->assertDatabaseHas('household_disasters',['household_id'=>'HH-4','current_status_id'=>3,'needs_dispatch'=>false]);
        $this->assertDatabaseHas('household_status_logs',['household_id'=>'HH-4','status_id'=>3,'source'=>'responder_completion']);
    }

    public function test_report_catalogs_defaults_and_casualty_totals_come_from_database(): void
    {
        DB::table('member_statuses')->insert([
            ['status_id'=>3,'status_key'=>'unknown','status_label'=>'Unchecked','counts_as_death'=>false,'counts_as_injury'=>false],
            ['status_id'=>4,'status_key'=>'fatal_case','status_label'=>'Confirmed death','counts_as_death'=>true,'counts_as_injury'=>false],
        ]);
        DB::table('property_damage_levels')->insert(['damage_key'=>'custom_level','label'=>'Custom database level','sort_order'=>10,'is_active'=>true]);
        DB::table('member_disaster_statuses')->insert(['disaster_id'=>'EVT-1','household_id'=>'HH-4','member_id'=>'M-1','status_id'=>2]);
        $data=app(RescuerFieldReportWorkflow::class)->assignmentHousehold($this->request([]),7)->getData(true)['data'];
        $this->assertSame('injured',$data['members'][0]['member_status']['key']);
        $this->assertSame('unknown',$data['members'][1]['member_status']['key']);
        $this->assertContains('custom_level',array_column($data['property_damage_options'],'key'));
        $payload=$this->validPayload(); unset($payload['incident_type']);
        $payload['property_damage']='custom_level';
        $payload['members']=[['member_id'=>'M-1','status_key'=>'injured'],['member_id'=>'M-2','status_key'=>'fatal_case']];
        unset($payload['death_count'], $payload['injured_count']);
        app(RescuerFieldReportWorkflow::class)->store($this->request($payload));
        $this->assertDatabaseHas('responder_field_reports',['assignment_id'=>7,'property_damage'=>'custom_level','incident_type'=>null,'death_count'=>1,'injured_count'=>1]);
    }

    public function test_manual_casualty_quantities_are_saved_and_returned_without_being_recalculated(): void
    {
        $payload = $this->validPayload();
        $payload['death_count'] = 0;
        $payload['injured_count'] = 1;
        $payload['missing_count'] = 0;
        $workflow = app(RescuerFieldReportWorkflow::class);
        $this->assertSame(201, $workflow->store($this->request($payload))->getStatusCode());
        $this->assertDatabaseHas('responder_field_reports', [
            'assignment_id' => 7, 'death_count' => 0, 'injured_count' => 1, 'missing_count' => 0,
        ]);
        $notes = json_decode(DB::table('household_status_logs')->value('notes'), true);
        $this->assertSame(0, $notes['missing_count']);
        $saved = $workflow->assignmentHousehold($this->request([]), 7)->getData(true)['data']['saved_counts'];
        $this->assertSame(['death_count' => 0, 'injured_count' => 1, 'missing_count' => 0], $saved);
        $query = app(\App\Queries\RescuerFieldReportQuery::class);
        $row = $query->paginateAdmin([], 20)->items()[0];
        $resource = (new \App\Http\Resources\RescuerMobileFieldReportResource($row))->resolve(Request::create('/'));
        $this->assertSame(0, $resource['missing_count']);
        $this->assertSame(201, $workflow->store($this->request($payload))->getStatusCode());
        $this->assertDatabaseCount('responder_field_reports', 1);
        $payload['death_count'] = 1;
        $payload['injured_count'] = 0;
        try {
            $workflow->store($this->request($payload));
            $this->fail('Changed counts must not be accepted as an identical retry.');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $error) {
            $this->assertSame(409, $error->getStatusCode());
        }
    }

    public function test_combined_casualty_counts_cannot_exceed_unsafe_or_needs_help_members(): void
    {
        $payload = $this->validPayload();
        $payload['injured_count'] = 1;
        $payload['missing_count'] = 1;

        try {
            app(RescuerFieldReportWorkflow::class)->store($this->request($payload));
            $this->fail('Casualty counts exceeding one unsafe member must be rejected.');
        } catch (ValidationException $error) {
            $this->assertArrayHasKey('death_count', $error->errors());
        }

        $payload['members'] = [
            ['member_id' => 'M-1', 'status_key' => 'safe'],
            ['member_id' => 'M-2', 'status_key' => 'safe'],
        ];
        $payload['injured_count'] = 1;
        $payload['missing_count'] = 0;
        try {
            app(RescuerFieldReportWorkflow::class)->store($this->request($payload));
            $this->fail('Casualty counts must be rejected when all members are safe.');
        } catch (ValidationException $error) {
            $this->assertArrayHasKey('death_count', $error->errors());
        }

        $payload['members'] = [
            ['member_id' => 'M-1', 'status_key' => 'injured'],
            ['member_id' => 'M-2', 'status_key' => 'injured'],
        ];
        $payload['injured_count'] = 1;
        $payload['missing_count'] = 1;
        $this->assertSame(201, app(RescuerFieldReportWorkflow::class)->store($this->request($payload))->getStatusCode());
    }

    public function test_casualty_quantities_reject_negative_and_fractional_values(): void
    {
        foreach (['death_count' => -1, 'injured_count' => 1.5, 'missing_count' => -1] as $field => $value) {
            $payload = $this->validPayload();
            $payload[$field] = $value;
            try {
                app(RescuerFieldReportWorkflow::class)->store($this->request($payload));
                $this->fail('Invalid casualty count was accepted.');
            } catch (ValidationException $error) {
                $this->assertArrayHasKey($field, $error->errors());
            }
        }
        $this->assertDatabaseCount('responder_field_reports', 0);
    }

    public function test_dispatch_history_is_paginated_and_limited_to_the_rescuer(): void
    {
        $this->lifecycleFixture();
        foreach (range(1,23) as $id) DB::table('responder_assignments')->insert(['assignment_id'=>$id,'responder_id'=>$id===23?6:5,'disaster_id'=>'EVT-1','assignment_code'=>'TEST-'.$id,'status'=>'completed','assigned_at'=>now()]);
        $controller=app(\App\Http\Controllers\Api\RescuerDispatchHistoryController::class);
        $response=$controller->index($this->request([]),app(RescuerMobileSupport::class),app(\App\Presenters\RescuerAssignmentPresenter::class))->getData(true)['data'];
        $this->assertSame(22,$response['pagination']['total']);
        $this->assertSame(2,$response['pagination']['last_page']);
        $this->assertCount(20,$response['assignments']);
        $this->assertNotContains(23,array_column($response['assignments'],'assignment_id'));
    }

    private function arrive(RescuerAssignmentWorkflow $workflow, string $user = 'rescuer-5'): void
    {
        foreach (['accepted', 'en_route', 'on_scene'] as $status) $workflow->updateAssignmentStatus($this->request(['status' => $status], $user), 7);
    }

    private function request(array $payload, string $userId = 'rescuer-5'): Request
    {
        $request = Request::create('/api/v1/rescuer/field-reports', 'POST', $payload);
        $request->setUserResolver(fn () => (object) ['user_id' => $userId, 'role' => (object)['role_key' => 'rescuer']]);

        return $request;
    }

    private function validPayload(): array
    {
        return [
            'assignment_id' => 7,
            'household_id' => 'HH-4',
            'idempotency_key' => 'field-report-7',
            'incident_type' => 'flood',
            'property_damage' => 'minor_damage',
            'death_count' => 0,
            'injured_count' => 1,
            'notes' => 'Water entered the ground floor.',
            'members' => [
                ['member_id' => 'M-1', 'status_key' => 'injured'],
                ['member_id' => 'M-2', 'status_key' => 'safe'],
            ],
        ];
    }

    private function createArrivalWorkflow(string $status = 'en_route'): RescuerAssignmentWorkflow
    {
        $this->lifecycleFixture();
        DB::table('responder_assignments')->insert([
            'assignment_id' => 7,
            'responder_id' => 5,
            'team_id' => 1,
            'disaster_id' => 'EVT-1',
            'household_id' => 'HH-4',
            'status' => $status,
            'route_notes' => json_encode([
                'responder_statuses' => [5 => $status, 6 => 'accepted'],
                'responder_households' => [5 => ['HH-4'], 6 => ['HH-5']],
            ]),
        ]);

        return new RescuerAssignmentWorkflow(
            Mockery::mock(RoutingService::class),
            app(RescuerMobileSupport::class),
            app(RescuerAssignmentQuery::class),
        );
    }

    private function createTables(): void
    {
        Schema::create('disaster_events', function (Blueprint $table): void {
            $table->string('event_id')->primary();
            $table->string('name');
            $table->timestamp('started_at')->nullable();
            $table->timestamp('ended_at')->nullable();
        });
        Schema::create('household_statuses', function (Blueprint $table): void {
            $table->increments('status_id');
            $table->string('status_key');
            $table->string('status_label');
        });
        Schema::create('household_status_logs', function (Blueprint $table): void {
            $table->increments('status_log_id');
            $table->string('disaster_id');
            $table->string('household_id');
            $table->unsignedInteger('status_id');
            $table->string('source');
            $table->string('submitted_by_user_id')->nullable();
            $table->unsignedInteger('responder_id')->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->unsignedInteger('battery_level')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamps();
        });
        Schema::create('households', function (Blueprint $table): void {
            $table->string('household_id')->primary();
            $table->string('household_name')->nullable();
            $table->string('deleted_at')->nullable();
        });
        Schema::create('household_members', function (Blueprint $table): void {
            $table->string('member_id')->primary();
            $table->string('household_id');
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->boolean('is_household_head')->default(false);
            $table->string('deleted_at')->nullable();
        });
        Schema::create('member_statuses', function (Blueprint $table): void {
            $table->increments('status_id');
            $table->string('status_key');
            $table->string('status_label');
            $table->boolean('is_active')->default(true);
        });
        Schema::create('member_disaster_statuses', function (Blueprint $table): void {
            $table->increments('member_status_id');
            $table->string('disaster_id');
            $table->string('household_id');
            $table->string('member_id');
            $table->unsignedInteger('status_id');
            $table->string('report_source')->nullable();
            $table->string('reported_by_user_id')->nullable();
            $table->unsignedInteger('responder_id')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('reported_at')->nullable();
            $table->timestamp('updated_at')->nullable();
            $table->unique(['disaster_id', 'member_id']);
        });
        Schema::create('responder_field_reports', function (Blueprint $table): void {
            $table->increments('report_id');
            $table->unsignedInteger('responder_id');
            $table->string('disaster_id')->nullable();
            $table->string('household_id')->nullable();
            $table->unsignedInteger('assignment_id')->nullable()->unique();
            $table->string('submitted_by_user_id')->nullable();
            $table->unsignedInteger('status_log_id')->nullable();
            $table->string('incident_type', 80)->nullable();
            $table->string('incident_type_other')->nullable();
            $table->string('property_damage', 80)->nullable();
            $table->unsignedInteger('death_count')->default(0);
            $table->unsignedInteger('injured_count')->default(0);
            $table->string('idempotency_key', 100)->nullable();
            $table->string('payload_hash', 64)->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('responder_field_report_members', function (Blueprint $table): void {
            $table->bigIncrements('detail_id');
            $table->integer('report_id');
            $table->string('household_id');
            $table->string('disaster_id');
            $table->string('member_id');
            $table->unsignedInteger('status_id')->nullable();
            $table->string('status_key', 50);
            $table->timestamp('assessed_at')->nullable();
            $table->timestamps();
        });
        Schema::create('responders', function (Blueprint $table): void {
            $table->increments('responder_id');
            $table->string('user_id');
            $table->unsignedInteger('team_id')->nullable();
            $table->boolean('is_deployed')->default(false);
            $table->string('duty_status')->nullable();
            $table->timestamp('last_active_at')->nullable();
            $table->timestamp('updated_at')->nullable();
        });
        Schema::create('responder_assignments', function (Blueprint $table): void {
            $table->increments('assignment_id');
            $table->unsignedInteger('responder_id');
            $table->unsignedInteger('team_id')->nullable();
            $table->string('disaster_id');
            $table->string('household_id')->nullable();
            $table->string('status');
            $table->text('route_notes')->nullable();
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('en_route_at')->nullable();
            $table->timestamp('arrived_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->text('outcome_notes')->nullable();
            $table->timestamp('updated_at')->nullable();
        });
        Schema::create('household_disasters', function (Blueprint $table): void {
            $table->increments('household_disaster_id');
            $table->string('household_id');
            $table->string('disaster_id');
            $table->unsignedInteger('initial_status_id');
            $table->unsignedInteger('current_status_id')->nullable();
            $table->boolean('needs_dispatch')->nullable();
            $table->timestamps();
        });
    }
}
