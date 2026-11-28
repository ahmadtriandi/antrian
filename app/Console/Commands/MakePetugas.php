<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;

/** php artisan antrian:petugas budi@kantor.id "Budi" */
class MakePetugas extends Command
{
    protected $signature = 'antrian:petugas {email} {name?}';

    protected $description = 'Buat akun petugas dashboard antrian, atau ganti password akun yang sudah ada';

    public function handle(): int
    {
        $email = $this->argument('email');
        $name = $this->argument('name') ?: strstr($email, '@', true);
        $password = $this->secret('Password');

        if (strlen((string) $password) < 8) {
            $this->error('Password minimal 8 karakter.');

            return self::FAILURE;
        }

        $user = User::updateOrCreate(['email' => $email], ['name' => $name, 'password' => Hash::make($password)]);
        $this->info(($user->wasRecentlyCreated ? 'Akun dibuat: ' : 'Password diperbarui: ') . $email);

        return self::SUCCESS;
    }
}
