<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Ticket extends Model
{
    protected $fillable = [
        'uuid', 'participant_id', 'service_id', 'date', 'seq', 'code', 'number', 'status',
        'counter_id', 'call_count', 'called_at', 'finished_at',
    ];

    protected $dateFormat = 'Y-m-d H:i:s.v';

    protected function casts(): array
    {
        return [
            'called_at' => 'datetime',
            'finished_at' => 'datetime',
            'seq' => 'integer',
            'call_count' => 'integer',
        ];
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class)->withTrashed();
    }

    public function participant(): BelongsTo
    {
        return $this->belongsTo(Participant::class);
    }

    public function counter(): BelongsTo
    {
        return $this->belongsTo(Counter::class);
    }

    /** Data yang aman dikirim ke semua browser (tanpa uuid). */
    public function toPublic(): array
    {
        return [
            'id' => $this->id,
            'serviceId' => $this->service_id,
            'code' => $this->code,
            'seq' => $this->seq,
            'number' => $this->number,
            'status' => $this->status,
            'counterId' => $this->counter_id,
            'callCount' => $this->call_count,
            'createdAt' => $this->created_at?->getTimestampMs(),
            'calledAt' => $this->called_at?->getTimestampMs(),
            'finishedAt' => $this->finished_at?->getTimestampMs(),
        ];
    }
}
