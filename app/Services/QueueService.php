<?php

namespace App\Services;

use App\Events\QueueUpdated;
use App\Events\TicketCalled;
use App\Models\CallLog;
use App\Models\Participant;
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
            'settings' => ['orgName' => $this->orgName(), 'ticketLimit' => $this->ticketLimit(), 'ticketPrefix' => $this->ticketPrefix()],
            'services' => Service::orderBy('sort')->orderBy('code')->get()->map->toPublic()->values(),
            'counters' => Counter::with('services:id')->orderBy('id')->get()->map->toPublic()->values(),
            'tickets' => Ticket::where('date', $today)->orderBy('id')->get()->map->toPublic()->values(),
            'calls' => CallLog::where('date', $today)->orderByDesc('id')->limit(20)->get()->map->toPublic()->values(),
            'serverTime' => now()->getTimestampMs(),
        ];
    }

    public function aheadOf(Ticket $t): int
    {
        return Ticket::when($t->service_id, fn ($q) => $q->where('service_id', $t->service_id), fn ($q) => $q->whereNull('service_id'))
            ->where('date', $t->date)
            ->where('status', 'waiting')
            ->where('seq', '<', $t->seq)
            ->count();
    }

    /* ------------------------------------------------------------------ */

    /** Awalan nomor tiket (boleh kosong), mis. "A" -> A001. */
    public function ticketPrefix(): string
    {
        return (string) Setting::get('ticket_prefix', '');
    }

    /** 'event' = satu tiket selama event, 'day' = satu tiket per hari. */
    public function ticketLimit(): string
    {
        return Setting::get('ticket_limit', 'event') === 'day' ? 'day' : 'event';
    }

    /** Tiket milik peserta yang masih berlaku (sesuai aturan satu tiket). */
    public function ticketOf(Participant $participant): ?Ticket
    {
        return Ticket::where('participant_id', $participant->id)
            ->when($this->ticketLimit() === 'day', fn ($q) => $q->where('date', $this->today()))
            ->orderByDesc('id')
            ->first();
    }

    /**
     * Ambil tiket untuk peserta. Jika peserta sudah punya tiket, tiket itu yang dikembalikan
     * (tidak dibuat tiket kedua). Hasil: [Ticket, apakah baru dibuat].
     *
     * @return array{0: Ticket, 1: bool}
     */
    public function takeTicket(Participant $participant): array
    {
        [$ticket, $created] = DB::transaction(function () use ($participant) {
            // Kunci peserta: mencegah dua tiket bila tombol ditekan berkali-kali
            Participant::whereKey($participant->id)->lockForUpdate()->first();
            if ($existing = $this->ticketOf($participant)) {
                return [$existing, false];
            }

            // Kunci penomoran: mencegah dua peserta mendapat nomor yang sama
            Setting::firstOrCreate(['key' => 'ticket_seq_lock']);
            Setting::whereKey('ticket_seq_lock')->lockForUpdate()->first();

            $today = $this->today();
            $prefix = $this->ticketPrefix();
            $seq = (int) Ticket::where('date', $today)->whereNull('service_id')->max('seq') + 1;

            return [Ticket::create([
                'uuid' => (string) Str::uuid(),
                'participant_id' => $participant->id,
                'service_id' => null,
                'date' => $today,
                'seq' => $seq,
                'code' => $prefix,
                'number' => $prefix . str_pad((string) $seq, 3, '0', STR_PAD_LEFT),
                'status' => 'waiting',
                'call_count' => 0,
            ]), true];
        });

        if ($created) {
            $this->broadcastState();
        }

        return [$ticket, $created];
    }

    /** Nama & NIP peserta untuk tiket hari ini (khusus dashboard petugas). */
    public function ticketPeople(): array
    {
        return Ticket::where('tickets.date', $this->today())
            ->join('participants', 'participants.id', '=', 'tickets.participant_id')
            ->get(['tickets.id', 'participants.nip', 'participants.name'])
            ->mapWithKeys(fn ($r) => [$r->id => ['nip' => $r->nip, 'name' => $r->name]])
            ->all();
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
                // Tiket peserta tidak punya layanan: bisa dipanggil semua ruangan.
                // Ruangan yang tidak diatur layanannya melayani semua tiket.
                ->when($serviceIds->isNotEmpty(), fn ($q) => $q->where(
                    fn ($w) => $w->whereNull('service_id')->orWhereIn('service_id', $serviceIds)
                ))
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

    /**
     * Koreksi: tiket yang terlanjur ditandai "Selesai" diubah menjadi "Tidak hadir",
     * sehingga muncul lagi di daftar Tidak hadir dan bisa dipanggil ulang.
     */
    public function markSkipped(Ticket $ticket): bool
    {
        $changed = DB::transaction(function () use ($ticket) {
            $ticket = Ticket::lockForUpdate()->findOrFail($ticket->id);
            if ($ticket->status !== 'done') {
                return false;
            }
            $ticket->status = 'skipped';
            $ticket->finished_at = now();
            $ticket->save();
            Counter::where('current_ticket_id', $ticket->id)->update(['current_ticket_id' => null]);

            return true;
        });

        if ($changed) {
            $this->broadcastState();
        }

        return $changed;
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
