/**
 * Koneksi real-time ke Laravel Reverb (via Laravel Echo).
 * Jika WebSocket tidak tersambung, otomatis beralih ke polling /api/state tiap 4 detik,
 * dan panggilan baru tetap terdeteksi dari data `calls` supaya suara tetap berbunyi.
 */
const Realtime = {
  connected: false,
  seen: new Set(),
  first: true,
  handlers: { state() {}, call() {}, conn() {} },
  _timer: null,

  start(handlers) {
    Object.assign(this.handlers, handlers);
    this.refresh();
    this.connect();
    setInterval(() => { if (!this.connected) this.refresh(); }, 4000);
    setInterval(() => this.refresh(), 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.refresh(); });
  },

  connect() {
    const cfg = window.ANTRIAN_WS || {};
    const EchoClass = window.Echo && (window.Echo.default || window.Echo);
    if (!cfg.enabled || !cfg.key || !window.Pusher || typeof EchoClass !== 'function') {
      this.handlers.conn(false);
      return;
    }
    try {
      const echo = new EchoClass({
        broadcaster: 'reverb',
        key: cfg.key,
        wsHost: cfg.host,
        wsPort: cfg.port,
        wssPort: cfg.port,
        forceTLS: cfg.scheme === 'https',
        enabledTransports: ['ws', 'wss'],
      });
      echo.channel('antrian')
        .listen('.state.updated', () => this.refreshSoon())
        .listen('.ticket.called', (e) => this.emitCall(e.call));
      echo.connector.pusher.connection.bind('state_changed', ({ current }) => {
        const ok = current === 'connected';
        if (ok && !this.connected) this.refresh(); // sinkron ulang setelah tersambung kembali
        this.connected = ok;
        this.handlers.conn(ok);
      });
    } catch (e) {
      console.warn('Realtime gagal dimulai, memakai polling', e);
      this.handlers.conn(false);
    }
  },

  refreshSoon() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.refresh(), 120);
  },

  async refresh() {
    try {
      const s = await api('GET', '/api/state');
      if (this.first) {
        s.calls.forEach((c) => this.seen.add(c.id)); // jangan umumkan panggilan lama
        this.first = false;
      } else {
        // panggilan yang terlewat (mis. saat mode polling), umumkan dari yang terlama
        s.calls.slice().reverse().forEach((c) => {
          if (s.serverTime - c.at < 120000) this.emitCall(c);
          else this.seen.add(c.id);
        });
      }
      this.handlers.state(s);
    } catch (e) {
      /* jaringan putus sementara: coba lagi di putaran berikutnya */
    }
  },

  emitCall(call) {
    if (!call || this.seen.has(call.id)) return;
    this.seen.add(call.id);
    this.handlers.call(call);
  },
};
