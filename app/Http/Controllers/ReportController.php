<?php

namespace App\Http\Controllers;

use App\Models\Service;
use App\Services\QueueService;
use App\Services\ReportService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    public function __construct(private ReportService $reports, private QueueService $queue)
    {
    }

    public function index(): View
    {
        return view('antrian.reports', [
            'orgName' => $this->queue->orgName(),
            'services' => Service::withTrashed()->orderBy('sort')->orderBy('code')->get(),
            'today' => $this->queue->today(),
        ]);
    }

    public function data(Request $request): JsonResponse
    {
        [$from, $to, $serviceId] = $this->filters($request);

        return response()->json($this->reports->build($from, $to, $serviceId));
    }

    /** Ekspor detail tiket ke CSV (pemisah titik koma, siap dibuka di Excel). */
    public function export(Request $request): StreamedResponse
    {
        [$from, $to, $serviceId] = $this->filters($request);
        $labels = ReportService::STATUS_LABELS;
        $fmtMin = fn ($sec) => $sec === null ? '' : number_format(max(0, (int) $sec) / 60, 1, ',', '');
        $fmtTime = fn ($ts) => $this->reports->local($ts)?->format('H:i:s') ?? '';

        return response()->streamDownload(function () use ($from, $to, $serviceId, $labels, $fmtMin, $fmtTime) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF"); // BOM agar huruf terbaca benar di Excel
            fputcsv($out, ['Tanggal', 'Nomor', 'NIP', 'Nama', 'Layanan', 'Status', 'Jam ambil', 'Jam dipanggil pertama', 'Jam selesai',
                'Loket', 'Jumlah panggilan', 'Waktu tunggu (menit)', 'Lama layanan (menit)'], ';');

            foreach ($this->reports->ticketRows($from, $to, $serviceId) as $r) {
                fputcsv($out, [
                    Carbon::parse($r->date)->format('d/m/Y'),
                    $r->number,
                    $r->participant_nip !== null ? "\t" . $r->participant_nip : '', // tab: agar NIP panjang tidak dirusak Excel
                    $r->participant_name,
                    $r->service_name,
                    $labels[$r->status] ?? $r->status,
                    $fmtTime($r->created_at),
                    $fmtTime($r->first_called_at),
                    $fmtTime($r->finished_at),
                    $r->counter_name,
                    $r->call_count,
                    $fmtMin($r->wait_sec),
                    $r->status === 'done' ? $fmtMin($r->service_sec) : '',
                ], ';');
            }
            fclose($out);
        }, "laporan-antrian_{$from}_{$to}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** @return array{0:string,1:string,2:?int} */
    private function filters(Request $request): array
    {
        $today = $this->queue->today();
        $data = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'service' => ['nullable', 'integer'],
        ]);

        $from = $data['from'] ?? $today;
        $to = $data['to'] ?? $from;
        if ($to < $from) {
            [$from, $to] = [$to, $from];
        }
        // Batasi maksimal 1 tahun per laporan
        if (Carbon::parse($from)->diffInDays(Carbon::parse($to)) > 366) {
            $from = Carbon::parse($to)->subDays(366)->toDateString();
        }

        return [$from, $to, isset($data['service']) ? (int) $data['service'] : null];
    }
}
