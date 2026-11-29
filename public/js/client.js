/* Halaman client: masukkan NIP -> ambil tiket -> pantau status -> unduh tiket */
const KEY = 'antrian_ticket_v3'; // disimpan di HP: { uuid, id, date, nip, name }
let S = null;
let mine = JSON.parse(localStorage.getItem(KEY) || 'null');
let fetched = null; // data tiket dari server (dipakai bila tiket bukan dari hari ini)
let pending = null; // peserta yang sedang konfirmasi { nip, name }
let busy = false;

Realtime.start({
  state(s) {
    S = s;
    render();
  },
  call(c) {
    if (!mine || c.ticketId !== mine.id) return;
    Sound.chime();
    if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
  },
});

const counterOf = (id) => (S ? S.counters.find((c) => c.id === id) : null);
const liveTicket = () => (S && mine ? S.tickets.find((t) => t.id === mine.id) : null);
const myTicket = () => liveTicket() || fetched;
const aheadOf = (t) => (S ? S.tickets.filter((x) => !x.serviceId === !t.serviceId && x.status === 'waiting' && x.seq < t.seq).length : 0);

function saveMine(t) {
  mine = { uuid: t.uuid, id: t.id, date: t.date, nip: t.participant.nip, name: t.participant.name };
  fetched = t;
  localStorage.setItem(KEY, JSON.stringify(mine));
}
function clearMine() {
  mine = null;
  fetched = null;
  localStorage.removeItem(KEY);
}

// Tiket yang tersimpan di HP: muat ulang dari server (bisa tiket hari sebelumnya)
if (mine) {
  api('GET', '/api/tickets/' + encodeURIComponent(mine.uuid))
    .then((t) => { saveMine(t); render(); })
    .catch((e) => { if (e.status === 404) { clearMine(); render(); } });
}

function show(view) {
  ['nipView', 'confirmView', 'ticketView'].forEach((v) => ($('#' + v).hidden = v !== view));
}

function render() {
  if (S) document.title = `Antrian — ${S.settings.orgName}`;
  const t = mine ? myTicket() : null;
  if (t) {
    show('ticketView');
    renderTicket(t);
  } else if (pending) {
    show('confirmView');
    $('#cName').textContent = pending.name;
    $('#cNip').textContent = 'NIP ' + pending.nip;
  } else {
    show('nipView');
  }
}

function statusInfo(t) {
  const today = S ? S.date : null;
  const counter = counterOf(t.counterId);
  const counterName = counter ? counter.name : t.counterName || 'loket';
  if (t.date && today && t.date !== today && t.status !== 'done') {
    return { cls: 'skipped', text: `Tiket tanggal ${fmtDay(t.date)}. Hubungi panitia.` };
  }
  switch (t.status) {
    case 'waiting':
      return aheadOf(t) === 0
        ? { cls: 'next', text: 'Anda berikutnya! Bersiap di dekat ruangan.' }
        : { cls: 'waiting', text: 'Menunggu dipanggil' };
    case 'called':
      return { cls: 'called', text: `Dipanggil! Silakan menuju ${counterName}` };
    case 'skipped':
      return { cls: 'skipped', text: 'Anda tidak hadir saat dipanggil. Temui panitia.' };
    case 'done':
      return { cls: 'done', text: 'Selesai. Terima kasih!' };
    default:
      return { cls: '', text: '' };
  }
}
const fmtDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long' });

function renderTicket(t) {
  const info = statusInfo(t);
  $('#tName').textContent = mine.name;
  $('#tNip').textContent = 'NIP ' + mine.nip;
  $('#tNumber').textContent = t.number;
  $('#tStatus').textContent = info.text;
  $('#tStatus').className = 'ticket-status ' + info.cls;
  $('#tTime').textContent = (S && t.date && t.date !== S.date ? fmtDay(t.date) + ', ' : '') + fmtTime(t.createdAt);
  $('#ticketCard').dataset.status = t.status;
  fitText($('#tNumber'));
  fitText($('#tStatus'), 12);
}

/* ---------- Langkah 1: cek NIP ---------- */
$('#nipForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const nip = $('#nipInput').value.trim();
  if (!nip) return;
  busy = true;
  $('#nipBtn').disabled = true;
  $('#nipErr').textContent = '';
  Sound.unlock(); // klik ini membuka izin suara untuk notifikasi nanti
  try {
    const r = await api('POST', '/api/check-nip', { nip });
    if (r.ticket) {
      // Sudah pernah ambil tiket: langsung tampilkan tiketnya
      saveMine(r.ticket);
      pending = null;
    } else {
      pending = r.participant;
    }
    render();
  } catch (err) {
    $('#nipErr').textContent = err.message;
  } finally {
    busy = false;
    $('#nipBtn').disabled = false;
  }
});

/* ---------- Langkah 2: ambil tiket ---------- */
$('#takeBtn').addEventListener('click', async () => {
  if (busy || !pending) return;
  busy = true;
  $('#takeBtn').disabled = true;
  $('#takeErr').textContent = '';
  try {
    const t = await api('POST', '/api/tickets', { nip: pending.nip });
    saveMine(t);
    pending = null;
    render();
    if (!t.created) toast('Anda sudah memiliki tiket ini sebelumnya');
  } catch (err) {
    $('#takeErr').textContent = err.message;
  } finally {
    busy = false;
    $('#takeBtn').disabled = false;
  }
});

$('#backBtn').addEventListener('click', () => {
  pending = null;
  $('#nipInput').value = '';
  render();
  $('#nipInput').focus();
});

$('#btnNew').addEventListener('click', () => {
  if (!confirm('Keluar dari tiket ini dan masukkan NIP lain? Tiket Anda tetap tersimpan dan bisa dibuka lagi dengan memasukkan NIP.')) return;
  clearMine();
  pending = null;
  $('#nipInput').value = '';
  render();
});

$('#btnDownload').addEventListener('click', () => {
  const t = myTicket();
  if (t) downloadTicket(t);
});

window.addEventListener('resize', () => render());
document.fonts?.ready.then(() => render());
render();

/* ---------- Gambar tiket (PNG) ---------- */
const BRAND = window.ANTRIAN_BRAND || {};
const brandImg = {};
['logo', 'title'].forEach((k) => {
  if (!BRAND[k]) return;
  const img = new Image();
  img.src = BRAND[k];
  brandImg[k] = img;
});
const ready = (img) => img && img.complete && img.naturalWidth > 0;

function downloadTicket(t) {
  const W = 720, H = 1180;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const font = (w, size, italic = false) => `${italic ? 'italic ' : ''}${w} ${size}px Jakarta, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const BLUE = '#0b5ac3', INK = '#0d2b55', MUTED = '#557091', SKY = '#71c4e7', CLOUD = '#e6f2fb';

  // bingkai biru langit + kartu putih (seperti banner)
  g.fillStyle = SKY;
  g.fillRect(0, 0, W, H);
  const x = 36, y = 36, w = W - 72, h = H - 72;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 34);
  g.clip();
  g.fillStyle = '#fff';
  g.fillRect(x, y, w, h);
  // awan di bawah
  g.fillStyle = CLOUD;
  [[x + 90, y + h + 10, 150], [x + 300, y + h + 40, 190], [x + 560, y + h + 15, 160]].forEach(([cx, cy, r]) => {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  });
  g.restore();

  // logo BRI di kanan atas
  let top = y + 40;
  if (ready(brandImg.logo)) {
    const lh = 64, lw = (brandImg.logo.naturalWidth / brandImg.logo.naturalHeight) * lh;
    g.drawImage(brandImg.logo, x + w - lw - 40, top, lw, lh);
    top += lh + 24;
  }
  // judul event
  if (ready(brandImg.title)) {
    const tw = 520, th = (brandImg.title.naturalHeight / brandImg.title.naturalWidth) * tw;
    g.drawImage(brandImg.title, (W - tw) / 2, top, tw, th);
    top += th + 22;
  } else {
    g.textAlign = 'center';
    g.fillStyle = BLUE;
    g.font = font(800, 34, true);
    g.fillText(S.settings.orgName, W / 2, top + 40);
    top += 70;
  }
  // pil tanggal
  if (BRAND.date) {
    g.font = font(800, 26, true);
    const pw = g.measureText(BRAND.date).width + 48;
    g.fillStyle = BLUE;
    g.beginPath();
    g.roundRect((W - pw) / 2, top, pw, 50, 14);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.fillText(BRAND.date, W / 2, top + 35);
    top += 50;
  }

  // garis sobek
  const cut = top + 40;
  g.strokeStyle = '#c9dcee';
  g.lineWidth = 3;
  g.setLineDash([14, 12]);
  g.beginPath();
  g.moveTo(x + 40, cut);
  g.lineTo(x + w - 40, cut);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = SKY;
  [x, x + w].forEach((cx) => {
    g.beginPath();
    g.arc(cx, cut, 24, 0, Math.PI * 2);
    g.fill();
  });

  g.textAlign = 'center';
  g.fillStyle = MUTED;
  g.font = font(700, 22);
  g.fillText('NOMOR ANTRIAN', W / 2, cut + 70);
  g.fillStyle = BLUE;
  g.font = font(800, 176, true);
  g.fillText(t.number, W / 2, cut + 240);
  g.fillStyle = INK;
  g.font = font(800, 32, true);
  let nm = mine.name;
  while (g.measureText(nm).width > w - 80 && nm.length > 4) nm = nm.slice(0, -2);
  g.fillText(nm === mine.name ? nm : nm + '…', W / 2, cut + 300);

  const rows = [
    ['NIP', mine.nip],
    ['Tanggal', new Date(t.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })],
    ['Jam ambil', fmtTime(t.createdAt)],
  ];
  rows.forEach(([k, v], i) => {
    const ry = cut + 370 + i * 54;
    g.textAlign = 'left';
    g.fillStyle = MUTED;
    g.font = font(600, 24);
    g.fillText(k, x + 60, ry);
    g.textAlign = 'right';
    g.fillStyle = INK;
    g.font = font(700, 24);
    g.fillText(v, x + w - 60, ry);
  });

  g.textAlign = 'center';
  g.fillStyle = INK;
  g.font = font(600, 21);
  g.fillText('Tunjukkan tiket ini kepada petugas saat dipanggil.', W / 2, y + h - 64);
  g.fillStyle = MUTED;
  g.font = font(600, 17);
  g.fillText('ID ' + (mine ? mine.uuid.slice(0, 8).toUpperCase() : t.id), W / 2, y + h - 34);

  const a = document.createElement('a');
  a.download = `tiket-antrian-${t.number}.png`;
  a.href = c.toDataURL('image/png');
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('Tiket diunduh');
}
