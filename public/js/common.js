/* Utilitas bersama: DOM, API, format waktu, dan suara panggilan */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const fmtTime = (ms) => (ms ? new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-');
const fmtDate = (d = new Date()) =>
  new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch JSON ke Laravel: kirim token CSRF + cookie sesi, baca pesan error Laravel. */
async function api(method, url, body) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]')?.content || '',
  };
  const res = await fetch(url, { method, headers, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    let msg = json.message || 'Terjadi kesalahan, coba lagi';
    if (json.errors) msg = Object.values(json.errors)[0][0];
    if (res.status === 419) msg = 'Sesi kedaluwarsa, muat ulang halaman';
    if (res.status === 429) msg = 'Terlalu banyak permintaan, tunggu sebentar';
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

function toast(msg, type = 'info') {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.dataset.type = type;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
}

/**
 * Kecilkan ukuran huruf sampai teks muat dalam satu baris di wadahnya (tidak terpotong).
 * Ukuran awal mengikuti CSS; hanya dikecilkan bila perlu.
 */
function fitText(el, min = 10) {
  if (!el) return;
  el.style.fontSize = '';
  el.style.whiteSpace = '';
  let size = parseFloat(getComputedStyle(el).fontSize);
  let guard = 60;
  while (guard-- > 0 && size > min && el.scrollWidth > el.clientWidth + 1) {
    size = Math.max(min, size * 0.93);
    el.style.fontSize = size + 'px';
  }
  // Masih tidak muat di ukuran terkecil: biarkan turun baris daripada terpotong
  if (el.scrollWidth > el.clientWidth + 1) el.style.whiteSpace = 'normal';
}
function fitAll(selector, min) {
  $$(selector).forEach((el) => fitText(el, min));
}

/** Angka ke kata bahasa Indonesia: 12 -> "dua belas" */
function terbilang(n) {
  const s = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  n = Math.floor(n);
  if (n < 12) return s[n];
  if (n < 20) return terbilang(n - 10) + ' belas';
  if (n < 100) return terbilang(n / 10) + ' puluh' + (n % 10 ? ' ' + terbilang(n % 10) : '');
  if (n < 200) return 'seratus' + (n - 100 ? ' ' + terbilang(n - 100) : '');
  if (n < 1000) return terbilang(n / 100) + ' ratus' + (n % 100 ? ' ' + terbilang(n % 100) : '');
  if (n < 2000) return 'seribu' + (n - 1000 ? ' ' + terbilang(n - 1000) : '');
  return terbilang(n / 1000) + ' ribu' + (n % 1000 ? ' ' + terbilang(n % 1000) : '');
}

/** Kalimat yang diucapkan: "Nomor antrian, A, dua belas. Silakan menuju, loket satu." */
function callText(call) {
  const counter = String(call.counterName).replace(/\d+/g, (m) => ' ' + terbilang(+m) + ' ');
  const code = call.code ? `${call.code}, ` : '';
  return `Nomor antrian, ${code}${terbilang(call.seq)}. Silakan menuju, ${counter}.`;
}

/**
 * Suara panggilan: bunyi "ting-tong" (Web Audio) lalu suara (Web Speech API, id-ID).
 * Browser mewajibkan satu klik dulu sebelum suara bisa diputar -> panggil Sound.unlock() dari klik.
 */
const Sound = {
  ctx: null,
  enabled: true,
  unlocked: false,
  items: [], // panggilan yang menunggu giliran diumumkan
  busy: false,
  current: null, // panggilan yang sedang diumumkan
  listeners: [],

  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!this.ctx && AC) this.ctx = new AC();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    if ('speechSynthesis' in window) {
      speechSynthesis.getVoices();
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
    this.unlocked = true;
  },

  voice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = speechSynthesis.getVoices();
    const id = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('id'));
    return id.find((v) => /google/i.test(v.name)) || id[0] || null;
  },

  hasIndonesianVoice() {
    return !!this.voice();
  },

  chime() {
    return new Promise((resolve) => {
      const ctx = this.ctx;
      if (!ctx) return resolve();
      const now = ctx.currentTime + 0.05;
      [[880, 0], [659.25, 0.5]].forEach(([freq, t]) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, now + t);
        g.gain.exponentialRampToValueAtTime(0.45, now + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + t + 1.1);
        o.connect(g).connect(ctx.destination);
        o.start(now + t);
        o.stop(now + t + 1.2);
      });
      setTimeout(resolve, 1500);
    });
  },

  speak(text) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'id-ID';
      const v = this.voice();
      if (v) u.voice = v;
      u.rate = 0.9;
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      u.onend = u.onerror = finish;
      speechSynthesis.speak(u);
      // pengaman bila browser tidak memanggil onend: perkiraan lama bicara
      setTimeout(finish, Math.max(5000, text.length * 110));
    });
  },

  /** Daftarkan fungsi yang dipanggil setiap antrean pengumuman berubah. */
  onChange(fn) {
    this.listeners.push(fn);
  },
  emit() {
    this.listeners.forEach((fn) => fn(this.current, this.items.map((i) => i.call)));
  },

  /**
   * Masukkan panggilan ke antrean pengumuman. Panggilan yang datang bersamaan
   * diumumkan satu per satu: yang berikutnya baru mulai setelah yang sekarang selesai.
   * hooks.start(call) dipanggil saat gilirannya tiba (untuk mengganti tampilan).
   */
  announce(call, hooks = {}) {
    this.items.push({ call, hooks });
    this.emit();
    this.next();
  },

  async next() {
    if (this.busy) return;
    const item = this.items.shift();
    if (!item) {
      this.current = null;
      this.emit();
      return;
    }
    this.busy = true;
    this.current = item.call;
    this.emit();
    try {
      if (item.hooks.start) item.hooks.start(item.call);
      if (this.enabled && this.unlocked) {
        await this.chime();
        await this.speak(callText(item.call));
        await sleep(900); // jeda sebelum panggilan berikutnya
      }
    } catch (e) {
      console.warn('Pengumuman gagal', e);
    }
    if (item.hooks.end) item.hooks.end(item.call);
    this.busy = false;
    this.next();
  },
};

if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();
