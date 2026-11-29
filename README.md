# Sistem Antrian Online — Laravel + MySQL + Reverb

Paket ini berisi file aplikasi yang **ditimpakan ke proyek Laravel baru** (Laravel 11 atau 12, PHP 8.2+).

| Halaman | Alamat | Untuk |
|---|---|---|
| Client | `/` | Pengunjung memilih layanan, mendapat nomor, unduh tiket |
| Dashboard | `/dashboard` | Petugas (login): panggil nomor dengan suara, kelola loket & layanan |
| Layar TV | `/display` | Monitor ruang tunggu: nomor dipanggil + suara |

Real-time memakai **Laravel Reverb** (WebSocket). Jika Reverb mati, halaman otomatis beralih ke
**mode polling** (cek data tiap 4 detik), jadi antrian tetap berjalan.

---

## 1. Siapkan VPS (Ubuntu 22.04/24.04)

```bash
sudo apt update
sudo apt install -y nginx mysql-server supervisor unzip git \
  php8.3-fpm php8.3-cli php8.3-mysql php8.3-mbstring php8.3-xml php8.3-curl \
  php8.3-zip php8.3-bcmath php8.3-intl
# Composer
curl -sS https://getcomposer.org/installer | php && sudo mv composer.phar /usr/local/bin/composer
```

Buat database:

```bash
sudo mysql -e "CREATE DATABASE antrian CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'antrian'@'localhost' IDENTIFIED BY 'ganti_password_kuat';
GRANT ALL ON antrian.* TO 'antrian'@'localhost'; FLUSH PRIVILEGES;"
```

## 2. Pasang aplikasi

```bash
cd /var/www
sudo composer create-project laravel/laravel antrian
cd antrian

# Timpakan file dari paket ini (sesuaikan lokasi zip)
unzip ~/antrian-laravel.zip -d /tmp/
sudo cp -r /tmp/antrian-laravel/{app,config,database,public,resources,routes} .

# Pasang Reverb. Jika ditanya "install Node dependencies?", jawab "no" (tidak perlu Vite)
php artisan install:broadcasting --reverb
```

Edit `.env` — salin isi `deploy/env-tambahan.txt` lalu sesuaikan domain dan password database.
Biarkan `REVERB_APP_ID`, `REVERB_APP_KEY`, `REVERB_APP_SECRET` yang sudah dibuat otomatis.

```bash
php artisan migrate --seed
sudo chown -R www-data:www-data storage bootstrap/cache
php artisan config:cache && php artisan route:cache && php artisan view:cache
```

## 3. Nginx + HTTPS

```bash
sudo cp /tmp/antrian-laravel/deploy/nginx-antrian.conf /etc/nginx/sites-available/antrian
sudo nano /etc/nginx/sites-available/antrian        # ganti domain & versi php-fpm
sudo ln -s /etc/nginx/sites-available/antrian /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d antrian.domainanda.com
```

## 4. Jalankan Reverb dengan Supervisor

```bash
sudo cp /tmp/antrian-laravel/deploy/supervisor-reverb.conf /etc/supervisor/conf.d/antrian-reverb.conf
sudo supervisorctl reread && sudo supervisorctl update
sudo supervisorctl status          # antrian-reverb harus RUNNING
```

Di dashboard, indikator di kanan atas menunjukkan **Real-time** (hijau) jika WebSocket tersambung,
atau **Mode polling** (merah) jika belum.

> Event dikirim langsung (`ShouldBroadcastNow`), jadi **tidak perlu** queue worker.

## 5. Akun petugas

Seeder membuat akun awal **admin@antrian.local / password** — segera ganti:

```bash
php artisan antrian:petugas admin@antrian.local          # ganti password
php artisan antrian:petugas budi@kantor.id "Budi"        # tambah petugas
```

---

## Fitur

**Client** — pilih layanan (A: Customer Service, B: Kasir, bisa ditambah), lihat jumlah menunggu,
tiket digital dengan status langsung, notifikasi bunyi + getar saat dipanggil, unduh tiket PNG.

**Dashboard** — per loket: Panggil berikutnya, Panggil ulang, Selesai, Tidak hadir.
Daftar *Tidak hadir* bisa dipanggil lagi manual ke loket mana pun. Kelola loket, layanan,
nama instansi, dan reset antrian. Suara: "Nomor antrian, A, dua belas. Silakan menuju, loket satu."

**Keamanan data** — pengambilan nomor dan pemanggilan memakai transaksi + row lock MySQL,
jadi tidak ada nomor ganda atau satu nomor dipanggil dua loket sekaligus.
Nomor otomatis mulai dari 001 setiap hari (zona waktu `ANTRIAN_TIMEZONE`); riwayat hari sebelumnya
tetap tersimpan di tabel `tickets` dan `call_logs` untuk laporan.

## Peserta (ambil tiket dengan NIP)

- Halaman client meminta **NIP**. Hanya NIP yang terdaftar di tabel `participants` yang bisa mengambil tiket.
- Satu peserta hanya mendapat **satu tiket** (aturan di Dashboard → Pengaturan: per event atau per hari).
  Jika NIP yang sudah punya tiket dimasukkan lagi, tiket lamanya langsung ditampilkan.
- Tiket tidak memilih layanan. Ruangan ditentukan petugas: **Panggil berikutnya** di kartu ruangan,
  atau pilih ruangan di daftar *Menunggu* lalu **Panggil**. Ruangan tanpa pengaturan layanan melayani semua peserta.
- **Dashboard → Peserta**: import Excel (.xlsx/.xls) atau CSV berkolom `NIP` dan `Nama`
  (judul kolom dikenali otomatis; tanpa judul = kolom A & B), tambah/ubah satu peserta, cari, hapus.
  Contoh file: `deploy/contoh-peserta.csv`.
- Di Excel, **format kolom NIP sebagai Text** sebelum mengetik NIP. NIP panjang yang tersimpan sebagai angka
  (tampil 1,98E+17) sudah rusak dan akan dilewati saat import.

## Laporan (`/reports`)

Buka dari tombol **Laporan** di dashboard (wajib login).

- Filter: Hari ini, 7 hari, 30 hari, Bulan ini, Bulan lalu, atau tanggal bebas (maks. 1 tahun), per layanan
- Ringkasan: total tiket, dilayani, tidak hadir (%), rata-rata & terlama waktu tunggu, rata-rata lama layanan
- Grafik tiket per hari dan jam sibuk (arahkan kursor untuk rincian)
- Tabel per layanan, per loket, per petugas, dan rekap harian
- **Unduh Excel (CSV)**: detail setiap tiket (jam ambil, dipanggil, selesai, loket, waktu tunggu) — langsung terbuka rapi di Excel
- **Cetak / PDF**: tata letak khusus cetak; pilih "Save as PDF" di dialog cetak

Definisi: *waktu tunggu* = tiket diambil → pertama kali dipanggil; *lama layanan* = panggilan terakhir → tombol "Selesai".

> Agar jam di laporan sesuai WIB, `ANTRIAN_TIMEZONE=Asia/Jakarta` (bawaan). Jam disimpan di database
> menurut `config('app.timezone')` dan dikonversi otomatis.

## Tampilan event (tema)

Tema saat ini: **BRILiaN Blood Donation Movement 2026** (biru BRI, bingkai biru langit, awan).

| File | Isi |
|---|---|
| `public/images/logo-bri.png` | Logo di header semua halaman, tiket, layar TV |
| `public/images/event-title.png` | Judul event (login, layar TV, tiket) |
| `public/images/banner.jpg` | Banner di halaman client |
| `public/css/tema-event.css` | Warna & gaya (ubah variabel di `:root`) |
| `public/fonts/` | Font Plus Jakarta Sans |

Tanggal event diatur di `.env`: `ANTRIAN_EVENT_DATE="1–2 Desember 2026"` lalu `php artisan config:cache`.
Untuk event lain cukup ganti ketiga gambar (nama file sama) dan, bila perlu, warna di `tema-event.css`.

## Catatan suara

- Browser butuh satu klik sebelum suara bisa diputar (klik di mana saja di dashboard; tombol
  **Mulai layar antrian** di layar TV).
- Suara bahasa Indonesia tersedia di Chrome/Edge.
- Jika beberapa komputer petugas ada di satu ruangan, matikan suara di dashboard (🔊) dan biarkan layar TV saja yang bersuara.

## Struktur file

```
app/Services/QueueService.php      Logika antrian (buat tiket, panggil, lewati, reset)
app/Services/ReportService.php     Perhitungan laporan + data ekspor
app/Http/Controllers/...           Halaman, API publik, API petugas
app/Events/                        QueueUpdated, TicketCalled (broadcast ke channel "antrian")
app/Models/                        Service, Counter, Ticket, CallLog, Setting
app/Console/Commands/MakePetugas   php artisan antrian:petugas
config/antrian.php                 Nama instansi, zona waktu, alamat WebSocket untuk browser
database/migrations, seeders       Tabel + data awal
routes/web.php                     Semua route
resources/views/antrian/           Blade: client, dashboard, display, login
public/js, public/css, public/vendor   Frontend (tanpa build Vite)
deploy/                            Nginx, Supervisor, contoh .env
```

## Uji di komputer lokal

```bash
php artisan serve                # terminal 1
php artisan reverb:start         # terminal 2
```

Untuk lokal, di `.env` isi `ANTRIAN_WS_HOST=localhost`, `ANTRIAN_WS_PORT=8080`, `ANTRIAN_WS_SCHEME=http`,
dan `REVERB_HOST=localhost`.
