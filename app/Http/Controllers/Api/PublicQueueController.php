<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Service;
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

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['serviceId' => ['required', 'integer']]);
        $service = Service::find($data['serviceId']);
        if (! $service) {
            return response()->json(['message' => 'Layanan tidak ditemukan'], 404);
        }

        $ticket = $this->queue->createTicket($service);

        return response()->json($ticket->toPublic() + ['uuid' => $ticket->uuid], 201);
    }

    public function show(Ticket $ticket): JsonResponse
    {
        if ($ticket->date !== $this->queue->today()) {
            return response()->json(['message' => 'Tiket sudah kedaluwarsa'], 404);
        }

        return response()->json($ticket->toPublic() + [
            'uuid' => $ticket->uuid,
            'ahead' => $this->queue->aheadOf($ticket),
        ]);
    }
}
