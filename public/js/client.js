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
        : { cls: 'waiting', text: `Menunggu dipanggil — ${ahead} antrian di depan Anda` };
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
  $('#tAhead').textContent = t.status === 'waiting' ? `${aheadOf(t)} orang` : '—';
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
function downloadTicket(t) {
  const svc = svcOf(t.serviceId);
  const W = 720, H = 1040;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const font = (w, size) => `${w} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

  g.fillStyle = '#e6efed';
  g.fillRect(0, 0, W, H);

  // kartu
  const x = 50, y = 50, w = W - 100, h = H - 100;
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 32);
  g.clip();
  g.fillStyle = '#ffffff';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#0f766e';
  g.fillRect(x, y, w, 180);
  g.restore();

  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = font(700, 34);
  g.fillText(S.settings.orgName, W / 2, y + 80);
  g.font = font(500, 24);
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillText('TIKET ANTRIAN', W / 2, y + 128);

  g.fillStyle = '#12201d';
  g.font = font(600, 34);
  g.fillText(svc ? svc.name : '', W / 2, y + 260);

  g.fillStyle = '#5b6b67';
  g.font = font(600, 22);
  g.fillText('NOMOR ANTRIAN', W / 2, y + 330);

  g.fillStyle = '#0f766e';
  g.font = font(800, 190);
  g.fillText(t.number, W / 2, y + 520);

  // garis sobek
  g.strokeStyle = '#c9d6d3';
  g.lineWidth = 3;
  g.setLineDash([14, 12]);
  g.beginPath();
  g.moveTo(x + 40, y + 600);
  g.lineTo(x + w - 40, y + 600);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#e6efed';
  [x, x + w].forEach((cx) => {
    g.beginPath();
    g.arc(cx, y + 600, 26, 0, Math.PI * 2);
    g.fill();
  });

  const rows = [
    ['Tanggal', new Date(t.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })],
    ['Jam ambil', fmtTime(t.createdAt)],
    ['Antrian di depan', t.status === 'waiting' ? `${aheadOf(t)} orang (saat diunduh)` : '-'],
  ];
  rows.forEach(([k, v], i) => {
    const ry = y + 680 + i * 62;
    g.textAlign = 'left';
    g.fillStyle = '#5b6b67';
    g.font = font(500, 26);
    g.fillText(k, x + 60, ry);
    g.textAlign = 'right';
    g.fillStyle = '#12201d';
    g.font = font(700, 26);
    g.fillText(v, x + w - 60, ry);
  });

  g.textAlign = 'center';
  g.fillStyle = '#5b6b67';
  g.font = font(500, 21);
  g.fillText('Tunjukkan tiket ini kepada petugas saat dipanggil.', W / 2, y + h - 70);
  g.fillStyle = '#9aa8a5';
  g.font = font(500, 18);
  g.fillText('ID ' + (mine ? mine.uuid.slice(0, 8).toUpperCase() : t.id), W / 2, y + h - 36);

  const a = document.createElement('a');
  a.download = `tiket-antrian-${t.number}.png`;
  a.href = c.toDataURL('image/png');
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('Tiket diunduh');
}
