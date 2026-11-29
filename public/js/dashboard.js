/* Dashboard petugas */
let S = null;
const picks = {}; // ticketId -> counterId pilihan untuk panggilan manual
const flashUntil = {}; // counterId -> timestamp
let cfgSig = '';
let svcSig = '';
let pendingListRender = false;

Sound.enabled = localStorage.getItem('antrian_sound') !== '0';

let PEOPLE = {}; // ticketId -> { nip, name }
let peopleT;
async function loadPeople() {
  try {
    PEOPLE = await api('GET', '/api/admin/participants/people');
    render();
  } catch (e) { /* abaikan: dicoba lagi saat data berubah */ }
}
const person = (t) => PEOPLE[t.id] || null;
// Ruangan tanpa pengaturan layanan melayani semua tiket; tiket peserta (tanpa layanan) bisa ke semua ruangan
const serves = (c, t) => !t.serviceId || !c.serviceIds.length || c.serviceIds.includes(t.serviceId);

Realtime.start({
  state(s) {
    S = s;
    if (s.tickets.some((t) => !PEOPLE[t.id])) {
      clearTimeout(peopleT);
      peopleT = setTimeout(loadPeople, 150);
    }
    render();
  },
  call(c) {
    Sound.announce(c, {
      start(call) {
        flashUntil[call.counterId] = Date.now() + 2500;
        render();
        setTimeout(render, 2600);
      },
    });
  },
  conn: setConn,
});

// Indikator pengumuman yang sedang berjalan & yang menunggu giliran
Sound.onChange((cur, pending) => {
  const el = $('#announceBar');
  if (!cur) return (el.hidden = true);
  el.hidden = false;
  el.innerHTML = `🔊 Mengumumkan <b>${esc(cur.number)}</b> → ${esc(cur.counterName)}` +
    (pending.length ? ` <span class="ann-wait">${pending.length} panggilan menunggu giliran</span>` : '');
});

function setConn(ok) {
  const el = $('#conn');
  el.textContent = ok ? 'Real-time' : 'Mode polling';
  el.title = ok ? 'Tersambung ke server WebSocket (Reverb)' : 'WebSocket tidak tersambung — data diperbarui tiap 4 detik';
  el.classList.toggle('off', !ok);
}

async function admin(method, url, body) {
  try {
    const res = await api(method, '/api/admin' + url, body);
    Realtime.refreshSoon();
    return res;
  } catch (e) {
    if (e.status === 401 || e.status === 419) location.href = '/login';
    throw e;
  }
}

// Browser butuh satu klik sebelum suara bisa diputar
document.addEventListener(
  'pointerdown',
  () => {
    if (!Sound.unlocked) {
      Sound.unlock();
      updateSoundBtn();
    }
  },
  true
);
updateSoundBtn();
setTimeout(checkVoice, 800);

/* ---------- Suara ---------- */
function updateSoundBtn() {
  const b = $('#soundBtn');
  if (!Sound.unlocked) {
    b.textContent = '🔈 Klik untuk aktifkan suara';
    b.className = 'btn sm amber';
  } else if (Sound.enabled) {
    b.textContent = '🔊 Suara aktif';
    b.className = 'btn sm';
  } else {
    b.textContent = '🔇 Suara mati';
    b.className = 'btn sm ghost';
  }
}
$('#soundBtn').addEventListener('click', () => {
  if (!Sound.unlocked) {
    Sound.unlock();
    Sound.enabled = true;
  } else {
    Sound.enabled = !Sound.enabled;
  }
  localStorage.setItem('antrian_sound', Sound.enabled ? '1' : '0');
  if (Sound.enabled) Sound.chime();
  updateSoundBtn();
});
function checkVoice() {
  if ('speechSynthesis' in window) $('#voiceWarn').hidden = Sound.hasIndonesianVoice() || speechSynthesis.getVoices().length === 0;
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', checkVoice);

/* ---------- Tab ---------- */
$$('.tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    $$('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    $$('main.page').forEach((pg) => (pg.hidden = pg.id !== 'page-' + b.dataset.tab));
    if (b.dataset.tab === 'participants' && window.Participants) Participants.load();
  })
);

/* ---------- Render ---------- */
function render() {
  if (!S) return;
  $('#orgName').textContent = S.settings.orgName;
  document.title = `Dashboard — ${S.settings.orgName}`;
  renderOps();
  renderSettings();
}

function renderOps() {
  const svc = Object.fromEntries(S.services.map((s) => [s.id, s]));
  const tk = Object.fromEntries(S.tickets.map((t) => [t.id, t]));
  const waiting = S.tickets.filter((t) => t.status === 'waiting').sort((a, b) => a.createdAt - b.createdAt);
  const skipped = S.tickets.filter((t) => t.status === 'skipped').sort((a, b) => b.finishedAt - a.finishedAt);
  const done = S.tickets.filter((t) => t.status === 'done').length;

  // Statistik
  $('#stats').innerHTML =
    `<div class="stat"><div><div class="stat-num">${waiting.length}</div><div class="stat-label">menunggu dipanggil</div></div></div>
     <div class="stat plain"><div><div class="stat-num">${S.tickets.filter((t) => t.status === 'called').length}</div><div class="stat-label">sedang dipanggil / dilayani</div></div></div>
     <div class="stat plain"><div><div class="stat-num">${done}</div><div class="stat-label">selesai dilayani</div></div></div>
     <div class="stat plain"><div><div class="stat-num">${skipped.length}</div><div class="stat-label">tidak hadir</div></div></div>
     <div class="stat plain"><div><div class="stat-num">${S.tickets.length}</div><div class="stat-label">total tiket hari ini</div></div></div>`;

  // Kartu loket
  $('#counters').innerHTML =
    S.counters
      .map((c) => {
        const cur = c.currentTicketId && tk[c.currentTicketId];
        const nWait = waiting.filter((t) => serves(c, t)).length;
        const chips =
          c.serviceIds
            .filter((id) => svc[id])
            .map((id) => `<span class="chip">${esc(svc[id].code)} · ${esc(svc[id].name)}</span>`)
            .join('') || '<span class="chip">Semua peserta</span>';
        const flash = flashUntil[c.id] > Date.now() ? ' flash' : '';
        return `
        <article class="counter-card${cur ? ' busy' : ''}${flash}">
          <header><h3>${esc(c.name)}</h3><div class="chips">${chips}</div></header>
          <div class="now">
            <div class="now-label">${cur ? 'Sedang dipanggil / dilayani' : 'Loket kosong'}</div>
            <div class="now-num">${cur ? esc(cur.number) : '—'}</div>
            <div class="now-meta">${cur ? `${esc(person(cur)?.name || svc[cur.serviceId]?.name || '')}<br>dipanggil ${fmtTime(cur.calledAt)} · ${cur.callCount}× panggil` : `${nWait} nomor menunggu`}</div>
          </div>
          <div class="counter-actions">
            <button class="btn primary block lg" data-act="next" data-id="${c.id}" ${nWait ? '' : 'disabled'}>
              Panggil berikutnya ${nWait ? `<span class="pill">${nWait}</span>` : ''}
            </button>
            <div class="btn-row">
              <button class="btn" data-act="recall" data-id="${c.id}" ${cur ? '' : 'disabled'}>Panggil ulang</button>
              <button class="btn success" data-act="finish" data-id="${c.id}" ${cur ? '' : 'disabled'}>Selesai</button>
              <button class="btn amber" data-act="skip" data-id="${c.id}" ${cur ? '' : 'disabled'}>Tidak hadir</button>
            </div>
          </div>
        </article>`;
      })
      .join('') || '<div class="empty-card">Belum ada loket. Tambahkan di tab <b>Pengaturan</b>.</div>';

  fitAll('.now-num');
  $('#waitCount').textContent = waiting.length;
  $('#skipCount').textContent = skipped.length;

  // Jangan ganti daftar saat petugas sedang memilih loket di dropdown
  if (document.activeElement && document.activeElement.matches('[data-pick]')) {
    pendingListRender = true;
    return;
  }
  pendingListRender = false;

  const MAX = 60;
  $('#waitingList').innerHTML =
    waiting
      .slice(0, MAX)
      .map(
        (t) => `
      <div class="q-row">
        <span class="q-num">${esc(t.number)}</span>
        <div class="q-info"><b>${esc(person(t)?.name || svc[t.serviceId]?.name || '-')}</b><small>${person(t) ? 'NIP ' + esc(person(t).nip) + ' · ' : ''}Ambil ${fmtTime(t.createdAt)}</small></div>
        <div class="q-act">${counterSelect(t)}<button class="btn sm" data-act="call" data-id="${t.id}">Panggil</button></div>
      </div>`
      )
      .join('') +
      (waiting.length > MAX ? `<p class="muted small center">+${waiting.length - MAX} nomor lainnya</p>` : '') ||
    '<p class="empty">Tidak ada antrian menunggu.</p>';

  $('#skippedList').innerHTML =
    skipped
      .map((t) => {
        const last = S.counters.find((c) => c.id === t.counterId);
        return `
      <div class="q-row skipped">
        <span class="q-num">${esc(t.number)}</span>
        <div class="q-info"><b>${esc(person(t)?.name || svc[t.serviceId]?.name || '-')}</b><small>${person(t) ? 'NIP ' + esc(person(t).nip) + ' · ' : ''}Tidak hadir ${fmtTime(t.finishedAt)}${last ? ' di ' + esc(last.name) : ''} · ${t.callCount}× dipanggil</small></div>
        <div class="q-act">${counterSelect(t)}<button class="btn sm amber" data-act="call" data-id="${t.id}">Panggil lagi</button></div>
      </div>`;
      })
      .join('') || '<p class="empty">Tidak ada nomor yang dilewati.</p>';

  const stLabel = { waiting: 'Menunggu', called: 'Dipanggil', done: 'Selesai', skipped: 'Tidak hadir' };
  const shown = new Set(); // tombol koreksi hanya di baris panggilan terakhir tiap tiket
  $('#callList').innerHTML =
    S.calls
      .map((c) => {
        const t = tk[c.ticketId];
        const latest = t && !shown.has(t.id);
        if (t) shown.add(t.id);
        const fix = latest && t.status === 'done'
          ? `<button class="btn xs amber" data-act="mark-skipped" data-id="${t.id}" data-num="${esc(t.number)}" title="Terlanjur ditandai selesai? Ubah menjadi Tidak hadir agar bisa dipanggil lagi">Ubah ke tidak hadir</button>`
          : '';
        return `
      <div class="call-row">
        <span class="q-num sm">${esc(c.number)}</span>
        <span class="call-main">→ ${esc(c.counterName)}${c.callCount > 1 ? ' <span class="tag">ulang ' + c.callCount + '×</span>' : ''}
          ${latest ? `<span class="tag st-${t.status}">${stLabel[t.status] || ''}</span>` : ''}
          ${person(t || {}) ? `<small class="call-name">${esc(person(t).name)}</small>` : ''}</span>
        <span class="call-side"><small>${fmtTime(c.at)}</small>${fix}</span>
      </div>`;
      })
      .join('') || '<p class="empty">Belum ada panggilan.</p>';
}

function counterSelect(t) {
  const eligible = S.counters.filter((c) => serves(c, t));
  let sel = picks[t.id];
  if (!S.counters.some((c) => c.id === sel)) {
    sel = (t.counterId && S.counters.some((c) => c.id === t.counterId) && t.counterId) || eligible[0]?.id || S.counters[0]?.id;
    picks[t.id] = sel;
  }
  if (!S.counters.length) return '<span class="muted small">Belum ada loket</span>';
  return `<select data-pick="${t.id}" aria-label="Pilih loket">${S.counters
    .map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`)
    .join('')}</select>`;
}

function renderSettings() {
  if (document.activeElement !== $('#orgInput')) $('#orgInput').value = S.settings.orgName;
  if (document.activeElement !== $('#prefixInput')) $('#prefixInput').value = S.settings.ticketPrefix || '';
  if (document.activeElement !== $('#limitInput')) $('#limitInput').value = S.settings.ticketLimit || 'event';

  const sSig = JSON.stringify(S.services);
  const cSig = JSON.stringify([S.services.map((s) => s.id + s.code + s.name), S.counters.map((c) => [c.id, c.name, c.serviceIds])]);

  if (sSig !== svcSig) {
    svcSig = sSig;
    $('#serviceRows').innerHTML =
      S.services
        .map(
          (s) => `
        <div class="cfg-row">
          <span class="code-badge">${esc(s.code)}</span>
          <div class="cfg-main"><b>${esc(s.name)}</b><small>${esc(s.desc || '')}</small></div>
          <button class="btn sm danger-ghost" data-act="del-service" data-id="${s.id}">Hapus</button>
        </div>`
        )
        .join('') || '<p class="empty">Belum ada layanan.</p>';
    const checked = new Set($$('#newCounterServices input:checked').map((i) => i.value));
    $('#newCounterServices').innerHTML = S.services
      .map((s) => `<label class="check"><input type="checkbox" value="${s.id}" ${checked.has(String(s.id)) ? 'checked' : ''}> ${esc(s.code)} · ${esc(s.name)}</label>`)
      .join('');
  }

  if (cSig !== cfgSig && !(document.activeElement && document.activeElement.matches('[data-cfg-name]'))) {
    cfgSig = cSig;
    $('#counterRows').innerHTML =
      S.counters
        .map(
          (c) => `
        <div class="cfg-row counter-cfg" data-cid="${c.id}">
          <input class="cfg-name" data-cfg-name="${c.id}" value="${esc(c.name)}" maxlength="30" aria-label="Nama loket">
          <div class="checks">${S.services
            .map(
              (s) =>
                `<label class="check"><input type="checkbox" data-cfg-svc="${c.id}" value="${s.id}" ${c.serviceIds.includes(s.id) ? 'checked' : ''}> ${esc(s.code)} · ${esc(s.name)}</label>`
            )
            .join('')}</div>
          <button class="btn sm danger-ghost" data-act="del-counter" data-id="${c.id}">Hapus</button>
        </div>`
        )
        .join('') || '<p class="empty">Belum ada loket.</p>';
  }
}

/* ---------- Aksi ---------- */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const { act, id } = b.dataset;
  const counterUrls = { next: 'next', recall: 'recall', finish: 'finish', skip: 'skip' };
  b.disabled = true;
  try {
    if (counterUrls[act]) {
      await admin('POST', `/counters/${id}/${counterUrls[act]}`);
    } else if (act === 'call') {
      if (!picks[id]) throw new Error('Pilih loket terlebih dahulu');
      await admin('POST', `/tickets/${id}/call`, { counterId: Number(picks[id]) });
    } else if (act === 'mark-skipped') {
      if (!confirm(`Ubah nomor ${b.dataset.num} dari Selesai menjadi Tidak hadir? Nomor ini akan masuk daftar Tidak hadir dan bisa dipanggil lagi.`)) return;
      await admin('POST', `/tickets/${id}/mark-skipped`);
      toast(`Nomor ${b.dataset.num} dipindah ke daftar Tidak hadir`);
      if (window.Participants && !$('#page-participants').hidden) Participants.load();
    } else if (act === 'del-service') {
      if (!confirm('Hapus layanan ini? Layanan tidak bisa dipilih lagi oleh pengunjung, tetapi riwayat tiketnya tetap tersimpan.')) return;
      await admin('DELETE', `/services/${id}`);
      toast('Layanan dihapus');
    } else if (act === 'del-counter') {
      if (!confirm('Hapus loket ini?')) return;
      await admin('DELETE', `/counters/${id}`);
      toast('Loket dihapus');
    }
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    b.disabled = false;
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  try {
    if (el.dataset.pick) {
      picks[el.dataset.pick] = Number(el.value);
    } else if (el.dataset.cfgName) {
      await admin('PUT', `/counters/${el.dataset.cfgName}`, { name: el.value });
      toast('Nama loket disimpan');
    } else if (el.dataset.cfgSvc) {
      const cid = el.dataset.cfgSvc;
      const ids = $$(`[data-cfg-svc="${cid}"]:checked`).map((i) => i.value);
      await admin('PUT', `/counters/${cid}`, { serviceIds: ids.map(Number) });
      toast('Layanan loket disimpan');
    }
  } catch (err) {
    toast(err.message, 'error');
    cfgSig = '';
    render();
  }
});

document.addEventListener('focusout', (e) => {
  if (e.target.matches && e.target.matches('[data-pick]') && pendingListRender) setTimeout(render, 0);
});

$('#counterForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await admin('POST', '/counters', {
      name: f.name.value,
      serviceIds: $$('#newCounterServices input:checked').map((i) => Number(i.value)),
    });
    f.reset();
    toast('Loket ditambahkan');
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#serviceForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await admin('POST', '/services', { code: f.code.value, name: f.name.value, desc: f.desc.value });
    f.reset();
    toast('Layanan ditambahkan');
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#orgForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await admin('PUT', '/settings', {
      orgName: $('#orgInput').value,
      ticketPrefix: $('#prefixInput').value,
      ticketLimit: $('#limitInput').value,
    });
    $('#orgInput').blur();
    toast('Pengaturan disimpan');
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('#resetBtn').addEventListener('click', async () => {
  if (!confirm('Reset semua antrian hari ini? Nomor akan dimulai lagi dari 001.')) return;
  try {
    await admin('POST', '/reset');
    toast('Antrian direset');
  } catch (err) {
    toast(err.message, 'error');
  }
});
