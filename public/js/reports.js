/* Halaman laporan */
const form = $('#filters');
let R = null;
let loadSeq = 0;

/* ---------- Format ---------- */
const nf = new Intl.NumberFormat('id-ID');
const num = (n) => nf.format(n || 0);
const pct = (p) => (p == null ? '–' : `${String(p).replace('.', ',')}%`);
function dur(min) {
  if (min == null) return '–';
  if (min < 1) return '< 1 mnt';
  if (min < 60) return `${String(Math.round(min * 10) / 10).replace('.', ',')} mnt`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} j ${m} mnt` : `${h} j`;
}
const parseDate = (s) => new Date(s + 'T00:00:00');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const longDate = (s) => parseDate(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = (s) => parseDate(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
const dayName = (s) => parseDate(s).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });

/* ---------- Filter ---------- */
function presetRange(p) {
  const t = parseDate(window.ANTRIAN_TODAY);
  const d = (x) => new Date(t.getFullYear(), t.getMonth(), t.getDate() - x);
  switch (p) {
    case 'today': return [t, t];
    case '7': return [d(6), t];
    case '30': return [d(29), t];
    case 'month': return [new Date(t.getFullYear(), t.getMonth(), 1), t];
    case 'lastmonth': return [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 0)];
  }
}

function query() {
  const q = new URLSearchParams({ from: form.from.value, to: form.to.value });
  if (form.service.value) q.set('service', form.service.value);
  return q.toString();
}

function markPreset() {
  $$('[data-preset]').forEach((b) => {
    const [a, z] = presetRange(b.dataset.preset).map(iso);
    b.classList.toggle('active', a === form.from.value && z === form.to.value);
  });
}

async function load() {
  if (!form.from.value || !form.to.value) return;
  if (form.to.value < form.from.value) [form.from.value, form.to.value] = [form.to.value, form.from.value];
  markPreset();
  const q = query();
  history.replaceState(null, '', '?' + q);
  $('#exportBtn').href = '/reports/export?' + q;
  const seq = ++loadSeq;
  $('#report').classList.add('loading');
  try {
    const data = await api('GET', '/api/admin/reports?' + q);
    if (seq !== loadSeq) return; // ada permintaan yang lebih baru
    R = data;
    render();
  } catch (e) {
    if (e.status === 401 || e.status === 419) location.href = '/login';
    $('#report').innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  } finally {
    if (seq === loadSeq) $('#report').classList.remove('loading');
  }
}

$$('[data-preset]').forEach((b) =>
  b.addEventListener('click', () => {
    const [a, z] = presetRange(b.dataset.preset);
    form.from.value = iso(a);
    form.to.value = iso(z);
    load();
  })
);
form.addEventListener('change', load);
form.addEventListener('submit', (e) => e.preventDefault());
$('#printBtn').addEventListener('click', () => window.print());

/* ---------- Render ---------- */
function render() {
  const { summary: s, range } = R;
  const svcName = form.service.selectedOptions[0]?.textContent.trim();
  $('#rangeText').textContent =
    (range.from === range.to ? dayName(range.from) : `${longDate(range.from)} – ${longDate(range.to)}`) +
    ` · ${form.service.value ? svcName : 'Semua layanan'}`;

  if (!s.total) {
    $('#report').innerHTML = `<div class="panel empty-state"><h3>Belum ada tiket pada periode ini</h3><p class="muted">Coba pilih rentang tanggal lain.</p></div>`;
    return;
  }

  const multiDay = R.days.length > 1;
  $('#report').innerHTML = `
    <section class="kpis">
      ${kpi('Total tiket', num(s.total), s.open ? `${num(s.open)} belum selesai` : 'semua sudah diproses')}
      ${kpi('Dilayani', num(s.done), `${pct(s.donePct)} dari total`)}
      ${kpi('Tidak hadir', num(s.skipped), `${pct(s.noShowPct)} dari total`)}
      ${kpi('Rata-rata tunggu', dur(s.avgWaitMin), `terlama ${dur(s.maxWaitMin)}`)}
      ${kpi('Rata-rata layanan', dur(s.avgServiceMin), 'dari dipanggil sampai selesai')}
    </section>

    <section class="chart-grid ${multiDay ? '' : 'single'}">
      ${multiDay ? `<div class="panel chart-card"><div class="panel-head"><h3>Tiket per hari</h3></div><div class="chart" id="chartDays"></div></div>` : ''}
      <div class="panel chart-card"><div class="panel-head"><h3>Jam sibuk</h3><span class="muted small">tiket diambil per jam</span></div><div class="chart" id="chartHours"></div></div>
    </section>

    <section class="table-grid">
      ${table('Per layanan', ['Layanan', 'Tiket', 'Dilayani', 'Tidak hadir', 'Rata-rata tunggu', 'Rata-rata layanan'],
        R.services.filter((x) => x.total > 0).map((x) => [esc(x.name), num(x.total), num(x.done), `${num(x.skipped)} <small>${pct(x.noShowPct)}</small>`, dur(x.avgWaitMin), dur(x.avgServiceMin)]), '', 'wide')}
      ${table('Per loket', ['Loket', 'Dilayani', 'Tidak hadir', 'Rata-rata layanan'],
        R.counters.map((x) => [esc(x.name), num(x.done), num(x.skipped), dur(x.avgServiceMin)]))}
      ${table('Per petugas', ['Petugas', 'Tiket dipanggil', 'Total panggilan'],
        R.staff.map((x) => [esc(x.name), num(x.tickets), num(x.calls)]), 'Belum ada panggilan oleh petugas.')}
      ${multiDay ? table('Rekap harian', ['Tanggal', 'Tiket', 'Dilayani', 'Tidak hadir', 'Rata-rata tunggu'],
        R.days.slice().reverse().map((d) => [esc(dayName(d.date)), num(d.total), num(d.done), num(d.skipped), dur(d.avgWaitMin)]), '', 'wide') : ''}
    </section>
    <p class="muted small report-note">Waktu tunggu dihitung dari tiket diambil sampai pertama kali dipanggil. Lama layanan dihitung dari panggilan terakhir sampai petugas menekan "Selesai".</p>
  `;
  drawCharts();
}

const kpi = (label, value, sub) =>
  `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div>`;

function table(title, heads, rows, emptyText = 'Tidak ada data.', cls = '') {
  return `<div class="panel ${cls}">
    <h3>${title}</h3>
    ${rows.length ? `<div class="table-wrap"><table class="rtable">
      <thead><tr>${heads.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>` : `<p class="empty">${emptyText}</p>`}
  </div>`;
}

function drawCharts() {
  if (!R) return;
  const daysEl = $('#chartDays');
  if (daysEl) {
    barChart(daysEl, R.days.map((d) => ({
      label: shortDate(d.date),
      value: d.total,
      tip: `<b>${esc(dayName(d.date))}</b><span>${num(d.total)} tiket</span><span>${num(d.done)} dilayani · ${num(d.skipped)} tidak hadir</span><span>Rata-rata tunggu ${dur(d.avgWaitMin)}</span>`,
    })));
  }
  // Tampilkan jam yang ada datanya (minimal 08.00–16.00)
  const used = R.hours.map((n, h) => (n ? h : null)).filter((h) => h !== null);
  const start = Math.min(8, ...used);
  const end = Math.max(16, ...used);
  const hours = [];
  for (let h = start; h <= end; h++) hours.push(h);
  barChart($('#chartHours'), hours.map((h) => ({
    label: String(h).padStart(2, '0'),
    value: R.hours[h],
    tip: `<b>${String(h).padStart(2, '0')}.00–${String(h).padStart(2, '0')}.59</b><span>${num(R.hours[h])} tiket diambil</span>`,
  })));
}

/* ---------- Grafik batang (SVG, tanpa library) ---------- */
function niceMax(v) {
  if (v <= 4) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function barPath(x, y, w, h, r) {
  r = Math.min(r, h, w / 2);
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function barChart(el, items) {
  const W = Math.max(280, el.clientWidth);
  const H = 230;
  const pad = { l: 40, r: 8, t: 12, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = niceMax(Math.max(...items.map((i) => i.value)));
  const step = iw / items.length;
  const bw = Math.max(2, Math.min(40, step - 2));
  const y = (v) => pad.t + ih - (v / max) * ih;
  const every = Math.max(1, Math.ceil(items.length / Math.floor(iw / 44)));

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Grafik batang">`;
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    const yy = y(v);
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}" class="grid${i ? '' : ' base'}"/>`;
    svg += `<text x="${pad.l - 8}" y="${yy + 4}" class="tick" text-anchor="end">${num(Math.round(v * 10) / 10)}</text>`;
  }
  items.forEach((it, i) => {
    const cx = pad.l + step * i + step / 2;
    const top = y(it.value);
    svg += `<path d="${barPath(cx - bw / 2, top, bw, pad.t + ih - top, 4)}" class="bar"/>`;
    if (i % every === 0) svg += `<text x="${cx}" y="${H - 8}" class="tick" text-anchor="middle">${esc(it.label)}</text>`;
    svg += `<rect x="${pad.l + step * i}" y="${pad.t}" width="${step}" height="${ih}" class="hit" data-i="${i}"/>`;
  });
  svg += '</svg><div class="chart-tip" hidden></div>';
  el.innerHTML = svg;

  const tip = $('.chart-tip', el);
  el.onmousemove = (e) => {
    const hit = e.target.closest('.hit');
    $$('.hit.on', el).forEach((h) => h !== hit && h.classList.remove('on'));
    if (!hit) return (tip.hidden = true);
    hit.classList.add('on');
    tip.innerHTML = items[hit.dataset.i].tip;
    tip.hidden = false;
    const box = el.getBoundingClientRect();
    const x = e.clientX - box.left;
    tip.style.left = Math.min(Math.max(8, x - tip.offsetWidth / 2), box.width - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.max(0, e.clientY - box.top - tip.offsetHeight - 14) + 'px';
  };
  el.onmouseleave = () => {
    tip.hidden = true;
    $$('.hit.on', el).forEach((h) => h.classList.remove('on'));
  };
}

let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(drawCharts, 150);
});
window.addEventListener('beforeprint', drawCharts);

/* ---------- Mulai ---------- */
const params = new URLSearchParams(location.search);
const [d0, d1] = presetRange('7').map(iso);
form.from.value = params.get('from') || d0;
form.to.value = params.get('to') || d1;
if (params.get('service')) form.service.value = params.get('service');
load();
