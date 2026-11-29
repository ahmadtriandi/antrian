<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Counter;
use App\Models\Service;
use App\Models\Setting;
use App\Models\Ticket;
use App\Services\QueueService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Endpoint petugas (wajib login). */
class AdminQueueController extends Controller
{
    public function __construct(private QueueService $queue)
    {
    }

    private function error(string $message, int $status = 422): JsonResponse
    {
        return response()->json(['message' => $message], $status);
    }

    /* ---------------- Aksi loket ---------------- */

    public function next(Request $request, Counter $counter): JsonResponse
    {
        $log = $this->queue->callNext($counter, $request->user()?->id);

        return $log ? response()->json($log->toPublic()) : $this->error('Tidak ada antrian menunggu untuk loket ini', 404);
    }

    public function recall(Request $request, Counter $counter): JsonResponse
    {
        $ticket = $counter->current_ticket_id ? Ticket::find($counter->current_ticket_id) : null;
        if (! $ticket) {
            return $this->error('Belum ada nomor yang dipanggil di loket ini');
        }

        $log = $this->queue->callTicket($ticket, $counter, ['called'], $request->user()?->id);

        return $log ? response()->json($log->toPublic()) : $this->error('Nomor ini sudah ditutup, panggil nomor berikutnya');
    }

    public function finish(Counter $counter): JsonResponse
    {
        return $this->queue->closeCounter($counter, 'done')
            ? response()->json(['ok' => true])
            : $this->error('Tidak ada nomor yang sedang dilayani');
    }

    public function skip(Counter $counter): JsonResponse
    {
        return $this->queue->closeCounter($counter, 'skipped')
            ? response()->json(['ok' => true])
            : $this->error('Tidak ada nomor yang sedang dipanggil');
    }

    /** Panggil nomor tertentu secara manual (mis. yang tadi tidak hadir). */
    public function callTicket(Request $request, Ticket $ticket): JsonResponse
    {
        $data = $request->validate(['counterId' => ['required', 'integer', 'exists:counters,id']], [
            'counterId.*' => 'Pilih loket terlebih dahulu',
        ]);
        if ($ticket->date !== $this->queue->today()) {
            return $this->error('Tiket ini bukan tiket hari ini');
        }

        $log = $this->queue->callTicket($ticket, Counter::findOrFail($data['counterId']), ['waiting', 'skipped', 'called'], $request->user()?->id);

        return $log ? response()->json($log->toPublic()) : $this->error('Tiket ini sudah selesai dilayani');
    }

    /** Ubah tiket "Selesai" menjadi "Tidak hadir" (terlanjur ditandai selesai). */
    public function markSkipped(Ticket $ticket): JsonResponse
    {
        if ($ticket->date !== $this->queue->today()) {
            return $this->error('Hanya tiket hari ini yang bisa diubah');
        }
        if ($ticket->status !== 'done') {
            return $this->error('Hanya tiket berstatus Selesai yang bisa diubah menjadi Tidak hadir');
        }
        $this->queue->markSkipped($ticket);

        return response()->json(['ok' => true]);
    }

    /* ---------------- Pengaturan loket ---------------- */

    public function storeCounter(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:30'],
            'serviceIds' => ['array'],
            'serviceIds.*' => ['integer', 'exists:services,id'],
        ]);
        $counter = Counter::create(['name' => trim($data['name'])]);
        $counter->services()->sync($data['serviceIds'] ?? []);
        $this->queue->broadcastState();

        return response()->json($counter->load('services')->toPublic(), 201);
    }

    public function updateCounter(Request $request, Counter $counter): JsonResponse
    {
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:30'],
            'serviceIds' => ['sometimes', 'array'],
            'serviceIds.*' => ['integer', 'exists:services,id'],
        ]);
        if (isset($data['name'])) {
            $counter->update(['name' => trim($data['name'])]);
        }
        if (array_key_exists('serviceIds', $data)) {
            $counter->services()->sync($data['serviceIds']);
        }
        $this->queue->broadcastState();

        return response()->json($counter->load('services')->toPublic());
    }

    public function destroyCounter(Counter $counter): JsonResponse
    {
        $this->queue->closeCounter($counter, 'done');
        $counter->delete();
        $this->queue->broadcastState();

        return response()->json(['ok' => true]);
    }

    /* ---------------- Pengaturan layanan ---------------- */

    public function storeService(Request $request): JsonResponse
    {
        $request->merge(['code' => strtoupper(trim((string) $request->input('code')))]);
        $data = $request->validate([
            'code' => ['required', 'regex:/^[A-Z]{1,2}$/', Rule::unique('services', 'code')->whereNull('deleted_at')],
            'name' => ['required', 'string', 'max:40'],
            'desc' => ['nullable', 'string', 'max:80'],
        ], [
            'code.regex' => 'Kode layanan harus 1–2 huruf',
            'code.unique' => 'Kode ini sudah dipakai layanan lain',
        ]);

        $service = Service::create([
            'code' => $data['code'],
            'name' => trim($data['name']),
            'description' => $data['desc'] ?? null,
            'sort' => (int) Service::max('sort') + 1,
        ]);
        $this->queue->broadcastState();

        return response()->json($service->toPublic(), 201);
    }

    public function destroyService(Service $service): JsonResponse
    {
        $service->counters()->detach();
        $service->delete(); // soft delete: riwayat tiket tetap tersimpan
        $this->queue->broadcastState();

        return response()->json(['ok' => true]);
    }

    /* ---------------- Lainnya ---------------- */

    public function updateSettings(Request $request): JsonResponse
    {
        if ($request->has('ticketPrefix')) {
            $request->merge(['ticketPrefix' => strtoupper(trim((string) $request->input('ticketPrefix')))]);
        }
        $data = $request->validate([
            'orgName' => ['sometimes', 'required', 'string', 'max:60'],
            'ticketPrefix' => ['sometimes', 'nullable', 'regex:/^[A-Z]{0,2}$/'],
            'ticketLimit' => ['sometimes', 'in:event,day'],
        ], ['ticketPrefix.regex' => 'Awalan nomor maksimal 2 huruf']);

        if (isset($data['orgName'])) {
            Setting::put('org_name', trim($data['orgName']));
        }
        if ($request->has('ticketPrefix')) {
            Setting::put('ticket_prefix', $data['ticketPrefix'] ?? '');
        }
        if (isset($data['ticketLimit'])) {
            Setting::put('ticket_limit', $data['ticketLimit']);
        }
        $this->queue->broadcastState();

        return response()->json(['ok' => true]);
    }

    public function reset(): JsonResponse
    {
        $this->queue->resetToday();

        return response()->json(['ok' => true]);
    }
}
