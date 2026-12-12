// assets/js/input-toko.js — ERA-PLANOGRAM Input Data Toko (halaman status toko)
// Requires: config.js, lucide.
//
// Masukkan Plant Code → tampilkan modul mana yang belum / sebagian / lengkap bulan ini, lalu
// buka form aslinya dengan ?code= terisi (lihat flow-chain.js). Halaman ini HANYA MEMBACA data:
// semua penyimpanan tetap dilakukan submit.html, wallbay.html, rak-*.html, wall-branding.html.

var ST_MODULES = {
  ldu:     { name: 'LDU',           icon: 'smartphone', page: 'submit.html' },
  wallbay: { name: 'Wallbay',       icon: 'image',      page: 'wallbay.html' },
  rak:     { name: 'Rak Aksesoris', icon: 'box',        page: 'rak-erafone.html' },
  wbr:     { name: 'Wall Branding', icon: 'layout',     page: 'wall-branding.html' }
};
var ST_ORDER_ALL     = ['ldu', 'wallbay', 'rak', 'wbr'];
var ST_ORDER_SAMSUNG = ['rak'];   // Samsung Store hanya wajib Rak Aksesoris

var ST_PILL = {
  belum: ['Belum submit', 'circle-x'],
  part:  ['Sebagian',     'circle-dashed'],
  done:  ['Lengkap',      'circle-check'],
  err:   ['Gagal dicek',  'wifi-off']
};
var ST_ACTION = {
  belum: ['Isi Sekarang', 'primary'],
  part:  ['Lengkapi',     'primary'],
  done:  ['Update',       'secondary'],
  err:   ['Cek Lagi',     'secondary']
};

var _st = { store: null, order: ST_ORDER_ALL, status: {}, run: 0 };
var _stSamsung = null;   // Promise → { S041: { name, area }, ... } dari rak-samsung.json

function stEl(id) { return document.getElementById(id); }
function stEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return '&#' + c.charCodeAt(0) + ';'; });
}
function stMonth() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function stMonthLabel() { return new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }); }
function stUpdated(v) {
  if (!v) return '';
  var d = new Date(String(v).replace(' ', 'T'));
  return isNaN(d.getTime()) ? '' : ' · update ' + d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long' });
}
function stIcons() { if (window.lucide) window.lucide.createIcons(); }

function stApi(params) {
  var u = new URL(CONFIG.API_URL);
  Object.keys(params).forEach(function(k) { u.searchParams.set(k, params[k]); });
  return fetch(u.toString()).then(function(r) { return r.json(); }).then(function(j) {
    if (j.status !== 'success') throw new Error(j.message || 'API error');
    return j;
  });
}

// Sebagian besar toko Samsung tidak ada di sheet master, jadi dikenali dari katalog rak-samsung.json.
// Kalau gagal dimuat, dicoba lagi pada verifikasi berikutnya.
function stSamsungStores() {
  if (!_stSamsung) {
    _stSamsung = fetch('assets/data/rak-samsung.json')
      .then(function(r) { return r.json(); })
      .then(function(c) { return c.stores || {}; })
      .catch(function(e) { _stSamsung = null; throw e; });
  }
  return _stSamsung;
}

// ── Aturan status ─────────────────────────────────────────────────────
// LDU & Wallbay satu baris di sheet master, jadi kolom Status saja tidak cukup: submit Wallbay
// juga menandai baris "Submitted" walau LDU kosong. Yang dinilai isi kolomnya.
function stStatusMaster(json) {
  var row = json.data && json.data[0];
  // Backend mengembalikan data bulan lama kalau bulan ini kosong → activeMonth wajib dicocokkan.
  var now = row && json.activeMonth === stMonth() ? row : null;
  var unit = now ? CONFIG.calcTotalLDU(now) : 0;
  var isi = 0, foto = 0;
  // Tidak semua toko punya wallbay semua brand: brand dianggap terisi kalau punya minimal 1 foto.
  if (now) CONFIG.BRAND_WALLBAY_COLUMNS.forEach(function(b) {
    var n = (now[b + '_Wallbay_Foto'] ? 1 : 0) + (now[b + '_Wallbay2_Foto'] ? 1 : 0);
    if (n) isi++;
    foto += n;
  });
  return {
    ldu: unit
      ? { s: 'done',  d: unit.toLocaleString('id-ID') + ' unit tercatat' + stUpdated(now['Last Submit']) }
      : { s: 'belum', d: 'Belum ada unit LDU yang tercatat bulan ini' },
    wallbay: isi
      ? { s: 'done',  d: isi + ' brand terisi · ' + foto + ' foto' }
      : { s: 'belum', d: 'Belum ada foto bulan ini' }
  };
}

// Rak Aksesoris & Wall Branding: lengkap hanya kalau qty mencapai target.
function stStatusTarget(json, unit) {
  var r = json.data;
  if (!r) return { s: 'belum', d: 'Belum ada data bulan ini' };
  var actual = Number(r.qtyActual) || 0, target = Number(r.qtyTarget) || 0;
  return {
    s: actual === 0 ? 'belum' : actual < target ? 'part' : 'done',
    d: actual + ' dari ' + target + ' ' + unit + stUpdated(r.lastUpdated)
  };
}

// ── Verifikasi ────────────────────────────────────────────────────────
async function stVerify() {
  var code = stEl('st-code').value.trim().toUpperCase();
  stEl('st-code').value = code;
  stEl('st-err').hidden = true;
  if (!code) { stFail('Masukkan Plant Code terlebih dahulu.'); return; }

  var run = ++_st.run, month = stMonth();
  _st.store = null;
  stEl('st-store').hidden = true;
  stEl('st-list').innerHTML = '';
  stEl('st-header-sub').textContent = 'Region 5';
  stEl('st-btn').disabled = true;
  stEl('st-btn').textContent = 'Mengecek…';

  var stores = await stSamsungStores().catch(function() { return null; });
  if (run !== _st.run) return;
  if (!stores) { stDone(); stFail('Gagal memuat data toko. Cek koneksi internet, lalu klik Verifikasi lagi.'); return; }

  var samsung = Object.prototype.hasOwnProperty.call(stores, code) ? stores[code] : null;
  var order   = samsung ? ST_ORDER_SAMSUNG : ST_ORDER_ALL;
  stEl('st-list').innerHTML = '<p class="st-wait">Mengecek ' + order.length + ' modul untuk ' + stEsc(code) + '. Biasanya 3–6 detik.</p>' +
    order.map(function() { return '<div class="era-skeleton st-skel"></div>'; }).join('');

  var bad = function(e) { console.warn('Cek status gagal:', e); return null; };
  var res = await Promise.all([
    samsung ? null : stApi({ store: code, month: month }).catch(bad),
    stApi({ action: samsung ? 'getRakSamsung' : 'getRakErafone', store: code, month: month }).catch(bad),
    samsung ? null : stApi({ action: 'getWallBranding', store: code, month: month }).catch(bad)
  ]);
  if (run !== _st.run) return;   // user sudah mengecek toko lain
  stDone();

  var master = res[0], rak = res[1], wbr = res[2];
  var row = master && master.data && master.data[0];
  if (!samsung && !row) {
    stEl('st-list').innerHTML = '';
    stFail(master
      ? 'Plant Code <strong>' + stEsc(code) + '</strong> tidak ditemukan. Periksa kembali kodenya.'
      : 'Gagal menghubungi server. Cek koneksi internet, lalu klik Verifikasi lagi.');
    return;
  }

  var name = samsung ? samsung.name : row['Store Name'];
  var err  = { s: 'err', d: 'Status belum bisa dibaca dari server' };
  _st.order  = order;
  _st.store  = { code: code, name: name, samsung: !!samsung, brand: samsung ? 'Samsung Store' : CONFIG.detectBrandToko(name) };
  _st.status = { rak: rak ? stStatusTarget(rak, samsung ? 'model' : 'unit') : err };
  if (!samsung) {
    var ms = stStatusMaster(master);
    _st.status.ldu     = ms.ldu;
    _st.status.wallbay = ms.wallbay;
    _st.status.wbr     = wbr ? stStatusTarget(wbr, 'titik') : err;
  }
  // Simpan kode di URL supaya refresh / tombol Back dari form langsung menampilkan toko yang sama.
  history.replaceState(null, '', 'input-toko.html?code=' + encodeURIComponent(code));
  stRender();
}

function stDone() { stEl('st-btn').disabled = false; stEl('st-btn').textContent = 'Verifikasi'; }
function stFail(html) { stEl('st-err').innerHTML = html; stEl('st-err').hidden = false; }

// ── Render ────────────────────────────────────────────────────────────
function stPage(key) {
  return key === 'rak' && _st.store.samsung ? 'rak-samsung.html' : ST_MODULES[key].page;
}
function stTodo() {
  return ['belum', 'part'].reduce(function(list, s) {
    return list.concat(_st.order.filter(function(k) { return _st.status[k].s === s; }));
  }, []);
}
// Form tujuan + sisa modul yang belum lengkap, dibaca flow-chain.js untuk tombol "Lanjut".
function stHref(key) {
  var rest = stTodo().filter(function(k) { return k !== key; }).map(stPage);
  return stPage(key) + '?code=' + encodeURIComponent(_st.store.code) + '&chain=1' +
    (rest.length ? '&flow=' + encodeURIComponent(rest.join(',')) : '');
}

function stCard(key) {
  var m = ST_MODULES[key], st = _st.status[key], pill = ST_PILL[st.s], act = ST_ACTION[st.s];
  var attrs = 'class="era-btn era-btn-' + act[1] + '" aria-label="' + act[0] + ' ' + m.name + '"';
  return '<article class="st-mod ' + key + '">' +
    '<div class="st-ico"><i data-lucide="' + m.icon + '"></i></div>' +
    '<div><div class="st-name">' + m.name +
      ' <span class="st-pill ' + st.s + '"><i data-lucide="' + pill[1] + '"></i>' + pill[0] + '</span></div>' +
      '<div class="st-detail">' + stEsc(st.d) + '</div></div>' +
    (st.s === 'err'
      ? '<button type="button" onclick="stVerify()" ' + attrs + '>' + act[0] + '</button>'
      : '<a href="' + stEsc(stHref(key)) + '" ' + attrs + '>' + act[0] + '</a>') +
    '</article>';
}

function stRender() {
  var s = _st.store, order = _st.order;
  var by = function(v) { return order.filter(function(k) { return _st.status[k].s === v; }); };
  var todo = stTodo(), done = by('done'), err = by('err');

  stEl('st-header-sub').textContent = s.code + ' · ' + stMonthLabel();
  stEl('st-store').hidden = false;
  stEl('st-store').innerHTML =
    '<div class="st-store"><div><h2>' + stEsc(s.name) + '</h2>' +
    '<p>' + stEsc(s.code) + ' · ' + stEsc(s.brand) + ' · ' + stMonthLabel() + '</p></div>' +
    '<div class="st-count"><b>' + done.length + '</b> dari ' + order.length + ' modul selesai</div></div>' +
    '<div class="st-segs" style="grid-template-columns:repeat(' + order.length + ',1fr)" aria-hidden="true">' +
    order.map(function(k) { return '<i class="' + _st.status[k].s + '"></i>'; }).join('') + '</div>';

  var html = '';
  if (done.length === order.length) html += '<div class="st-all"><i data-lucide="circle-check"></i>Semua modul wajib toko ini sudah lengkap bulan ini.</div>';
  if (todo.length) html += '<h3 class="st-group">Perlu diisi (' + todo.length + ')</h3>' + todo.map(stCard).join('');
  if (err.length)  html += '<h3 class="st-group">Belum bisa dicek (' + err.length + ')</h3>' + err.map(stCard).join('');
  if (done.length) html += '<h3 class="st-group">Sudah lengkap (' + done.length + ')</h3>' + done.map(stCard).join('');
  stEl('st-list').innerHTML = html;
  stIcons();
}

// ── Bootstrap ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  stIcons();
  stEl('st-form').addEventListener('submit', function(e) { e.preventDefault(); stVerify(); });
  var code = (new URLSearchParams(location.search).get('code') || '').trim();
  if (code) { stEl('st-code').value = code; stVerify(); }
});
// Kembali lewat tombol Back (halaman dari cache browser): status bisa sudah berubah, cek ulang.
window.addEventListener('pageshow', function(e) { if (e.persisted && _st.store) stVerify(); });
