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
    <img src="{{ asset(config('antrian.brand.banner')) }}" alt="{{ $orgName }}" class="hero-banner">
    <p class="muted small center" id="today"></p>
    <span id="orgName" hidden>{{ $orgName }}</span>

    <!-- Langkah 1: pilih layanan -->
    <section id="pick">
      <h1 class="client-title">Mau ke layanan apa?</h1>
      <p class="muted">Ambil nomor antrian dari ponsel Anda, lalu datang saat nomor hampir dipanggil.</p>
      <div id="serviceList" class="service-list"></div>
    </section>

    <!-- Langkah 2: tiket digital -->
    <section id="ticketView" hidden>
      <div id="calledBanner" class="called-banner" hidden></div>

      <div class="ticket" id="ticketCard">
        <div class="ticket-top">
          <span class="ticket-org" id="tOrg"></span>
          <span class="ticket-service" id="tService"></span>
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
        <div class="ticket-foot">Biarkan halaman ini terbuka — kami beri tahu saat nomor Anda dipanggil.</div>
      </div>

      <div class="actions">
        <button class="btn primary block" id="btnDownload">Unduh tiket (gambar)</button>
        <button class="btn ghost block" id="btnNew">Ambil antrian lain</button>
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
  <script src="{{ asset('js/client.js') }}?v=3"></script>
</body>
</html>
