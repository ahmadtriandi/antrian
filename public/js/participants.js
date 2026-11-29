/* Tab Peserta di dashboard: import Excel/CSV, cari, tambah, hapus */
const Participants = {
  q: '',
  page: 1,
  rows: null, // hasil baca file import: [[nip, nama], ...]
  loading: false,

  async load(page = this.page) {
    this.page = page;
    const qs = new URLSearchParams({ q: this.q, page });
    try {
      const r = await api('GET', '/api/admin/participants?' + qs);
      this.render(r);
    } catch (e) {
      if (e.status === 401 || e.status === 419) location.href = '/login';
      $('#pList').innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    }
  },

  render(r) {
    const s = r.stats;
    $('#pStats').innerHTML = `
      <div class="stat"><div><div class="stat-num">${s.participants}</div><div class="stat-label">peserta terdaftar</div></div></div>
      <div class="stat plain"><div><div class="stat-num">${s.withTicket}</div><div class="stat-label">sudah ambil tiket</div></div></div>
      <div class="stat plain"><div><div class="stat-num">${Math.max(0, s.participants - s.withTicket)}</div><div class="stat-label">belum ambil tiket</div></div></div>`;

    const label = { waiting: 'Menunggu', called: 'Dipanggil', done: 'Selesai', skipped: 'Tidak hadir' };
    $('#pList').innerHTML = r.data.length
      ? `<div class="table-wrap"><table class="rtable">
          <thead><tr><th>NIP</th><th>Nama</th><th>Tiket</th><th></th></tr></thead>
          <tbody>${r.data.map((p) => `<tr>
            <td class="mono">${esc(p.nip)}</td>
            <td>${esc(p.name)}</td>
            <td>${p.ticket
              ? `<b class="t-num">${esc(p.ticket.number)}</b> <span class="tag st-${p.ticket.status}">${label[p.ticket.status] || p.ticket.status}</span>${p.ticket.counterName ? ` <small>${esc(p.ticket.counterName)}</small>` : ''}${p.ticket.status === 'done' && p.ticket.today ? ` <button class="btn xs amber" data-act="mark-skipped" data-id="${p.ticket.id}" data-num="${esc(p.ticket.number)}">Ubah ke tidak hadir</button>` : ''}`
              : '<span class="muted small">Belum ambil</span>'}</td>
            <td class="num"><button class="btn sm danger-ghost" data-pdel="${p.id}" data-name="${esc(p.name)}">Hapus</button></td>
          </tr>`).join('')}</tbody></table></div>`
      : `<p class="empty">${this.q ? 'Tidak ada peserta yang cocok.' : 'Belum ada peserta. Import dari file Excel/CSV atau tambah satu per satu.'}</p>`;

    $('#pPager').innerHTML = r.lastPage > 1
      ? `<button class="btn sm" data-ppage="${r.page - 1}" ${r.page <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button>
         <span class="muted small">Halaman ${r.page} dari ${r.lastPage} · ${r.total} peserta</span>
         <button class="btn sm" data-ppage="${r.page + 1}" ${r.page >= r.lastPage ? 'disabled' : ''}>Berikutnya ›</button>`
      : r.total ? `<span class="muted small">${r.total} peserta</span>` : '';
  },

  /* ---------- Baca file ---------- */
  async readFile(file) {
    const name = file.name.toLowerCase();
    let aoa;
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      aoa = parseCsv(await file.text());
    } else {
      if (!window.XLSX) throw new Error('Pembaca Excel belum termuat, coba lagi sebentar.');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    }
    return pickColumns(aoa);
  },
};

window.Participants = Participants; // dipakai dashboard.js saat tab Peserta dibuka

/** CSV sederhana: deteksi pemisah (; , tab), dukung tanda kutip. Semua nilai tetap teks. */
function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Cari kolom NIP & Nama dari baris judul; bila tidak ada judul, pakai kolom A & B. */
function pickColumns(aoa) {
  let start = 0, iNip = 0, iName = 1;
  for (let r = 0; r < Math.min(5, aoa.length); r++) {
    const cells = aoa[r].map((c) => String(c).trim().toLowerCase());
    const n = cells.findIndex((c) => /^(nip|nik|pn|no\.?\s*pegawai|nomor\s*pegawai|personal\s*number)$/.test(c));
    const m = cells.findIndex((c) => /^nama/.test(c));
    if (n >= 0 && m >= 0) { start = r + 1; iNip = n; iName = m; break; }
  }
  return aoa.slice(start)
    .map((r) => [String(r[iNip] ?? '').trim(), String(r[iName] ?? '').trim()])
    .filter(([a, b]) => a || b);
}

/* ---------- Kejadian ---------- */
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  Participants.rows = null;
  $('#importBtn').disabled = true;
  $('#importResult').hidden = true;
  if (!file) return ($('#importPreview').hidden = true);
  try {
    const rows = await Participants.readFile(file);
    Participants.rows = rows;
    const broken = rows.filter(([n]) => /e\+/i.test(n)).length;
    $('#importPreview').hidden = false;
    $('#importPreview').innerHTML = `
      <p><b>${rows.length} baris terbaca</b> dari <i>${esc(file.name)}</i></p>
      <table class="rtable mini"><thead><tr><th>NIP</th><th>Nama</th></tr></thead><tbody>
        ${rows.slice(0, 5).map(([n, m]) => `<tr><td class="mono">${esc(n)}</td><td>${esc(m)}</td></tr>`).join('')}
      </tbody></table>
      ${rows.length > 5 ? `<small class="muted">…dan ${rows.length - 5} baris lainnya</small>` : ''}
      ${broken ? `<p class="warn-text">⚠ ${broken} NIP berformat angka Excel (mis. 1,23E+17) dan akan dilewati. Ubah format kolom NIP menjadi <b>Text</b> di Excel, ketik ulang NIP-nya, lalu import lagi.</p>` : ''}`;
    $('#importBtn').disabled = !rows.length;
  } catch (err) {
    $('#importPreview').hidden = false;
    $('#importPreview').innerHTML = `<p class="warn-text">${esc(err.message || 'File tidak bisa dibaca')}</p>`;
  }
});

$('#importBtn').addEventListener('click', async () => {
  const rows = Participants.rows;
  if (!rows || !rows.length) return;
  const btn = $('#importBtn');
  btn.disabled = true;
  const total = { imported: 0, inserted: 0, updated: 0, skipped: 0, messages: [] };
  try {
    for (let i = 0; i < rows.length; i += 2000) {
      btn.textContent = `Mengimport… ${Math.min(i + 2000, rows.length)}/${rows.length}`;
      const r = await api('POST', '/api/admin/participants/import', { rows: rows.slice(i, i + 2000) });
      ['imported', 'inserted', 'updated', 'skipped'].forEach((k) => (total[k] += r[k]));
      total.messages.push(...r.messages.map((m) => m.replace(/Baris (\d+)/, (_, n) => `Baris ${+n + i}`)));
    }
    $('#importResult').hidden = false;
    $('#importResult').innerHTML = `
      <p><b>Import selesai.</b> ${total.inserted} peserta baru, ${total.updated} diperbarui${total.skipped ? `, <span class="warn-text">${total.skipped} dilewati</span>` : ''}.</p>
      ${total.messages.length ? `<ul>${total.messages.slice(0, 15).map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}`;
    $('#importFile').value = '';
    $('#importPreview').hidden = true;
    Participants.rows = null;
    Participants.load(1);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.textContent = 'Import';
    btn.disabled = !Participants.rows;
  }
});

$('#templateBtn').addEventListener('click', (e) => {
  e.preventDefault();
  const rows = [['NIP', 'Nama'], ['00012345', 'Budi Santoso'], ['00012346', 'Siti Aminah'], ['00012347', 'Andi Wijaya']];
  if (window.XLSX) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 22 }, { wch: 36 }];
    // kolom NIP sebagai teks agar angka 0 di depan dan NIP panjang tidak rusak
    for (let r = 1; r < rows.length; r++) {
      const ref = XLSX.utils.encode_cell({ r, c: 0 });
      ws[ref].t = 's';
      ws[ref].z = '@';
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Peserta');
    XLSX.writeFile(wb, 'contoh-peserta.xlsx');
  } else {
    const csv = '﻿' + rows.map((r) => r.join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'contoh-peserta.csv';
    a.click();
  }
});

$('#pForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    const r = await api('POST', '/api/admin/participants', { nip: f.nip.value, name: f.name.value });
    toast(`Peserta ${r.name} disimpan`);
    f.reset();
    Participants.load();
  } catch (err) {
    toast(err.message, 'error');
  }
});

let searchT;
$('#pSearch').addEventListener('input', (e) => {
  clearTimeout(searchT);
  searchT = setTimeout(() => {
    Participants.q = e.target.value.trim();
    Participants.load(1);
  }, 300);
});

document.addEventListener('click', async (e) => {
  const pg = e.target.closest('[data-ppage]');
  if (pg && !pg.disabled) return Participants.load(Number(pg.dataset.ppage));

  const del = e.target.closest('[data-pdel]');
  if (del) {
    if (!confirm(`Hapus peserta ${del.dataset.name}? Tiket yang sudah diambil tetap ada di antrean.`)) return;
    try {
      await api('DELETE', '/api/admin/participants/' + del.dataset.pdel);
      toast('Peserta dihapus');
      Participants.load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }
});

$('#pDeleteAll').addEventListener('click', async () => {
  const c = prompt('Semua data peserta akan dihapus (tiket yang sudah diambil tetap ada).\nKetik HAPUS untuk melanjutkan:');
  if (c === null) return;
  try {
    await api('POST', '/api/admin/participants/delete-all', { confirm: c.trim().toUpperCase() });
    toast('Semua peserta dihapus');
    Participants.load(1);
  } catch (err) {
    toast(err.message, 'error');
  }
});
