<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Participant extends Model
{
    protected $fillable = ['nip', 'name'];

    public function tickets(): HasMany
    {
        return $this->hasMany(Ticket::class);
    }

    /** NIP disimpan tanpa spasi; huruf dibuat kapital. */
    public static function normalizeNip(?string $nip): string
    {
        return strtoupper(preg_replace('/\s+/', '', (string) $nip));
    }
}
