<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CallLog extends Model
{
    const UPDATED_AT = null;

    protected $dateFormat = 'Y-m-d H:i:s.v';

    protected $fillable = [
        'ticket_id', 'counter_id', 'user_id', 'date', 'number', 'code', 'seq',
        'counter_name', 'service_name', 'call_count',
    ];

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }

    public function toPublic(): array
    {
        return [
            'id' => $this->id,
            'ticketId' => $this->ticket_id,
            'number' => $this->number,
            'code' => $this->code,
            'seq' => (int) $this->seq,
            'counterId' => $this->counter_id,
            'counterName' => $this->counter_name,
            'serviceName' => $this->service_name,
            'callCount' => (int) $this->call_count,
            'at' => $this->created_at?->getTimestampMs(),
        ];
    }
}
