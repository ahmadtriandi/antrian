<?php

namespace Database\Seeders;

use App\Models\Counter;
use App\Models\Service;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        User::firstOrCreate(
            ['email' => 'admin@antrian.local'],
            ['name' => 'Admin', 'password' => Hash::make('password')]
        );

        $cs = Service::firstOrCreate(['code' => 'A'], [
            'name' => 'Customer Service',
            'description' => 'Informasi, keluhan, dan pendaftaran',
            'sort' => 1,
        ]);
        $kasir = Service::firstOrCreate(['code' => 'B'], [
            'name' => 'Kasir',
            'description' => 'Pembayaran dan transaksi',
            'sort' => 2,
        ]);

        if (Counter::count() === 0) {
            Counter::create(['name' => 'Loket 1'])->services()->sync([$cs->id]);
            Counter::create(['name' => 'Loket 2'])->services()->sync([$kasir->id]);
        }
    }
}
