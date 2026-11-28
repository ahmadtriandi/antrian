<?php

return [
    // Nama awal instansi (bisa diubah dari dashboard > Pengaturan)
    'org_name' => env('ANTRIAN_ORG_NAME', 'Layanan Antrian'),

    // Zona waktu untuk pergantian hari (nomor mulai lagi dari 001)
    'timezone' => env('ANTRIAN_TIMEZONE', 'Asia/Jakarta'),

    // Alamat WebSocket yang dipakai BROWSER. Di produksi biasanya domain Anda + port 443 (lewat Nginx).
    'websocket' => [
        'enabled' => env('BROADCAST_CONNECTION') === 'reverb',
        'key' => env('REVERB_APP_KEY'),
        'host' => env('ANTRIAN_WS_HOST', env('REVERB_HOST', 'localhost')),
        'port' => (int) env('ANTRIAN_WS_PORT', env('REVERB_PORT', 8080)),
        'scheme' => env('ANTRIAN_WS_SCHEME', env('REVERB_SCHEME', 'http')),
    ],
];
