<!doctype html>
<html lang="id">
<head>
  @include('antrian.partials.head')
  <title>Laporan — {{ $orgName }}</title>
</head>
<body class="dash report-page">
  <header class="topbar">
    <div class="brand">@include('antrian.partials.logo')<span class="brand-divider"></span><span>{{ $orgName }}</span></div>
    <nav class="tabs">
      <a href="{{ route('dashboard') }}">Dashboard</a>
      <a href="{{ route('reports') }}" class="active">Laporan</a>
    </nav>
    <div class="top-actions">
      <form method="POST" action="{{ route('logout') }}" class="inline-form">
        @csrf
        <button class="btn sm ghost" title="{{ auth()->user()->email }}">Keluar ({{ auth()->user()->name }})</button>
      </form>
    </div>
  </header>

  <main class="page">
    <div class="report-head">
      <div>
        <h1>Laporan antrian</h1>
        <p class="muted" id="rangeText"></p>
      </div>
      <div class="report-actions">
        <a class="btn" id="exportBtn" href="#">Unduh Excel (CSV)</a>
        <button class="btn" id="printBtn" type="button">Cetak / PDF</button>
      </div>
    </div>

    <form id="filters" class="report-filters">
      <div class="presets" role="group" aria-label="Rentang cepat">
        <button type="button" data-preset="today">Hari ini</button>
        <button type="button" data-preset="7">7 hari</button>
        <button type="button" data-preset="30">30 hari</button>
        <button type="button" data-preset="month">Bulan ini</button>
        <button type="button" data-preset="lastmonth">Bulan lalu</button>
      </div>
      <label>Dari <input type="date" name="from" required></label>
      <label>Sampai <input type="date" name="to" required></label>
      <label>Layanan
        <select name="service">
          <option value="">Semua layanan</option>
          @foreach ($services as $s)
            <option value="{{ $s->id }}">{{ $s->code }} · {{ $s->name }}{{ $s->trashed() ? ' (dihapus)' : '' }}</option>
          @endforeach
        </select>
      </label>
    </form>

    <div id="report" class="report-body" aria-live="polite">
      <p class="empty">Memuat laporan…</p>
    </div>
  </main>

  <script>window.ANTRIAN_TODAY = @json($today);</script>
  <script src="{{ asset('js/common.js') }}?v=4"></script>
  <script src="{{ asset('js/reports.js') }}?v=2"></script>
</body>
</html>
