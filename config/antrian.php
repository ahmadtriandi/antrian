<?php

return [
    // Nama awal instansi (bisa diubah dari dashboard > Pengaturan)
    'org_name' => env('ANTRIAN_ORG_NAME', 'Layanan Antrian'),

    // Zona waktu untuk pergantian hari (nomor mulai lagi dari 001)
    'timezone' => env('ANTRIAN_TIMEZONE', 'Asia/Jakarta'),

    // Tampilan event: ganti file di public/images untuk event lain
    'brand' => [
        'logo' => env('ANTRIAN_LOGO', 'images/logo-bri.png'),
        'title_image' => env('ANTRIAN_TITLE_IMAGE', 'images/event-title.png'),
        'banner' => env('ANTRIAN_BANNER', 'images/banner.jpg'),
        'event_date' => env('ANTRIAN_EVENT_DATE', '1–2 Desember 2026'),
    ],

    // Alamat WebSocket yang dipakai BROWSER. Di produksi biasanya domain Anda + port 443 (lewat Nginx).
    'websocket' => [
        'enabled' => env('BROADCAST_CONNECTION') === 'reverb',
        'key' => env('REVERB_APP_KEY'),
        'host' => env('ANTRIAN_WS_HOST', env('REVERB_HOST', 'localhost')),
        'port' => (int) env('ANTRIAN_WS_PORT', env('REVERB_PORT', 8080)),
        'scheme' => env('ANTRIAN_WS_SCHEME', env('REVERB_SCHEME', 'http')),
    ],
];
