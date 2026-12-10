// assets/js/rak-erafone.js — ERA-PLANOGRAM Input Rak Aksesoris Erafone
// Requires: config.js, exifr, foto-upload.js (helper: getCurrentLocation, parseUserAgentDevice,
//           formatFotoAge, FOTO_MAX_AGE_MIN). Tidak memakai fungsi LDU di foto-upload.js.
//
// Beda dari rak-samsung.js: TIDAK ada katalog toko statis (rak-samsung.json punya "stores").
// Verifikasi Plant Code di sini ASYNC — toko divalidasi langsung dari sheet master
// (CONFIG.API_URL). Semua brand toko diterima (tidak dibatasi brand Erafone saja).
//
// Daftar brand ada 116 (rak-erafone.json), tidak semua toko punya semua brand, jadi ada Step
// "Pilih Brand" (_ef.picked) sebelum Step Qty & Foto supaya hanya brand relevan yang perlu
// diisi/discroll. Brand yang dipilih ikut disimpan ke sheet (field "selected" per item) supaya
// bulan berikutnya pilihan brand toko ini otomatis ter-ingat (lihat loadPreviousSubmit()).

var _ef = {
  cfg:    null,   // isi assets/data/rak-erafone.json ({ items: [...] })
  areas:  {},     // isi assets/data/store-areas.json (plantCode -> area)
  store:  null,   // { code, name, area }
  items:  [],     // = _ef.cfg.items (semua 116 brand, dipakai sebagai master list Step 2)
  picked: {},     // key -> true (brand yang dicentang di Step 2)
  alokasi: null,  // isi assets/data/rak-aksesoris-alokasi.json ({ plants: { E281: [key,...] } })
  alloc:  null,   // key -> true: brand yang dialokasikan ke toko ini (null = toko tidak ada di file alokasi)
  showAll: false, // Step 2: tampilkan juga brand di luar alokasi
  wall:   [],     // Step 4 Foto Wall Aksesoris: WALL_MAX slot { file:{base64,meta}|null, url, fileId, meta, err }
  st:     {},     // key -> { ok:[bool], file:{base64,meta}|null, url, fileId, meta, err }
  month:  ''
};
var _efSubmitted = false;
var WALL_MAX = 10;
function wallEmptySlots() {
  var a = [];
  for (var i = 0; i < WALL_MAX; i++) a.push({ file: null, url: '', fileId: '', meta: null, err: '' });
  return a;
}

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function rkMonthNow() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

document.addEventListener('DOMContentLoaded', function() {
  updateProgress(1);
  renderWall();
  fetch('assets/data/rak-erafone.json?v=2')
    .then(function(r) { return r.json(); })
    .then(function(cfg) { _ef.cfg = cfg; })
    .catch(function(err) { console.warn('rak-erafone.json gagal dimuat:', err); });
  // Alokasi brand aksesoris per toko (dari file LDU, lihat scripts/build-alokasi-aksesoris.py).
  // Opsional: kalau gagal dimuat, Step 2 kembali menampilkan semua brand seperti sebelumnya.
  fetch('assets/data/rak-aksesoris-alokasi.json?v=2')
    .then(function(r) { return r.json(); })
    .then(function(a) { _ef.alokasi = a || null; })
    .catch(function() { /* opsional */ });
  fetch('assets/data/store-areas.json')
    .then(function(r) { return r.json(); })
    .then(function(a) { _ef.areas = a || {}; })
    .catch(function() { /* opsional */ });

  var pc = document.getElementById('input-plant-code');
  pc.addEventListener('keydown', function(ev) {
    if (ev.key === 'Enter') verifyPlantCode();
    this.value = this.value.toUpperCase();
  });
  window.addEventListener('beforeunload', function(ev) {
    if (!_efSubmitted && rkPendingCount() > 0) { ev.preventDefault(); ev.returnValue = ''; }
  });
  if (typeof flowAutoStart === 'function') flowAutoStart(verifyPlantCode, function() { return !!_ef.cfg; });
});

// ── Step 1: verifikasi Plant Code (async — cek ke sheet master, semua brand toko diterima) ──
async function verifyPlantCode() {
  var code = (document.getElementById('input-plant-code').value || '').trim().toUpperCase();
  if (!code) { showVerifyError('Masukkan Plant Code terlebih dahulu.'); return; }
  if (!_ef.cfg) { showVerifyError('Data aksesoris belum termuat. Tunggu sebentar lalu coba lagi.'); return; }

  var btn = document.getElementById('btn-verify');
  btn.disabled = true; btn.textContent = 'Memeriksa...';
  var storeName;
  try {
    var u = new URL(CONFIG.API_URL);
    u.searchParams.set('store', code);
    var res = await fetch(u.toString());
    var json = await res.json();
    if (json.status !== 'success') throw new Error(json.message || 'Gagal memeriksa toko');
    var row = (json.data && json.data[0]) || null;
    storeName = row ? row['Store Name'] : '';
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Verifikasi';
    showVerifyError('Gagal memeriksa Plant Code: ' + err.message);
    return;
  }
  btn.disabled = false; btn.textContent = 'Verifikasi';

  if (!storeName) {
    showVerifyError('Plant Code <strong>' + escHtml(code) + '</strong> tidak ditemukan di data toko ERA-PLANOGRAM.');
    lockSteps();
    return;
  }
  _ef.store = { code: code, name: storeName, area: _ef.areas[code] || '-' };
  _ef.month = rkMonthNow();
  _ef.items = _ef.cfg.items;
  _ef.picked = {};
  _ef.alloc = null;
  _ef.showAll = false;
  _ef.wall = wallEmptySlots();
  var allocKeys = _ef.alokasi && _ef.alokasi.plants && _ef.alokasi.plants[code];
  if (allocKeys && allocKeys.length) {
    var known = {};
    _ef.items.forEach(function(it) { known[it.key] = true; });
    var a = {};
    allocKeys.forEach(function(k) { if (known[k]) a[k] = true; });   // abaikan key yang tak ada di daftar brand
    if (Object.keys(a).length) _ef.alloc = a;
  }
  _ef.st = {};
  _ef.items.forEach(function(it) { _ef.st[it.key] = { ok: it.types.map(function() { return true; }), file: null, url: '', fileId: '', meta: null, err: '', gudang: false, gudangQty: 0 }; });
  _efSubmitted = false;

  document.getElementById('verify-result').style.display = 'none';
  document.getElementById('info-store-name').textContent = storeName;
  document.getElementById('info-plant-code').textContent = code;
  document.getElementById('info-area').textContent = _ef.store.area;
  var efBrand = CONFIG.detectBrandToko(storeName);
  var efBrandColor = CONFIG.BRAND_TOKO_COLORS[efBrand] || '#64748b';
  var efPill = document.getElementById('info-brand-pill');
  efPill.textContent = efBrand;
  efPill.style.background = efBrandColor + '22';
  efPill.style.color = efBrandColor;
  efPill.style.borderColor = efBrandColor;
  document.getElementById('info-item-count').textContent = _ef.alloc
    ? '🗄️ ' + allocCount() + ' brand aksesoris sesuai alokasi toko ini'
    : '🗄️ ' + _ef.items.length + ' brand aksesoris tersedia dipilih';
  document.getElementById('store-info').style.display = 'flex';

  unlockSteps();
  updateProgress(2);
  renderChips();
  renderItems();
  renderWall();
  loadPreviousSubmit();
  setTimeout(function() { document.getElementById('step-pick').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 300);
}

function prevMonthStr(ym) {
  var p = ym.split('-'), y = parseInt(p[0], 10), m = parseInt(p[1], 10) - 1;
  if (m < 1) { m = 12; y -= 1; }
  return y + '-' + String(m).padStart(2, '0');
}

// Pre-fill dari submit sebelumnya bulan ini (supaya bisa melengkapi brand yang kosong).
// Kalau belum ada submit bulan ini sama sekali, coba carry-forward daftar brand (bukan foto)
// dari bulan lalu supaya toko tidak perlu pilih ulang brand dari nol tiap bulan.
function loadPreviousSubmit() {
  var banner = document.getElementById('prev-submit-banner');
  banner.style.display = 'none';
  var url = new URL(CONFIG.API_URL);
  url.searchParams.set('action', 'getRakErafone');
  url.searchParams.set('store', _ef.store.code);
  url.searchParams.set('month', _ef.month);
  var code = _ef.store.code;
  fetch(url.toString())
    .then(function(r) { return r.json(); })
    .then(function(json) {
      if (!_ef.store || _ef.store.code !== code) return;          // sudah ganti toko
      if (json.status !== 'success' || !json.data || !json.data.items) {
        loadPrevMonthSelection(code);
        return;
      }
      (json.data.wall || []).slice(0, WALL_MAX).forEach(function(w, i) {
        if (!w || !w.photoUrl) return;
        _ef.wall[i] = { file: null, url: w.photoUrl, fileId: w.fileId || rkFileId(w.photoUrl), meta: w.meta || null, err: '' };
      });
      renderWall();
      var filled = 0;
      json.data.items.forEach(function(saved) {
        var s = _ef.st[saved.key];
        if (!s) return;
        if (saved.selected || saved.photoUrl) _ef.picked[saved.key] = true;
        s.gudang = !!saved.gudang; s.gudangQty = Number(saved.gudangQty) || 0;
        if (!saved.photoUrl) return;
        s.url = saved.photoUrl; s.fileId = saved.fileId || rkFileId(saved.photoUrl); s.meta = saved.meta || null;
        if (saved.ok && saved.ok.length === s.ok.length) s.ok = saved.ok;
        filled++;
      });
      if (filled > 0) {
        banner.style.display = 'flex';
        banner.innerHTML = '<span style="font-size:16px">✅</span><div><strong>Submit bulan ini terdeteksi (' + filled + ' brand sudah ada foto)</strong>' +
          '<div style="font-size:12px;margin-top:2px">Brand yang sudah ada foto tidak perlu diupload ulang. Lengkapi yang kosong lalu kirim lagi.</div></div>';
      }
      renderChips();
      renderItems();
    })
    .catch(function() { /* offline / belum ada data: form tetap jalan */ });
}

// Belum ada submit bulan ini: tarik daftar brand (bukan fotonya) dari submit bulan lalu
function loadPrevMonthSelection(code) {
  var url = new URL(CONFIG.API_URL);
  url.searchParams.set('action', 'getRakErafone');
  url.searchParams.set('store', code);
  url.searchParams.set('month', prevMonthStr(_ef.month));
  fetch(url.toString())
    .then(function(r) { return r.json(); })
    .then(function(json) {
      if (!_ef.store || _ef.store.code !== code) return;
      if (json.status !== 'success' || !json.data || !json.data.items) return;
      var carried = 0;
      json.data.items.forEach(function(saved) {
        if (!_ef.st[saved.key]) return;
        if (saved.selected) { _ef.picked[saved.key] = true; carried++; }
      });
      if (carried > 0) {
        var banner = document.getElementById('pick-carry-banner');
        banner.style.display = 'flex';
        banner.innerHTML = '<span style="font-size:16px">📋</span><div><strong>' + carried + ' brand di-carry otomatis dari submit bulan lalu</strong>' +
          '<div style="font-size:12px;margin-top:2px">Cek lagi apakah masih sesuai, lalu lengkapi foto &amp; qty bulan ini.</div></div>';
        renderChips();
        renderItems();
      }
    })
    .catch(function() { /* offline / belum ada histori: form tetap jalan, pilih manual */ });
}

function rkFileId(url) {
  var m = String(url || '').match(/\/d\/([^\/?]+)/);
  return m ? m[1] : '';
}

// ── Helpers status item ──
function rkHasPhoto(key)  { var s = _ef.st[key]; return !!(s && (s.file || s.url)); }
function rkQty(it) {
  var s = _ef.st[it.key];
  if (!rkHasPhoto(it.key)) return 0;
  return s.ok.filter(Boolean).length;
}
function rkPendingCount() {
  return Object.keys(_ef.st).filter(function(k) { return _ef.st[k].file; }).length +
         _ef.wall.filter(function(w) { return w.file; }).length;
}
function rkThumbSrc(s) {
  if (s.file) return s.file.base64;
  if (s.fileId) return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(s.fileId) + '&sz=w300';
  return '';
}

// ── Step 2: pilih brand (chip picker) ──
function allocCount() { return _ef.alloc ? Object.keys(_ef.alloc).length : 0; }
function isAlloc(key)  { return !!(_ef.alloc && _ef.alloc[key]); }

// Brand yang tampil sebagai chip: kalau toko punya data alokasi, default hanya brand alokasi
// (+ brand non-alokasi yang sudah terpilih/ada foto, supaya tidak hilang diam-diam).
// Tombol "Tampilkan brand lain" membuka seluruh daftar 116 brand.
function chipBrandList() {
  if (!_ef.alloc) return _ef.items;
  var inAlloc = _ef.items.filter(function(it) { return isAlloc(it.key); });
  var others  = _ef.items.filter(function(it) {
    return !isAlloc(it.key) && (_ef.showAll || _ef.picked[it.key] || rkHasPhoto(it.key));
  });
  return inAlloc.concat(others);
}

function renderChips() {
  if (!_ef.store) return;
  var q = (document.getElementById('bp-search').value || '').toLowerCase();
  var visible = chipBrandList().filter(function(it) { return !q || it.name.toLowerCase().indexOf(q) !== -1; });
  var html = '', sepShown = false;
  visible.forEach(function(it) {
    if (_ef.alloc && !isAlloc(it.key) && !sepShown) {
      html += '<div class="bp-sep">Di luar alokasi' + (_ef.showAll ? '' : ' <span class="bp-sep-note">· sudah dipilih / pernah disubmit</span>') + '</div>';
      sepShown = true;
    }
    var active = !!_ef.picked[it.key];
    html += '<div class="brand-chip' + (active ? ' active' : '') + (_ef.alloc && !isAlloc(it.key) ? ' extra' : '') + '" onclick="toggleBrand(\'' + it.key + '\')">' +
      '<span class="ck">' + (active ? '✓' : '+') + '</span>' + escHtml(it.name) + '</div>';
  });
  document.getElementById('brand-chips').innerHTML = html || '<div class="cl-empty">Tidak ada brand ditemukan' +
    (_ef.alloc && !_ef.showAll ? ' di alokasi toko ini — tap "Tampilkan brand lain"' : '') + '</div>';

  var allocBar = document.getElementById('bp-alloc-bar');
  if (_ef.alloc) {
    var nOther = _ef.items.length - allocCount();
    allocBar.style.display = 'flex';
    document.getElementById('bp-alloc-text').innerHTML = '📦 <strong>' + allocCount() + ' brand</strong> sesuai alokasi LDU toko ini' +
      (_ef.alokasi.source ? ' <span class="bp-alloc-src">· ' + escHtml(_ef.alokasi.source.replace(/\.xlsx$/i, '')) + '</span>' : '');
    document.getElementById('bp-toggle-all').textContent = _ef.showAll ? '− Sembunyikan brand lain' : '+ Tampilkan brand lain (' + nOther + ')';
  } else {
    allocBar.style.display = 'none';
  }
  updatePickCount();
}

function pickAllAlloc() {
  if (!_ef.alloc) return;
  Object.keys(_ef.alloc).forEach(function(k) { _ef.picked[k] = true; });
  renderChips();
  renderItems();
}

function toggleShowAll() {
  _ef.showAll = !_ef.showAll;
  renderChips();
}

function toggleBrand(key) {
  if (_ef.picked[key]) delete _ef.picked[key]; else _ef.picked[key] = true;
  renderChips();
  renderItems();
}

function clearPicks() {
  _ef.picked = {};
  renderChips();
  renderItems();
}

function updatePickCount() {
  var n = Object.keys(_ef.picked).length;
  document.getElementById('bp-count').textContent = n + ' brand dipilih';
  var badge = document.getElementById('pick-badge');
  if (_ef.alloc) {
    var inAlloc = Object.keys(_ef.picked).filter(isAlloc).length;
    var extra = n - inAlloc;
    badge.textContent = inAlloc + ' / ' + allocCount() + ' alokasi' + (extra > 0 ? ' · +' + extra + ' di luar alokasi' : '');
  } else {
    badge.textContent = n + ' / ' + _ef.items.length + ' dipilih';
  }
}

// Brand yang perlu ditampilkan di Step 3: yang dicentang di Step 2, ATAU yang sudah ada data
// (foto/qty) — supaya brand dengan data nyata tidak pernah hilang diam-diam walau tidak dicentang.
function visibleBrandList() {
  return _ef.items.filter(function(it) { return _ef.picked[it.key] || rkHasPhoto(it.key); });
}

// ── Step 3: daftar brand terpilih ──
function renderItems() {
  if (!_ef.store) return;
  var q = (document.getElementById('rk-search').value || '').toLowerCase();
  var f = document.getElementById('rk-filter').value;

  var picked = visibleBrandList();
  if (picked.length === 0) {
    document.getElementById('items-badge').textContent = '0 / 0 item';
    document.getElementById('rk-count').textContent = '0 item';
    document.getElementById('rak-list').innerHTML = '<div class="bp-empty-step3">👆 Pilih brand dulu di Step 2 — brand yang kamu tap akan muncul di sini untuk diisi qty &amp; foto.</div>';
    updateSummary();
    return;
  }

  var visible = picked.filter(function(it) {
    if (q && it.name.toLowerCase().indexOf(q) === -1) return false;
    if (f === 'empty'  && rkHasPhoto(it.key))  return false;
    if (f === 'filled' && !rkHasPhoto(it.key)) return false;
    return true;
  });
  document.getElementById('rk-count').textContent = visible.length + ' item';

  document.getElementById('rak-list').innerHTML = visible.length === 0
    ? '<div class="cl-empty">Tidak ada brand ditemukan</div>'
    : visible.map(function(it) {
        var no  = _ef.items.indexOf(it) + 1;
        var s   = _ef.st[it.key];
        var has = rkHasPhoto(it.key);
        var qty = rkQty(it);

        var pill = !has ? '<span class="rak-pill p-empty">Kosong</span>'
          : qty >= it.target ? '<span class="rak-pill p-full">✓ ' + qty + '/' + it.target + '</span>'
          : '<span class="rak-pill p-part">' + qty + '/' + it.target + '</span>';

        var chips = (has && it.types.length > 1)
          ? '<div class="rak-types">' + it.types.map(function(t, j) {
              return '<button type="button" class="rak-type' + (s.ok[j] ? ' on' : '') + '" onclick="toggleType(\'' + it.key + '\',' + j + ')">' +
                (s.ok[j] ? '✓ ' : '') + escHtml(t) + '</button>';
            }).join('') + '</div>'
          : '';

        var hint = it.types.length > 1
          ? 'Target display: <b>' + it.target + ' qty</b>' + (has ? ' — pilih yang ter-display' : '')
          : 'Target display: ' + it.target + ' qty';

        var thumb = has ? '<img src="' + rkThumbSrc(s) + '" alt="" onerror="this.replaceWith(document.createTextNode(\'📷\'))">' : '📷';
        var info  = s.err ? '<span class="rak-info bad">' + escHtml(s.err) + '</span>'
                  : s.file ? '<span class="rak-info ok">✅ Foto baru siap upload</span>'
                  : s.url  ? '<span class="rak-info ok">✅ Sudah terkirim</span>' : '';

        var kurang = qty < it.target;
        var gudang = kurang
          ? '<div class="rak-gudang' + (s.gudang ? ' on' : '') + '">' +
              '<label class="rak-gudang-toggle">' +
                '<input type="checkbox" ' + (s.gudang ? 'checked' : '') + ' onchange="toggleGudang(\'' + it.key + '\',this.checked)">' +
                '📦 Stock ada di Gudang toko (belum dipajang)' +
              '</label>' +
              (s.gudang ? '<input type="number" min="0" class="rak-gudang-qty" placeholder="Qty di Gudang" value="' + (s.gudangQty || '') + '" oninput="setGudangQty(\'' + it.key + '\',this.value)">' : '') +
            '</div>'
          : '';

        return '<div class="rak-item' + (has ? ' filled' : '') + (s.err ? ' err' : '') + '" id="ri-' + it.key + '">' +
          '<div class="rak-thumb" onclick="document.getElementById(\'rf-' + it.key + '\').click()">' + thumb + '</div>' +
          '<div class="rak-body">' +
            '<div class="rak-top"><div class="rak-name"><span class="rak-no">' + no + '.</span>' + escHtml(it.name) + '</div>' + pill + '</div>' +
            '<div class="rak-hint">' + hint + '</div>' + chips +
            '<div class="rak-actions">' +
              '<label class="rak-btn" for="rf-' + it.key + '">' + (has ? '🔄 Ganti Foto' : '📷 Ambil / Pilih Foto') + '</label>' +
              '<input type="file" id="rf-' + it.key + '" accept="image/*" style="display:none" onchange="onRakFoto(\'' + it.key + '\',this)">' +
              (has ? '<button type="button" class="rak-btn del" onclick="removeFoto(\'' + it.key + '\')">Hapus</button>' : '') +
              info +
            '</div>' + gudang +
          '</div></div>';
      }).join('');

  updateItemsBadge();
  updateSummary();
}

function updateItemsBadge() {
  var picked = visibleBrandList();
  var filled = picked.filter(function(it) { return rkHasPhoto(it.key); }).length;
  var badge = document.getElementById('items-badge');
  badge.textContent = filled + ' / ' + picked.length + ' item';
  badge.classList.toggle('badge-has-value', filled > 0);
}

function toggleType(key, j) {
  var s = _ef.st[key];
  s.ok[j] = !s.ok[j];
  renderItems();
}

var GUDANG_FOTO_ERR = '⚠️ Status Gudang wajib disertai foto';

function toggleGudang(key, checked) {
  var s = _ef.st[key];
  s.gudang = checked;
  if (!checked) {
    s.gudangQty = 0;
    if (s.err === GUDANG_FOTO_ERR) s.err = '';
  }
  renderItems();
}

function setGudangQty(key, val) {
  _ef.st[key].gudangQty = Math.max(0, parseInt(val, 10) || 0);
}

function removeFoto(key) {
  var s = _ef.st[key];
  s.file = null; s.url = ''; s.fileId = ''; s.meta = null; s.err = '';
  s.ok = s.ok.map(function() { return true; });
  renderItems();
}

// ── Foto: validasi (EXIF ≤ 2 jam + GPS, sama seperti LDU), crop 3:4, kompres ──
// Dipakai foto brand (Step 3) dan foto Wall Aksesoris (Step 4). Resolve { base64, meta, landscape };
// reject Error berisi pesan untuk user.
async function rkPrepareFoto(file, setInfo) {
  setInfo('⏳ Membaca foto...');
  var device = '', takenAt = null;
  if (typeof exifr !== 'undefined') {
    try {
      var tags = (await exifr.parse(file, { exif: true, tiff: true, translateValues: true })) || {};
      device = [tags.Make, tags.Model].filter(Boolean).join(' ').trim();
      var raw = tags.DateTimeOriginal || tags.CreateDate || tags.ModifyDate;
      if (raw) { var d = raw instanceof Date ? raw : new Date(raw); if (!isNaN(d.getTime())) takenAt = d; }
    } catch (e) { /* EXIF opsional */ }
  }
  if (takenAt) {
    var ageMin = (Date.now() - takenAt.getTime()) / 60000;
    if (ageMin > FOTO_MAX_AGE_MIN || ageMin < -5) {
      throw new Error('❌ Foto diambil ' + formatFotoAge(Math.abs(ageMin)) + (ageMin < 0 ? ' ke depan (jam HP salah?)' : ' lalu') +
        '. Ambil foto baru langsung dari kamera (maks ' + formatFotoAge(FOTO_MAX_AGE_MIN) + ').');
    }
  }

  setInfo('⏳ Mengambil lokasi GPS...');
  var geo;
  try { geo = await getCurrentLocation(); }
  catch (err) {
    throw new Error((err && err.code === 1)
      ? '❌ Izin lokasi ditolak. Aktifkan izin Lokasi untuk browser ini lalu coba lagi.'
      : '❌ Gagal ambil lokasi GPS. Pastikan GPS aktif & sinyal bagus.');
  }
  if (!device) device = parseUserAgentDevice(navigator.userAgent);

  setInfo('⏳ Memproses foto...');
  var res = await new Promise(function(resolve) { rkCropCompress(file, resolve); });
  return { base64: res.base64, landscape: res.landscape,
           meta: { lat: geo.lat, lng: geo.lng, takenAt: (takenAt || new Date()).toISOString(), device: device || 'Unknown device' } };
}

async function onRakFoto(key, input) {
  if (!input.files || !input.files[0]) return;
  var file = input.files[0];
  var s = _ef.st[key];
  var box = document.getElementById('ri-' + key);
  var setInfo = function(html) {
    var el = box && box.querySelector('.rak-actions');
    if (!el) return;
    var old = el.querySelector('.rak-info'); if (old) old.remove();
    el.insertAdjacentHTML('beforeend', '<span class="rak-info">' + html + '</span>');
  };
  var res;
  try { res = await rkPrepareFoto(file, setInfo); }
  catch (err) { input.value = ''; s.err = err.message; renderItems(); return; }
  s.file = { base64: res.base64, meta: res.meta };
  s.url = ''; s.fileId = ''; s.err = '';
  s.ok = s.ok.map(function() { return true; });
  renderItems();
  if (res.landscape) showToast('ℹ️ Foto landscape dipotong otomatis ke 3:4. Lain kali foto mode potret ya.');
}

// ── Step 4: Foto Wall Aksesoris (opsional, maks WALL_MAX) ──
function wallCount() { return _ef.wall.filter(function(w) { return w.file || w.url; }).length; }

function renderWall() {
  var grid = document.getElementById('wall-grid');
  if (!_ef.store) { grid.innerHTML = '<div class="cl-empty" style="grid-column:1/-1">Verifikasi Plant Code terlebih dahulu</div>'; return; }
  var show = WALL_MAX;   // selalu tampilkan 10 slot Wall 1..10
  var html = '';
  for (var i = 0; i < show; i++) {
    var w = _ef.wall[i], has = !!(w.file || w.url);
    var input = '<input type="file" id="wf-' + i + '" accept="image/*" style="display:none" onchange="onWallFoto(' + i + ',this)">';
    if (has) {
      html += '<div class="wall-slot filled' + (w.err ? ' err' : '') + '" id="ws-' + i + '"' + (w.err ? ' title="' + escHtml(w.err) + '"' : '') + '>' + input +
        '<img src="' + rkThumbSrc(w) + '" alt="" onerror="this.replaceWith(document.createTextNode(\'📷\'))">' +
        '<span class="wall-no">Wall ' + (i + 1) + '</span>' +
        '<span class="wall-tag' + (w.file ? ' new' : '') + '">' + (w.file ? 'Baru' : '✓ Terkirim') + '</span>' +
        '<div class="wall-acts"><button type="button" onclick="document.getElementById(\'wf-' + i + '\').click()">🔄 Ganti</button>' +
        '<button type="button" class="del" onclick="removeWallFoto(' + i + ')">Hapus</button></div></div>';
    } else {
      html += '<div class="wall-slot' + (w.err ? ' err' : '') + '" id="ws-' + i + '" onclick="document.getElementById(\'wf-' + i + '\').click()">' + input +
        '<span class="wall-plus">📷</span><span>+ Foto Wall ' + (i + 1) + '</span>' +
        '<span class="wall-info">' + (w.err ? '<span class="wall-err">' + escHtml(w.err) + '</span>' : '') + '</span></div>';
    }
  }
  grid.innerHTML = html;
  document.getElementById('wall-badge').textContent = wallCount() + ' / ' + WALL_MAX + ' foto';
  updateSummary();
}

async function onWallFoto(i, input) {
  if (!input.files || !input.files[0]) return;
  var file = input.files[0], w = _ef.wall[i];
  var setInfo = function(html) {
    var box = document.getElementById('ws-' + i);
    var el = box && box.querySelector('.wall-info');
    if (el) el.innerHTML = '<span style="font-size:11px">' + html + '</span>';
  };
  var res;
  try { res = await rkPrepareFoto(file, setInfo); }
  catch (err) { input.value = ''; w.err = err.message; renderWall(); return; }
  _ef.wall[i] = { file: { base64: res.base64, meta: res.meta }, url: '', fileId: '', meta: null, err: '' };
  renderWall();
  if (res.landscape) showToast('ℹ️ Foto landscape dipotong otomatis ke 3:4. Lain kali foto mode potret ya.');
}

function removeWallFoto(i) {
  // Geser foto berikutnya ke depan supaya tidak ada slot bolong di tengah
  _ef.wall.splice(i, 1);
  _ef.wall.push({ file: null, url: '', fileId: '', meta: null, err: '' });
  renderWall();
}

// Potong tengah ke rasio 3:4 (potret) supaya pas di frame collage, lalu kompres ≤ ~500KB
function rkCropCompress(file, cb) {
  var reader = new FileReader();
  reader.onload = function(e) {
    var img = new Image();
    img.onload = function() {
      var landscape = img.width > img.height;
      var sw, sh, sx, sy;
      if (img.width / img.height > 3 / 4) { sh = img.height; sw = sh * 3 / 4; sx = (img.width - sw) / 2; sy = 0; }
      else                                { sw = img.width;  sh = sw * 4 / 3;  sx = 0; sy = (img.height - sh) / 2; }
      var ow = Math.min(900, Math.round(sw)), oh = Math.round(ow * 4 / 3);
      var canvas = document.createElement('canvas');
      canvas.width = ow; canvas.height = oh;
      canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, ow, oh);
      var q = 0.85, out = canvas.toDataURL('image/jpeg', q);
      while (out.length > 500 * 1024 * 1.37 && q > 0.35) { q -= 0.1; out = canvas.toDataURL('image/jpeg', q); }
      cb({ base64: out, landscape: landscape });
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// ── Step 4: ringkasan ──
function updateSummary() {
  if (!_ef.store) return;
  var picked = visibleBrandList();
  var filled = picked.filter(function(it) { return rkHasPhoto(it.key); });
  var empty  = picked.filter(function(it) { return !rkHasPhoto(it.key); });
  var target = picked.reduce(function(a, it) { return a + it.target; }, 0);
  var actual = picked.reduce(function(a, it) { return a + rkQty(it); }, 0);
  var pct    = target ? Math.round(actual / target * 100) : 0;
  var gudang = picked.filter(function(it) { return _ef.st[it.key].gudang; });

  if (picked.length === 0) {
    document.getElementById('submit-summary').innerHTML =
      '<div class="summary-row"><div class="summary-label">Status</div><div class="summary-value" style="color:#94a3b8">Belum ada brand dipilih di Step 2</div></div>';
    document.getElementById('btn-submit').disabled = true;
    return;
  }

  document.getElementById('submit-summary').innerHTML =
    '<div class="summary-row"><div class="summary-label">Toko</div><div class="summary-value"><strong>' + escHtml(_ef.store.name) + '</strong></div></div>' +
    '<div class="summary-row"><div class="summary-label">Plant Code</div><div class="summary-value"><code>' + escHtml(_ef.store.code) + '</code> · Periode ' + rkMonthLabel(_ef.month) + '</div></div>' +
    '<div class="summary-row"><div class="summary-label">Brand Dipilih</div><div class="summary-value"><strong>' + picked.length + '</strong> dari ' + _ef.items.length + ' total brand</div></div>' +
    '<div class="summary-row"><div class="summary-label">Brand Ada Foto</div><div class="summary-value"><strong style="font-size:18px;color:var(--blue)">' + filled.length + '</strong> dari ' + picked.length + ' brand terpilih' +
      (rkPendingCount() ? ' <span style="color:var(--gray-400);font-size:12px">(' + rkPendingCount() + ' foto baru akan diupload)</span>' : '') + '</div></div>' +
    '<div class="summary-row"><div class="summary-label">Foto Wall Aksesoris</div><div class="summary-value"><strong>' + wallCount() + '</strong> / ' + WALL_MAX + ' foto' +
      (wallCount() === 0 ? ' <span style="color:var(--gray-400);font-size:12px">(belum ada — isi di Step 4)</span>' : '') + '</div></div>' +
    '<div class="summary-row"><div class="summary-label">Qty Display</div><div class="summary-value"><strong>' + actual + ' / ' + target + '</strong> unit (' + pct + '%)</div></div>' +
    (gudang.length ? '<div class="summary-row"><div class="summary-label">📦 Stock di Gudang</div><div class="summary-value"><div class="rak-miss">' +
      gudang.map(function(it) { return '<span>' + escHtml(it.name) + '</span>'; }).join('') + '</div></div></div>' : '') +
    '<div class="summary-row"><div class="summary-label">Brand Kosong</div><div class="summary-value">' +
      (empty.length ? '<div class="rak-miss">' + empty.map(function(it) { return '<span>' + escHtml(it.name) + '</span>'; }).join('') + '</div>'
                    : '<span style="color:#15803d;font-weight:600">Semua brand terpilih sudah ada foto 🎉</span>') + '</div></div>';
  document.getElementById('btn-submit').disabled = false;
}

function rkMonthLabel(m) {
  var names = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  var p = m.split('-');
  return names[parseInt(p[1], 10) - 1] + ' ' + p[0];
}

// ── Kirim: upload foto baru satu per satu → simpan data ──
async function submitRak() {
  if (!_ef.store) { showToast('Verifikasi Plant Code terlebih dahulu.'); return; }
  var picked = visibleBrandList();
  if (picked.length === 0) { showToast('⚠️ Pilih minimal 1 brand di Step 2 terlebih dahulu.'); return; }
  var filled = picked.filter(function(it) { return rkHasPhoto(it.key); });
  if (filled.length === 0) { showToast('⚠️ Belum ada foto. Upload minimal 1 brand sebelum mengirim.'); return; }

  var gudangNoFoto = picked.filter(function(it) { return _ef.st[it.key].gudang && !rkHasPhoto(it.key); });
  if (gudangNoFoto.length > 0) {
    gudangNoFoto.forEach(function(it) { _ef.st[it.key].err = GUDANG_FOTO_ERR; });
    renderItems();
    showToast('⚠️ ' + gudangNoFoto.length + ' brand ditandai "Stock ada di Gudang" tapi belum ada foto. Upload foto dulu sebelum kirim.');
    var firstErr = document.querySelector('.rak-item.err');
    if (firstErr) firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  var btn = document.getElementById('btn-submit'), txt = document.getElementById('btn-submit-text');
  btn.disabled = true;

  var todo = picked.filter(function(it) { return _ef.st[it.key].file; });
  var failed = 0;
  for (var i = 0; i < todo.length; i++) {
    var it = todo[i], s = _ef.st[it.key];
    txt.textContent = '⏳ Mengupload foto ' + (i + 1) + ' / ' + todo.length + '...';
    try {
      var res = await fetch(CONFIG.API_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action: 'uploadErafoneFoto', plantCode: _ef.store.code, storeName: _ef.store.name,
          itemKey: it.key, itemName: it.name, fileData: s.file.base64,
          fileName: it.key + '.jpg', meta: s.file.meta
        })
      });
      var raw = await res.text(), json;
      try { json = JSON.parse(raw); } catch (pe) { throw new Error('Respon server tidak valid'); }
      if (json.status !== 'success') throw new Error(rkServerMsg(json.message, 'Upload gagal'));
      s.url = json.url; s.fileId = json.fileId || rkFileId(json.url); s.meta = json.meta || s.file.meta; s.file = null; s.err = '';
    } catch (err) {
      s.err = '❌ Upload gagal: ' + err.message;
      failed++;
    }
  }
  var wallTodo = [];
  _ef.wall.forEach(function(w, i) { if (w.file) wallTodo.push(i); });
  for (var k = 0; k < wallTodo.length; k++) {
    var wi = wallTodo[k], w = _ef.wall[wi];
    txt.textContent = '⏳ Mengupload foto wall ' + (k + 1) + ' / ' + wallTodo.length + '...';
    try {
      var wres = await fetch(CONFIG.API_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action: 'uploadErafoneFoto', plantCode: _ef.store.code, storeName: _ef.store.name,
          itemKey: 'wall-' + (wi + 1), itemName: 'Wall Aksesoris ' + (wi + 1), fileData: w.file.base64,
          fileName: 'wall-' + (wi + 1) + '.jpg', meta: w.file.meta
        })
      });
      var wraw = await wres.text(), wjson;
      try { wjson = JSON.parse(wraw); } catch (pe) { throw new Error('Respon server tidak valid'); }
      if (wjson.status !== 'success') throw new Error(rkServerMsg(wjson.message, 'Upload gagal'));
      w.url = wjson.url; w.fileId = wjson.fileId || rkFileId(wjson.url); w.meta = wjson.meta || w.file.meta; w.file = null; w.err = '';
    } catch (err) {
      w.err = '❌ Upload gagal: ' + err.message;
      failed++;
    }
  }
  renderWall();
  if (failed > 0) {
    renderItems();
    btn.disabled = false; txt.textContent = 'Kirim Rak Aksesoris';
    showToast('❌ ' + failed + ' foto gagal diupload. Foto lain sudah aman — tekan Kirim lagi untuk mengulang yang gagal.');
    var firstErr = document.querySelector('.rak-item.err'); if (firstErr) firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  txt.textContent = '⏳ Menyimpan data...';
  try {
    var payload = {
      action: 'saveRakErafone', plantCode: _ef.store.code, storeName: _ef.store.name,
      items: visibleBrandList().map(function(it) {
        var s = _ef.st[it.key], has = rkHasPhoto(it.key);
        return { key: it.key, name: it.name, target: it.target, types: it.types, ok: s.ok, qty: rkQty(it),
                 selected: !!_ef.picked[it.key],
                 photoUrl: has ? s.url : '', fileId: has ? s.fileId : '', meta: has ? s.meta : null,
                 gudang: !!s.gudang, gudangQty: s.gudang ? (parseInt(s.gudangQty, 10) || 0) : 0 };
      }),
      wall: _ef.wall.filter(function(w) { return w.url; }).map(function(w) {
        return { photoUrl: w.url, fileId: w.fileId, meta: w.meta };
      })
    };
    var r2 = await fetch(CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload) });
    var j2 = JSON.parse(await r2.text());
    if (j2.status !== 'success') throw new Error(rkServerMsg(j2.message, 'Gagal menyimpan'));

    _efSubmitted = true;
    document.getElementById('success-sub').textContent =
      _ef.store.name + ' · ' + j2.fotoCount + ' foto brand · ' + wallCount() + ' foto wall · Qty display ' + j2.qtyActual + '/' + j2.qtyTarget + ' unit';
    document.getElementById('success-overlay').style.display = 'flex';
    if (typeof flowInjectNextButton === 'function') flowInjectNextButton('.success-actions');
    updateProgress(4);
    renderItems();
  } catch (err) {
    showToast('❌ ' + err.message + '. Foto sudah terupload — tekan Kirim lagi.');
  }
  btn.disabled = false; txt.textContent = 'Kirim Rak Aksesoris';
}

// Apps Script versi lama tidak mengenal action Rak Erafone dan menjawab "Plant Code kosong" (jalur submit LDU).
function rkServerMsg(msg, fallback) {
  if (/Plant Code kosong|Sheet tidak ditemukan/i.test(msg || '')) return 'Server belum diperbarui (Code.gs terbaru belum di-deploy di Apps Script). Hubungi admin.';
  return msg || fallback;
}

function closeSuccess() {
  document.getElementById('success-overlay').style.display = 'none';
}

function resetForm() {
  _ef.store = null; _ef.items = []; _ef.picked = {}; _ef.alloc = null; _ef.showAll = false; _ef.st = {}; _ef.wall = []; _efSubmitted = false;
  document.getElementById('input-plant-code').value = '';
  document.getElementById('verify-result').style.display = 'none';
  document.getElementById('store-info').style.display = 'none';
  document.getElementById('prev-submit-banner').style.display = 'none';
  document.getElementById('pick-carry-banner').style.display = 'none';
  document.getElementById('success-overlay').style.display = 'none';
  document.getElementById('brand-chips').innerHTML = '';
  document.getElementById('bp-count').textContent = '0 brand dipilih';
  document.getElementById('pick-badge').textContent = '0 / 0 dipilih';
  document.getElementById('rak-list').innerHTML = '<div class="cl-empty">Verifikasi Plant Code terlebih dahulu</div>';
  document.getElementById('submit-summary').innerHTML = '';
  document.getElementById('wall-badge').textContent = '0 / ' + WALL_MAX + ' foto';
  lockSteps();
  renderWall();
  updateProgress(1);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showVerifyError(msg) {
  var el = document.getElementById('verify-result');
  el.className = 'verify-result verify-error';
  el.innerHTML = '⚠️ ' + msg;
  el.style.display = 'block';
  document.getElementById('store-info').style.display = 'none';
}

function unlockSteps() {
  document.getElementById('step-pick').classList.remove('form-card--disabled');
  document.getElementById('step-items').classList.remove('form-card--disabled');
  document.getElementById('step-wall').classList.remove('form-card--disabled');
  document.getElementById('step-submit').classList.remove('form-card--disabled');
  document.getElementById('btn-submit').disabled = false;
}
function lockSteps() {
  document.getElementById('step-pick').classList.add('form-card--disabled');
  document.getElementById('step-items').classList.add('form-card--disabled');
  document.getElementById('step-wall').classList.add('form-card--disabled');
  document.getElementById('step-submit').classList.add('form-card--disabled');
  document.getElementById('btn-submit').disabled = true;
  _ef.store = null;
}

function updateProgress(step) {
  var pct = step === 1 ? 10 : step === 2 ? 40 : step === 3 ? 70 : 100;
  var bar = document.getElementById('progress-bar');
  if (bar) bar.style.width = pct + '%';
}

function showToast(msg) {
  var toast = document.getElementById('error-toast'), el = document.getElementById('error-toast-msg');
  if (!toast) return;
  el.textContent = msg;
  toast.style.display = 'flex';
  clearTimeout(showToast._t);
  showToast._t = setTimeout(function() { toast.style.display = 'none'; }, 5000);
}
