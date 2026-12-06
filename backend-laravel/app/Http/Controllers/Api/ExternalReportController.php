<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Queries\SituationReportQuery;
use App\Services\Web\ReportFileService;
use App\Services\Web\ReportGenerationService;
use App\Services\Web\SituationReportService;
use App\Support\SituationReportSections;
use App\Support\SituationReportSnapshot;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;

class ExternalReportController extends Controller
{
    private const REPORT_PREPARER = 'Emergency Operations Center: ResQperation System';

    public function handshake()
    {
        return response()->json([
            'status' => 'success',
            'authenticated' => true,
            'source' => 'RESQPERATION',
            'generate_endpoint' => '/api/v1/external/reports/generate',
            'report_types' => ['general', 'all', 'archive', 'situation'],
            'situation_sections' => SituationReportSections::LABELS,
            'situation_requires_review' => false,
            'automatic_acceptance' => true,
            'request_endpoint' => '/api/v1/external/report-requests',
            'options_endpoint' => '/api/v1/external/reports/options',
            'request_fields' => ['api_version (required: 4.0)', 'source_system', 'event_id', 'sitio_id', 'included_sections', 'format', 'purpose', 'reference (optional)'],
            'all_sitios_value' => 'all',
            'api_version' => '4.0',
            'formats' => ['json', 'pdf', 'csv', 'xlsx'],
            'response_outputs' => [
                'report_data' => 'application/json; requested sections only',
                'pdf' => 'Signed PDF download URL for the same report snapshot',
            ],
            'archive_categories' => ['disaster-events', 'field-reports', 'household-status-logs', 'dispatch-logs', 'radio-communication-logs', 'resource-requests', 'situation-reports'],
            'expires_in_minutes' => (int) config('reports.expires_minutes', 30),
        ])->header('Cache-Control', 'no-store');
    }

    /**
     * GET  /api/v1/external/reports
     * POST /api/v1/external/reports/generate
     *
     * Unified with EvaTrack's external report contract:
     * - Default GET (`format=json`): returns structured JSON of the latest (or requested) situation report.
     * - `format=pdf` (or POST `report_type=general|all`): renders ResQperation's official PDF report,
     *   stores it, and returns JSON with expiring signed `download_url` (inline preview) and
     *   `attachment_url` (forced download).
     * - Preserves existing `archive` and v4.0 `situation` (with `api_version`) requests.
     */
    public function generate(Request $request, ReportGenerationService $reports)
    {
        $reportType = strtolower((string) $request->input('report_type', 'general'));
        $defaultFormat = $request->isMethod('GET') ? 'json' : 'pdf';
        $format = strtolower((string) $request->input('format', $defaultFormat));

        // Preserve existing v4.0 approval-exchange path when `situation` is submitted with api_version
        if (!$request->user() && $reportType === 'situation' && $request->filled('api_version')) {
            return app(ReportExchangeController::class)->store($request);
        }

        // Preserve existing archive & authenticated report generation paths
        if ($request->user() || $reportType === 'archive') {
            return $reports->generate($request);
        }

        abort_unless(in_array($reportType, ['general', 'all', 'situation'], true), 403);
        abort_unless(in_array($format, ['json', 'pdf', 'csv', 'xlsx'], true), 422);

        $query = app(SituationReportQuery::class);
        $eventId = $request->filled('event_id') && $request->input('event_id') !== 'all'
            ? (string) $request->input('event_id')
            : null;

        if (!$eventId) {
            $latestEvent = $query->eventOptions()->first();
            $eventId = $latestEvent?->event_id ? (string) $latestEvent->event_id : null;
        }

        if (!$eventId) {
            if ($format === 'json') {
                return response()->json([
                    'status' => 'success',
                    'report_type' => 'general',
                    'format' => 'json',
                    'meta' => [
                        'event_id' => 'all',
                        'generated_at' => now()->toIso8601String(),
                        'generated_by' => self::REPORT_PREPARER,
                    ],
                    'data' => [],
                ]);
            }

            return response()->json([
                'status' => 'error',
                'message' => 'No disaster events are available in ResQperation to generate a report.',
            ], 404);
        }

        $sitioId = $request->filled('sitio_id') && $request->input('sitio_id') !== 'all'
            ? (string) $request->input('sitio_id')
            : null;

        $situationService = app(SituationReportService::class);
        $summaryResponse = $situationService->eventSummary($eventId, $sitioId, true);
        if ($summaryResponse->getStatusCode() !== 200) {
            return $summaryResponse;
        }

        $summaryPayload = $summaryResponse->getData(true)['data']['summary'] ?? [];
        $summary = SituationReportSnapshot::forRendering($summaryPayload);
        $summary['schema_version'] = '4.0';
        $summary['included_sections'] = is_array($request->input('included_sections')) && !empty($request->input('included_sections'))
            ? array_values(array_intersect($request->input('included_sections'), array_keys(SituationReportSections::LABELS)))
            : array_keys(SituationReportSections::LABELS);
        if (empty($summary['included_sections'])) {
            $summary['included_sections'] = array_keys(SituationReportSections::LABELS);
        }
        $summary['report']['report_type'] = $summary['report']['report_type'] ?? 'progress';
        $summary['report']['report_number'] = $query->nextReportNumber($eventId);
        $summary['report']['prepared_by'] = self::REPORT_PREPARER;
        $summary['report']['reviewed_by'] = 'External System API';

        if ($format === 'json') {
            return response()->json([
                'status' => 'success',
                'report_type' => $reportType === 'all' ? 'general' : $reportType,
                'format' => 'json',
                'meta' => [
                    'event_id' => $eventId,
                    'sitio_id' => $sitioId ?? 'all',
                    'generated_at' => now()->toIso8601String(),
                    'generated_by' => self::REPORT_PREPARER,
                ],
                'data' => $summary,
            ])->header('Cache-Control', 'no-store');
        }

        $files = app(ReportFileService::class);
        $fileResult = $format === 'pdf'
            ? $files->generateSituationPdf($summary)
            : $files->generateSituationSpreadsheet($summary, $format);

        $expires = now()->addMinutes((int) config('reports.expires_minutes', 30));
        $fileName = $fileResult['file_name'];
        $attachmentUrl = config('reports.disk') === 's3'
            ? Storage::disk('s3')->temporaryUrl('reports/'.$fileName, $expires, [
                'ResponseContentDisposition' => 'attachment; filename="'.$fileName.'"',
            ])
            : URL::temporarySignedRoute('external.reports.download', $expires, ['filename' => $fileName, 'download' => 1]);

        return response()->json([
            'status' => 'success',
            'message' => 'Report generated successfully.',
            'report_type' => $reportType === 'all' ? 'general' : $reportType,
            'format' => $format,
            'file_name' => $fileName,
            'download_url' => $fileResult['download_url'],
            'attachment_url' => $attachmentUrl,
            'expires_at' => $fileResult['expires_at'] ?? $expires->toIso8601String(),
            'expires_in_minutes' => $fileResult['expires_in_minutes'] ?? (int) config('reports.expires_minutes', 30),
        ])->header('Cache-Control', 'no-store');
    }

    public function status(string $token)
    {
        abort_unless(Str::isUuid($token), 404);
        $disk = Storage::disk('local');
        $path = 'report-jobs/'.$token.'.json';
        abort_unless($disk->exists($path), 404);
        return response()->json(json_decode($disk->get($path), true));
    }

    public function download(Request $request, string $filename)
    {
        abort_unless(preg_match('/^[a-zA-Z0-9_-]+\.(pdf|csv|xlsx)$/D', $filename), 404);
        $disk = Storage::disk(config('reports.disk'));
        $path = 'reports/'.$filename;
        abort_unless($disk->exists($path), 404);

        $isPdf = str_ends_with(strtolower($filename), '.pdf');
        if ($isPdf && !$request->boolean('download')) {
            return $disk->response($path, $filename, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => 'inline; filename="'.$filename.'"',
                'Cache-Control' => 'private, max-age=1800',
            ]);
        }

        return $disk->download($path, $filename);
    }
}
