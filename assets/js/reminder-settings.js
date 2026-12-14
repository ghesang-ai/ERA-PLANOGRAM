// assets/js/reminder-settings.js — Auto Reminder Settings

var _slRows = [];
var _csRows = [];
var _slExisting = 0;        // jumlah Store Leader tersimpan di database
var _backendFoto = false;   // true bila Apps Script sudah mendukung template Foto LDU & Wallbay
var _backendNew = false;    // true bila Apps Script sudah versi baru (mendukung mode 'tambahkan' & template Rak)

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function el(id) { return document.getElementById(id); }
function setMsg(id, text, ok) {
  el(id).innerHTML = text ? '<div class="' + (ok ? 'msg-ok' : 'msg-bad') + '">' + esc(text) + '</div>' : '';
}

async function post(payload) {
  var res = await fetch(CONFIG.API_URL, {
    method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload)
  });
  return res.json();
}

// ── Load ──
async function loadSettings() {
  try {
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action', 'getReminderSettings');
    var json = await (await fetch(url.toString())).json();
    if (json.status !== 'success') throw new Error(json.message || 'Gagal memuat settings');

    el('token-status').textContent = json.hasToken ? 'Aktif ••' + (json.tokenTail || '') : 'Belum diset';
    el('token-status').style.background = json.hasToken ? '#dcfce7' : '#fee2e2';
    el('token-status').style.color = json.hasToken ? '#15803d' : '#b91c1c';
    el('fonnte-token').placeholder = json.hasToken ? 'Token tersimpan — isi untuk mengganti' : 'Tempel token device Fonnte di sini';

    var t = json.templates || {};
    el('tpl-l1').value = t.l1 || '';
    el('tpl-l2').value = t.l2 || '';
    el('tpl-l3').value = t.l3 || '';
    el('campaign-name').value = json.campaignName || '';

    var m = json.master || {};
    el('master-id').value = m.ssId || '';
    el('master-sheet').value = m.sheetName || '';
    el('master-header').value = m.headerRow || '';

    _slExisting = json.storeLeaderCount || 0;
    _backendNew = !!json.rak;
    var rk = json.rak || {}, rt = rk.templates || {};
    el('rak-tpl-l1').value = rt.l1 || '';
    el('rak-tpl-l2').value = rt.l2 || '';
    el('rak-tpl-l3').value = rt.l3 || '';
    el('rak-campaign-name').value = rk.campaignName || '';
    _backendFoto = !!json.foto;
    var ft = json.foto || {}, ftt = ft.templates || {};
    el('foto-tpl-l1').value = ftt.l1 || '';
    el('foto-tpl-l2').value = ftt.l2 || '';
    el('foto-tpl-l3').value = ftt.l3 || '';
    el('foto-campaign-name').value = ft.campaignName || '';
    if (!_backendFoto) setMsg('foto-tpl-msg', 'Apps Script belum diperbarui — template Foto belum bisa disimpan. Deploy Code.gs terbaru dulu.', false);
    if (!_backendNew) setMsg('rak-tpl-msg', 'Apps Script belum diperbarui — template Rak belum bisa disimpan. Deploy Code.gs terbaru dulu.', false);
    el('sl-count').textContent = (json.storeLeaderCount || 0) + ' toko';
    el('cs-count').textContent = (json.closedCount || 0) + ' toko';

    if (json.storeLeaderPreview && json.storeLeaderPreview.length) {
      renderPreview('sl-prev', json.storeLeaderPreview.map(function (o) {
        return [o.plant_code, o.store_name, o.store_leader, o.phone, o.city];
      }), ['Plant Code', 'Nama Toko', 'Store Leader', 'No HP', 'City'], 'Tersimpan di database:');
    }
    if (json.closedList && json.closedList.length) {
      renderPreview('cs-prev', json.closedList.map(function (o) { return [o.plant_code, o.store_name]; }),
        ['Plant Code', 'Nama Toko'], 'Tersimpan di database:');
    }
  } catch (err) {
    setMsg('token-msg', err.message, false);
  }
}

// ── Fonnte token ──
async function saveToken() {
  var token = el('fonnte-token').value.trim();
  if (!token) { setMsg('token-msg', 'Isi token dulu.', false); return; }
  el('btn-token').disabled = true;
  try {
    var json = await post({ action: 'saveFonnteToken', token: token });
    if (json.status !== 'success') throw new Error(json.message || 'Gagal menyimpan');
    el('fonnte-token').value = '';
    setMsg('token-msg', 'Token tersimpan.', true);
    loadSettings();
  } catch (err) { setMsg('token-msg', err.message, false); }
  el('btn-token').disabled = false;
}

// ── Templates ──
async function saveTemplates() {
  el('btn-tpl').disabled = true;
  try {
    var json = await post({
      action: 'saveReminderSettings',
      campaignName: el('campaign-name').value,
      templates: { l1: el('tpl-l1').value, l2: el('tpl-l2').value, l3: el('tpl-l3').value }
    });
    if (json.status !== 'success') throw new Error(json.message || 'Gagal menyimpan');
    setMsg('tpl-msg', 'Template tersimpan.', true);
  } catch (err) { setMsg('tpl-msg', err.message, false); }
  el('btn-tpl').disabled = false;
}

async function saveRakTemplates() {
  if (!_backendNew) { setMsg('rak-tpl-msg', 'Apps Script belum diperbarui — deploy Code.gs terbaru dulu.', false); return; }
  el('btn-rak-tpl').disabled = true;
  try {
    var json = await post({
      action: 'saveReminderSettings',
      rak: { campaignName: el('rak-campaign-name').value, templates: { l1: el('rak-tpl-l1').value, l2: el('rak-tpl-l2').value, l3: el('rak-tpl-l3').value } }
    });
    if (json.status !== 'success') throw new Error(json.message || 'Gagal menyimpan');
    setMsg('rak-tpl-msg', 'Template Rak tersimpan.', true);
  } catch (err) { setMsg('rak-tpl-msg', err.message, false); }
  el('btn-rak-tpl').disabled = false;
}

async function saveFotoTemplates() {
  if (!_backendFoto) { setMsg('foto-tpl-msg', 'Apps Script belum diperbarui — deploy Code.gs terbaru dulu.', false); return; }
  el('btn-foto-tpl').disabled = true;
  try {
    var json = await post({
      action: 'saveReminderSettings',
      foto: { campaignName: el('foto-campaign-name').value, templates: { l1: el('foto-tpl-l1').value, l2: el('foto-tpl-l2').value, l3: el('foto-tpl-l3').value } }
    });
    if (json.status !== 'success') throw new Error(json.message || 'Gagal menyimpan');
    setMsg('foto-tpl-msg', 'Template Foto tersimpan.', true);
  } catch (err) { setMsg('foto-tpl-msg', err.message, false); }
  el('btn-foto-tpl').disabled = false;
}

// ── Master Toko ──
async function saveMaster() {
  el('btn-master').disabled = true;
  try {
    var json = await post({
      action: 'saveReminderSettings',
      master: { ssId: el('master-id').value, sheetName: el('master-sheet').value, headerRow: el('master-header').value }
    });
    if (json.status !== 'success') throw new Error(json.message || 'Gagal menyimpan');
    setMsg('master-msg', 'Master Toko tersimpan.', true);
  } catch (err) { setMsg('master-msg', err.message, false); }
  el('btn-master').disabled = false;
}

async function testMaster() {
  el('btn-master-test').disabled = true;
  setMsg('master-msg', 'Menguji koneksi...', true);
  try {
    // simpan dulu supaya server pakai config terbaru, lalu baca
    await post({
      action: 'saveReminderSettings',
      master: { ssId: el('master-id').value, sheetName: el('master-sheet').value, headerRow: el('master-header').value }
    });
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action', 'getReminderData');
    var json = await (await fetch(url.toString())).json();
    if (json.status !== 'success') throw new Error(json.message || 'Gagal fetch');
    setMsg('master-msg', 'OK — ' + json.count + ' toko belum submit terbaca dari sumber ini.', true);
  } catch (err) { setMsg('master-msg', err.message, false); }
  el('btn-master-test').disabled = false;
}

// ── Excel parsing ──
var COLS = {
  plantCode:   ['plant code', 'plantcode', 'kode toko', 'kode_toko', 'kode plant', 'kode', 'sap code', 'sapcode', 'kode sap'],
  storeName:   ['nama toko', 'store name', 'nama store', 'nama_toko', 'storename', 'nama outlet'],
  storeLeader: ['store leader', 'storeleader', 'nama sl', 'nama store leader', 'pic toko', 'store leader/sl', 'sl / jsl', 'sl/jsl', 'jsl', 'sl (nama'],
  phone:       ['no hp', 'nohp', 'no. hp', 'nomor hp', 'no telp', 'no telepon', 'no whatsapp', 'whatsapp', 'handphone', 'phone', 'contact', 'kontak'],
  city:        ['city', 'kota'],
  region:      ['region', 'regional']
};
// Header yang tak boleh dianggap "nama toko" walau mengandung kata "store"
var BAD_NAME_HINT = /(date|tanggal|closed|tutup|status|leader|sl$|pic$|hp|phone|kode|code)/;

function normHeader(h) {
  return String(h == null ? '' : h).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
}
// Plant code Erajaya: 1-2 huruf + 2-5 digit (E027, M013, Q248, S137). Menyaring baris
// header yang keder ("PLANT CODE", "PLANT") dan serial tanggal Excel ("46249").
function looksLikePlantCode(s) {
  return /^[a-z]{1,2}\d{2,5}$/i.test(String(s || '').trim());
}
function findCol(headers, cands, forbid) {
  for (var i = 0; i < headers.length; i++) {
    if (cands.indexOf(headers[i]) >= 0) return i;
  }
  for (var k = 0; k < headers.length; k++) {
    if (!headers[k]) continue;
    if (forbid && forbid.test(headers[k])) continue;
    for (var j = 0; j < cands.length; j++) if (headers[k].indexOf(cands[j]) >= 0) return k;
  }
  return -1;
}
function findHeaderRow(aoa) {
  for (var i = 0; i < Math.min(aoa.length, 15); i++) {
    var joined = (aoa[i] || []).map(function (c) { return normHeader(c); }).join('|');
    if (/plant code|kode toko|plantcode|sap code|sapcode/.test(joined)) return i;
  }
  return 0;
}

// Sel HP kadang berisi dua nomor ("0812… / 0821…"). Ambil yang pertama supaya tidak jadi nomor 22 digit.
function firstPhone(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  s = s.split(/\s*(?:[\/,;&\n]|\bdan\b)\s*/i)[0].trim();
  var digits = s.replace(/\D/g, '');
  if (digits.length > 15) {                       // dua nomor dipisah spasi saja: potong di awalan nomor kedua
    var m = /(?:08|628)/g, hit, cut = -1;
    while ((hit = m.exec(digits))) { if (hit.index >= 9) { cut = hit.index; break; } }
    if (cut > 0) return digits.slice(0, cut);
  }
  return s;
}

// AOA (baris-baris Excel) → { rows, skipped } untuk database Store Leader
function extractLeaderRows(aoa) {
  var hr = findHeaderRow(aoa);
  var headers = (aoa[hr] || []).map(normHeader);
  var iPc = findCol(headers, COLS.plantCode);
  var iNm = findCol(headers, COLS.storeName, BAD_NAME_HINT);
  if (iPc < 0) throw new Error('Kolom "Plant Code" / "SAP Code" tidak ditemukan di file.');
  var iSl = findCol(headers, COLS.storeLeader);
  var iPh = findCol(headers, COLS.phone);
  var iCt = findCol(headers, COLS.city);
  var iRg = findCol(headers, COLS.region);
  var rows = [], skipped = 0;
  for (var r = hr + 1; r < aoa.length; r++) {
    var row = aoa[r] || [];
    var pc = String(row[iPc] || '').toUpperCase().trim();
    if (!pc) continue;
    if (!looksLikePlantCode(pc)) { skipped++; continue; }
    var region = iRg >= 0 ? String(row[iRg] || '').trim() : '';
    if (/^\d+$/.test(region)) region = 'Region ' + region;          // "5" → "Region 5"
    rows.push({
      plantCode: pc,
      storeName: iNm >= 0 ? String(row[iNm] || '').trim() : '',
      storeLeader: iSl >= 0 ? String(row[iSl] || '').trim() : '',
      phone: iPh >= 0 ? firstPhone(row[iPh]) : '',
      city: iCt >= 0 ? String(row[iCt] || '').trim() : '',
      region: region
    });
  }
  return { rows: rows, skipped: skipped };
}

function parseFile(input, kind) {
  var file = input.files && input.files[0];
  if (!file) return;
  var msgId = kind === 'sl' ? 'sl-msg' : 'cs-msg';
  var reader = new FileReader();
  reader.onload = function (e) {
    try {
      var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      var ws = wb.Sheets[wb.SheetNames[0]];
      var aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      var hr = findHeaderRow(aoa);
      var headers = (aoa[hr] || []).map(normHeader);
      var iPc = findCol(headers, COLS.plantCode);
      var iNm = findCol(headers, COLS.storeName, BAD_NAME_HINT);
      if (kind !== 'sl' && iPc < 0) throw new Error('Kolom "Plant Code" tidak ditemukan di file.');

      var skipped = 0;
      var rows = [];
      if (kind === 'sl') {
        // Store Leader: baca SEMUA sheet (mis. erafone / samsung / ibox / xiaomi), gabungkan, buang kode ganda
        var seenPc = {}, perSheet = [], dup = 0;
        wb.SheetNames.forEach(function (name) {
          var a = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
          var ex;
          try { ex = extractLeaderRows(a); } catch (err) { return; }      // sheet tanpa kolom Plant Code: lewati
          var n = 0;
          ex.rows.forEach(function (o) { if (seenPc[o.plantCode]) { dup++; return; } seenPc[o.plantCode] = true; rows.push(o); n++; });
          skipped += ex.skipped;
          perSheet.push(name + ' ' + n);
        });
        if (!rows.length) throw new Error('Kolom "Plant Code" / "SAP Code" tidak ditemukan di file.');
        var noHp = rows.filter(function (o) { return !o.phone; }).length, noSl = rows.filter(function (o) { return !o.storeLeader; }).length;
        _slRows = rows;
        renderPreview('sl-prev', rows.slice(0, 50).map(function (o) {
          return [o.plantCode, o.storeName, o.storeLeader, o.phone, o.city];
        }), ['Plant Code', 'Nama Toko', 'Store Leader', 'No HP', 'City'], rows.length + ' baris siap disimpan:');
        el('btn-sl').disabled = rows.length === 0;
        setMsg(msgId, rows.length + ' toko valid dari ' + file.name + ' (' + perSheet.join(' · ') + ')' +
          (skipped ? ' · ' + skipped + ' baris non-toko dilewati' : '') + (dup ? ' · ' + dup + ' kode ganda dilewati' : '') +
          (noHp || noSl ? ' · ⚠️ ' + noSl + ' tanpa nama Store Leader, ' + noHp + ' tanpa nomor HP' : ''), !(noHp || noSl));
      } else {
        for (var r2 = hr + 1; r2 < aoa.length; r2++) {
          var row2 = aoa[r2] || [];
          var pc2 = String(row2[iPc] || '').toUpperCase().trim();
          if (!pc2) continue;
          if (!looksLikePlantCode(pc2)) { skipped++; continue; }
          var nm2 = iNm >= 0 ? String(row2[iNm] || '').trim() : '';
          if (/^\d+$/.test(nm2)) nm2 = '';   // serial tanggal Excel yang salah kolom
          rows.push({ plantCode: pc2, storeName: nm2 });
        }
        _csRows = rows;
        renderPreview('cs-prev', rows.slice(0, 50).map(function (o) { return [o.plantCode, o.storeName]; }),
          ['Plant Code', 'Nama Toko'], rows.length + ' baris siap disimpan:');
        el('btn-cs').disabled = rows.length === 0;
        setMsg(msgId, rows.length + ' toko tutup valid dari ' + file.name +
          (skipped ? ' (' + skipped + ' baris non-toko dilewati)' : ''), true);
      }
    } catch (err) {
      setMsg(msgId, err.message, false);
    }
  };
  reader.readAsArrayBuffer(file);
}

function renderPreview(targetId, rows, headers, caption) {
  if (!rows.length) { el(targetId).innerHTML = ''; return; }
  var html = '<div class="hint">' + esc(caption || '') + '</div><div class="prev-wrap"><table class="prev-table"><thead><tr>' +
    headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    rows.map(function (r) {
      return '<tr>' + r.map(function (c) { return '<td>' + esc(c || '—') + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  el(targetId).innerHTML = html;
}

function slMode() {
  var r = document.querySelector('input[name="sl-mode"]:checked');
  return r ? r.value : 'merge';
}

async function saveStoreLeaders() {
  if (!_slRows.length) return;
  var mode = slMode();
  if (mode === 'merge' && !_backendNew) {
    // Apps Script lama tidak mengenal mode 'tambahkan' dan akan MENGGANTI SEMUA data — jangan dikirim.
    setMsg('sl-msg', 'Apps Script belum diperbarui: mode "Tambahkan" belum didukung dan akan menghapus data lain. ' +
      'Deploy Code.gs terbaru dulu (Extensions → Apps Script → Deploy → New version), lalu coba lagi.', false);
    return;
  }
  if (mode === 'replace' && _slExisting > 0 &&
      !confirm('Mode GANTI SEMUA akan menghapus ' + _slExisting + ' Store Leader yang ada sekarang dan menggantinya dengan ' +
               _slRows.length + ' baris dari file ini.\n\nToko yang tidak ada di file akan kehilangan datanya. Lanjut?')) return;
  el('btn-sl').disabled = true;
  try {
    var json = await post({ action: 'saveStoreLeaders', rows: _slRows, mode: mode });
    if (json.status !== 'success') throw new Error(json.message || 'Gagal menyimpan');
    setMsg('sl-msg', json.mode === 'merge'
      ? json.added + ' toko ditambah · ' + json.updated + ' diperbarui · total ' + json.total + ' Store Leader di database.'
      : json.count + ' Store Leader tersimpan di database (semua data lama diganti).', true);
    _slRows = [];
    el('sl-file').value = '';
    loadSettings();
  } catch (err) { setMsg('sl-msg', err.message, false); el('btn-sl').disabled = false; }
}

async function saveClosedStores() {
  if (!_csRows.length) return;
  el('btn-cs').disabled = true;
  try {
    var json = await post({ action: 'saveClosedStores', rows: _csRows });
    if (json.status !== 'success') throw new Error(json.message || 'Gagal menyimpan');
    setMsg('cs-msg', json.count + ' toko tutup tersimpan di database.', true);
    _csRows = [];
    el('cs-file').value = '';
    loadSettings();
  } catch (err) { setMsg('cs-msg', err.message, false); el('btn-cs').disabled = false; }
}

document.addEventListener('DOMContentLoaded', async function () {
  await loadSettings();
  // Dibuka lewat tautan langsung (mis. #store-leader): isi halaman baru lengkap setelah data termuat, jadi scroll ulang.
  var target = location.hash && el(location.hash.slice(1));
  if (target) target.scrollIntoView();
});
