// assets/js/wallbay.js — ERA-PLANOGRAM Input Foto Wallbay
// Requires: config.js, exifr, foto-upload.js (pakai renderFotoTypeZone, onFotoSelect,
//           uploadAllFotos, saveFotoUrlsToSheet, getFotoCount, _fotoData, toggleFotoAccordion).
// Berdiri sendiri dari checklist LDU di submit.html — toko bisa submit foto Wallbay saja
// tanpa mencentang device LDU. Tetap pakai baris Sheet bulan berjalan yang sama (kolom
// <Brand>_Wallbay_Foto / <Brand>_Wallbay2_Foto) supaya wallbay-dashboard.js tetap bisa baca.
//
// Urutan submit WAJIB: action=submit dulu (memastikan baris bulan ini ada & Status=Submitted),
// baru upload foto + saveFotoUrls — backend saveFotoUrls menolak kalau baris bulan ini
// belum ada (lihat Code.gs saveFotoUrls).

var WB_BRANDS   = CONFIG.BRAND_WALLBAY_COLUMNS; // 12 brand compliance Wallbay
var _wbStore    = null;  // { code, name, region }
var _wbExisting = {};    // brand -> { foto1, foto2, lebar, tinggi } dari submit bulan ini
var _wbSize     = {};    // brand -> { lebar, tinggi } yang baru diisi/diubah user sesi ini
var _wbSubmitted = false;
var _wbAreas    = {};    // assets/data/store-areas.json — sama dipakai wallbay-dashboard.js

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function wbMonthNow() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function wbFileId(url) {
  var m = String(url || '').match(/\/d\/([^\/?]+)/);
  return m ? m[1] : '';
}

document.addEventListener('DOMContentLoaded', function() {
  updateProgress(1);
  fetch('assets/data/store-areas.json')
    .then(function(r) { return r.json(); })
    .then(function(data) { _wbAreas = data || {}; })
    .catch(function() { /* opsional */ });
  var pc = document.getElementById('input-plant-code');
  pc.addEventListener('keydown', function(ev) {
    if (ev.key === 'Enter') verifyPlantCode();
    this.value = this.value.toUpperCase();
  });
  window.addEventListener('beforeunload', function(ev) {
    if (!_wbSubmitted && typeof getFotoCount === 'function' && getFotoCount() > 0) {
      ev.preventDefault(); ev.returnValue = '';
    }
  });
  if (typeof flowAutoStart === 'function') flowAutoStart(verifyPlantCode, function() { return true; });
});

// ── Step 1: verifikasi Plant Code (berlaku untuk semua toko, bukan hanya Erafone) ──
function verifyPlantCode() {
  var input     = document.getElementById('input-plant-code');
  var plantCode = (input.value || '').trim().toUpperCase();
  if (!plantCode) { showVerifyError('Masukkan Plant Code terlebih dahulu.'); return; }

  var btn = document.getElementById('btn-verify');
  btn.disabled = true; btn.textContent = '⏳';
  document.getElementById('verify-result').style.display = 'none';
  document.getElementById('store-info').style.display = 'none';

  var url = new URL(CONFIG.API_URL);
  url.searchParams.set('store', plantCode);
  fetch(url.toString())
    .then(function(r) { return r.json(); })
    .then(function(json) {
      btn.disabled = false; btn.textContent = 'Verifikasi';
      if (json.status !== 'success' || !Array.isArray(json.data) || json.data.length === 0) {
        showVerifyError('Plant Code <strong>' + escHtml(plantCode) + '</strong> tidak ditemukan.');
        lockSteps();
        return;
      }
      onStoreVerified(json.data[0], plantCode);
    })
    .catch(function() {
      btn.disabled = false; btn.textContent = 'Verifikasi';
      showVerifyError('Gagal menghubungi server. Cek koneksi dan coba lagi.');
    });
}

function onStoreVerified(row, plantCodeInput) {
  var plantCode = (row['Plant Code'] || plantCodeInput).toString().trim().toUpperCase() || plantCodeInput;
  var storeName = row['Store Name'] || plantCode;
  var region    = _wbAreas[plantCode] || row['Region'] || '-';

  _wbStore     = { code: plantCode, name: storeName, region: region };
  _wbSubmitted = false;
  _wbExisting  = {};
  _wbSize      = {};
  WB_BRANDS.forEach(function(b) { _wbExisting[b] = { foto1: '', foto2: '', lebar: '', tinggi: '' }; });

  document.getElementById('info-store-name').textContent  = storeName;
  document.getElementById('info-plant-code').textContent  = plantCode;
  document.getElementById('info-region').textContent      = region;

  var brandToko = CONFIG.detectBrandToko(storeName);
  var pill = document.getElementById('info-brand-pill');
  pill.textContent       = brandToko;
  pill.style.background  = (CONFIG.BRAND_TOKO_COLORS[brandToko] || '#64748b') + '22';
  pill.style.color       = CONFIG.BRAND_TOKO_COLORS[brandToko] || '#64748b';
  pill.style.borderColor = CONFIG.BRAND_TOKO_COLORS[brandToko] || '#64748b';

  document.getElementById('store-info').style.display  = 'flex';
  document.getElementById('verify-result').style.display = 'none';

  buildAccordion();
  unlockSteps();
  updateSummary();
  loadExistingThisMonth(plantCode);
  updateProgress(2);

  setTimeout(function() {
    document.getElementById('step-foto').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 300);
}

// Ambil foto Wallbay yang sudah pernah diupload bulan ini (kalau ada), supaya kelihatan
// mana brand yang sudah lengkap dan tidak perlu diulang.
function loadExistingThisMonth(plantCode) {
  var nowYM = wbMonthNow();
  var url = new URL(CONFIG.API_URL);
  url.searchParams.set('store', plantCode);
  url.searchParams.set('month', nowYM);
  fetch(url.toString())
    .then(function(r) { return r.json(); })
    .then(function(json) {
      if (!_wbStore || _wbStore.code !== plantCode) return; // toko sudah diganti
      if (json.status !== 'success' || !json.data || !json.data.length || json.activeMonth !== nowYM) return;
      var row = json.data[0];
      var any = false;
      WB_BRANDS.forEach(function(b) {
        var f1 = row[b + '_Wallbay_Foto']  || '';
        var f2 = row[b + '_Wallbay2_Foto'] || '';
        var lebar  = row[b + '_Wallbay_Lebar']  || '';
        var tinggi = row[b + '_Wallbay_Tinggi'] || '';
        _wbExisting[b] = { foto1: f1, foto2: f2, lebar: lebar, tinggi: tinggi };
        if (f1 || f2) any = true;
      });
      if (any) showPrevBanner();
      renderExistingThumbs();
      renderExistingSizes();
      updateSummary();
    })
    .catch(function() { /* offline: form tetap jalan tanpa prefill */ });
}

function showPrevBanner() {
  var el = document.getElementById('prev-submit-banner');
  if (!el) return;
  var done = WB_BRANDS.filter(function(b) { return _wbExisting[b].foto1 && _wbExisting[b].foto2; });
  el.style.display = 'flex';
  el.innerHTML = '<span style="font-size:16px">✅</span>' +
    '<div><strong>Sudah ada foto Wallbay bulan ini</strong>' +
    '<div style="font-size:12px;margin-top:2px">' +
    (done.length ? 'Brand sudah lengkap 2 foto: <strong>' + done.map(escHtml).join(', ') + '</strong>. ' : '') +
    'Brand yang masih kosong bisa dilengkapi tanpa mengulang yang sudah ada.</div></div>';
}

// ── Step 2: accordion 12 brand, masing-masing ukuran (Lebar x Tinggi) + 2 slot foto Wallbay ──
function buildAccordion() {
  var container = document.getElementById('foto-accordion');
  _fotoData = {};
  container.innerHTML = WB_BRANDS.map(function(brand) {
    var key = brand.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
    return '<div class="foto-brand-item" id="fbi-' + key + '" style="margin-bottom:10px">' +
      '<div class="foto-brand-header" onclick="toggleFotoAccordion(\'' + key + '\')">' +
        '<span class="foto-brand-name">' + escHtml(brand) + '</span>' +
        '<span id="fbadge-' + key + '" class="foto-badge-zero">0 foto</span>' +
      '</div>' +
      '<div class="foto-brand-body" id="fbbody-' + key + '" style="display:block">' +
        '<div class="wb-size-row">' +
          '<div class="wb-size-field">' +
            '<label class="field-label" for="wbsize-' + key + '-lebar">Lebar (cm)</label>' +
            '<input type="number" min="0" inputmode="decimal" class="field-input wb-size-input" ' +
              'id="wbsize-' + key + '-lebar" placeholder="mis. 300" ' +
              'oninput="setWbSize(\'' + brand.replace(/'/g, "\\'") + '\',\'lebar\',this.value)">' +
          '</div>' +
          '<div class="wb-size-field">' +
            '<label class="field-label" for="wbsize-' + key + '-tinggi">Tinggi (cm)</label>' +
            '<input type="number" min="0" inputmode="decimal" class="field-input wb-size-input" ' +
              'id="wbsize-' + key + '-tinggi" placeholder="mis. 200" ' +
              'oninput="setWbSize(\'' + brand.replace(/'/g, "\\'") + '\',\'tinggi\',this.value)">' +
          '</div>' +
        '</div>' +
        '<div class="foto-row-pair">' +
          renderFotoTypeZone(brand, 'Wallbay', '1') +
          renderFotoTypeZone(brand, 'Wallbay2', '2') +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function setWbSize(brand, which, val) {
  if (!_wbSize[brand]) _wbSize[brand] = { lebar: '', tinggi: '' };
  _wbSize[brand][which] = (val || '').trim();
  updateSummary();
}

// Isi input Lebar/Tinggi dari data submit bulan ini, kecuali user sudah mengetik nilai baru.
function renderExistingSizes() {
  WB_BRANDS.forEach(function(brand) {
    var key = brand.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
    var existing = _wbExisting[brand] || {};
    [['lebar', existing.lebar], ['tinggi', existing.tinggi]].forEach(function(pair) {
      var which = pair[0], val = pair[1];
      if (!val) return;
      if (_wbSize[brand] && _wbSize[brand][which]) return; // sudah diketik user, jangan ditimpa
      var input = document.getElementById('wbsize-' + key + '-' + which);
      if (input) input.value = val;
    });
  });
}

// Tandai slot yang sudah ada fotonya dari submit bulan ini (sebelum ada pilihan foto baru).
function renderExistingThumbs() {
  WB_BRANDS.forEach(function(brand) {
    [['foto1', 'Wallbay'], ['foto2', 'Wallbay2']].forEach(function(pair) {
      var url = _wbExisting[brand][pair[0]];
      if (!url) return;
      var safeKey = brand.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
      var key     = safeKey + '_' + pair[1];
      if (_fotoData[brand + '_' + pair[1]]) return; // foto baru sudah dipilih user, jangan ditimpa
      var thumbEl = document.getElementById('fthumb-' + key);
      var infoEl  = document.getElementById('finfo-' + key);
      var fid = wbFileId(url);
      if (thumbEl) {
        thumbEl.innerHTML = fid
          ? '<img src="https://drive.google.com/thumbnail?id=' + fid + '&sz=w300" alt="">'
          : '<span class="thumb-placeholder">✅</span>';
      }
      if (infoEl) { infoEl.style.color = '#15803d'; infoEl.textContent = '✅ Sudah ada — pilih foto baru untuk ganti'; }
    });
  });
}

// ── Step 3: ringkasan + gating submit ──
function updateSummary() {
  if (!_wbStore) return;
  var totalSlots = WB_BRANDS.length * 2;
  var filledSlots = 0, completeBrands = 0, missing = [];

  var sizedBrands = 0;
  WB_BRANDS.forEach(function(brand) {
    var has1 = !!_fotoData[brand + '_Wallbay']  || !!_wbExisting[brand].foto1;
    var has2 = !!_fotoData[brand + '_Wallbay2'] || !!_wbExisting[brand].foto2;
    filledSlots += (has1 ? 1 : 0) + (has2 ? 1 : 0);
    if (has1 && has2) completeBrands++;
    else missing.push(brand + (has1 || has2 ? ' (1 foto lagi)' : ' (belum ada)'));

    var sz = _wbSize[brand] || {};
    var lebar  = sz.lebar  || _wbExisting[brand].lebar  || '';
    var tinggi = sz.tinggi || _wbExisting[brand].tinggi || '';
    if (lebar && tinggi) sizedBrands++;
  });

  var newCount = (typeof getFotoCount === 'function') ? getFotoCount() : 0;

  document.getElementById('submit-summary').innerHTML =
    '<div class="summary-row"><div class="summary-label">Toko</div>' +
      '<div class="summary-value"><strong>' + escHtml(_wbStore.name) + '</strong></div></div>' +
    '<div class="summary-row"><div class="summary-label">Plant Code</div>' +
      '<div class="summary-value"><code>' + escHtml(_wbStore.code) + '</code></div></div>' +
    '<div class="summary-row"><div class="summary-label">Slot Foto Terisi</div>' +
      '<div class="summary-value"><strong style="font-size:18px;color:var(--blue)">' + filledSlots + '</strong> dari ' + totalSlots +
      (newCount ? ' <span style="color:var(--gray-400);font-size:12px">(' + newCount + ' foto baru akan diupload)</span>' : '') +
      '</div></div>' +
    '<div class="summary-row"><div class="summary-label">Brand Lengkap</div>' +
      '<div class="summary-value"><strong>' + completeBrands + ' / ' + WB_BRANDS.length + '</strong> brand (2 foto)</div></div>' +
    '<div class="summary-row"><div class="summary-label">Ukuran Terisi</div>' +
      '<div class="summary-value"><strong>' + sizedBrands + ' / ' + WB_BRANDS.length + '</strong> brand (Lebar &amp; Tinggi)</div></div>' +
    '<div class="summary-row"><div class="summary-label">Belum Lengkap</div><div class="summary-value">' +
      (missing.length
        ? '<div class="rak-miss">' + missing.map(function(m) { return '<span>' + escHtml(m) + '</span>'; }).join('') + '</div>'
        : '<span style="color:#15803d;font-weight:600">Semua brand lengkap 🎉</span>') +
      '</div></div>';

  var badge = document.getElementById('wb-total-badge');
  if (badge) {
    badge.textContent = filledSlots + ' / ' + totalSlots + ' foto';
    badge.classList.toggle('badge-has-value', filledSlots > 0);
  }
}

// foto-upload.js memanggil updateFotoBadge(brand) generik tiap kali ada foto baru dipilih —
// kaitkan ke updateSummary supaya ringkasan Step 3 & badge total ikut berubah live.
var _origUpdateFotoBadge = updateFotoBadge;
updateFotoBadge = function(brand) {
  _origUpdateFotoBadge(brand);
  updateSummary();
};

// ── Submit: action=submit dulu (bikin/pastikan baris bulan ini ada), baru upload foto ──
async function submitWallbay() {
  if (!_wbStore) { showToast('Verifikasi Plant Code terlebih dahulu.'); return; }
  var hasNewFoto = getFotoCount() > 0;
  var hasNewSize = Object.keys(_wbSize).some(function(b) {
    var s = _wbSize[b];
    return s && (s.lebar || s.tinggi);
  });
  if (!hasNewFoto && !hasNewSize) {
    showToast('⚠️ Belum ada foto atau ukuran diisi. Lengkapi minimal salah satu sebelum mengirim.');
    return;
  }

  var btn = document.getElementById('btn-submit');
  var txt = document.getElementById('btn-submit-text');
  btn.disabled = true;
  txt.textContent = '⏳ Menyimpan submit...';

  var submitUrl = new URL(CONFIG.API_URL);
  submitUrl.searchParams.set('action', 'submit');
  submitUrl.searchParams.set('store', _wbStore.code);
  submitUrl.searchParams.set('storeName', _wbStore.name);

  try {
    var r = await fetch(submitUrl.toString());
    var j = await r.json();
    if (j.status !== 'success') throw new Error(j.message || 'Gagal menyimpan submit');
  } catch (err) {
    btn.disabled = false; txt.textContent = 'Kirim Foto Wallbay';
    showToast('Gagal menghubungi server: ' + err.message);
    return;
  }

  var fotoMap = {};
  if (hasNewFoto) {
    txt.textContent = '⏳ Mengupload foto...';
    fotoMap = await uploadAllFotos(_wbStore.code, _wbStore.name);
  }
  var uploadedCount = Object.keys(fotoMap).filter(function(k) { return !/_Meta$/.test(k); }).length;

  // Gabungkan ukuran (Lebar/Tinggi) yang diisi/diubah ke payload yang sama — tetap bisa
  // dikirim walau tidak ada foto baru, misal cuma mau update ukuran display.
  var sizeCount = 0;
  WB_BRANDS.forEach(function(brand) {
    var s = _wbSize[brand];
    if (!s) return;
    if (s.lebar)  { fotoMap[brand + '_Wallbay_Lebar']  = s.lebar;  sizeCount++; }
    if (s.tinggi) { fotoMap[brand + '_Wallbay_Tinggi'] = s.tinggi; }
  });

  if (Object.keys(fotoMap).length > 0) {
    txt.textContent = '⏳ Menyimpan data...';
    await saveFotoUrlsToSheet(_wbStore.code, fotoMap);
  }

  // Pindahkan foto & ukuran yang baru dikirim ke _wbExisting supaya ringkasan & thumbnail akurat
  Object.keys(fotoMap).forEach(function(colName) {
    var mFoto = colName.match(/^(.+)_(Wallbay2?)_Foto$/);
    if (mFoto) {
      var brand = mFoto[1], type = mFoto[2];
      if (!_wbExisting[brand]) _wbExisting[brand] = { foto1: '', foto2: '', lebar: '', tinggi: '' };
      if (type === 'Wallbay') _wbExisting[brand].foto1 = fotoMap[colName];
      else _wbExisting[brand].foto2 = fotoMap[colName];
      return;
    }
    var mSize = colName.match(/^(.+)_Wallbay_(Lebar|Tinggi)$/);
    if (mSize) {
      var sBrand = mSize[1];
      if (!_wbExisting[sBrand]) _wbExisting[sBrand] = { foto1: '', foto2: '', lebar: '', tinggi: '' };
      _wbExisting[sBrand][mSize[2].toLowerCase()] = fotoMap[colName];
    }
  });
  _fotoData = {};
  _wbSize   = {};
  renderExistingThumbs();
  renderExistingSizes();
  updateSummary();

  btn.disabled = false; txt.textContent = 'Kirim Foto Wallbay';
  _wbSubmitted = true;

  document.getElementById('success-sub').textContent = _wbStore.name + ' · ' + uploadedCount + ' foto' +
    (sizeCount ? ' · ' + sizeCount + ' ukuran brand diperbarui' : '') + ' terkirim';
  document.getElementById('success-overlay').style.display = 'flex';
  if (typeof flowInjectNextButton === 'function') flowInjectNextButton('.success-actions');
  updateProgress(4);
}

function closeSuccess() {
  document.getElementById('success-overlay').style.display = 'none';
}

function resetForm() {
  _wbStore = null; _wbExisting = {}; _wbSize = {}; _wbSubmitted = false; _fotoData = {};
  document.getElementById('input-plant-code').value = '';
  document.getElementById('verify-result').style.display   = 'none';
  document.getElementById('store-info').style.display      = 'none';
  document.getElementById('prev-submit-banner').style.display = 'none';
  document.getElementById('success-overlay').style.display = 'none';
  document.getElementById('foto-accordion').innerHTML = '';
  document.getElementById('submit-summary').innerHTML = '';
  lockSteps();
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
  document.getElementById('step-foto').classList.remove('form-card--disabled');
  document.getElementById('step-submit').classList.remove('form-card--disabled');
  document.getElementById('btn-submit').disabled = false;
  var pdfBtn = document.getElementById('btn-export-pdf');
  if (pdfBtn) pdfBtn.disabled = false;
}
function lockSteps() {
  document.getElementById('step-foto').classList.add('form-card--disabled');
  document.getElementById('step-submit').classList.add('form-card--disabled');
  document.getElementById('btn-submit').disabled = true;
  var pdfBtn = document.getElementById('btn-export-pdf');
  if (pdfBtn) pdfBtn.disabled = true;
  _wbStore = null;
}

function updateProgress(step) {
  var pct = step === 1 ? 10 : step === 2 ? 50 : step === 3 ? 80 : 100;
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

// ── Export PDF Wallbay ────────────────────────────────────────────────────────
var WB_PDF_W = 1920, WB_PDF_H = 1080, WB_PDF_BLUE = '#0a4fb0';

function wbCgPath(ctx, x, y, w, h, r) {
  var rv = typeof r === 'number' ? r : 0;
  ctx.beginPath();
  ctx.moveTo(x + rv, y);
  ctx.lineTo(x + w - rv, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rv);
  ctx.lineTo(x + w, y + h - rv);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rv, y + h);
  ctx.lineTo(x + rv, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rv);
  ctx.lineTo(x, y + rv);
  ctx.quadraticCurveTo(x, y, x + rv, y);
  ctx.closePath();
}

function wbCgLoadImg(url) {
  return new Promise(function(resolve) {
    function tryLoad(tries) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var tid = setTimeout(function() { img.src = ''; resolve(null); }, 25000);
      img.onload  = function() { clearTimeout(tid); resolve(img); };
      img.onerror = function() {
        clearTimeout(tid);
        if (tries > 0) setTimeout(function() { tryLoad(tries - 1); }, 1000);
        else resolve(null);
      };
      img.src = url;
    }
    tryLoad(1);
  });
}

function wbCgCover(ctx, img, x, y, w, h) {
  var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  var scale = Math.max(w / iw, h / ih);
  var sw = iw * scale, sh = ih * scale;
  ctx.drawImage(img, x + (w - sw) / 2, y + (h - sh) / 2, sw, sh);
}

async function buildWallbayPageCanvas(pageBrands, pageNum, totalPages) {
  var FONT = 'Inter, -apple-system, "Segoe UI", Arial, sans-serif';
  var COLS = 3, GAP = 12, PAD = 24, titleH = 64, HEAD = 54;

  // Collect brand data
  var items = pageBrands.map(function(b) {
    var ex = _wbExisting[b] || {};
    var sz = _wbSize[b] || {};
    return {
      brand:  b,
      lebar:  sz.lebar  || ex.lebar  || '',
      tinggi: sz.tinggi || ex.tinggi || '',
      url1:   ex.foto1  || '',
      url2:   ex.foto2  || '',
      img1:   null,
      img2:   null
    };
  });

  // Load images in parallel
  await Promise.all(items.map(async function(item) {
    var tasks = [];
    if (item.url1) {
      var fid1 = wbFileId(item.url1);
      if (fid1) tasks.push(wbCgLoadImg('https://lh3.googleusercontent.com/d/' + encodeURIComponent(fid1) + '=w800').then(function(img) { item.img1 = img; }));
    }
    if (item.url2) {
      var fid2 = wbFileId(item.url2);
      if (fid2) tasks.push(wbCgLoadImg('https://lh3.googleusercontent.com/d/' + encodeURIComponent(fid2) + '=w800').then(function(img) { item.img2 = img; }));
    }
    return Promise.all(tasks);
  }));

  var canvas = document.createElement('canvas');
  canvas.width = WB_PDF_W; canvas.height = WB_PDF_H;
  var ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#eef2f7'; ctx.fillRect(0, 0, WB_PDF_W, WB_PDF_H);

  // Title bar
  var pgSuffix = totalPages > 1 ? '  (' + pageNum + '/' + totalPages + ')' : '';
  var title = '(' + _wbStore.code + ') ' + _wbStore.name + ' — Wallbay' + pgSuffix;
  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var now = new Date();
  var monthLabel = months[now.getMonth()] + ' ' + now.getFullYear();
  ctx.font = '800 30px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  var tw = Math.min(WB_PDF_W - 60, Math.round(ctx.measureText(title).width) + 100);
  wbCgPath(ctx, (WB_PDF_W - tw) / 2, PAD, tw, titleH, 12);
  ctx.fillStyle = WB_PDF_BLUE; ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(title, WB_PDF_W / 2, PAD + titleH / 2 + 1, tw - 40);
  // Month label top-right
  ctx.font = '600 20px ' + FONT; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(monthLabel, WB_PDF_W - PAD - 10, PAD + titleH / 2 + 1);

  // Grid layout
  var rows = Math.ceil(items.length / COLS);
  var gridTop = PAD + titleH + 12;
  var gridBot = WB_PDF_H - PAD - 10;
  var fh = Math.floor((gridBot - gridTop - (rows - 1) * GAP) / rows);
  var fw = Math.floor((WB_PDF_W - 2 * PAD - (COLS - 1) * GAP) / COLS);

  // Photo sizing (portrait 3:4)
  var photoAreaH = fh - HEAD;
  var vertPad = 8;
  var photoH = photoAreaH - vertPad * 2;
  var photoW = Math.floor(photoH * 3 / 4);
  var horizGap = 10;
  var totalPhotoW = photoW * 2 + horizGap;
  if (totalPhotoW > fw - 8) {
    photoW = Math.floor((fw - 8 - horizGap) / 2);
    photoH = Math.floor(photoW * 4 / 3);
  }
  totalPhotoW = photoW * 2 + horizGap;

  items.forEach(function(item, i) {
    var row = Math.floor(i / COLS);
    var col = i % COLS;
    var inRow = Math.min(COLS, items.length - row * COLS);
    var rowW = inRow * fw + (inRow - 1) * GAP;
    var x = Math.round((WB_PDF_W - rowW) / 2 + col * (fw + GAP));
    var y = gridTop + row * (fh + GAP);

    // Card background
    wbCgPath(ctx, x, y, fw, fh, 10);
    ctx.fillStyle = WB_PDF_BLUE; ctx.fill();

    // Brand name
    ctx.font = '700 20px ' + FONT; ctx.fillStyle = '#fff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(item.brand.toUpperCase(), x + fw / 2, y + 20, fw - 20);

    // Dimensions
    var dimText = (item.lebar && item.tinggi)
      ? item.lebar + ' × ' + item.tinggi + ' cm'
      : (item.lebar ? 'L: ' + item.lebar + ' cm' : (item.tinggi ? 'T: ' + item.tinggi + ' cm' : 'Ukuran belum diisi'));
    var dimColor = (item.lebar && item.tinggi) ? '#7dd3fc' : 'rgba(255,255,255,0.45)';
    ctx.font = '600 15px ' + FONT; ctx.fillStyle = dimColor;
    ctx.fillText(dimText, x + fw / 2, y + 42, fw - 20);

    // 2 photos side by side
    var photoY = y + HEAD + vertPad + Math.floor((photoAreaH - vertPad * 2 - photoH) / 2);
    var photo1X = x + Math.floor((fw - totalPhotoW) / 2);
    var photo2X = photo1X + photoW + horizGap;

    [[photo1X, item.img1, 'Foto 1'], [photo2X, item.img2, 'Foto 2']].forEach(function(slot) {
      var px = slot[0], pimg = slot[1], plabel = slot[2];
      ctx.save();
      wbCgPath(ctx, px, photoY, photoW, photoH, 6);
      ctx.clip();
      if (pimg) {
        wbCgCover(ctx, pimg, px, photoY, photoW, photoH);
      } else {
        ctx.fillStyle = '#1e3a8a'; ctx.fillRect(px, photoY, photoW, photoH);
        ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.font = '500 12px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(plabel, px + photoW / 2, photoY + photoH / 2);
      }
      ctx.restore();
    });

    // Small "F1" / "F2" label above photos
    ctx.font = '600 11px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('F1', photo1X + photoW / 2, photoY - 2);
    ctx.fillText('F2', photo2X + photoW / 2, photoY - 2);
  });

  return canvas;
}

async function exportWallbayPdf() {
  if (!window.jspdf) { showToast('❌ Pustaka PDF belum termuat. Muat ulang halaman.'); return; }
  if (!_wbStore)     { showToast('⚠️ Verifikasi Plant Code terlebih dahulu.'); return; }

  var withData = WB_BRANDS.filter(function(b) {
    var ex = _wbExisting[b] || {};
    return ex.foto1 || ex.foto2;
  });
  if (!withData.length) {
    showToast('⚠️ Belum ada foto Wallbay untuk toko ini. Submit terlebih dahulu.');
    return;
  }

  var btn = document.getElementById('btn-export-pdf');
  var origText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Memproses PDF...'; }

  try {
    var PER_PAGE = 6; // 3 cols × 2 rows
    var pages = [];
    for (var i = 0; i < withData.length; i += PER_PAGE) pages.push(withData.slice(i, i + PER_PAGE));

    var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'px', format: [WB_PDF_W, WB_PDF_H], compress: true });
    for (var p = 0; p < pages.length; p++) {
      var canvas = await buildWallbayPageCanvas(pages[p], p + 1, pages.length);
      if (p > 0) doc.addPage();
      doc.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, WB_PDF_W, WB_PDF_H);
    }

    var d = new Date();
    var ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    doc.save('ERA-PLANOGRAM-WALLBAY-' + _wbStore.code + '_' + ymd + '.pdf');
    showToast('✅ PDF tersimpan (' + pages.length + ' hal., ' + withData.length + ' brand ada foto)');
  } catch (err) {
    showToast('❌ Export PDF gagal: ' + err.message);
    console.error(err);
  }

  if (btn) { btn.disabled = false; btn.textContent = origText; }
}
