<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Counter extends Model
{
    protected $fillable = ['name', 'current_ticket_id'];

    public function services(): BelongsToMany
    {
        return $this->belongsToMany(Service::class);
    }

    public function currentTicket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class, 'current_ticket_id');
    }

    public function toPublic(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'serviceIds' => $this->services->pluck('id')->values(),
            'currentTicketId' => $this->current_ticket_id,
        ];
    }
}
