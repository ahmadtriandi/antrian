<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Participant;
use App\Models\Ticket;
use App\Services\QueueService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Kelola peserta (khusus petugas). */
class ParticipantController extends Controller
{
    public function __construct(private QueueService $queue)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));
        $page = Participant::query()
            ->when($q !== '', fn ($w) => $w->where(fn ($x) => $x
                ->where('nip', 'like', '%' . Participant::normalizeNip($q) . '%')
                ->orWhere('name', 'like', "%{$q}%")))
            ->orderBy('name')
            ->paginate(50);

        $ids = collect($page->items())->pluck('id');
        $tickets = Ticket::with('counter:id,name')
            ->whereIn('participant_id', $ids)
            ->when($this->queue->ticketLimit() === 'day', fn ($w) => $w->where('date', $this->queue->today()))
            ->orderBy('id')
            ->get()
            ->keyBy('participant_id'); // tiket terakhir per peserta

        $limitDay = $this->queue->ticketLimit() === 'day';

        return response()->json([
            'data' => collect($page->items())->map(fn ($p) => [
                'id' => $p->id,
                'nip' => $p->nip,
                'name' => $p->name,
                'ticket' => ($t = $tickets->get($p->id)) ? [
                    'id' => $t->id,
                    'today' => $t->date === $this->queue->today(),
                    'number' => $t->number,
                    'status' => $t->status,
                    'date' => $t->date,
                    'counterName' => $t->counter?->name,
                ] : null,
            ]),
            'page' => $page->currentPage(),
            'lastPage' => $page->lastPage(),
            'total' => $page->total(),
            'stats' => [
                'participants' => Participant::count(),
                'withTicket' => Ticket::whereNotNull('participant_id')
                    ->when($limitDay, fn ($w) => $w->where('date', $this->queue->today()))
                    ->distinct()->count('participant_id'),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'nip' => ['required', 'string', 'max:30'],
            'name' => ['required', 'string', 'max:100'],
        ], ['nip.required' => 'NIP wajib diisi', 'name.required' => 'Nama wajib diisi']);

        $participant = Participant::updateOrCreate(
            ['nip' => Participant::normalizeNip($data['nip'])],
            ['name' => trim($data['name'])]
        );

        return response()->json($participant, $participant->wasRecentlyCreated ? 201 : 200);
    }

    /**
     * Import massal. Body: { rows: [[nip, nama], ...] } (dibaca dari Excel/CSV di browser).
     * NIP yang sudah ada diperbarui namanya; yang baru ditambahkan.
     */
    public function import(Request $request): JsonResponse
    {
        $data = $request->validate(['rows' => ['required', 'array', 'max:5000']]);

        $clean = [];
        $skipped = [];
        foreach ($data['rows'] as $i => $row) {
            $nip = Participant::normalizeNip(is_array($row) ? ($row[0] ?? '') : '');
            $name = trim((string) (is_array($row) ? ($row[1] ?? '') : ''));
            $line = $i + 1;
            if ($nip === '' && $name === '') {
                continue;
            }
            if ($nip === '' || $name === '') {
                $skipped[] = "Baris {$line}: NIP atau nama kosong";
            } elseif (str_contains($nip, 'E+')) {
                $skipped[] = "Baris {$line}: NIP {$nip} rusak (format angka Excel). Ubah kolom NIP menjadi Text.";
            } elseif (strlen($nip) > 30 || mb_strlen($name) > 100) {
                $skipped[] = "Baris {$line}: NIP atau nama terlalu panjang";
            } else {
                $clean[$nip] = mb_substr($name, 0, 100); // NIP ganda di file: yang terakhir dipakai
            }
        }

        $existing = Participant::whereIn('nip', array_map('strval', array_keys($clean)))->count();
        $now = now();
        foreach (array_chunk($clean, 500, true) as $chunk) {
            $records = [];
            foreach ($chunk as $nip => $name) {
                $records[] = ['nip' => (string) $nip, 'name' => $name, 'created_at' => $now, 'updated_at' => $now];
            }
            Participant::upsert($records, ['nip'], ['name', 'updated_at']);
        }

        return response()->json([
            'imported' => count($clean),
            'inserted' => count($clean) - $existing,
            'updated' => $existing,
            'skipped' => count($skipped),
            'messages' => array_slice($skipped, 0, 30),
        ]);
    }

    public function destroy(Participant $participant): JsonResponse
    {
        $participant->delete(); // tiket & riwayat tetap ada, hanya tidak terhubung lagi

        return response()->json(['ok' => true]);
    }

    /** Hapus semua peserta (mis. sebelum import ulang). */
    public function destroyAll(Request $request): JsonResponse
    {
        if ($request->input('confirm') !== 'HAPUS') {
            return response()->json(['message' => 'Ketik HAPUS untuk konfirmasi'], 422);
        }
        Participant::query()->delete();

        return response()->json(['ok' => true]);
    }

    /** Nama & NIP pemilik tiket hari ini, untuk ditampilkan di dashboard. */
    public function people(): JsonResponse
    {
        return response()->json($this->queue->ticketPeople());
    }
}
