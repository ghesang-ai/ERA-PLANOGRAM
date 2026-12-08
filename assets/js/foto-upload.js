// assets/js/foto-upload.js
// Tanggung jawab: compress foto, render accordion Step 3, upload ke Apps Script

var _fotoData = {};
// _fotoData = { "Apple_LDU": { base64, brand, type }, "Apple_Wallbay": {...} }

function compressImage(file, maxKB, callback) {
  maxKB = maxKB || 800;
  var reader = new FileReader();
  reader.onload = function(e) {
    var img = new Image();
    img.onload = function() {
      var canvas = document.createElement('canvas');
      var MAX_W = 1200;
      var w = img.width, h = img.height;
      if (w > MAX_W) { h = Math.round(h * MAX_W / w); w = MAX_W; }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      var quality = 0.85;
      var dataUrl = canvas.toDataURL('image/jpeg', quality);
      while (dataUrl.length > maxKB * 1024 * 1.37 && quality > 0.3) {
        quality -= 0.1;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      callback(dataUrl);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// Render accordion Step 3 — semua brand dari CONFIG.BRAND_LDU_COLUMNS,
// hanya expand brand yang ada di brandsWithCount
function buildFotoAccordion(brandsWithCount) {
  _fotoData = {};
  var container = document.getElementById('foto-accordion');
  if (!container) return;

  if (!brandsWithCount || brandsWithCount.length === 0) {
    container.innerHTML = '<p style="color:var(--gray-400);font-size:13px;padding:8px 0">Pilih device di Step 2 terlebih dahulu.</p>';
    return;
  }

  // Gunakan semua brand dari CONFIG.BRAND_LDU_COLUMNS, filter yang ada di brandsWithCount
  var countMap = {};
  brandsWithCount.forEach(function(b) { countMap[b.name] = b.count; });

  // Tampilkan semua brand di CONFIG.BRAND_LDU_COLUMNS, bukan hanya yang terpilih
  var allBrands = (typeof CONFIG !== 'undefined' && CONFIG.BRAND_LDU_COLUMNS)
    ? CONFIG.BRAND_LDU_COLUMNS
    : brandsWithCount.map(function(b) { return b.name; });

  container.innerHTML = allBrands.map(function(brandName) {
    var key   = brandName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
    var count = countMap[brandName] || 0;
    var countLabel = count > 0
      ? '<span style="color:var(--blue);font-weight:600;font-size:11px">(' + count + ' device tercentang)</span>'
      : '';

    return '<div class="foto-brand-item" id="fbi-' + key + '">' +
      '<div class="foto-brand-header" onclick="toggleFotoAccordion(\'' + key + '\')">' +
        '<span class="foto-brand-name">' + escHtml(brandName) + ' ' + countLabel + '</span>' +
        '<span id="fbadge-' + key + '" class="foto-badge-zero">0 foto</span>' +
      '</div>' +
      '<div class="foto-brand-body" id="fbbody-' + key + '" style="display:none">' +
        '<div class="foto-row-pair">' +
          renderFotoTypeZone(brandName, 'LDU', '1') +
          renderFotoTypeZone(brandName, 'LDU2', '2') +
        '</div>' +
        '<div class="foto-row-pair">' +
          renderFotoTypeZone(brandName, 'Wallbay', '1') +
          renderFotoTypeZone(brandName, 'Wallbay2', '2') +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function renderFotoTypeZone(brand, type, num) {
  var safeKey  = brand.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
  var key      = safeKey + '_' + type;
  var isLDU    = type === 'LDU' || type === 'LDU2';
  var labelClass = isLDU ? 'foto-type-label--ldu' : 'foto-type-label--wall';
  var icon       = isLDU ? '📺' : '🗂️';
  var baseLabel  = isLDU ? 'FOTO LDU DISPLAY' : 'FOTO WALLBAY';
  var label      = baseLabel + (num ? ' ' + num : '');

  return '<div class="foto-type-section">' +
    '<div class="foto-type-label ' + labelClass + '"><span class="dot"></span>' + icon + ' ' + label + '</div>' +
    '<div class="foto-upload-zone">' +
      '<div class="foto-preview-thumb" id="fthumb-' + key + '" onclick="document.getElementById(\'finput-' + key + '\').click()">' +
        '<span class="thumb-placeholder">📷</span>' +
      '</div>' +
      '<div class="foto-upload-btn-wrap">' +
        '<label class="foto-upload-btn" for="finput-' + key + '">📁 Pilih Foto</label>' +
        '<input type="file" id="finput-' + key + '" accept="image/*" style="display:none" ' +
          'onchange="onFotoSelect(\'' + brand.replace(/'/g, "\\'") + '\',\'' + type + '\',this)">' +
        '<div class="foto-upload-info" id="finfo-' + key + '">JPG/PNG · Max 5MB</div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function toggleFotoAccordion(key) {
  var body = document.getElementById('fbbody-' + key);
  if (!body) return;
  body.style.display = body.style.display === 'none' ? 'block' : 'none';
}

function showFotoError(infoEl, input, msg) {
  if (infoEl) {
    infoEl.style.color = 'var(--red)';
    infoEl.textContent = msg;
  }
  if (input) input.value = '';
}

// Foto lama (dari galeri) tetap ditolak kalau EXIF-nya masih ada & sudah basi.
// 2 jam — batas lama (30 menit) terlalu ketat: Store Leader yang memotret dulu lalu
// menyelesaikan checklist bisa gagal upload hanya karena telat beberapa menit.
// Harus sama dengan FOTO_MAX_AGE_MIN di apps-script/Code.gs.
var FOTO_MAX_AGE_MIN = 120;

function formatFotoAge(ageMin) {
  if (ageMin >= 60) return Math.round(ageMin / 60) + ' jam';
  return Math.round(ageMin) + ' menit';
}

// Fallback kalau EXIF Make/Model kosong (kasus umum untuk foto hasil "Take Photo" di
// Safari — WebKit tidak menyisipkan Make/Model sama sekali ke foto hasil kamera-web,
// sama seperti kasus GPS). Dibaca dari User-Agent browser saat ini supaya kolom device
// tidak pernah kosong, walau presisinya lebih kasar dari EXIF (mis. "iPhone" tanpa nomor seri).
function parseUserAgentDevice(ua) {
  ua = ua || '';
  var m;
  if ((m = ua.match(/iPhone;?\s*CPU iPhone OS (\d+)_(\d+)/))) return 'iPhone (iOS ' + m[1] + '.' + m[2] + ')';
  if (/iPhone/.test(ua)) return 'iPhone';
  if ((m = ua.match(/iPad;?\s*CPU OS (\d+)_(\d+)/))) return 'iPad (iOS ' + m[1] + '.' + m[2] + ')';
  if (/iPad/.test(ua)) return 'iPad';
  if ((m = ua.match(/Android\s[\d.]+;\s*([^;)]+)\)/))) return m[1].trim();
  if (/Android/.test(ua)) return 'Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  return '';
}

// Lokasi diambil dari GPS browser saat itu juga (navigator.geolocation), BUKAN dari EXIF foto.
// Alasan: foto hasil "Take Photo" di Safari (kamera dalam browser) hampir selalu tidak
// disisipi GPS EXIF sama sekali, meski izin lokasi app Camera aktif — itu batasan privasi
// WebKit, bukan sesuatu yang bisa diakali dari sisi kode. GPS browser konsisten di semua
// cara pilih foto (Take Photo / Photo Library / Choose File).
var _lastGeo = null; // { lat, lng, ts }
var GEO_CACHE_MS = 3 * 60 * 1000;

function getCurrentLocation() {
  return new Promise(function(resolve, reject) {
    if (_lastGeo && (Date.now() - _lastGeo.ts) < GEO_CACHE_MS) {
      resolve(_lastGeo);
      return;
    }
    if (!navigator.geolocation) {
      reject({ code: -1, message: 'Browser tidak mendukung akses lokasi.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(function(pos) {
      _lastGeo = { lat: pos.coords.latitude, lng: pos.coords.longitude, ts: Date.now() };
      resolve(_lastGeo);
    }, function(err) {
      reject(err);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}

async function onFotoSelect(brand, type, input) {
  if (!input.files || !input.files[0]) return;
  var file    = input.files[0];
  var safeKey = brand.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
  var key     = safeKey + '_' + type;
  var infoEl  = document.getElementById('finfo-' + key);
  var thumbEl = document.getElementById('fthumb-' + key);
  var dataKey = brand + '_' + type;

  if (infoEl) { infoEl.style.color = ''; infoEl.textContent = '⏳ Membaca data foto...'; }

  // EXIF di sini cuma untuk info device + guard "foto lama dari galeri" — best-effort,
  // tidak menggagalkan upload kalau kosong (foto dari kamera-web memang sering tanpa EXIF).
  var device  = '';
  var takenAt = null;
  if (typeof exifr !== 'undefined') {
    try {
      var tags = await exifr.parse(file, { exif: true, tiff: true, translateValues: true });
      tags = tags || {};
      device = [tags.Make, tags.Model].filter(Boolean).join(' ').trim();
      var takenAtRaw = tags.DateTimeOriginal || tags.CreateDate || tags.ModifyDate;
      if (takenAtRaw) {
        var d = takenAtRaw instanceof Date ? takenAtRaw : new Date(takenAtRaw);
        if (!isNaN(d.getTime())) takenAt = d;
      }
    } catch (e) { /* tidak apa-apa, lanjut tanpa info EXIF */ }
  }

  if (takenAt) {
    var ageMin = (Date.now() - takenAt.getTime()) / 60000;
    if (ageMin > FOTO_MAX_AGE_MIN || ageMin < -5) {
      showFotoError(infoEl, input,
        '❌ Foto ini diambil ' + formatFotoAge(Math.abs(ageMin)) + ' ' + (ageMin < 0 ? 'ke depan (jam HP salah?)' : 'lalu') +
        '. Foto harus baru (maks ' + formatFotoAge(FOTO_MAX_AGE_MIN) + ') — ambil foto langsung dari kamera sekarang.');
      return;
    }
  }

  if (infoEl) infoEl.textContent = '⏳ Mengambil lokasi GPS...';
  var geo;
  try {
    geo = await getCurrentLocation();
  } catch (err) {
    var msg = (err && err.code === 1)
      ? '❌ Izin lokasi ditolak. Aktifkan izin Lokasi untuk browser ini (Settings HP → Privacy → Location Services), lalu coba lagi.'
      : '❌ Gagal ambil lokasi GPS. Pastikan GPS aktif & sinyal bagus, lalu coba lagi.';
    showFotoError(infoEl, input, msg);
    return;
  }

  if (!device) device = parseUserAgentDevice(navigator.userAgent);

  var meta = {
    lat: geo.lat,
    lng: geo.lng,
    takenAt: (takenAt || new Date()).toISOString(),
    device: device || 'Unknown device'
  };

  if (infoEl) { infoEl.style.color = ''; infoEl.textContent = '⏳ Memproses...'; }
  compressImage(file, 800, function(base64) {
    var sizeKB = Math.round(base64.length * 0.75 / 1024);
    _fotoData[dataKey] = { base64: base64, brand: brand, type: type, meta: meta };
    if (thumbEl) thumbEl.innerHTML = '<img src="' + base64 + '" alt="">';
    if (infoEl)  infoEl.textContent = '✅ ' + sizeKB + 'KB — siap upload';
    updateFotoBadge(brand);
  });
}

function updateFotoBadge(brand) {
  var safeKey = brand.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
  var count   = Object.keys(_fotoData).filter(function(k) {
    return k === brand + '_LDU' || k === brand + '_LDU2' ||
           k === brand + '_Wallbay' || k === brand + '_Wallbay2';
  }).length;
  var badge = document.getElementById('fbadge-' + safeKey);
  if (!badge) return;
  if (count > 0) {
    badge.className   = 'foto-badge-count';
    badge.textContent = count + ' foto';
  } else {
    badge.className   = 'foto-badge-zero';
    badge.textContent = '0 foto';
  }
}

async function uploadAllFotos(plantCode, storeName) {
  var keys = Object.keys(_fotoData);
  if (keys.length === 0) return {};

  var fotoMap = {};
  for (var i = 0; i < keys.length; i++) {
    var entry    = _fotoData[keys[i]];
    var brand    = entry.brand;
    var type     = entry.type;
    var today    = new Date();
    var ymd      = today.getFullYear() +
                   String(today.getMonth() + 1).padStart(2, '0') +
                   String(today.getDate()).padStart(2, '0');
    var safeName = brand.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
    var fileName = safeName + '_' + type + '_' + ymd + '.jpg';
    var colName  = brand + '_' + type + '_Foto';

    try {
      var res = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action:    'uploadFoto',
          plantCode: plantCode,
          storeName: storeName,
          brand:     brand,
          type:      type,
          fileData:  entry.base64,
          fileName:  fileName,
          meta:      entry.meta || null
        })
      });
      var rawText = await res.text();
      var json;
      try { json = JSON.parse(rawText); } catch(pe) { throw new Error('Non-JSON response: ' + rawText.substring(0, 300)); }
      if (json.status === 'success') {
        fotoMap[colName] = json.url;
        if (json.meta) {
          fotoMap[colName.replace(/_Foto$/, '_Meta')] = JSON.stringify(json.meta);
        }
      } else {
        alert('Upload foto GAGAL:\nBrand: ' + brand + ' · ' + type + '\nPesan: ' + (json.message || JSON.stringify(json)));
      }
    } catch (err) {
      alert('Upload foto ERROR:\nBrand: ' + brand + ' · ' + type + '\n' + err.message);
    }
  }
  return fotoMap;
}

async function saveFotoUrlsToSheet(plantCode, fotoMap) {
  if (!fotoMap || Object.keys(fotoMap).length === 0) return;
  try {
    var res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action:    'saveFotoUrls',
        plantCode: plantCode,
        fotoMap:   fotoMap
      })
    });
    var json = JSON.parse(await res.text());
    if (json.status !== 'success') {
      alert('Gagal menyimpan link foto ke sheet:\n' + (json.message || JSON.stringify(json)));
    }
  } catch (err) {
    console.warn('saveFotoUrls error:', err);
    alert('Gagal menyimpan link foto ke sheet: ' + err.message);
  }
}

async function saveDeviceStatusToSheet(plantCode, deviceStatusMap) {
  if (!deviceStatusMap || Object.keys(deviceStatusMap).length === 0) return;
  var statusData = {};
  Object.keys(deviceStatusMap).forEach(function(brand) {
    if (Object.keys(deviceStatusMap[brand]).length > 0) {
      statusData[brand + '_DeviceStatus'] = JSON.stringify(deviceStatusMap[brand]);
    }
  });
  if (Object.keys(statusData).length === 0) return;
  try {
    await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action:    'saveFotoUrls',
        plantCode: plantCode,
        fotoMap:   statusData
      })
    });
  } catch (err) {
    console.warn('saveDeviceStatus error:', err);
  }
}

function getFotoCount() {
  return Object.keys(_fotoData).length;
}
