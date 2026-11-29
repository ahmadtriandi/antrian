<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('participants', function (Blueprint $table) {
            $table->id();
            $table->string('nip', 30)->unique();
            $table->string('name', 100);
            $table->timestamps();
        });

        Schema::table('tickets', function (Blueprint $table) {
            // Tiket kini diambil peserta tanpa memilih layanan
            $table->unsignedBigInteger('service_id')->nullable()->change();
            $table->foreignId('participant_id')->nullable()->after('uuid')->constrained()->nullOnDelete();
        });

        // Baris kunci untuk penomoran tiket (agar dua peserta tidak mendapat nomor sama)
        DB::table('settings')->insertOrIgnore([
            ['key' => 'ticket_seq_lock', 'value' => null],
            ['key' => 'ticket_prefix', 'value' => ''],
            ['key' => 'ticket_limit', 'value' => 'event'],
        ]);
    }

    public function down(): void
    {
        Schema::table('tickets', function (Blueprint $table) {
            $table->dropConstrainedForeignId('participant_id');
        });
        Schema::dropIfExists('participants');
    }
};
