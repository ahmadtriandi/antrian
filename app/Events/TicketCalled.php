<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/** Pengumuman panggilan — memicu suara di dashboard dan layar TV. */
class TicketCalled implements ShouldBroadcastNow
{
    use Dispatchable;

    public function __construct(public array $call)
    {
    }

    public function broadcastOn(): array
    {
        return [new Channel('antrian')];
    }

    public function broadcastAs(): string
    {
        return 'ticket.called';
    }

    public function broadcastWith(): array
    {
        return ['call' => $this->call];
    }
}
