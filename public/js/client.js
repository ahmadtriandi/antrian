/* Halaman client: pilih layanan, ambil tiket, pantau status, unduh tiket */
const KEY = 'antrian_ticket_v2'; // disimpan: { uuid, id, date }
let S = null;
let mine = JSON.parse(localStorage.getItem(KEY) || 'null');
let myId = mine ? mine.id : null;
let taking = false;

Realtime.start({
  state(s) {
    S = s;
    render();
  },
  call(c) {
    if (c.ticketId !== myId) return;
    Sound.chime();
    if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
  },
});

const svcOf = (id) => S.services.find((s) => s.id === id);
const counterOf = (id) => S.counters.find((c) => c.id === id);
const myTicket = () => (S && myId ? S.tickets.find((t) => t.id === myId) : null);
const aheadOf = (t) => S.tickets.filter((x) => x.serviceId === t.serviceId && x.status === 'waiting' && x.seq < t.seq).length;

function render() {
  if (!S) return;
  $('#orgName').textContent = S.settings.orgName;
  $('#today').textContent = fmtDate();
  document.title = `Antrian — ${S.settings.orgName}`;

  const t = myTicket();
  if (myId && (!t || mine.date !== S.date)) {
    // tiket kemarin / sudah direset
    localStorage.removeItem(KEY);
    mine = null;
    myId = null;
  }
  $('#pick').hidden = !!t;
  $('#ticketView').hidden = !t;
  t ? renderTicket(t) : renderServices();
}

function renderServices() {
  const html = S.services
    .map((s) => {
      const waiting = S.tickets.filter((t) => t.serviceId === s.id && t.status === 'waiting').length;
      const counters = S.counters.filter((c) => c.serviceIds.includes(s.id)).map((c) => c.name);
      const nowServing = S.counters
        .filter((c) => c.serviceIds.includes(s.id) && c.currentTicketId)
        .map((c) => S.tickets.find((t) => t.id === c.currentTicketId))
        .filter((t) => t && t.serviceId === s.id)
        .map((t) => t.number);
      return `
      <button class="service-card" data-service="${esc(s.id)}">
        <span class="service-code">${esc(s.code)}</span>
        <span class="service-info">
          <b>${esc(s.name)}</b>
          <small>${esc(s.desc || '')}</small>
          <span class="service-meta">
            <span>${waiting} orang menunggu</span>
            ${nowServing.length ? `<span>Sedang dilayani: ${esc(nowServing.join(', '))}</span>` : ''}
            ${counters.length ? `<span>${esc(counters.join(', '))}</span>` : '<span class="warn-text">Loket belum dibuka</span>'}
          </span>
        </span>
        <span class="service-go">Ambil</span>
      </button>`;
    })
    .join('');
  $('#serviceList').innerHTML = html || '<p class="empty">Belum ada layanan yang tersedia.</p>';
}

function statusInfo(t) {
  const ahead = aheadOf(t);
  const counter = counterOf(t.counterId);
  switch (t.status) {
    case 'waiting':
      return ahead === 0
        ? { cls: 'next', text: 'Anda berikutnya! Bersiap di dekat loket.' }
        : { cls: 'waiting', text: 'Menunggu dipanggil' };
    case 'called':
      return { cls: 'called', text: `Silakan menuju ${counter ? counter.name : 'loket'} sekarang` };
    case 'skipped':
      return { cls: 'skipped', text: 'Nomor Anda sudah dipanggil tetapi Anda tidak hadir. Temui petugas agar dipanggil ulang.' };
    case 'done':
      return { cls: 'done', text: 'Layanan selesai. Terima kasih!' };
    default:
      return { cls: '', text: '' };
  }
}

function renderTicket(t) {
  const svc = svcOf(t.serviceId);
  const info = statusInfo(t);
  $('#tOrg').textContent = S.settings.orgName;
  $('#tService').textContent = svc ? svc.name : '';
  $('#tNumber').textContent = t.number;
  $('#tStatus').textContent = info.text;
  $('#tStatus').className = 'ticket-status ' + info.cls;
  $('#tTime').textContent = fmtTime(t.createdAt);
  $('#ticketCard').dataset.status = t.status;

  const banner = $('#calledBanner');
  if (t.status === 'called') {
    const c = counterOf(t.counterId);
    banner.hidden = false;
    banner.innerHTML = `<b>Nomor Anda dipanggil!</b><span>Silakan menuju <strong>${esc(c ? c.name : 'loket')}</strong></span>`;
  } else {
    banner.hidden = true;
  }
}

async function takeTicket(serviceId) {
  if (taking) return;
  taking = true;
  Sound.unlock(); // klik ini membuka izin suara untuk notifikasi nanti
  try {
    const t = await api('POST', '/api/tickets', { serviceId });
    myId = t.id;
    mine = { uuid: t.uuid, id: t.id, date: S.date };
    localStorage.setItem(KEY, JSON.stringify(mine));
    if (!S.tickets.some((x) => x.id === t.id)) S.tickets.push(t);
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    taking = false;
  }
}

$('#serviceList').addEventListener('click', (e) => {
  const card = e.target.closest('[data-service]');
  if (card) takeTicket(Number(card.dataset.service));
});

$('#btnNew').addEventListener('click', () => {
  const t = myTicket();
  if (t && (t.status === 'waiting' || t.status === 'called')) {
    if (!confirm('Tiket ini masih aktif. Tetap ambil nomor baru? (Tiket lama tidak hilang, simpan gambarnya bila perlu.)')) return;
  }
  localStorage.removeItem(KEY);
  mine = null;
  myId = null;
  render();
});

$('#btnDownload').addEventListener('click', () => {
  const t = myTicket();
  if (t) downloadTicket(t);
});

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
  const svc = svcOf(t.serviceId);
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
  g.fillText(svc ? svc.name : '', W / 2, cut + 300);

  const rows = [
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
