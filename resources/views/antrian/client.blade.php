<!doctype html>
<html lang="id">
<head>
  @include('antrian.partials.head')
  <title>Ambil Nomor Antrian — {{ $orgName }}</title>
</head>
<body class="client">
  <main class="client-wrap">
    <header class="client-head">
      @include('antrian.partials.logo')
      <div class="date-pill">{{ config('antrian.brand.event_date') }}</div>
    </header>
    <span id="orgName" hidden>{{ $orgName }}</span>

    <!-- Langkah 1: masukkan NIP -->
    <section id="nipView" class="nip-view">
      <form id="nipForm" class="nip-card" autocomplete="off">
        <img src="{{ asset(config('antrian.brand.title_image')) }}" alt="{{ $orgName }}" class="nip-title-img">
        <h1 class="client-title">Ambil nomor antrian</h1>
        <p class="muted">Masukkan NIP Anda yang terdaftar sebagai peserta.</p>
        <input id="nipInput" name="nip" inputmode="numeric" placeholder="NIP" maxlength="40" required aria-label="NIP">
        <div class="form-error" id="nipErr" role="alert"></div>
        <button class="btn primary block lg" id="nipBtn">Lanjut</button>
      </form>
    </section>

    <!-- Langkah 1b: konfirmasi nama -->
    <section id="confirmView" class="nip-view" hidden>
      <div class="nip-card">
        <p class="muted">Peserta</p>
        <h1 class="client-title" id="cName"></h1>
        <p class="muted" id="cNip"></p>
        <div class="form-error" id="takeErr" role="alert"></div>
        <button class="btn primary block lg" id="takeBtn">Ambil nomor antrian</button>
        <button class="btn ghost block" id="backBtn" type="button">Bukan saya, ganti NIP</button>
      </div>
    </section>

    <!-- Langkah 2: tiket digital -->
    <section id="ticketView" hidden>
      <div class="ticket" id="ticketCard">
        <div class="ticket-top">
          <span class="ticket-org" id="tName"></span>
          <span class="ticket-service" id="tNip"></span>
        </div>
        <div class="ticket-body">
          <div class="ticket-label">Nomor antrian Anda</div>
          <div class="ticket-number" id="tNumber"></div>
          <div class="ticket-status" id="tStatus"></div>
        </div>
        <div class="ticket-cut"></div>
        <div class="ticket-meta">
          <div><span>Diambil</span><b id="tTime"></b></div>
        </div>
        <div class="ticket-foot">Biarkan halaman ini terbuka, kami beri tahu saat dipanggil.</div>
      </div>

      <div class="actions">
        <button class="btn primary block" id="btnDownload">Unduh tiket</button>
        <button class="btn ghost block" id="btnNew">Ganti NIP</button>
      </div>
    </section>
  </main>

  @include('antrian.partials.scripts')
  <script>
    window.ANTRIAN_BRAND = {
      logo: @json(asset(config('antrian.brand.logo'))),
      title: @json(asset(config('antrian.brand.title_image'))),
      date: @json(config('antrian.brand.event_date')),
    };
  </script>
  <script src="{{ asset('js/client.js') }}?v=6"></script>
</body>
</html>
