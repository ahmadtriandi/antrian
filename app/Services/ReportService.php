<?php

namespace App\Services;

use App\Models\Counter;
use App\Models\Service;
use Carbon\Carbon;
use Carbon\CarbonPeriod;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\LazyCollection;

/**
 * Laporan antrian.
 *  - Waktu tunggu  = tiket diambil -> pertama kali dipanggil
 *  - Lama layanan  = panggilan terakhir -> ditandai "Selesai" (hanya tiket selesai)
 *  - Tidak hadir   = status akhir tiket "skipped" (yang dipanggil ulang lalu datang dihitung selesai)
 */
class ReportService
{
    public const STATUS_LABELS = [
        'waiting' => 'Menunggu',
        'called' => 'Dipanggil',
        'done' => 'Selesai',
        'skipped' => 'Tidak hadir',
    ];

    /** Data mentah per tiket untuk rentang tanggal (dipakai laporan & ekspor). */
    public function ticketRows(string $from, string $to, ?int $serviceId = null): LazyCollection
    {
        $firstCall = DB::table('call_logs')
            ->selectRaw('ticket_id, MIN(created_at) AS first_called_at')
            ->whereBetween('date', [$from, $to])
            ->groupBy('ticket_id');

        return DB::table('tickets')
            ->leftJoinSub($firstCall, 'fc', 'fc.ticket_id', '=', 'tickets.id')
            ->leftJoin('services', 'services.id', '=', 'tickets.service_id')
            ->leftJoin('counters', 'counters.id', '=', 'tickets.counter_id')
            ->leftJoin('participants', 'participants.id', '=', 'tickets.participant_id')
            ->whereBetween('tickets.date', [$from, $to])
            ->when($serviceId, fn ($q) => $q->where('tickets.service_id', $serviceId))
            ->orderBy('tickets.id')
            ->select([
                'tickets.id', 'tickets.date', 'tickets.number', 'tickets.service_id',
                'services.name as service_name', 'tickets.counter_id', 'counters.name as counter_name',
                'tickets.status', 'tickets.call_count', 'tickets.created_at', 'fc.first_called_at',
                'tickets.called_at', 'tickets.finished_at',
                'participants.nip as participant_nip', 'participants.name as participant_name',
            ])
            ->selectRaw('TIMESTAMPDIFF(SECOND, tickets.created_at, fc.first_called_at) AS wait_sec')
            ->selectRaw('TIMESTAMPDIFF(SECOND, tickets.called_at, tickets.finished_at) AS service_sec')
            ->cursor();
    }

    /** Ubah timestamp database ke jam lokal antrian. */
    public function local(?string $ts): ?Carbon
    {
        return $ts ? Carbon::parse($ts, config('app.timezone'))->setTimezone(config('antrian.timezone')) : null;
    }

    public function build(string $from, string $to, ?int $serviceId = null): array
    {
        $days = [];
        foreach (CarbonPeriod::create($from, $to) as $d) {
            $key = $d->toDateString();
            $days[$key] = ['date' => $key, 'total' => 0, 'done' => 0, 'skipped' => 0, 'waitSum' => 0, 'waitN' => 0];
        }
        $hours = array_fill(0, 24, 0);
        $services = [];
        $counters = [];
        $sum = ['total' => 0, 'done' => 0, 'skipped' => 0, 'open' => 0, 'waitSum' => 0, 'waitN' => 0, 'waitMax' => 0, 'svcSum' => 0, 'svcN' => 0];

        $blank = fn (string $name) => ['name' => $name, 'total' => 0, 'done' => 0, 'skipped' => 0, 'waitSum' => 0, 'waitN' => 0, 'svcSum' => 0, 'svcN' => 0];

        foreach ($this->ticketRows($from, $to, $serviceId) as $r) {
            $wait = $r->wait_sec !== null ? max(0, (int) $r->wait_sec) : null;
            $serve = ($r->status === 'done' && $r->service_sec !== null) ? max(0, (int) $r->service_sec) : null;

            $sum['total']++;
            $sum[$r->status === 'done' ? 'done' : ($r->status === 'skipped' ? 'skipped' : 'open')]++;
            if ($wait !== null) {
                $sum['waitSum'] += $wait;
                $sum['waitN']++;
                $sum['waitMax'] = max($sum['waitMax'], $wait);
            }
            if ($serve !== null) {
                $sum['svcSum'] += $serve;
                $sum['svcN']++;
            }

            if (isset($days[$r->date])) {
                $days[$r->date]['total']++;
                if (in_array($r->status, ['done', 'skipped'], true)) {
                    $days[$r->date][$r->status]++;
                }
                if ($wait !== null) {
                    $days[$r->date]['waitSum'] += $wait;
                    $days[$r->date]['waitN']++;
                }
            }

            if ($created = $this->local($r->created_at)) {
                $hours[$created->hour]++;
            }

            $s = &$services[$r->service_id];
            $s ??= $blank($r->service_id ? ($r->service_name ?? 'Layanan terhapus') : 'Antrean peserta');
            $s['total']++;
            if (in_array($r->status, ['done', 'skipped'], true)) {
                $s[$r->status]++;
            }
            if ($wait !== null) {
                $s['waitSum'] += $wait;
                $s['waitN']++;
            }
            if ($serve !== null) {
                $s['svcSum'] += $serve;
                $s['svcN']++;
            }
            unset($s);

            if ($r->counter_id) {
                $c = &$counters[$r->counter_id];
                $c ??= $blank($r->counter_name ?? 'Loket terhapus');
                $c['total']++;
                if (in_array($r->status, ['done', 'skipped'], true)) {
                    $c[$r->status]++;
                }
                if ($serve !== null) {
                    $c['svcSum'] += $serve;
                    $c['svcN']++;
                }
                unset($c);
            }
        }

        $min = fn ($total, $n) => $n ? round($total / $n / 60, 1) : null;
        $pct = fn ($part, $whole) => $whole ? round($part / $whole * 100, 1) : null;
        $finish = fn (array $x) => [
            'name' => $x['name'],
            'total' => $x['total'],
            'done' => $x['done'],
            'skipped' => $x['skipped'],
            'noShowPct' => $pct($x['skipped'], $x['total']),
            'avgWaitMin' => $min($x['waitSum'], $x['waitN']),
            'avgServiceMin' => $min($x['svcSum'], $x['svcN']),
        ];

        // Pastikan layanan & loket aktif tetap tampil walau tanpa tiket
        foreach (Service::when($serviceId, fn ($q) => $q->whereKey($serviceId))->get() as $svc) {
            $services[$svc->id] ??= $blank($svc->name);
        }
        foreach (Counter::all() as $ctr) {
            $counters[$ctr->id] ??= $blank($ctr->name);
        }

        return [
            'range' => ['from' => $from, 'to' => $to, 'serviceId' => $serviceId],
            'summary' => [
                'total' => $sum['total'],
                'done' => $sum['done'],
                'skipped' => $sum['skipped'],
                'open' => $sum['open'],
                'donePct' => $pct($sum['done'], $sum['total']),
                'noShowPct' => $pct($sum['skipped'], $sum['total']),
                'avgWaitMin' => $min($sum['waitSum'], $sum['waitN']),
                'maxWaitMin' => $sum['waitN'] ? round($sum['waitMax'] / 60, 1) : null,
                'avgServiceMin' => $min($sum['svcSum'], $sum['svcN']),
            ],
            'days' => array_values(array_map(fn ($d) => [
                'date' => $d['date'],
                'total' => $d['total'],
                'done' => $d['done'],
                'skipped' => $d['skipped'],
                'avgWaitMin' => $min($d['waitSum'], $d['waitN']),
            ], $days)),
            'hours' => $hours,
            'services' => array_values(array_map($finish, $services)),
            'counters' => array_values(array_map($finish, $counters)),
            'staff' => $this->staff($from, $to, $serviceId),
        ];
    }

    /** Jumlah panggilan per petugas (dari riwayat panggilan). */
    public function staff(string $from, string $to, ?int $serviceId = null): array
    {
        return DB::table('call_logs')
            ->leftJoin('users', 'users.id', '=', 'call_logs.user_id')
            ->whereBetween('call_logs.date', [$from, $to])
            ->when($serviceId, fn ($q) => $q->whereIn(
                'call_logs.ticket_id',
                DB::table('tickets')->select('id')->where('service_id', $serviceId)
            ))
            ->groupBy('call_logs.user_id', 'users.name')
            ->orderByDesc(DB::raw('COUNT(*)'))
            ->selectRaw('call_logs.user_id, users.name, COUNT(*) AS calls, COUNT(DISTINCT call_logs.ticket_id) AS tickets')
            ->get()
            ->map(fn ($r) => [
                'name' => $r->name ?? 'Tanpa akun',
                'calls' => (int) $r->calls,
                'tickets' => (int) $r->tickets,
            ])
            ->all();
    }
}
