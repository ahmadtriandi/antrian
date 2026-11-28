<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('services', function (Blueprint $table) {
            $table->id();
            $table->string('code', 2);              // awalan nomor: A, B, ...
            $table->string('name', 40);
            $table->string('description', 80)->nullable();
            $table->unsignedInteger('sort')->default(0);
            $table->timestamps();
            $table->softDeletes();                  // riwayat tiket tetap ada walau layanan dihapus
        });

        Schema::create('counters', function (Blueprint $table) {
            $table->id();
            $table->string('name', 30);
            $table->unsignedBigInteger('current_ticket_id')->nullable();
            $table->timestamps();
        });

        Schema::create('counter_service', function (Blueprint $table) {
            $table->foreignId('counter_id')->constrained()->cascadeOnDelete();
            $table->foreignId('service_id')->constrained()->cascadeOnDelete();
            $table->primary(['counter_id', 'service_id']);
        });

        Schema::create('tickets', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();         // dipakai di link tiket client
            $table->foreignId('service_id')->constrained();
            $table->date('date');
            $table->unsignedInteger('seq');
            $table->string('code', 2);
            $table->string('number', 10);
            $table->enum('status', ['waiting', 'called', 'done', 'skipped'])->default('waiting');
            $table->foreignId('counter_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedInteger('call_count')->default(0);
            $table->timestamp('called_at', 3)->nullable();
            $table->timestamp('finished_at', 3)->nullable();
            $table->timestamps(3);

            $table->unique(['service_id', 'date', 'seq']);
            $table->index(['date', 'status']);
        });

        Schema::table('counters', function (Blueprint $table) {
            $table->foreign('current_ticket_id')->references('id')->on('tickets')->nullOnDelete();
        });

        Schema::create('call_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ticket_id')->constrained()->cascadeOnDelete();
            $table->foreignId('counter_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->date('date');
            $table->string('number', 10);
            $table->string('code', 2);
            $table->unsignedInteger('seq');
            $table->string('counter_name', 30);
            $table->string('service_name', 40);
            $table->unsignedInteger('call_count');
            $table->timestamp('created_at', 3)->nullable();

            $table->index('date');
        });

        Schema::create('settings', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->text('value')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('counters', fn (Blueprint $t) => $t->dropForeign(['current_ticket_id']));
        Schema::dropIfExists('call_logs');
        Schema::dropIfExists('tickets');
        Schema::dropIfExists('counter_service');
        Schema::dropIfExists('counters');
        Schema::dropIfExists('services');
        Schema::dropIfExists('settings');
    }
};
