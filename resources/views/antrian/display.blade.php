<!doctype html>
<html lang="id">
<head>
  @include('antrian.partials.head')
  <title>Layar Antrian — {{ $orgName }}</title>
</head>
<body class="display">
  <div id="start" class="start-overlay">
    <div>
      <button class="btn primary xl" id="startBtn">Mulai layar antrian</button>
      <p>Klik sekali agar suara panggilan bisa diputar. Tekan F11 untuk layar penuh.</p>
    </div>
  </div>

  <div class="d-frame">
  <header class="d-head">
    <div class="d-brand">@include('antrian.partials.logo')<span id="orgName" hidden>{{ $orgName }}</span></div>
    <div class="d-event">
      <img src="{{ asset(config('antrian.brand.title_image')) }}" alt="{{ $orgName }}">
      <span class="date-pill">{{ config('antrian.brand.event_date') }}</span>
    </div>
    <div class="d-clock"><div id="clock"></div><div id="date"></div></div>
  </header>

  <main class="d-main">
    <section class="d-current" id="current">
      <div class="d-label">Nomor dipanggil</div>
      <div class="d-num" id="curNum">—</div>
      <div class="d-to" id="curTo">Menunggu panggilan</div>
      <div class="d-next" id="curNext"></div>
    </section>
    <section class="d-counters" id="dCounters"></section>
  </main>

  <footer class="d-foot" id="dFoot"></footer>
  </div>

  @include('antrian.partials.scripts')
  <script src="{{ asset('js/display.js') }}?v=6"></script>
</body>
</html>
