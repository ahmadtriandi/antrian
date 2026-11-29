<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Participant;
use App\Models\Ticket;
use App\Services\QueueService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Endpoint publik: dipakai halaman client dan layar TV. */
class PublicQueueController extends Controller
{
    public function __construct(private QueueService $queue)
    {
    }

    public function state(): JsonResponse
    {
        return response()->json($this->queue->state());
    }

    private function findParticipant(Request $request): ?Participant
    {
        $data = $request->validate(['nip' => ['required', 'string', 'max:40']], [
            'nip.required' => 'Masukkan NIP Anda',
        ]);

        return Participant::where('nip', Participant::normalizeNip($data['nip']))->first();
    }

    private function ticketPayload(Ticket $ticket, Participant $participant): array
    {
        return $ticket->toPublic() + [
            'uuid' => $ticket->uuid,
            'date' => $ticket->date,
            'participant' => ['nip' => $participant->nip, 'name' => $participant->name],
            'counterName' => $ticket->counter?->name,
        ];
    }

    /** Langkah 1: cek NIP. Jika sudah punya tiket, tiketnya langsung dikirim. */
    public function check(Request $request): JsonResponse
    {
        $participant = $this->findParticipant($request);
        if (! $participant) {
            return response()->json(['message' => 'NIP tidak terdaftar sebagai peserta. Periksa kembali atau hubungi panitia.'], 404);
        }
        $ticket = $this->queue->ticketOf($participant);

        return response()->json([
            'participant' => ['nip' => $participant->nip, 'name' => $participant->name],
            'ticket' => $ticket ? $this->ticketPayload($ticket, $participant) : null,
        ]);
    }

    /** Langkah 2: ambil tiket. Peserta yang sudah punya tiket mendapat tiket lamanya. */
    public function store(Request $request): JsonResponse
    {
        $participant = $this->findParticipant($request);
        if (! $participant) {
            return response()->json(['message' => 'NIP tidak terdaftar sebagai peserta.'], 404);
        }
        [$ticket, $created] = $this->queue->takeTicket($participant);

        return response()->json($this->ticketPayload($ticket, $participant) + ['created' => $created], $created ? 201 : 200);
    }

    /** Muat ulang tiket yang tersimpan di HP peserta. */
    public function show(Ticket $ticket): JsonResponse
    {
        $participant = $ticket->participant;
        if (! $participant) {
            return response()->json(['message' => 'Tiket tidak ditemukan'], 404);
        }

        return response()->json($this->ticketPayload($ticket, $participant));
    }
}
