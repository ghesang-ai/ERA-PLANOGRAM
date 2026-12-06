// assets/js/store-detail.js
// Requires: CONFIG (config.js), exportStoreExcel (export.js)

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function parseFotoMeta(raw) {
  if (!raw) return null;
  try {
    var m = JSON.parse(raw);
    return (m && typeof m.lat === 'number' && typeof m.lng === 'number') ? m : null;
  } catch (e) { return null; }
}

function formatMetaDate(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  var days   = ['Min','Sen','Sel','Rab','Kam','Jum','Sab'];
  var months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  var hh = String(d.getHours()).padStart(2, '0');
  var mm = String(d.getMinutes()).padStart(2, '0');
  return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear() + ' · ' + hh + '.' + mm;
}

// HTML kecil di bawah tiap thumbnail foto: tanggal ambil, device, dan lokasi (link Google Maps).
function fotoMetaHtml(meta) {
  if (!meta) return '';
  var mapUrl = 'https://maps.google.com/?q=' + meta.lat + ',' + meta.lng;
  var addr = meta.address || (meta.lat.toFixed(5) + ', ' + meta.lng.toFixed(5));
  return '<div class="foto-meta">' +
    (meta.takenAt ? '<div class="foto-meta-row">🕒 ' + escHtml(formatMetaDate(meta.takenAt)) + '</div>' : '') +
    (meta.device && meta.device !== 'Unknown device' ? '<div class="foto-meta-row">📱 ' + escHtml(meta.device) + '</div>' : '') +
    '<div class="foto-meta-row">📍 <a href="' + escHtml(mapUrl) + '" target="_blank" rel="noopener">' + escHtml(addr) + '</a></div>' +
  '</div>';
}

window._eraAllData  = [];
var _deviceData     = null;  // full ldu-devices.json
var _currentPlant   = null;
var _currentMonth   = '';

async function loadDeviceData() {
  try {
    var res = await fetch('assets/data/ldu-devices.json');
    _deviceData = await res.json();
  } catch (e) { console.warn('Device data unavailable', e); }
}

function openDeviceModal(brand, row) {
  var modal     = document.getElementById('device-modal');
  var titleEl   = document.getElementById('modal-brand-title');
  var subEl     = document.getElementById('modal-brand-sub');
  var listEl    = document.getElementById('modal-device-list');
  var statusRow = document.getElementById('modal-status-row');
  var fotoRow   = document.getElementById('modal-foto-row');

  var brandUpper = brand.toUpperCase();
  var devices = [];
  if (_deviceData && _currentPlant && _deviceData[_currentPlant]) {
    devices = (_deviceData[_currentPlant].devices || []).filter(function(d) {
      return (d.brand || '').toUpperCase() === brandUpper;
    });
  }

  titleEl.textContent = brand.toUpperCase() + ' — ' + (devices.length > 0 ? devices.length + ' device' : 'tidak ada data');
  subEl.textContent   = _deviceData && _currentPlant && _deviceData[_currentPlant]
    ? _deviceData[_currentPlant].storeName || _currentPlant
    : _currentPlant;

  // ── Status chips ──
  if (row) {
    var colBase   = brand;
    var nDisplay  = parseInt(row[colBase + '_Display'])      || 0;
    var nTidak    = parseInt(row[colBase + '_TidakDisplay']) || 0;
    var nRusak    = parseInt(row[colBase + '_Rusak'])        || 0;
    var hasStatus = nDisplay + nTidak + nRusak > 0;

    if (hasStatus) {
      statusRow.style.display = 'flex';
      statusRow.innerHTML =
        '<span style="font-size:12px;color:var(--gray-400);align-self:center;margin-right:4px">Status:</span>' +
        '<span class="summary-status-chip s-display">Display: <strong>' + nDisplay + '</strong></span>' +
        '<span class="summary-status-chip s-tidak">Tidak Display: <strong>' + nTidak + '</strong></span>' +
        '<span class="summary-status-chip s-rusak">Rusak: <strong>' + nRusak + '</strong></span>';
    } else {
      statusRow.style.display = 'none';
    }

    // ── Foto ──
    var lduFotoUrl   = row[brand + '_LDU_Foto']     || '';
    var ldu2FotoUrl  = row[brand + '_LDU2_Foto']    || '';
    var wallFotoUrl  = row[brand + '_Wallbay_Foto'] || '';
    var wall2FotoUrl = row[brand + '_Wallbay2_Foto']|| '';
    var lduMeta   = parseFotoMeta(row[brand + '_LDU_Meta']);
    var ldu2Meta  = parseFotoMeta(row[brand + '_LDU2_Meta']);
    var wallMeta  = parseFotoMeta(row[brand + '_Wallbay_Meta']);
    var wall2Meta = parseFotoMeta(row[brand + '_Wallbay2_Meta']);
    if (lduFotoUrl || ldu2FotoUrl || wallFotoUrl || wall2FotoUrl) {
      fotoRow.style.display = 'flex';
      function fotoThumb(url, label, meta) {
        if (!url) return '';
        var fileId = url.match(/\/d\/([^\/]+)/);
        var prev = fileId ? 'https://drive.google.com/thumbnail?id=' + fileId[1] + '&sz=w800' : url;
        return '<div style="flex:1;min-width:120px">' +
          '<a href="' + escHtml(url) + '" target="_blank" rel="noopener" style="text-decoration:none;display:block">' +
            '<div style="font-size:11px;color:var(--gray-400);margin-bottom:4px;font-weight:600">' + label + '</div>' +
            '<img src="' + escHtml(prev) + '" alt="' + escHtml(label) + '" ' +
                 'style="width:100%;max-height:160px;object-fit:cover;border-radius:8px;border:1px solid var(--gray-100)">' +
          '</a>' +
          fotoMetaHtml(meta) +
        '</div>';
      }
      fotoRow.innerHTML =
        fotoThumb(lduFotoUrl,   '📺 LDU Display 1', lduMeta) +
        fotoThumb(ldu2FotoUrl,  '📺 LDU Display 2', ldu2Meta) +
        fotoThumb(wallFotoUrl,  '🗂️ Wallbay 1', wallMeta) +
        fotoThumb(wall2FotoUrl, '🗂️ Wallbay 2', wall2Meta);
    } else {
      fotoRow.style.display = 'none';
    }
  } else {
    statusRow.style.display = 'none';
    fotoRow.style.display   = 'none';
  }

  // ── Device list ──
  if (devices.length === 0) {
    listEl.innerHTML = '<div class="modal-empty">Tidak ada data device untuk brand ini.<br><small>Data mungkin belum ada di file LDU Device.</small></div>';
  } else {
    listEl.innerHTML = devices.map(function(d, i) {
      return '<div class="modal-device-item">' +
        '<div class="modal-device-num">' + (i + 1) + '</div>' +
        '<div class="modal-device-info">' +
          '<div class="modal-device-name">' + escHtml(d.name) + '</div>' +
          '<div class="modal-device-sn">SN: ' + escHtml(d.sn || '-') + ' · ' + escHtml(d.status || '') + '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function _openModalWithRow(brand) {
  var row = window._eraAllData && window._eraAllData[0] ? window._eraAllData[0] : null;
  openDeviceModal(brand, row);
}

function closeDeviceModal(event) {
  if (event && event.target !== document.getElementById('device-modal')) return;
  document.getElementById('device-modal').style.display = 'none';
  document.body.style.overflow = '';
}

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') closeDeviceModal();
});

async function loadStoreDetail() {
  var params = new URLSearchParams(window.location.search);
  var plantCode = params.get('code');
  _currentPlant = plantCode;
  _currentMonth = params.get('month') || '';
  loadDeviceData();

  if (!plantCode) {
    document.getElementById('detail-content').innerHTML = '<p style="padding:20px;color:var(--red)">Plant Code tidak ditemukan di URL.</p>';
    return;
  }

  document.title = 'Detail Toko ' + plantCode + ' — ERA-PLANOGRAM';

  var exportBtn = document.getElementById('export-btn');
  if (exportBtn) exportBtn.disabled = true;

  try {
    var urlObj = new URL(CONFIG.API_URL);
    urlObj.searchParams.set('store', plantCode);
    if (_currentMonth) urlObj.searchParams.set('month', _currentMonth);
    var res  = await fetch(urlObj.toString());
    var json = await res.json();

    if (json.status !== 'success' || json.data.length === 0) {
      throw new Error('Data toko tidak ditemukan');
    }

    window._eraAllData = json.data;

    var row = json.data[0];
    renderStoreDetail(row, plantCode);

  } catch (err) {
    document.getElementById('detail-content').innerHTML =
      '<p style="padding:20px;color:var(--red)">⚠️ Gagal memuat data: ' + err.message + '</p>';
  }
}

function renderStoreDetail(row, plantCode) {
  var status     = row['Status'] || 'Pending';
  var badgeClass = status === 'Submitted' ? 'badge-green' : 'badge-red';
  var lastSubmit = CONFIG.formatDate(row['Last Submit']);
  var totalLDU   = CONFIG.calcTotalLDU(row);
  var brandToko  = CONFIG.detectBrandToko(row['Store Name']);

  document.getElementById('detail-header').innerHTML = '\
    <div class="detail-store-name">' + escHtml(row['Store Name'] || plantCode) + '</div>\
    <div class="detail-meta">\
      <span>📍 Plant Code: <strong>' + escHtml(plantCode) + '</strong></span>\
      <span>🏷️ Brand: <strong>' + escHtml(brandToko) + '</strong></span>\
      <span>🗺️ ' + escHtml(row['Region'] || '-') + '</span>\
      <span>Status: <span class="badge ' + badgeClass + '">' + escHtml(status) + '</span></span>\
      <span>Last Submit: <strong>' + escHtml(lastSubmit) + '</strong></span>\
      <span>Total LDU: <strong style="color:var(--blue)">' + totalLDU + ' unit</strong></span>\
    </div>';

  var gridHtml = CONFIG.BRAND_LDU_COLUMNS.map(function(col) {
    var val  = parseInt(row[col]) || 0;
    var zero = val === 0 ? ' zero' : '';
    var href = 'brand-detail.html?code=' + encodeURIComponent(plantCode) + '&brand=' + encodeURIComponent(col) + (_currentMonth ? '&month=' + encodeURIComponent(_currentMonth) : '');
    return '<a class="ldu-card ldu-card--clickable" href="' + href + '" style="text-decoration:none;color:inherit">' +
        '<div class="ldu-card-brand">' + escHtml(col) + '</div>' +
        '<div class="ldu-card-count' + zero + '">' + val + '</div>' +
        '<div class="ldu-card-hint">Tap untuk lihat detail</div>' +
      '</a>';
  }).join('');

  document.getElementById('ldu-grid').innerHTML = gridHtml;

  renderFotoTab(row);

  var invBtn = document.getElementById('inv-btn');
  if (invBtn) invBtn.href = 'inventory.html?code=' + encodeURIComponent(plantCode) + (_currentMonth ? '&month=' + encodeURIComponent(_currentMonth) : '');

  var exportBtn = document.getElementById('export-btn');
  if (exportBtn) {
    exportBtn.disabled = false;
    exportBtn.onclick = function() {
      exportStoreExcel(plantCode, row['Store Name']);
    };
  }

  var wbPdfBtn = document.getElementById('btn-wb-pdf');
  if (wbPdfBtn) {
    var hasWbFoto = CONFIG.BRAND_WALLBAY_COLUMNS.some(function(b) {
      return row[b + '_Wallbay_Foto'] || row[b + '_Wallbay2_Foto'];
    });
    if (hasWbFoto) {
      wbPdfBtn.disabled = false;
      wbPdfBtn.style.opacity = '1';
    }
  }
}

function setDetailTab(tab) {
  var lduSection  = document.getElementById('tab-ldu-section');
  var fotoSection = document.getElementById('tab-foto-section');
  var btnLdu      = document.getElementById('tab-btn-ldu');
  var btnFoto     = document.getElementById('tab-btn-foto');
  if (!lduSection || !fotoSection) return;

  if (tab === 'foto') {
    lduSection.style.display  = 'none';
    fotoSection.style.display = 'block';
    if (btnLdu)  btnLdu.classList.remove('active');
    if (btnFoto) btnFoto.classList.add('active');
  } else {
    lduSection.style.display  = 'block';
    fotoSection.style.display = 'none';
    if (btnLdu)  btnLdu.classList.add('active');
    if (btnFoto) btnFoto.classList.remove('active');
  }
}

function renderFotoTab(row) {
  var container = document.getElementById('foto-gallery-container');
  if (!container) return;

  // Collect brands that have any foto column (LDU, LDU2, Wallbay, Wallbay2)
  var brandFotoMap = {};
  Object.keys(row).forEach(function(col) {
    var m = col.match(/^(.+)_(LDU2|LDU|Wallbay2|Wallbay)_Foto$/);
    if (!m || !row[col]) return;
    var brand = m[1], type = m[2];
    if (!brandFotoMap[brand]) brandFotoMap[brand] = {};
    brandFotoMap[brand][type] = row[col];
  });
  var brandMetaMap = {};
  Object.keys(row).forEach(function(col) {
    var m = col.match(/^(.+)_(LDU2|LDU|Wallbay2|Wallbay)_Meta$/);
    if (!m || !row[col]) return;
    var brand = m[1], type = m[2];
    if (!brandMetaMap[brand]) brandMetaMap[brand] = {};
    brandMetaMap[brand][type] = parseFotoMeta(row[col]);
  });

  var brands = Object.keys(brandFotoMap);
  if (brands.length === 0) {
    container.innerHTML = '<div style="color:var(--gray-400);font-size:13px;padding:12px 0">Belum ada foto yang diupload untuk toko ini.</div>';
    return;
  }

  function imgHtml(url, label, meta) {
    if (!url) return '';
    var thumb = (function(u){ var m=u.match(/\/d\/([^\/]+)/); return m?'https://drive.google.com/thumbnail?id='+m[1]+'&sz=w600':u; })(url);
    return '<div class="foto-item-wrap">' +
      '<a href="' + escHtml(url) + '" target="_blank" rel="noopener" class="foto-img-frame">' +
        '<img src="' + escHtml(thumb) + '" alt="' + escHtml(label) + '" loading="lazy">' +
      '</a>' +
      fotoMetaHtml(meta) +
    '</div>';
  }

  container.className = 'foto-gallery';
  container.innerHTML = brands.map(function(brand) {
    var f = brandFotoMap[brand];
    var fm = brandMetaMap[brand] || {};
    var lduHtml  = (imgHtml(f['LDU'],  brand+' LDU 1', fm['LDU'])  || '') + (imgHtml(f['LDU2'],  brand+' LDU 2', fm['LDU2'])  || '');
    var wallHtml = (imgHtml(f['Wallbay'],brand+' WB 1', fm['Wallbay'])  || '') + (imgHtml(f['Wallbay2'],brand+' WB 2', fm['Wallbay2']) || '');
    return '<div class="foto-gallery-brand-card">' +
      '<div class="foto-gallery-brand-title">' + escHtml(brand) + '</div>' +
      (lduHtml  ? '<div class="foto-col-label ldu" style="margin:6px 0 4px">📺 LDU Display</div><div class="foto-cols">' + lduHtml + '</div>' : '') +
      (wallHtml ? '<div class="foto-col-label wall" style="margin:8px 0 4px">🗂️ Wallbay</div><div class="foto-cols">' + wallHtml + '</div>' : '') +
    '</div>';
  }).join('');
}

document.addEventListener('DOMContentLoaded', loadStoreDetail);

// ── Export PDF Wallbay dari store-detail ─────────────────────────────────────
var _SD_PDF_W = 1920, _SD_PDF_H = 1080, _SD_PDF_BLUE = '#0a4fb0';

function _sdCgPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function _sdLoadImg(url) {
  return new Promise(function(resolve) {
    function tryLoad(tries) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var tid = setTimeout(function() { img.src = ''; resolve(null); }, 25000);
      img.onload  = function() { clearTimeout(tid); resolve(img); };
      img.onerror = function() { clearTimeout(tid); if (tries > 0) setTimeout(function() { tryLoad(tries - 1); }, 1000); else resolve(null); };
      img.src = url;
    }
    tryLoad(1);
  });
}

function _sdCover(ctx, img, x, y, w, h) {
  var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  var scale = Math.max(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * scale) / 2, y + (h - ih * scale) / 2, iw * scale, ih * scale);
}

function _sdFileId(url) {
  var m = String(url || '').match(/\/d\/([^\/?]+)/);
  return m ? m[1] : '';
}

async function _sdBuildPage(pageBrands, row, pageNum, totalPages, storeName, plantCode) {
  var FONT = 'Inter, -apple-system, "Segoe UI", Arial, sans-serif';
  var COLS = 3, GAP = 12, PAD = 24, titleH = 64, HEAD = 54;

  var items = pageBrands.map(function(b) {
    return {
      brand:  b,
      lebar:  row[b + '_Wallbay_Lebar']  || '',
      tinggi: row[b + '_Wallbay_Tinggi'] || '',
      url1:   row[b + '_Wallbay_Foto']   || '',
      url2:   row[b + '_Wallbay2_Foto']  || '',
      img1:   null, img2: null
    };
  });

  await Promise.all(items.map(async function(item) {
    var tasks = [];
    if (item.url1) { var f1 = _sdFileId(item.url1); if (f1) tasks.push(_sdLoadImg('https://lh3.googleusercontent.com/d/' + encodeURIComponent(f1) + '=w800').then(function(i) { item.img1 = i; })); }
    if (item.url2) { var f2 = _sdFileId(item.url2); if (f2) tasks.push(_sdLoadImg('https://lh3.googleusercontent.com/d/' + encodeURIComponent(f2) + '=w800').then(function(i) { item.img2 = i; })); }
    return Promise.all(tasks);
  }));

  var canvas = document.createElement('canvas');
  canvas.width = _SD_PDF_W; canvas.height = _SD_PDF_H;
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = '#eef2f7'; ctx.fillRect(0, 0, _SD_PDF_W, _SD_PDF_H);

  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var now = new Date();
  var monthLabel = months[now.getMonth()] + ' ' + now.getFullYear();
  var pgSuffix = totalPages > 1 ? '  (' + pageNum + '/' + totalPages + ')' : '';
  var title = '(' + plantCode + ') ' + storeName + ' — Wallbay' + pgSuffix;

  ctx.font = '800 30px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  var tw = Math.min(_SD_PDF_W - 60, Math.round(ctx.measureText(title).width) + 100);
  _sdCgPath(ctx, (_SD_PDF_W - tw) / 2, PAD, tw, titleH, 12);
  ctx.fillStyle = _SD_PDF_BLUE; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(title, _SD_PDF_W / 2, PAD + titleH / 2 + 1, tw - 40);
  ctx.font = '600 20px ' + FONT; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.fillText(monthLabel, _SD_PDF_W - PAD - 10, PAD + titleH / 2 + 1);

  var rows = Math.ceil(items.length / COLS);
  var gridTop = PAD + titleH + 12, gridBot = _SD_PDF_H - PAD - 10;
  var fh = Math.floor((gridBot - gridTop - (rows - 1) * GAP) / rows);
  var fw = Math.floor((_SD_PDF_W - 2 * PAD - (COLS - 1) * GAP) / COLS);
  var photoAreaH = fh - HEAD, vertPad = 8;
  var photoH = photoAreaH - vertPad * 2;
  var photoW = Math.floor(photoH * 3 / 4);
  var horizGap = 10, totalPhotoW = photoW * 2 + horizGap;
  if (totalPhotoW > fw - 8) { photoW = Math.floor((fw - 8 - horizGap) / 2); photoH = Math.floor(photoW * 4 / 3); totalPhotoW = photoW * 2 + horizGap; }

  items.forEach(function(item, i) {
    var row2 = Math.floor(i / COLS), col = i % COLS;
    var inRow = Math.min(COLS, items.length - row2 * COLS);
    var rowW = inRow * fw + (inRow - 1) * GAP;
    var x = Math.round((_SD_PDF_W - rowW) / 2 + col * (fw + GAP));
    var y = gridTop + row2 * (fh + GAP);

    _sdCgPath(ctx, x, y, fw, fh, 10); ctx.fillStyle = _SD_PDF_BLUE; ctx.fill();

    ctx.font = '700 20px ' + FONT; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(item.brand.toUpperCase(), x + fw / 2, y + 20, fw - 20);

    var dimText = (item.lebar && item.tinggi) ? item.lebar + ' × ' + item.tinggi + ' cm'
                : (item.lebar ? 'L: ' + item.lebar + ' cm' : (item.tinggi ? 'T: ' + item.tinggi + ' cm' : 'Ukuran belum diisi'));
    ctx.font = '600 15px ' + FONT; ctx.fillStyle = (item.lebar && item.tinggi) ? '#7dd3fc' : 'rgba(255,255,255,.4)';
    ctx.fillText(dimText, x + fw / 2, y + 42, fw - 20);

    var photoY = y + HEAD + vertPad + Math.floor((photoAreaH - vertPad * 2 - photoH) / 2);
    var photo1X = x + Math.floor((fw - totalPhotoW) / 2);
    var photo2X = photo1X + photoW + horizGap;

    [[photo1X, item.img1, 'Foto 1'], [photo2X, item.img2, 'Foto 2']].forEach(function(slot) {
      var px = slot[0], pimg = slot[1], plabel = slot[2];
      ctx.save();
      _sdCgPath(ctx, px, photoY, photoW, photoH, 6); ctx.clip();
      if (pimg) { _sdCover(ctx, pimg, px, photoY, photoW, photoH); }
      else {
        ctx.fillStyle = '#1e3a8a'; ctx.fillRect(px, photoY, photoW, photoH);
        ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.font = '500 12px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(plabel, px + photoW / 2, photoY + photoH / 2);
      }
      ctx.restore();
    });

    ctx.font = '600 11px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('F1', photo1X + photoW / 2, photoY - 2);
    ctx.fillText('F2', photo2X + photoW / 2, photoY - 2);
  });

  return canvas;
}

async function exportWallbayPdfFromDetail() {
  if (!window.jspdf) { alert('Pustaka PDF belum termuat. Muat ulang halaman.'); return; }
  var row = window._eraAllData && window._eraAllData[0] ? window._eraAllData[0] : null;
  if (!row) { alert('Data toko belum dimuat.'); return; }

  var WB_BRANDS = CONFIG.BRAND_WALLBAY_COLUMNS || [];
  var withData = WB_BRANDS.filter(function(b) { return row[b + '_Wallbay_Foto'] || row[b + '_Wallbay2_Foto']; });
  if (!withData.length) { alert('Belum ada foto Wallbay untuk toko ini.'); return; }

  var btn = document.getElementById('btn-wb-pdf');
  var orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Memproses...'; }

  try {
    var PER_PAGE = 6;
    var pages = [];
    for (var i = 0; i < withData.length; i += PER_PAGE) pages.push(withData.slice(i, i + PER_PAGE));
    var storeName = row['Store Name'] || _currentPlant;
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'px', format: [_SD_PDF_W, _SD_PDF_H], compress: true });
    for (var p = 0; p < pages.length; p++) {
      var c = await _sdBuildPage(pages[p], row, p + 1, pages.length, storeName, _currentPlant);
      if (p > 0) doc.addPage();
      doc.addImage(c.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, _SD_PDF_W, _SD_PDF_H);
    }
    var d = new Date();
    var ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    doc.save('ERA-PLANOGRAM-WALLBAY-' + _currentPlant + '_' + ymd + '.pdf');
  } catch (err) { alert('Export PDF gagal: ' + err.message); console.error(err); }

  if (btn) { btn.disabled = false; btn.textContent = orig; btn.style.opacity = '1'; }
}
