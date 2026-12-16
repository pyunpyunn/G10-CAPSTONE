<?php

namespace App\Services\Mobile;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RescuerAccountSupport
{
    private const TEAM_ID_BASES = [
        'SRR' => 1000, 'ECM' => 2000, 'HFAPS' => 3000, 'BHERT' => 3500,
        'SST' => 4000, 'FMT' => 5000, 'RDT' => 6000, 'TRT' => 7000,
        'CLT' => 8000, 'RDANA' => 9000, 'PDANA' => 10000,
        'CWT' => 11000, 'HQCC' => 11000,
    ];
    public function validatePayload(Request $request, bool $isUpdate = false, ?object $existing = null): array
    {
        $validated = app(\App\Http\Requests\RescuerAccountPayloadValidator::class)->validate($request, $isUpdate, $existing);
        $validated['account_status'] = $validated['account_status'] ?? config('rescuers.account_defaults.account_status');

        if (! empty($validated['account_id'])) {
            $validated['account_id'] = strtoupper($validated['account_id']);
        }

        if (! empty($validated['responder_code'])) {
            $validated['responder_code'] = strtoupper($validated['responder_code']);
        }

        $teamCode = $this->teamCodeFromPayload($validated);

        if (! $isUpdate && empty($validated['account_id'])) {
            $validated['account_id'] = $this->nextAccountId($teamCode);
        }

        if (! $isUpdate && ! $this->accountIdMatchesTeam($validated['account_id'], $teamCode)) {
            throw ValidationException::withMessages([
                'account_id' => ['The generated Account ID must match the selected team code. Please reselect the team.'],
            ]);
        }

        return $validated;
    }

    public function ensureUniqueLogin(string $accountId, ?int $currentResponderId): void
    {
        $existingUser = DB::table('users')
            ->where('username', $accountId)
            ->exists();

        $existingResponder = DB::table('responders')
            ->where(function ($query) use ($accountId): void {
                $query->where('username', $accountId)
                    ->orWhere('responder_code', $accountId);
            })
            ->when($currentResponderId, fn ($query) => $query->where('responder_id', '<>', $currentResponderId))
            ->exists();

        if ($existingUser || $existingResponder) {
            throw ValidationException::withMessages([
                'account_id' => ['This Account ID is already used by another user.'],
            ]);
        }
    }

    public function ensureAccountTeamType(string $accountId, array $validated): void
    {
        $team = ! empty($validated['team_id'])
            ? DB::table('rescue_teams')->where('team_id', $validated['team_id'])->first()
            : DB::table('rescue_teams')->where('team_name', $validated['team_name'] ?? '')->first();
        if (! $team) {
            if (empty($validated['team_name'])) return;
            throw ValidationException::withMessages(['team_name' => ['Select a team that exists in team management.']]);
        }
        $hqTeam = $this->isHeadquartersTeam($team->team_type, $team->team_code);
        $role = ! empty($validated['role_id']) ? DB::table('roles')->where('role_id', $validated['role_id'])->first() : null;
        $baseRole = strtolower((string) ($role->base_role_key ?? $role->role_key ?? ''));
        $hqAccount = in_array($baseRole, ['chair', 'operations_admin', 'mitigation_prevention', 'preparedness', 'response', 'recovery_rehabilitation'], true);
        if ($hqAccount !== $hqTeam) {
            throw ValidationException::withMessages(['team_name' => ['Web roles do not belong to field teams; TL/TM accounts must be assigned to a field team.']]);
        }
    }

    public function headquartersForPayload(array $validated): bool
    {
        $team = ! empty($validated['team_id'])
            ? DB::table('rescue_teams')->where('team_id', $validated['team_id'])->first(['team_type', 'team_code'])
            : DB::table('rescue_teams')->where('team_name', $validated['team_name'] ?? '')->first(['team_type', 'team_code']);

        return $team ? $this->isHeadquartersTeam($team->team_type, $team->team_code) : false;
    }

    public function isHeadquartersTeam(?string $teamType, ?string $teamCode = null): bool
    {
        $type = strtoupper(trim((string) $teamType));
        if (in_array($type, ['FIELD RESCUERS', 'FIELD TEAM'], true)) return false;
        if (in_array($type, ['HQ', 'HQCC', 'HEADQUARTERS'], true)) return true;
        return strtoupper(trim((string) $teamCode)) === 'HQCC';
    }

    public function roleIdForAccount(string $teamCode, bool $headquarters = false): int
    {
        if ($headquarters || $teamCode === 'HQCC') {
            return app(\App\Services\Web\HeadquartersTeamSupport::class)->personnelRoleId();
        }

        return $this->rescuerRoleId();
    }

    public function rescuerRoleId(): int
    {
        $roleId = DB::table('roles')
            ->where('role_key', 'tm')
            ->value('role_id');

        if (! $roleId) {
            throw ValidationException::withMessages([
                'role' => ['The rescuer role is missing in the roles table. Ask the DB member to check roles.'],
            ]);
        }

        return (int) $roleId;
    }

    public function adminRoleId(): int
    {
        $roleId = DB::table('roles')
            ->where('role_key', 'operations_admin')
            ->value('role_id');

        if (! $roleId) {
            throw ValidationException::withMessages([
                'role' => ['The Operations/Admin role is missing in the roles table.'],
            ]);
        }

        return (int) $roleId;
    }

    public function teamIdFromPayload(array $validated): ?int
    {
        if (! empty($validated['team_id'])) {
            return (int) $validated['team_id'];
        }

        $teamName = trim((string) ($validated['team_name'] ?? ''));

        if ($teamName === '') {
            return null;
        }

        $existingTeamId = DB::table('rescue_teams')
            ->where('team_name', $teamName)
            ->value('team_id');

        if (! $existingTeamId) {
            throw ValidationException::withMessages(['team_name' => ['Select a team that exists in team management.']]);
        }

        return (int) $existingTeamId;
    }

    public function fullNameFromPayload(array $validated): string
    {
        $middle = app(\App\Presenters\RescuerAccountPresenter::class)->formatMiddleInitial($validated['middle_initial'] ?? '');

        return trim(collect([
            trim((string) $validated['first_name']),
            $middle,
            trim((string) $validated['last_name']),
        ])->filter()->join(' '));
    }

    public function uniqueDisplayUsername(string $fullName): string
    {
        $base = strtolower(preg_replace('/[^a-z0-9]+/i', '.', $fullName));
        $base = trim((string) $base, '.');
        $base = $base !== '' ? substr($base, 0, 30) : 'rescuer';
        $username = $base;
        $counter = 2;

        while ($this->displayUsernameExists($username)) {
            $suffix = '.'.$counter;
            $username = substr($base, 0, 40 - strlen($suffix)).$suffix;
            $counter++;
        }

        return $username;
    }

    public function displayUsernameExists(string $username): bool
    {
        $userExists = DB::table('users')
            ->whereRaw('LOWER(username) = ?', [strtolower($username)])
            ->exists();

        $responderLoginExists = DB::table('responders')
            ->where(function ($query) use ($username): void {
                $query->whereRaw('LOWER(username) = ?', [strtolower($username)])
                    ->orWhereRaw('LOWER(responder_code) = ?', [strtolower($username)]);
            })
            ->exists();

        return $userExists || $responderLoginExists;
    }

    public function nextAccountId(?string $teamCode = null): string
    {
        $teamCode = $this->normalizeTeamCode($teamCode ?: 'SAR');
        return $this->nextAccountIds([$teamCode])[$teamCode];
    }

    /**
     * @param  list<string>  $teamCodes
     * @return array<string, string>
     */
    public function nextAccountIds(array $teamCodes): array
    {
        $teamCodes = array_values(array_unique(array_map(
            fn (string $teamCode): string => $this->normalizeTeamCode($teamCode),
            $teamCodes,
        )));
        if ($teamCodes === []) {
            return [];
        }

        $accountIdsForCodes = fn (string $column) => static function ($query) use ($teamCodes, $column): void {
            foreach ($teamCodes as $index => $teamCode) {
                $method = $index === 0 ? 'where' : 'orWhere';
                $query->{$method}(function ($teamQuery) use ($column, $teamCode): void {
                    $teamQuery->where($column, 'like', $teamCode.'-%')
                        ->orWhere($column, 'like', 'BDRRM-'.$teamCode.'-%');
                });
            }
        };
        $accountIds = DB::table('users')
            ->where($accountIdsForCodes('username'))
            ->pluck('username')
            ->merge(DB::table('responders')->where($accountIdsForCodes('username'))->pluck('username'))
            ->merge(DB::table('responders')->where($accountIdsForCodes('responder_code'))->pluck('responder_code'));
        $sequences = array_fill_keys($teamCodes, 0);

        foreach ($accountIds as $accountId) {
            $parts = explode('-', strtoupper((string) $accountId));
            $teamCode = $this->normalizeTeamCode($parts[0] === 'BDRRM' ? ($parts[1] ?? '') : ($parts[0] ?? ''));
            if (array_key_exists($teamCode, $sequences)) {
                $sequences[$teamCode] = max(
                    $sequences[$teamCode],
                    $this->accountSequence((string) $accountId, $teamCode),
                );
            }
        }

        foreach ($sequences as $teamCode => $sequence) {
            $base = self::TEAM_ID_BASES[$teamCode] ?? 11000;
            $sequences[$teamCode] = 'BDRRM-'.$teamCode.'-'.str_pad(
                (string) (max($sequence, $base - 1) + 1),
                4,
                '0',
                STR_PAD_LEFT,
            );
        }

        return $sequences;
    }

    public function accountSequence(?string $accountId, string $teamCode): int
    {
        if (! $accountId || ! preg_match('/^(?:BDRRM-)?'.preg_quote($teamCode, '/').'-([0-9]{4,})$/i', $accountId, $matches)) {
            return 0;
        }

        return (int) $matches[1];
    }

    public function accountIdMatchesTeam(string $accountId, string $teamCode): bool
    {
        $base = self::TEAM_ID_BASES[$teamCode] ?? 11000;
        return preg_match('/^BDRRM-'.preg_quote($teamCode, '/').'-([0-9]{4,})$/i', $accountId, $matches) === 1
            && (int) $matches[1] >= $base;
    }

    public function nextResponderId(): int
    {
        return $this->nextId('responders', 'responder_id');
    }

    public function nextId(string $table, string $column): int
    {
        return app(\App\Services\Shared\OperationalSequence::class)->nextNumericId($table, $column);
    }

    public function nextResponderCode(?int $teamId): string
    {
        $team = $teamId
            ? DB::table('rescue_teams')->where('team_id', $teamId)->first(['team_code'])
            : null;

        $prefix = $team?->team_code ?: 'RSC';
        $count = DB::table('responders')->count() + 1;

        return $this->nextAccountId($prefix);
    }

    public function teamCode(string $teamName): string
    {
        $name = strtoupper(preg_replace('/[^A-Z0-9]/i', '', $teamName));
        $knownCode = match ($name) {
            'SEARCHRESCUEANDRETRIEVAL', 'SEARCHRESCUEANDRETRIEVALTEAM' => 'SRR',
            'EVACUATIONANDCAMPMANAGEMENT', 'EVACUATIONANDCAMPMANAGEMENTTEAM' => 'ECM',
            'HEALTHFIRSTAIDANDPSYCHOSOCIALSUPPORT', 'HEALTHFIRSTAIDANDPSYCHOSOCIALSUPPORTTEAM' => 'HFAPS',
            'BARANGAYHEALTHEMERGENCYRESPONSE', 'BARANGAYHEALTHEMERGENCYRESPONSETEAM', 'BHERT' => 'BHERT',
            'SECURITYANDSAFETY', 'SECURITYANDSAFETYTEAM' => 'SST',
            'FIREMANAGEMENT', 'FIREMANAGEMENTTEAM' => 'FMT',
            'RELIEFDISTRIBUTION', 'RELIEFDISTRIBUTIONTEAM' => 'RDT',
            'TRANSPORTATION', 'TRANSPORTATIONTEAM' => 'TRT',
            'CLEARINGOPERATIONS', 'CLEARINGOPERATIONSTEAM' => 'CLT',
            'COMMUNICATIONANDWARNING', 'COMMUNICATIONANDWARNINGTEAM' => 'CWT',
            'RAPIDDAMAGEASSESSMENTANDNEEDSANALYSIS', 'RAPIDDAMAGEASSESSMENTANDNEEDSANALYSISTEAM' => 'RDANA',
            'POSTDISASTERASSESSMENTANDNEEDSANALYSIS', 'POSTDISASTERASSESSMENTANDNEEDSANALYSISTEAM' => 'PDANA',
            'RESEARCHANDPLANNING', 'RESEARCHANDPLANNINGTEAM' => 'RPT',
            'LIVELIHOOD', 'LIVELIHOODTEAM' => 'LHT',
            'INFRASTRUCTUREANDSHELTER', 'INFRASTRUCTUREANDSHELTERTEAM' => 'ISH',
            default => null,
        };

        preg_match_all('/[A-Z0-9]+/i', $teamName, $words);
        $initials = implode('', array_map(static fn (string $word): string => substr($word, 0, 1), $words[0]));

        return $knownCode ?? $this->normalizeTeamCode($initials ?: 'TEAM');
    }

    public function teamCodeFromPayload(array $validated): string
    {
        $teamName = trim((string) ($validated['team_name'] ?? ''));
        $team = DB::table('rescue_teams')
            ->when(! empty($validated['team_id']), fn ($query) => $query->where('team_id', $validated['team_id']))
            ->when(empty($validated['team_id']) && $teamName !== '', fn ($query) => $query->where('team_name', $teamName))
            ->first(['team_code']);

        if ($team) return $this->normalizeTeamCode($team->team_code);
        if ($teamName !== '') {
            throw ValidationException::withMessages(['team_name' => ['Select a team that exists in team management.']]);
        }

        return $this->normalizeTeamCode('SAR');
    }

    public function normalizeTeamCode(string $teamCode): string
    {
        $code = strtoupper(preg_replace('/[^A-Z0-9]/i', '', $teamCode));

        return match ($code) {
            'SAR' => 'SRR',
            'MED' => 'HFAPS',
            'EVC' => 'ECM',
            'LOG' => 'RDT',
            'COM' => 'CWT',
            'FIR' => 'FMT',
            'DANA' => 'RDANA',
            'SEC' => 'SST',
            default => substr($code ?: 'TEAM', 0, 8),
        };
    }

    public function isSupportedMobileTeamCode(string $teamCode): bool
    {
        return array_key_exists($this->normalizeTeamCode($teamCode), self::TEAM_ID_BASES);
    }
}
