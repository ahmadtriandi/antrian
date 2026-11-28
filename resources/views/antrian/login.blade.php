<!doctype html>
<html lang="id">
<head>
  @include('antrian.partials.head')
  <title>Masuk Petugas — {{ $orgName }}</title>
</head>
<body class="dash">
  <div class="login">
    <form method="POST" action="{{ url('/login') }}" class="login-card">
      @csrf
      @include('antrian.partials.logo', ['class' => 'login-logo'])
      <img src="{{ asset(config('antrian.brand.title_image')) }}" alt="{{ $orgName }}" class="login-title">
      <h1>Dashboard Antrian</h1>
      <p class="muted">{{ $orgName }} — masuk sebagai petugas.</p>
      <input type="email" name="email" value="{{ old('email') }}" placeholder="Email" autocomplete="username" required autofocus class="login-input">
      <input type="password" name="password" placeholder="Password" autocomplete="current-password" required class="login-input">
      <label class="check"><input type="checkbox" name="remember" value="1"> Ingat saya</label>
      <div class="form-error">{{ $errors->first('email') ?: $errors->first('password') }}</div>
      <button class="btn primary block">Masuk</button>
      <p class="hint"><a href="{{ route('client') }}">← Ke halaman ambil antrian</a></p>
    </form>
  </div>
</body>
</html>
