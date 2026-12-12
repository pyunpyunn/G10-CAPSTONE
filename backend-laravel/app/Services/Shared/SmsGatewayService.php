<?php

namespace App\Services\Shared;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use App\Support\RequestSchema as Schema;

class SmsGatewayService
{
    public function sendDirectSms(string $phoneNumber, string $message): array
    {
        if (! $this->baseUrl() || ! $this->username() || ! $this->password()) {
            return $this->result('not_configured', 1, 'Android SMS Gateway URL and credentials are not configured.');
        }

        $number = $this->normalizeNumber($phoneNumber);
        if (! $number) {
            return $this->result('invalid_number', 1, 'The phone number is not a valid Philippine mobile number.');
        }

        try {
            $response = Http::withBasicAuth($this->username(), $this->password())
                ->acceptJson()
                ->asJson()
                ->timeout(20)
                ->post($this->messageUrl(), [
                    'textMessage' => ['text' => $message],
                    'phoneNumbers' => [$number],
                ]);

            if (! $response->successful()) {
                Log::warning('Direct SMS gateway request failed', ['status' => $response->status()]);
                return $this->result('failed', 1, 'Android SMS Gateway did not accept the message.');
            }

            $providerId = $response->json('id') ?? $response->json('messageId');
            return [
                'status' => 'accepted',
                'recipient_count' => 1,
                'accepted_count' => 1,
                'provider_ids' => $providerId ? [(string) $providerId] : [],
                'message' => 'Android gateway accepted the SMS request.',
                'errors' => [],
            ];
        } catch (\Throwable $error) {
            Log::warning('Direct SMS gateway send failed', ['message' => $error->getMessage()]);
            return $this->result('failed', 1, 'Android SMS Gateway could not send the message.');
        }
    }

    public function sendBroadcastSms(string $message, array $options = []): array
    {
        if (! $this->baseUrl() || ! $this->username() || ! $this->password()) {
            return $this->result('not_configured', 0, 'Android SMS Gateway URL and credentials are not configured.');
        }

        [$numbers, $limitExceeded] = $this->recipientPhoneNumbers($options);

        if ($limitExceeded) {
            return $this->result('limit_exceeded', $this->recipientLimit() + 1, 'SMS recipient limit exceeded; narrow the broadcast audience.');
        }

        if ($numbers === []) {
            return $this->result('no_recipients', 0, 'No household contact numbers were found.');
        }

        $sent = 0;
        $providerIds = [];
        $errors = [];

        $batchSize = max(1, min(100, (int) config('services.sms_gateway.batch_size', 20)));
        foreach (array_chunk($numbers, $batchSize) as $chunk) {
            try {
                $response = Http::withBasicAuth($this->username(), $this->password())
                    ->acceptJson()
                    ->asJson()
                    ->timeout(20)
                    ->post($this->messageUrl(), [
                        'textMessage' => ['text' => $message],
                        'phoneNumbers' => $chunk,
                    ]);

                if (! $response->successful()) {
                    $errors[] = 'HTTP '.$response->status().': '.substr($response->body(), 0, 300);
                    continue;
                }

                $sent += count($chunk);
                $providerId = $response->json('id') ?? $response->json('messageId');
                if ($providerId) {
                    $providerIds[] = (string) $providerId;
                }
            } catch (\Throwable $error) {
                Log::warning('SMS gateway send failed', ['message' => $error->getMessage()]);
                $errors[] = $error->getMessage();
            }
        }

        if ($sent === 0) {
            return ['status' => 'failed', 'recipient_count' => count($numbers), 'accepted_count' => 0,
                'provider_ids' => [], 'message' => 'SMS gateway did not accept the message.', 'errors' => $errors];
        }

        return ['status' => $errors === [] ? 'accepted' : 'partial', 'recipient_count' => count($numbers),
            'accepted_count' => $sent, 'provider_ids' => $providerIds, 'message' => 'Android gateway accepted the SMS request(s).', 'errors' => $errors];
    }

    private function recipientPhoneNumbers(array $options): array
    {
        if (! Schema::hasTable('households') || ! Schema::hasColumn('households', 'contact_number')) {
            return [[], false];
        }

        $query = DB::table('households as h')->whereNotNull('h.contact_number')->where('h.contact_number', '<>', '');
        if (Schema::hasColumn('households', 'deleted_at')) {
            $query->whereNull('h.deleted_at');
        }

        $puroks = collect($options['household_puroks'] ?? [])->map(fn ($name) => trim((string) $name))->filter()->unique()->values()->all();
        if ($puroks !== [] && (! Schema::hasColumn('households', 'address_id')
            || ! Schema::hasTable('addresses')
            || ! Schema::hasTable('sitios'))) {
            // Never broaden a scoped broadcast when the target location cannot be verified.
            return [[], false];
        }
        if ($puroks !== []) {
            $query
                ->join('addresses as a_sms', 'a_sms.address_id', '=', 'h.address_id')
                ->join('sitios as s_sms', 's_sms.sitio_id', '=', 'a_sms.sitio_id')
                ->whereIn('s_sms.sitio_name', $puroks);

            if (Schema::hasColumn('addresses', 'deleted_at')) {
                $query->whereNull('a_sms.deleted_at');
            }
        }

        $householdIds = collect($options['household_ids'] ?? [])->filter()->unique()->values()->all();
        if ($householdIds !== []) {
            $query->whereIn('h.household_id', $householdIds);
        }

        $rawNumbers = $query->distinct()->limit($this->recipientLimit() + 1)->pluck('h.contact_number');
        if ($rawNumbers->count() > $this->recipientLimit()) {
            return [[], true];
        }

        return [$rawNumbers->map(fn ($number) => $this->normalizeNumber((string) $number))
            ->filter()->unique()->values()->all(), false];
    }

    private function recipientLimit(): int
    {
        return max(1, min(100000, (int) config('services.sms_gateway.max_recipients', 10000)));
    }

    private function normalizeNumber(string $number): ?string
    {
        $digits = preg_replace('/\D+/', '', $number);
        if (! $digits) return null;
        if (str_starts_with($digits, '0') && strlen($digits) === 11) return '+63'.substr($digits, 1);
        if (str_starts_with($digits, '9') && strlen($digits) === 10) return '+63'.$digits;
        if (str_starts_with($digits, '63') && strlen($digits) === 12) return '+'.$digits;
        return null;
    }

    private function baseUrl(): string
    {
        return rtrim(trim((string) config('services.sms_gateway.base_url')), '/');
    }

    private function username(): string { return trim((string) config('services.sms_gateway.username')); }
    private function password(): string { return trim((string) config('services.sms_gateway.password')); }

    private function messageUrl(): string
    {
        return $this->baseUrl().'/'.ltrim((string) config('services.sms_gateway.message_path', '/message'), '/');
    }

    private function result(string $status, int $count, string $message): array
    {
        return ['status' => $status, 'recipient_count' => $count, 'accepted_count' => 0,
            'provider_ids' => [], 'message' => $message, 'errors' => []];
    }
}






