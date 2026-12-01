<?php

namespace Database\Seeders;

use App\Services\Mobile\RescuerMobileSupport;
use App\Support\RescuerHouseholdQueue;
use App\Support\RequestSchema as Schema;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class FieldReportDemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! in_array(app()->environment(), ['local', 'testing'], true)) {
            throw new RuntimeException('Sample field reports may only be seeded in local or testing environments.');
        }

        $assignmentId = filter_var(env('FIELD_REPORT_DEMO_ASSIGNMENT_ID'), FILTER_VALIDATE_INT);
        if (! $assignmentId || $assignmentId < 1) {
            throw new RuntimeException('Set FIELD_REPORT_DEMO_ASSIGNMENT_ID to a local dispatch with a pending household in its mobile queue.');
        }

        foreach ([
            'household_status_logs', 'responder_field_reports', 'responder_field_report_members',
            'households', 'household_members', 'member_statuses', 'household_statuses',
            'responder_assignments', 'responders', 'property_damage_levels',
        ] as $table) {
            if (! Schema::hasTable($table)) {
                throw new RuntimeException("Cannot seed a sample field report: {$table} is unavailable.");
            }
        }
        foreach ([
            'responder_assignments' => ['assignment_id', 'household_id', 'responder_id', 'disaster_id'],
            'responder_field_reports' => ['report_id', 'assignment_id', 'responder_id', 'household_id', 'status_log_id'],
            'household_status_logs' => ['status_log_id', 'household_id', 'disaster_id', 'status_id'],
            'responder_field_report_members' => ['report_id', 'household_id', 'member_id', 'status_id', 'status_key'],
        ] as $table => $columns) {
            foreach ($columns as $column) {
                if (! Schema::hasColumn($table, $column)) {
                    throw new RuntimeException("Cannot seed a sample field report: {$table}.{$column} is unavailable.");
                }
            }
        }

        $assignment = DB::table('responder_assignments')->where('assignment_id', $assignmentId)->first();
        if (! $assignment || empty($assignment->responder_id)) {
            throw new RuntimeException('The selected dispatch must have an assigned responder.');
        }

        $assignmentStatus = str_replace('-', '_', RescuerHouseholdQueue::status($assignment, (int) $assignment->responder_id));
        if (! in_array($assignmentStatus, ['accepted', 'dispatched', 'en_route', 'on_scene'], true)) {
            throw new RuntimeException('The selected dispatch is not active for its assigned responder.');
        }

        $householdId = RescuerHouseholdQueue::target($assignment, (int) $assignment->responder_id);
        if (! $householdId) {
            throw new RuntimeException('The selected dispatch has no pending household in its mobile queue.');
        }

        $householdQuery = DB::table('households')->where('household_id', $householdId);
        if (Schema::hasColumn('households', 'deleted_at')) {
            $householdQuery->whereNull('deleted_at');
        }
        if (! $householdQuery->exists()) {
            throw new RuntimeException('The pending household in this dispatch was not found or is no longer active.');
        }

        if (DB::table('responder_field_reports')
            ->where('assignment_id', $assignmentId)
            ->where('household_id', $householdId)
            ->where('responder_id', $assignment->responder_id)
            ->exists()) {
            throw new RuntimeException('This household already has a field report for the dispatch. The seeder will not replace or duplicate it.');
        }

        $membersQuery = DB::table('household_members')->where('household_id', $householdId);
        if (Schema::hasColumn('household_members', 'deleted_at')) {
            $membersQuery->whereNull('deleted_at');
        }
        $members = $membersQuery->orderBy('member_id')->get(['member_id']);
        if ($members->isEmpty()) {
            throw new RuntimeException('The pending household has no current members to assess.');
        }

        $availableStatuses = DB::table('member_statuses')
            ->when(Schema::hasColumn('member_statuses', 'is_active'), fn ($query) => $query->where('is_active', true))
            ->get(['status_id', 'status_key'])
            ->keyBy('status_key');
        $statusAliases = [
            'safe' => ['safe'],
            'evacuated' => ['evacuated', 'relocated'],
            'injured' => ['injured'],
            'missing' => ['missing'],
            'dead' => ['dead', 'deceased'],
        ];
        $statuses = collect($statusAliases)->map(function (array $aliases) use ($availableStatuses): ?object {
            foreach ($aliases as $alias) {
                if ($availableStatuses->has($alias)) {
                    return $availableStatuses->get($alias);
                }
            }
            return null;
        })->filter()->values();
        if ($statuses->isEmpty()) {
            throw new RuntimeException('The member status catalog has no active status supported by the field report matrix.');
        }

        $damageQuery = DB::table('property_damage_levels');
        if (Schema::hasColumn('property_damage_levels', 'is_active')) {
            $damageQuery->where('is_active', true);
        }
        $damageKey = $damageQuery->where('damage_key', 'major_damage')->value('damage_key');
        if (! $damageKey) {
            throw new RuntimeException('The active property damage catalog is missing major_damage.');
        }

        $householdStatusId = DB::table('household_statuses')
            ->whereIn('status_key', ['needs_help', 'unsafe', 'reported'])
            ->value('status_id') ?? DB::table('household_statuses')->orderBy('status_id')->value('status_id');
        if (! $householdStatusId) {
            throw new RuntimeException('The household status catalog is empty.');
        }

        $responderUserId = Schema::hasColumn('responders', 'user_id')
            ? DB::table('responders')->where('responder_id', $assignment->responder_id)->value('user_id')
            : null;
        $sampleMembers = $members->values()->map(function (object $member, int $index) use ($statuses): array {
            $status = $statuses->values()->get($index % $statuses->count());
            return [
                'member_id' => (string) $member->member_id,
                'status_id' => (int) $status->status_id,
                'status_key' => (string) $status->status_key,
            ];
        })->all();
        $counts = [
            'death_count' => collect($sampleMembers)->whereIn('status_key', ['dead', 'deceased'])->count(),
            'injured_count' => collect($sampleMembers)->where('status_key', 'injured')->count(),
            'missing_count' => collect($sampleMembers)->where('status_key', 'missing')->count(),
        ];
        $notes = 'Sample mobile field assessment for interface review; not a verified operational report.';
        $reportNotes = json_encode([
            'report_type' => 'rescuer_field_report',
            'assignment_id' => (int) $assignmentId,
            'incident_type' => 'flood',
            'property_damage' => $damageKey,
            ...$counts,
            'user_notes' => $notes,
            'members' => $sampleMembers,
        ], JSON_UNESCAPED_SLASHES);
        $idempotencyKey = 'local-demo-field-report-'.$assignmentId;
        $payloadHash = hash('sha256', json_encode([$assignmentId, $sampleMembers, $damageKey, $notes]));
        $now = now();
        $support = app(RescuerMobileSupport::class);
        $reportId = $support->nextId('responder_field_reports', 'report_id');
        $statusLogId = $support->nextId('household_status_logs', 'status_log_id');

        DB::transaction(function () use (
            $support, $assignment, $assignmentId, $householdId, $responderUserId, $householdStatusId,
            $sampleMembers, $counts, $notes, $reportNotes, $damageKey, $idempotencyKey,
            $payloadHash, $now, $reportId, $statusLogId,
        ): void {
            DB::table('household_status_logs')->insert($support->filterColumns('household_status_logs', [
                'status_log_id' => $statusLogId,
                'responder_id' => $assignment->responder_id,
                'disaster_id' => $assignment->disaster_id,
                'household_id' => $householdId,
                'status_id' => $householdStatusId,
                'source' => 'responder_field_report',
                'submitted_by_user_id' => $responderUserId,
                'assignment_id' => $assignmentId,
                'notes' => $reportNotes,
                'submitted_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]));

            DB::table('responder_field_reports')->insert($support->filterColumns('responder_field_reports', [
                'report_id' => $reportId,
                'responder_id' => $assignment->responder_id,
                'disaster_id' => $assignment->disaster_id,
                'household_id' => $householdId,
                'assignment_id' => $assignmentId,
                'submitted_by_user_id' => $responderUserId,
                'status_log_id' => $statusLogId,
                'incident_type' => 'flood',
                'property_damage' => $damageKey,
                ...$counts,
                'idempotency_key' => $idempotencyKey,
                'payload_hash' => $payloadHash,
                'notes' => $reportNotes,
                'submitted_at' => $now,
                'created_at' => $now,
            ]));

            foreach ($sampleMembers as $member) {
                DB::table('responder_field_report_members')->insert($support->filterColumns('responder_field_report_members', [
                    'report_id' => $reportId,
                    'household_id' => $householdId,
                    'disaster_id' => $assignment->disaster_id,
                    'member_id' => $member['member_id'],
                    'status_id' => $member['status_id'],
                    'status_key' => $member['status_key'],
                    'assessed_at' => $now,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]));
            }
        });

        $this->command?->info("Inserted local demo field report {$reportId} for dispatch {$assignmentId}, household {$householdId}.");
    }
}
