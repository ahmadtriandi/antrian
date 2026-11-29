/* Layar TV ruang tunggu */
let S = null;
let shown = null; // panggilan yang sedang tampil besar di layar

Realtime.start({
  state(s) { S = s; render(); },
  call(c) {
    // Tampilan baru berganti saat giliran pengumumannya tiba
    Sound.announce(c, {
      start(call) {
        shown = call;
        render();
        const el = $('#current');
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
      },
    });
  },
});
Sound.onChange(() => render());

$('#startBtn').addEventListener('click', () => {
  Sound.unlock();
  $('#start').hidden = true;
  document.documentElement.requestFullscreen?.().catch(() => {});
});

function render() {
  if (!S) return;
  $('#orgName').textContent = S.settings.orgName;
  const cur = shown || Sound.current || S.calls[0];
  $('#curNum').textContent = cur ? cur.number : '—';
  $('#curTo').textContent = cur ? `Silakan menuju ${cur.counterName}` : 'Menunggu panggilan';

  const pending = Sound.items.map((i) => i.call);
  $('#curNext').innerHTML = pending.length
    ? 'Berikutnya: ' + pending.map((c) => `<b>${esc(c.number)}</b> → ${esc(c.counterName)}`).join(' · ')
    : '';

  $('#dCounters').innerHTML = S.counters.map((c) => {
    // Nomor yang belum tiba gilirannya diumumkan belum ditampilkan di loketnya
    const wait = pending.find((p) => p.counterId === c.id);
    const t = c.currentTicketId && S.tickets.find((x) => x.id === c.currentTicketId);
    const num = wait ? '…' : t ? t.number : '—';
    const active = cur && t && !wait && cur.ticketId === t.id ? ' active' : '';
    return `<div class="d-counter${active}"><div class="d-cname">${esc(c.name)}</div><div class="d-cnum">${esc(num)}</div></div>`;
  }).join('');
  fitAll('#curNum, .d-cnum');
  fitAll('#curTo', 16);

  const waiting = S.tickets.filter((t) => t.status === 'waiting').length;
  const done = S.tickets.filter((t) => t.status === 'done').length;
  $('#dFoot').innerHTML = `<span><b>${waiting}</b> peserta menunggu</span><span><b>${done}</b> selesai hari ini</span>` +
    S.services.map((s) => {
      const n = S.tickets.filter((t) => t.serviceId === s.id && t.status === 'waiting').length;
      return n ? `<span><b>${esc(s.code)}</b> ${esc(s.name)} · ${n} menunggu</span>` : '';
    }).join('');
}

function tick() {
  const d = new Date();
  $('#clock').textContent = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  $('#date').textContent = fmtDate(d);
}
tick(); setInterval(tick, 1000 * 15);

let fitT;
window.addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(render, 150); });
document.fonts?.ready.then(render);
