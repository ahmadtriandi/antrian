<?php

namespace App\Services;

use App\Events\QueueUpdated;
use App\Events\TicketCalled;
use App\Models\CallLog;
use App\Models\Counter;
use App\Models\Service;
use App\Models\Setting;
use App\Models\Ticket;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Semua logika antrian ada di sini. Setiap perubahan dijalankan dalam transaksi
 * database (dengan row lock) supaya aman walau banyak loket menekan tombol bersamaan.
 */
class QueueService
{
    /** Tanggal hari ini menurut zona waktu antrian. Nomor otomatis mulai dari 001 tiap hari. */
    public function today(): string
    {
        return now(config('antrian.timezone'))->toDateString();
    }

    public function orgName(): string
    {
        return Setting::get('org_name', config('antrian.org_name'));
    }

    public function state(): array
    {
        $today = $this->today();

        // Lepaskan nomor kemarin yang masih "menempel" di loket
        Counter::whereNotNull('current_ticket_id')
            ->whereHas('currentTicket', fn ($q) => $q->where('date', '!=', $today))
            ->update(['current_ticket_id' => null]);

        return [
            'date' => $today,
            'settings' => ['orgName' => $this->orgName()],
            'services' => Service::orderBy('sort')->orderBy('code')->get()->map->toPublic()->values(),
            'counters' => Counter::with('services:id')->orderBy('id')->get()->map->toPublic()->values(),
            'tickets' => Ticket::where('date', $today)->orderBy('id')->get()->map->toPublic()->values(),
            'calls' => CallLog::where('date', $today)->orderByDesc('id')->limit(20)->get()->map->toPublic()->values(),
            'serverTime' => now()->getTimestampMs(),
        ];
    }

    public function aheadOf(Ticket $t): int
    {
        return Ticket::where('service_id', $t->service_id)
            ->where('date', $t->date)
            ->where('status', 'waiting')
            ->where('seq', '<', $t->seq)
            ->count();
    }

    /* ------------------------------------------------------------------ */

    public function createTicket(Service $service): Ticket
    {
        $ticket = DB::transaction(function () use ($service) {
            // Kunci baris layanan agar dua orang tidak mendapat nomor yang sama
            Service::whereKey($service->id)->lockForUpdate()->first();
            $today = $this->today();
            $seq = (int) Ticket::where('service_id', $service->id)->where('date', $today)->max('seq') + 1;

            return Ticket::create([
                'uuid' => (string) Str::uuid(),
                'service_id' => $service->id,
                'date' => $today,
                'seq' => $seq,
                'code' => $service->code,
                'number' => $service->code . str_pad((string) $seq, 3, '0', STR_PAD_LEFT),
                'status' => 'waiting',
                'call_count' => 0,
            ]);
        });

        $this->broadcastState();

        return $ticket;
    }

    /**
     * Panggil nomor ke loket (dipakai untuk berikutnya, panggil ulang, dan panggilan manual).
     * $onlyIf: status yang diizinkan saat dikunci; jika status sudah berubah (diambil loket lain) -> null.
     */
    public function callTicket(Ticket $ticket, Counter $counter, ?array $onlyIf = null, ?int $userId = null): ?CallLog
    {
        $log = DB::transaction(function () use ($ticket, $counter, $onlyIf, $userId) {
            $counter = Counter::lockForUpdate()->findOrFail($counter->id);
            $ticket = Ticket::lockForUpdate()->findOrFail($ticket->id);

            if ($onlyIf !== null && ! in_array($ticket->status, $onlyIf, true)) {
                return null;
            }

            if ($counter->current_ticket_id && (int) $counter->current_ticket_id !== (int) $ticket->id) {
                $this->closeCurrent($counter, 'done');
            }

            // Jika nomor ini sedang aktif di loket lain, lepaskan
            Counter::where('id', '!=', $counter->id)
                ->where('current_ticket_id', $ticket->id)
                ->update(['current_ticket_id' => null]);

            $ticket->status = 'called';
            $ticket->counter_id = $counter->id;
            $ticket->called_at = now();
            $ticket->finished_at = null;
            $ticket->call_count = $ticket->call_count + 1;
            $ticket->save();

            $counter->current_ticket_id = $ticket->id;
            $counter->save();

            return CallLog::create([
                'ticket_id' => $ticket->id,
                'counter_id' => $counter->id,
                'user_id' => $userId,
                'date' => $ticket->date,
                'number' => $ticket->number,
                'code' => $ticket->code,
                'seq' => $ticket->seq,
                'counter_name' => $counter->name,
                'service_name' => $ticket->service?->name ?? '',
                'call_count' => $ticket->call_count,
            ]);
        });

        if ($log) {
            $this->broadcastState();
            $this->broadcast(new TicketCalled($log->toPublic()));
        }

        return $log;
    }

    /** Panggil nomor menunggu paling awal untuk layanan yang dilayani loket. */
    public function callNext(Counter $counter, ?int $userId = null): ?CallLog
    {
        $serviceIds = $counter->services()->pluck('services.id');

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $next = Ticket::where('date', $this->today())
                ->where('status', 'waiting')
                ->whereIn('service_id', $serviceIds)
                ->orderBy('id')
                ->first();

            if (! $next) {
                return null;
            }

            // Bila nomor ini keburu diambil loket lain, coba nomor berikutnya
            if ($log = $this->callTicket($next, $counter, ['waiting'], $userId)) {
                return $log;
            }
        }

        return null;
    }

    /** Tutup nomor yang sedang aktif di loket: 'done' (selesai) atau 'skipped' (tidak hadir). */
    public function closeCurrent(Counter $counter, string $status): ?Ticket
    {
        $ticket = $counter->current_ticket_id ? Ticket::lockForUpdate()->find($counter->current_ticket_id) : null;

        if ($ticket && $ticket->status === 'called') {
            $ticket->status = $status;
            $ticket->finished_at = now();
            $ticket->save();
        }

        $counter->current_ticket_id = null;
        $counter->save();

        return $ticket;
    }

    public function closeCounter(Counter $counter, string $status): bool
    {
        $closed = DB::transaction(function () use ($counter, $status) {
            $counter = Counter::lockForUpdate()->findOrFail($counter->id);
            if (! $counter->current_ticket_id) {
                return false;
            }
            $this->closeCurrent($counter, $status);

            return true;
        });

        if ($closed) {
            $this->broadcastState();
        }

        return $closed;
    }

    /** Hapus semua tiket hari ini; nomor mulai lagi dari 001. */
    public function resetToday(): void
    {
        DB::transaction(function () {
            $today = $this->today();
            Counter::query()->update(['current_ticket_id' => null]);
            CallLog::where('date', $today)->delete();
            Ticket::where('date', $today)->delete();
        });

        $this->broadcastState();
    }

    /* ------------------------------------------------------------------ */

    public function broadcastState(): void
    {
        $this->broadcast(new QueueUpdated());
    }

    /**
     * Kirim event lewat Reverb. Jika server WebSocket sedang mati, antrian tetap jalan
     * (browser otomatis beralih ke mode polling).
     */
    protected function broadcast(object $event): void
    {
        try {
            event($event);
        } catch (\Throwable $e) {
            Log::warning('Broadcast antrian gagal: ' . $e->getMessage());
        }
    }
}
