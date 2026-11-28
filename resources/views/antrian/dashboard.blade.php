<!doctype html>
<html lang="id">
<head>
  @include('antrian.partials.head')
  <title>Dashboard — {{ $orgName }}</title>
</head>
<body class="dash">
  <div id="app">
    <header class="topbar">
      <div class="brand">@include('antrian.partials.logo')<span class="brand-divider"></span><span id="orgName">{{ $orgName }}</span></div>
      <nav class="tabs">
        <button data-tab="ops" class="active">Operasional</button>
        <button data-tab="settings">Pengaturan</button>
      </nav>
      <div class="top-actions">
        <span class="conn" id="conn" title="Status koneksi real-time">Menyambung…</span>
        <button class="btn sm" id="soundBtn"></button>
        <a class="btn sm ghost" href="{{ route('reports') }}">Laporan</a>
        <a class="btn sm ghost" href="{{ route('display') }}" target="_blank">Layar TV</a>
        <a class="btn sm ghost" href="{{ route('client') }}" target="_blank">Halaman client</a>
        <form method="POST" action="{{ route('logout') }}" class="inline-form">
          @csrf
          <button class="btn sm ghost" title="{{ auth()->user()->email }}">Keluar ({{ auth()->user()->name }})</button>
        </form>
      </div>
    </header>

    <div id="voiceWarn" class="warn-bar" hidden>
      Suara bahasa Indonesia tidak ditemukan di browser ini, jadi pengumuman memakai suara bawaan. Untuk hasil terbaik gunakan Google Chrome atau Microsoft Edge.
    </div>

    <!-- Operasional -->
    <main id="page-ops" class="page">
      <section class="stats" id="stats"></section>

      <div class="section-head">
        <h2>Loket</h2>
        <span class="muted small">Klik "Panggil berikutnya" untuk memanggil nomor dengan suara.</span>
      </div>
      <section class="counter-grid" id="counters"></section>

      <section class="queue-cols">
        <div class="panel">
          <div class="panel-head"><h3>Menunggu</h3><span class="count" id="waitCount">0</span></div>
          <div id="waitingList" class="q-list"></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Tidak hadir</h3><span class="count amber" id="skipCount">0</span></div>
          <p class="panel-note">Nomor yang dilewati karena tidak datang. Pilih loket lalu panggil lagi bila orangnya sudah ada.</p>
          <div id="skippedList" class="q-list"></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Riwayat panggilan</h3></div>
          <div id="callList" class="q-list"></div>
        </div>
      </section>
    </main>

    <!-- Pengaturan -->
    <main id="page-settings" class="page" hidden>
      <div class="settings-grid">
        <div class="panel">
          <h3>Loket</h3>
          <p class="panel-note">Atur nama loket dan layanan yang dilayani masing-masing loket. Perubahan tersimpan otomatis.</p>
          <div id="counterRows"></div>
          <form id="counterForm" class="stack-form">
            <h4>Tambah loket</h4>
            <input name="name" placeholder="Nama loket, mis. Loket 3" maxlength="30" required>
            <div class="checks" id="newCounterServices"></div>
            <button class="btn primary">Tambah loket</button>
          </form>
        </div>

        <div class="panel">
          <h3>Layanan</h3>
          <p class="panel-note">Kode huruf menjadi awalan nomor antrian (A001, B001, …).</p>
          <div id="serviceRows"></div>
          <form id="serviceForm" class="stack-form">
            <h4>Tambah layanan</h4>
            <div class="grid-2">
              <input name="code" maxlength="2" placeholder="Kode (C)" required>
              <input name="name" maxlength="40" placeholder="Nama layanan" required>
            </div>
            <input name="desc" maxlength="80" placeholder="Keterangan (opsional)">
            <button class="btn primary">Tambah layanan</button>
          </form>
        </div>

        <div class="panel">
          <h3>Instansi</h3>
          <form id="orgForm" class="row-form">
            <input id="orgInput" maxlength="60" placeholder="Nama instansi" required>
            <button class="btn primary">Simpan</button>
          </form>
        </div>

        <div class="panel danger-zone">
          <h3>Reset antrian</h3>
          <p class="panel-note">Menghapus semua tiket hari ini dan memulai nomor dari 001. Antrian juga otomatis direset setiap ganti hari.</p>
          <button class="btn danger" id="resetBtn">Reset antrian sekarang</button>
        </div>
      </div>
    </main>
  </div>

  <div id="announceBar" class="announce-bar" hidden></div>

  @include('antrian.partials.scripts')
  <script src="{{ asset('js/dashboard.js') }}?v=4"></script>
</body>
</html>
