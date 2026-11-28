/* Layar TV ruang tunggu */
let S = null;
Realtime.start({
  state(s) { S = s; render(); },
  call(c) {
    Sound.announce(c);
    const el = $('#current');
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  },
});

$('#startBtn').addEventListener('click', () => {
  Sound.unlock();
  $('#start').hidden = true;
  document.documentElement.requestFullscreen?.().catch(() => {});
});

function render() {
  if (!S) return;
  $('#orgName').textContent = S.settings.orgName;
  const last = S.calls[0];
  $('#curNum').textContent = last ? last.number : '—';
  $('#curTo').textContent = last ? `Silakan menuju ${last.counterName}` : 'Menunggu panggilan';

  $('#dCounters').innerHTML = S.counters.map((c) => {
    const t = c.currentTicketId && S.tickets.find((x) => x.id === c.currentTicketId);
    const active = last && t && last.ticketId === t.id ? ' active' : '';
    return `<div class="d-counter${active}"><div class="d-cname">${esc(c.name)}</div><div class="d-cnum">${t ? esc(t.number) : '—'}</div></div>`;
  }).join('');

  $('#dFoot').innerHTML = S.services.map((s) => {
    const n = S.tickets.filter((t) => t.serviceId === s.id && t.status === 'waiting').length;
    return `<span><b>${esc(s.code)}</b> ${esc(s.name)} · ${n} menunggu</span>`;
  }).join('') + '<span class="d-foot-note">Ambil nomor antrian online di halaman utama</span>';
}

function tick() {
  const d = new Date();
  $('#clock').textContent = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  $('#date').textContent = fmtDate(d);
}
tick(); setInterval(tick, 1000 * 15);
