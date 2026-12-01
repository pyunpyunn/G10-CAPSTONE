<?php

namespace Tests\Feature;

use App\Http\Resources\RescuerMobileFieldReportResource;
use App\Queries\RescuerFieldReportQuery;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class RescuerFieldReportQueryTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('household_status_logs', function (Blueprint $table): void {
            $table->increments('status_log_id');
            $table->string('household_id');
            $table->string('disaster_id');
            $table->unsignedInteger('status_id');
            $table->string('source');
            $table->unsignedInteger('responder_id')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('submitted_at')->nullable();
        });
        Schema::create('household_statuses', function (Blueprint $table): void {
            $table->increments('status_id');
            $table->string('status_key');
            $table->string('status_label')->nullable();
        });
        Schema::create('households', function (Blueprint $table): void {
            $table->string('household_id')->primary();
            $table->string('household_code')->nullable();
            $table->string('household_name')->nullable();
            $table->unsignedInteger('address_id')->nullable();
        });
        Schema::create('addresses', function (Blueprint $table): void {
            $table->increments('address_id');
            $table->string('house_number')->nullable();
            $table->string('street')->nullable();
            $table->boolean('is_apartment')->nullable();
            $table->string('building_name')->nullable();
            $table->string('floor_number')->nullable();
            $table->string('unit_number')->nullable();
            $table->string('room_number')->nullable();
            $table->string('landmark')->nullable();
            $table->unsignedInteger('purok_id')->nullable();
            $table->unsignedInteger('sitio_id')->nullable();
        });
        Schema::create('puroks', function (Blueprint $table): void {
            $table->unsignedInteger('purok_id')->primary();
            $table->string('purok_name');
            $table->unsignedInteger('sitio_id')->nullable();
        });
        Schema::create('sitios', function (Blueprint $table): void {
            $table->unsignedInteger('sitio_id')->primary();
            $table->string('sitio_name');
        });
        Schema::create('responders', function (Blueprint $table): void {
            $table->increments('responder_id');
            $table->string('full_name');
        });
        Schema::create('responder_assignments', function (Blueprint $table): void {
            $table->unsignedInteger('assignment_id')->primary();
            $table->string('assigned_area')->nullable();
            $table->string('status')->nullable();
        });
        Schema::create('property_damage_levels', function (Blueprint $table): void {
            $table->string('damage_key')->primary();
            $table->string('label');
        });
        Schema::create('responder_field_reports', function (Blueprint $table): void {
            $table->increments('report_id');
            $table->unsignedInteger('status_log_id');
            $table->unsignedInteger('assignment_id')->nullable();
            $table->string('incident_type')->nullable();
            $table->string('incident_type_other')->nullable();
            $table->string('property_damage')->nullable();
            $table->unsignedInteger('death_count')->nullable();
            $table->unsignedInteger('injured_count')->nullable();
            $table->unsignedInteger('missing_count')->nullable();
        });
        Schema::create('responder_field_report_members', function (Blueprint $table): void {
            $table->increments('detail_id');
            $table->unsignedInteger('report_id');
            $table->string('household_id');
            $table->string('member_id');
            $table->unsignedInteger('status_id')->nullable();
            $table->string('status_key');
        });
        Schema::create('household_members', function (Blueprint $table): void {
            $table->string('member_id')->primary();
            $table->string('household_id');
            $table->string('first_name')->nullable();
            $table->string('middle_name')->nullable();
            $table->string('last_name')->nullable();
        });
        Schema::create('member_statuses', function (Blueprint $table): void {
            $table->increments('status_id');
            $table->string('status_key');
            $table->string('status_label')->nullable();
        });

        $notes = json_encode([
            'report_type' => 'rescuer_field_report',
            'incident_type' => 'flood',
            'property_damage' => 'major',
            'death_count' => 1,
            'injured_count' => 1,
            'missing_count' => 0,
            'user_notes' => 'One person needs evacuation.',
            'members' => [['member_id' => 'M-1', 'status_key' => 'injured']],
        ]);
        DB::table('household_statuses')->insert(['status_id' => 1, 'status_key' => 'needs_help', 'status_label' => 'Needs help']);
        DB::table('addresses')->insert([
            'address_id' => 1,
            'house_number' => '12',
            'street' => 'River Road',
            'landmark' => 'bridge',
            'purok_id' => 4,
            'sitio_id' => 8,
        ]);
        DB::table('puroks')->insert(['purok_id' => 4, 'purok_name' => 'Purok 4', 'sitio_id' => 8]);
        DB::table('sitios')->insert(['sitio_id' => 8, 'sitio_name' => 'Upper Sitio']);
        DB::table('responders')->insert(['responder_id' => 3, 'full_name' => 'Ramon Santos']);
        DB::table('responder_assignments')->insert(['assignment_id' => 77, 'assigned_area' => 'Purok 4', 'status' => 'on_scene']);
        DB::table('property_damage_levels')->insert(['damage_key' => 'major', 'label' => 'Major damage']);
        DB::table('households')->insert([
            'household_id' => 'HH-1',
            'household_code' => 'HH-2026-0001',
            'household_name' => 'Rivera Household',
            'address_id' => 1,
        ]);
        DB::table('household_members')->insert(['member_id' => 'M-1', 'household_id' => 'HH-1', 'first_name' => 'Sam', 'last_name' => 'Rivera']);
        DB::table('member_statuses')->insert(['status_id' => 2, 'status_key' => 'injured', 'status_label' => 'Injured']);
        DB::table('household_status_logs')->insert([
            'status_log_id' => 10,
            'household_id' => 'HH-1',
            'disaster_id' => 'EV-1',
            'status_id' => 1,
            'source' => 'responder_field_report',
            'responder_id' => 3,
            'notes' => $notes,
            'submitted_at' => now(),
        ]);
        DB::table('responder_field_reports')->insert([
            'report_id' => 20,
            'status_log_id' => 10,
            'assignment_id' => 77,
            'incident_type' => 'flood',
            'property_damage' => 'major',
            'death_count' => 1,
            'injured_count' => 1,
            'missing_count' => 0,
        ]);
        DB::table('responder_field_report_members')->insert([
            'report_id' => 20,
            'household_id' => 'HH-1',
            'member_id' => 'M-1',
            'status_id' => 2,
            'status_key' => 'injured',
        ]);
    }

    public function test_admin_field_reports_can_be_scoped_to_an_assignment(): void
    {
        $query = app(RescuerFieldReportQuery::class);

        $matching = $query->paginateAdmin(['event_id' => 'EV-1', 'assignment_id' => 77], 20);
        $unmatched = $query->paginateAdmin(['event_id' => 'EV-1', 'assignment_id' => 78], 20);
        $specific = $query->paginateAdmin(['event_id' => 'EV-1', 'assignment_id' => 77, 'status_log_id' => 10], 20);
        $missing = $query->paginateAdmin(['event_id' => 'EV-1', 'assignment_id' => 77, 'status_log_id' => 11], 20);

        $this->assertCount(1, $matching->items());
        $this->assertSame(77, (int) $matching->items()[0]->assignment_id);
        $this->assertCount(0, $unmatched->items());
        $this->assertCount(1, $specific->items());
        $this->assertSame(10, (int) $specific->items()[0]->status_log_id);
        $this->assertCount(0, $missing->items());
    }

    public function test_admin_field_report_includes_the_saved_counts_and_member_assessment(): void
    {
        $row = app(RescuerFieldReportQuery::class)
            ->paginateAdmin(['event_id' => 'EV-1'], 20)
            ->items()[0];

        $report = (new RescuerMobileFieldReportResource($row))->resolve(Request::create('/'));

        $this->assertSame(1, $report['death_count']);
        $this->assertSame(1, $report['injured_count']);
        $this->assertSame(0, $report['missing_count']);
        $this->assertSame('One person needs evacuation.', $report['notes']);
        $this->assertSame('Rivera Household', $report['household_name']);
        $this->assertSame('12, River Road, Purok 4, Upper Sitio, Near bridge', $report['household_address']);
        $this->assertSame('Purok 4', $report['assigned_area']);
        $this->assertSame('Ramon Santos', $report['reporter_name']);
        $this->assertSame('Major damage', $report['property_damage_label']);
        $this->assertSame([[
            'member_id' => 'M-1',
            'name' => 'Sam Rivera',
            'status_key' => 'injured',
            'status_label' => 'Injured',
        ]], $report['members']);
    }
}
