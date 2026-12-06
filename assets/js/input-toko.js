/* input-toko.js — ERA-PLANOGRAM v2.0
   Guided Reporting Wizard · 4 Langkah
   Kriteria: semua field & business rules existing dipertahankan
   Submit payload sama persis dengan submit.js / modul lain existing */

'use strict';

// ── State ─────────────────────────────────────────────────────────────
var _wz = {
  step: 1,          // 1–4
  store: null,      // { 'Store Name', 'Plant Code', 'Region', brand, area }
  period: '',       // YYYY-MM
  modules: [],      // ['ldu','wallbay','rak','wb'] — ordered
  activeModule: 0,  // index in modules

  // LDU state: { Apple: { qty:0, status:'display' }, ... }
  ldu: {},
  // Wallbay state: { Apple: { foto1: null, foto2: null }, ... }  — null = no photo
  wallbay: {},
  // Rak Samsung: { 'fold8-ultra-case': { qty:0 }, ... }
  rak: {},
  // Wall Branding: { instore: { installed:false, lebar:'', tinggi:'', foto:null }, ... }
  wb: {},

  // Photo blobs (IndexedDB)
  rakCfg: null,
  wbCfg: null,
  deviceData: null,
  submitting: false,
  draftKey: ''
};

var WZ_MODULE_META = {
  ldu:     { icon: '📱', name: 'LDU (Display Device)',      page: 'submit.html' },
  wallbay: { icon: '🏬', name: 'Wallbay Foto',              page: 'wallbay.html' },
  rak:     { icon: '🗄️', name: 'Rak Aksesoris Samsung',    page: 'rak-samsung.html' },
  wb:      { icon: '🎨', name: 'Wall Branding Erafone',     page: 'wall-branding.html' }
};

var WB_TYPES = [
  { key:'instore', label:'Instore',  icon:'🏪' },
  { key:'pilar',   label:'Pilar',    icon:'🏛️' },
  { key:'kasir',   label:'Kasir',    icon:'🖥️' },
  { key:'custom',  label:'Custom',   icon:'✨' }
];

var RAK_CATEGORIES = [
  { id:'case',     label:'Case',            icon:'📱', keys:['fold8-ultra-case','fold8-case','flip8-case','s26-ultra-case','s26plus-case','s26-case','s26-fe-case','a37-case','a57-case','a17-case','a27-case'] },
  { id:'audio',    label:'Audio',           icon:'🎧', keys:['buds-3-fe','buds-4','buds-4-pro','buds-core'] },
  { id:'wearable', label:'Wearable',        icon:'⌚', keys:['watch-ultra2','watch9-44mm','watch9-40mm','strap-watch9','strap-watch-ultra2'] },
  { id:'charger',  label:'Charger / Power', icon:'🔌', keys:['travel-adaptor','powerbank','car-charger'] },
  { id:'tablet',   label:'Tablet / Acc',    icon:'📲', keys:['acc-tab-s-series-book-cover'] }
];

// ── IndexedDB for photos ──────────────────────────────────────────────
var _idb = null;

function idbOpen() {
  return new Promise(function(resolve, reject) {
    if (_idb) { resolve(_idb); return; }
    var req = indexedDB.open('era-planogram-photos', 1);
    req.onupgradeneeded = function(e) {
      e.target.result.createObjectStore('photos', { keyPath: 'id' });
    };
    req.onsuccess = function(e) { _idb = e.target.result; resolve(_idb); };
    req.onerror   = function(e) { reject(e.target.error); };
  });
}

function idbPut(id, dataUrl) {
  return idbOpen().then(function(db) {
    return new Promise(function(resolve, reject) {
      var tx  = db.transaction('photos', 'readwrite');
      var req = tx.objectStore('photos').put({ id: id, data: dataUrl, ts: Date.now() });
      req.onsuccess = function() { resolve(); };
      req.onerror   = function(e) { reject(e.target.error); };
    });
  });
}

function idbGet(id) {
  return idbOpen().then(function(db) {
    return new Promise(function(resolve) {
      var req = db.transaction('photos', 'readonly').objectStore('photos').get(id);
      req.onsuccess = function(e) { resolve(e.target.result ? e.target.result.data : null); };
      req.onerror   = function()  { resolve(null); };
    });
  });
}

function idbDel(id) {
  return idbOpen().then(function(db) {
    return new Promise(function(resolve) {
      db.transaction('photos', 'readwrite').objectStore('photos').delete(id);
      resolve();
    });
  });
}

function idbGetAll(prefix) {
  return idbOpen().then(function(db) {
    return new Promise(function(resolve) {
      var results = {};
      var req = db.transaction('photos', 'readonly').objectStore('photos').openCursor();
      req.onsuccess = function(e) {
        var cursor = e.target.result;
        if (cursor) {
          if (cursor.key.startsWith(prefix)) results[cursor.key] = cursor.value.data;
          cursor.continue();
        } else { resolve(results); }
      };
      req.onerror = function() { resolve({}); };
    });
  });
}

function idbDelPrefix(prefix) {
  return idbOpen().then(function(db) {
    return new Promise(function(resolve) {
      var req = db.transaction('photos', 'readwrite').objectStore('photos').openCursor();
      req.onsuccess = function(e) {
        var cursor = e.target.result;
        if (cursor) {
          if (cursor.key.startsWith(prefix)) cursor.delete();
          cursor.continue();
        } else { resolve(); }
      };
      req.onerror = function() { resolve(); };
    });
  });
}

// ── Image compression (Canvas API) ───────────────────────────────────
function wzCompress(file, maxKB) {
  maxKB = maxKB || 800;
  return new Promise(function(resolve, reject) {
    if (!file.type.startsWith('image/')) { reject(new Error('File bukan gambar.')); return; }
    if (file.size > 20 * 1024 * 1024) { reject(new Error('File terlalu besar (maks 20MB).')); return; }
    var reader = new FileReader();
    reader.onload = function(e) {
      var img = new Image();
      img.onload = function() {
        var MAX_W = 1200, w = img.width, h = img.height;
        if (w > MAX_W) { h = Math.round(h * MAX_W / w); w = MAX_W; }
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        var quality = 0.85;
        var dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > maxKB * 1024 * 1.37 && quality > 0.3) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(dataUrl);
      };
      img.onerror = function() { reject(new Error('Gagal membaca gambar.')); };
      img.src = e.target.result;
    };
    reader.onerror = function() { reject(new Error('Gagal membaca file.')); };
    reader.readAsDataURL(file);
  });
}

// ── LocalStorage autosave (data only, no photos) ─────────────────────
function wzDraftKey() {
  if (!_wz.store) return '';
  var code = _wz.store['Plant Code'] || '';
  return 'era-draft:' + code + ':' + _wz.period;
}

function wzSaveDraft() {
  var key = wzDraftKey();
  if (!key) return;
  try {
    var draft = {
      store:  _wz.store,
      period: _wz.period,
      modules: _wz.modules,
      ldu:    _wz.ldu,
      rak:    _wz.rak,
      wb:     Object.fromEntries(Object.entries(_wz.wb).map(function(e) {
        var v = Object.assign({}, e[1]); delete v.foto; return [e[0], v];
      })),
      wallbay: Object.fromEntries(Object.entries(_wz.wallbay).map(function(e) {
        return [e[0], { hasFoto1: !!(e[1].foto1), hasFoto2: !!(e[1].foto2) }];
      })),
      ts: Date.now()
    };
    localStorage.setItem(key, JSON.stringify(draft));
    var ind = document.getElementById('wz-draft-indicator');
    if (ind) { ind.style.display = 'inline-flex'; setTimeout(function() { if (ind) ind.style.display = 'none'; }, 2000); }
  } catch(e) { console.warn('autosave failed', e); }
}

function wzLoadDraft() {
  var key = wzDraftKey();
  if (!key) return false;
  try {
    var raw = localStorage.getItem(key);
    if (!raw) return false;
    var d = JSON.parse(raw);
    _wz.ldu     = d.ldu     || {};
    _wz.rak     = d.rak     || {};
    _wz.wb      = d.wb      || {};
    _wz.wallbay = d.wallbay || {};
    document.getElementById('wz-draft-banner').style.display = 'none';
    wzGoStep(2);
    EraUI.toast('Draft dilanjutkan', 'success');
    return true;
  } catch(e) { return false; }
}

function wzClearDraft() {
  var key = wzDraftKey();
  if (key) localStorage.removeItem(key);
  if (_wz.store) idbDelPrefix((_wz.store['Plant Code'] || '') + ':' + _wz.period + ':');
  _wz.ldu = {}; _wz.rak = {}; _wz.wb = {}; _wz.wallbay = {};
  wzInitModuleState();
  document.getElementById('wz-draft-banner').style.display = 'none';
  wzGoStep(2);
}

function wzHasDraft() {
  var key = wzDraftKey();
  if (!key) return false;
  try { return !!localStorage.getItem(key); } catch(e) { return false; }
}

// ── Bootstrap ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  _wz.period = wzCurrentPeriod();
  wzSetStep(1);
  var pcInput = document.getElementById('wz-plant-code');
  if (pcInput) {
    pcInput.addEventListener('input', function() {
      this.value = this.value.toUpperCase();
      wzSetNextBtn(false, 'Verifikasi dulu');
    });
    pcInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') wzVerify();
    });
  }

  // Auto-start from ?code= URL param
  var params = new URLSearchParams(location.search);
  var codeParam = (params.get('code') || '').trim().toUpperCase();
  if (codeParam && pcInput) {
    pcInput.value = codeParam;
    wzVerify();
  }

  // Load configs in background
  Promise.all([
    fetch('assets/data/rak-samsung.json').then(function(r) { return r.json(); }).catch(function() { return null; }),
    fetch('assets/data/wall-branding.json').then(function(r) { return r.json(); }).catch(function() { return null; })
  ]).then(function(res) {
    _wz.rakCfg = res[0];
    _wz.wbCfg  = res[1];
  });
});

function wzCurrentPeriod() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

// ── Step 1: Verify ────────────────────────────────────────────────────
function wzVerify() {
  var input   = document.getElementById('wz-plant-code');
  var code    = (input ? input.value : '').trim().toUpperCase();
  var errEl   = document.getElementById('wz-pc-err');
  var errMsg  = document.getElementById('wz-pc-err-msg');
  var btn     = document.getElementById('wz-btn-verify');
  var card    = document.getElementById('wz-store-card');

  if (errEl) errEl.style.display = 'none';
  if (!code) { wzShowErr(errMsg, errEl, 'Masukkan Plant Code terlebih dahulu.'); return; }

  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="era-spinner" style="width:16px;height:16px"></span>'; }
  if (card) card.style.display = 'none';

  var url = new URL(CONFIG.API_URL);
  url.searchParams.set('store', code);

  fetch(url.toString())
    .then(function(r) { return r.json(); })
    .then(function(json) {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i data-lucide="check-circle" style="width:16px;height:16px"></i><span>Verifikasi</span>'; lucide.createIcons(); }
      if (json.status !== 'success' || !Array.isArray(json.data) || json.data.length === 0) {
        wzShowErr(errMsg, errEl, 'Plant Code <strong>' + wzEsc(code) + '</strong> tidak ditemukan. Periksa kembali.');
        return;
      }
      var row = json.data[0];
      wzOnVerified(row);
    })
    .catch(function() {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i data-lucide="check-circle" style="width:16px;height:16px"></i><span>Verifikasi</span>'; lucide.createIcons(); }
      wzShowErr(errMsg, errEl, 'Gagal menghubungi server. Periksa koneksi internet dan coba lagi.');
    });
}

function wzOnVerified(row) {
  var code  = String(row['Plant Code'] || '').trim().toUpperCase();
  var name  = row['Store Name'] || code;
  var brand = CONFIG.detectBrandToko(name);
  var area  = row['Area'] || row['Region'] || '-';

  _wz.store  = { 'Plant Code': code, 'Store Name': name, 'Region': area, brand: brand, area: area };
  _wz.period = wzCurrentPeriod();

  // Show store card
  var card = document.getElementById('wz-store-card');
  var sn   = document.getElementById('wz-sn');
  var sm   = document.getElementById('wz-sm');
  if (sn) sn.textContent = name;
  if (sm) sm.textContent = code + ' · ' + brand + ' · ' + area;
  if (card) card.style.display = 'flex';

  // Check draft
  if (wzHasDraft()) {
    document.getElementById('wz-draft-banner').style.display = 'block';
  }

  // Update header sub
  var sub = document.getElementById('wz-header-sub');
  if (sub) sub.textContent = code + ' · ' + wzCurrentPeriodLabel();

  wzDetermineModules();
  wzSetNextBtn(true, 'Konfirmasi Toko →');
  lucide.createIcons();
}

function wzCurrentPeriodLabel() {
  var parts = _wz.period.split('-');
  var months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  return (months[parseInt(parts[1] || 1) - 1] || parts[1]) + ' ' + parts[0];
}

function wzDetermineModules() {
  var brand = (_wz.store && _wz.store.brand) || '';
  var mods  = ['ldu']; // All stores do LDU
  if (brand === 'Erafone') {
    mods.push('wallbay');
    mods.push('wb');
  } else if (brand === 'iBox') {
    mods.push('wallbay');
  } else if (brand === 'Samsung Store') {
    mods.push('rak');
  } else {
    // Other brands: wallbay if applicable
    mods.push('wallbay');
  }
  _wz.modules = mods;
  _wz.activeModule = 0;
}

// ── Step 2: Confirm ───────────────────────────────────────────────────
function wzRenderStep2() {
  var store = _wz.store;
  if (!store) return;

  // Store detail grid
  var storeEl = document.getElementById('wz-s2-store');
  if (storeEl) {
    storeEl.innerHTML = [
      ['Nama Toko',  wzEsc(store['Store Name'])],
      ['Plant Code', '<code>' + wzEsc(store['Plant Code']) + '</code>'],
      ['Brand',      '<span class="era-badge info">' + wzEsc(store.brand) + '</span>'],
      ['Area',       wzEsc(store.area || '-')]
    ].map(function(r) {
      return '<div><div style="font-size:11px;font-weight:600;color:var(--era-muted);margin-bottom:2px">' + r[0] + '</div>'
           + '<div style="font-size:13px;font-weight:600;color:var(--era-navy)">' + r[1] + '</div></div>';
    }).join('');
  }

  // Module list with status
  var modListEl = document.getElementById('wz-mod-list');
  if (modListEl) {
    modListEl.innerHTML = _wz.modules.map(function(mod, i) {
      var meta = WZ_MODULE_META[mod];
      var st   = wzModuleStatus(mod);
      return '<div class="wz-mod-row">'
        + '<span class="wz-mod-icon">' + meta.icon + '</span>'
        + '<span class="wz-mod-name">' + (i+1) + '. ' + meta.name + '</span>'
        + '<span class="wz-mod-status ' + st.cls + '">' + st.label + '</span>'
        + '</div>';
    }).join('');
  }

  // Period
  var perEl = document.getElementById('wz-s2-period');
  if (perEl) perEl.textContent = wzCurrentPeriodLabel();
}

function wzModuleStatus(mod) {
  var empty = { cls: 'pending', label: 'Belum diisi' };
  if (mod === 'ldu') {
    var filled = Object.keys(_wz.ldu).filter(function(k) { return (_wz.ldu[k].qty||0) > 0; }).length;
    if (filled === 0) return empty;
    if (filled < CONFIG.BRAND_LDU_COLUMNS.length) return { cls: 'draft', label: 'Draft (' + filled + ' brand)' };
    return { cls: 'done', label: 'Lengkap' };
  }
  if (mod === 'wallbay') {
    var brands = CONFIG.BRAND_WALLBAY_COLUMNS;
    var hasSome = brands.some(function(b) { return _wz.wallbay[b] && (_wz.wallbay[b].foto1 || _wz.wallbay[b].foto2); });
    return hasSome ? { cls: 'draft', label: 'Ada foto' } : empty;
  }
  if (mod === 'rak') {
    var hasQty = Object.keys(_wz.rak).some(function(k) { return (_wz.rak[k].qty||0) > 0; });
    return hasQty ? { cls: 'draft', label: 'Ada qty' } : empty;
  }
  if (mod === 'wb') {
    var filled2 = WB_TYPES.filter(function(t) { return _wz.wb[t.key] && _wz.wb[t.key].installed; }).length;
    if (filled2 === 0) return empty;
    if (filled2 < WB_TYPES.length) return { cls: 'draft', label: 'Draft (' + filled2 + '/' + WB_TYPES.length + ')' };
    return { cls: 'done', label: 'Lengkap' };
  }
  return { cls: 'na', label: 'Tidak berlaku' };
}

// ── Step 3: Module init & rendering ──────────────────────────────────
function wzInitModuleState() {
  _wz.ldu = {};
  CONFIG.BRAND_LDU_COLUMNS.forEach(function(b) {
    _wz.ldu[b] = { qty: 0, status: 'display' };
  });
  _wz.wallbay = {};
  CONFIG.BRAND_WALLBAY_COLUMNS.forEach(function(b) {
    _wz.wallbay[b] = { foto1: null, foto2: null };
  });
  _wz.rak = {};
  if (_wz.rakCfg && _wz.rakCfg.items) {
    _wz.rakCfg.items.forEach(function(it) {
      _wz.rak[it.key] = { qty: 0, target: it.target };
    });
  }
  _wz.wb = {};
  WB_TYPES.forEach(function(t) {
    _wz.wb[t.key] = { installed: false, lebar: '', tinggi: '', foto: null };
  });
}

function wzRenderStep3() {
  var nav    = document.getElementById('wz-mod-nav');
  var panels = document.getElementById('wz-mod-panels');
  if (!nav || !panels) return;

  nav.innerHTML = _wz.modules.map(function(mod, i) {
    var meta = WZ_MODULE_META[mod];
    var st   = wzModuleStatus(mod);
    var active = i === _wz.activeModule;
    return '<button class="wz-mod-tab' + (active?' active':st.cls==='done'?' done':'') + '" '
      + 'onclick="wzSwitchModule(' + i + ')" role="tab" '
      + 'aria-selected="' + (active?'true':'false') + '">'
      + meta.icon + ' ' + meta.name
      + '</button>';
  }).join('');

  panels.innerHTML = '';
  _wz.modules.forEach(function(mod, i) {
    var div = document.createElement('div');
    div.id = 'wz-panel-' + mod;
    div.style.display = i === _wz.activeModule ? 'block' : 'none';
    div.setAttribute('role', 'tabpanel');
    panels.appendChild(div);
    wzRenderModulePanel(mod);
  });

  wzUpdateStep3Nav();
}

function wzSwitchModule(idx) {
  _wz.activeModule = idx;
  var panels = document.getElementById('wz-mod-panels');
  if (panels) {
    panels.querySelectorAll('[role=tabpanel]').forEach(function(p, i) {
      p.style.display = i === idx ? 'block' : 'none';
    });
  }
  document.querySelectorAll('.wz-mod-tab').forEach(function(t, i) {
    t.classList.toggle('active', i === idx);
  });
  wzUpdateStep3Nav();
}

function wzUpdateStep3Nav() {
  var isLast = _wz.activeModule === _wz.modules.length - 1;
  if (isLast) {
    wzSetNextBtn(true, 'Review & Submit →');
  } else {
    wzSetNextBtn(true, 'Modul Berikutnya →');
  }
}

// ── LDU panel ─────────────────────────────────────────────────────────
function wzRenderModulePanel(mod) {
  var el = document.getElementById('wz-panel-' + mod);
  if (!el) return;
  if (mod === 'ldu')     wzRenderLdu(el);
  if (mod === 'wallbay') wzRenderWallbay(el);
  if (mod === 'rak')     wzRenderRak(el);
  if (mod === 'wb')      wzRenderWb(el);
}

function wzRenderLdu(el) {
  el.innerHTML = '<div style="font-size:13px;color:var(--era-muted);margin-bottom:12px">Masukkan jumlah device yang di-display per brand. Kosongkan (0) jika tidak ada.</div>'
    + '<div class="wz-ldu-grid" id="wz-ldu-grid"></div>';

  var grid = document.getElementById('wz-ldu-grid');
  grid.innerHTML = CONFIG.BRAND_LDU_COLUMNS.map(function(brand) {
    var key  = wzBrandKey(brand);
    var st   = (_wz.ldu[brand] || {}).status || 'display';
    var qty  = (_wz.ldu[brand] || {}).qty || 0;
    return '<div class="wz-ldu-brand">'
      + '<div class="wz-ldu-brand-name">' + wzEsc(brand) + '</div>'
      + '<div class="wz-ldu-row">'
      + '<span class="wz-ldu-label">Qty</span>'
      + '<input type="number" class="wz-qty-input" min="0" max="99" value="' + qty + '" '
      + 'id="ldu-qty-' + key + '" oninput="wzLduQty(\'' + wzEsc(brand) + '\',this)" aria-label="Qty ' + wzEsc(brand) + '">'
      + '</div>'
      + '<div class="wz-ldu-row">'
      + '<span class="wz-ldu-label">Status</span>'
      + '<div class="wz-status-btns">'
      + ['display','tidak','rusak'].map(function(s) {
          return '<button class="wz-st-btn' + (st===s?' s-'+s:'') + '" '
            + 'onclick="wzLduStatus(\'' + wzEsc(brand) + '\',\'' + s + '\')" '
            + 'type="button">'
            + (s==='display'?'Display':s==='tidak'?'Tdk Display':'Rusak')
            + '</button>';
        }).join('')
      + '</div></div>'
      + '</div>';
  }).join('');
}

function wzLduQty(brand, input) {
  if (!_wz.ldu[brand]) _wz.ldu[brand] = { qty: 0, status: 'display' };
  _wz.ldu[brand].qty = Math.max(0, parseInt(input.value) || 0);
  wzSaveDraft();
}

function wzLduStatus(brand, status) {
  if (!_wz.ldu[brand]) _wz.ldu[brand] = { qty: 0, status: 'display' };
  _wz.ldu[brand].status = status;
  // Update button UI
  var key = wzBrandKey(brand);
  var parent = document.getElementById('ldu-qty-' + key);
  if (parent) {
    var row = parent.closest('.wz-ldu-brand');
    if (row) {
      row.querySelectorAll('.wz-st-btn').forEach(function(b) {
        b.className = 'wz-st-btn' + (b.textContent.toLowerCase().indexOf(status.substring(0,4)) >= 0 ? ' s-' + status : '');
      });
      // Re-apply correct class
      row.querySelectorAll('.wz-st-btn').forEach(function(b, i) {
        var s = ['display','tidak','rusak'][i];
        b.className = 'wz-st-btn' + (s === status ? ' s-' + s : '');
      });
    }
  }
  wzSaveDraft();
}

// ── Wallbay panel ──────────────────────────────────────────────────────
function wzRenderWallbay(el) {
  el.innerHTML = '<div style="font-size:13px;color:var(--era-muted);margin-bottom:12px">Upload 2 foto per brand wallbay. Gunakan kamera atau galeri foto.</div>'
    + CONFIG.BRAND_WALLBAY_COLUMNS.map(function(brand) {
        var key = wzBrandKey(brand);
        return '<div class="wz-wb-brand" id="wbbrand-' + key + '">'
          + '<div class="wz-wb-brand-head">' + wzEsc(brand) + '</div>'
          + '<div class="wz-foto-row">'
          + wzFotoSlot('wb-' + key + '-1', 'Foto 1', brand, '1')
          + wzFotoSlot('wb-' + key + '-2', 'Foto 2', brand, '2')
          + '</div>'
          + '</div>';
      }).join('');
  lucide.createIcons();
}

function wzFotoSlot(slotId, label, brand, num) {
  return '<div>'
    + '<div style="font-size:11px;font-weight:600;color:var(--era-muted);margin-bottom:4px">' + label + '</div>'
    + '<div class="wz-foto-slot" id="slot-' + slotId + '" onclick="wzFotoClick(\'' + slotId + '\')" tabindex="0" role="button" aria-label="' + label + '">'
    + '<i data-lucide="camera" style="width:24px;height:24px;color:var(--era-muted)"></i>'
    + '<span class="wz-foto-slot-label">Ambil / Pilih</span>'
    + '<div class="wz-foto-overlay">'
    + '<button class="wz-foto-action replace" onclick="event.stopPropagation();wzFotoClick(\'' + slotId + '\')" type="button">Ganti</button>'
    + '<button class="wz-foto-action del"     onclick="event.stopPropagation();wzFotoDelete(\'' + slotId + '\')" type="button">Hapus</button>'
    + '</div>'
    + '</div>'
    + '<input type="file" accept="image/*" capture="environment" class="wz-foto-input" id="finput-' + slotId + '" onchange="wzFotoSelected(\'' + slotId + '\',this)" aria-hidden="true">'
    + '</div>';
}

function wzFotoClick(slotId) {
  var fi = document.getElementById('finput-' + slotId);
  if (fi) fi.click();
}

function wzFotoSelected(slotId, input) {
  var file = input.files && input.files[0];
  if (!file) return;
  var slot = document.getElementById('slot-' + slotId);
  if (slot) {
    slot.innerHTML = '<span class="era-spinner" style="width:20px;height:20px"></span>';
    slot.classList.add('has-photo');
  }
  wzCompress(file, 800).then(function(dataUrl) {
    return idbPut(slotId, dataUrl).then(function() {
      return dataUrl;
    });
  }).then(function(dataUrl) {
    wzFotoRender(slotId, dataUrl);
    wzUpdatePhotoState(slotId);
    wzSaveDraft();
    EraUI.toast('Foto berhasil ditambahkan', 'success');
  }).catch(function(err) {
    if (slot) {
      slot.innerHTML = '<i data-lucide="camera" style="width:24px;height:24px;color:var(--era-muted)"></i><span class="wz-foto-slot-label">Ambil / Pilih</span><div class="wz-foto-overlay"><button class="wz-foto-action replace" onclick="event.stopPropagation();wzFotoClick(\'' + slotId + '\')" type="button">Ganti</button><button class="wz-foto-action del" onclick="event.stopPropagation();wzFotoDelete(\'' + slotId + '\')" type="button">Hapus</button></div>';
      slot.classList.remove('has-photo');
      lucide.createIcons();
    }
    EraUI.toast('Gagal: ' + err.message, 'danger');
  });
  input.value = '';
}

function wzFotoRender(slotId, dataUrl) {
  var slot = document.getElementById('slot-' + slotId);
  if (!slot) return;
  var img = slot.querySelector('img') || document.createElement('img');
  img.src = dataUrl;
  img.alt = 'Foto';
  img.style.cssText = 'width:100%;height:100%;object-fit:cover;position:absolute;inset:0;border-radius:8px';
  slot.innerHTML = '';
  slot.appendChild(img);
  var overlay = document.createElement('div');
  overlay.className = 'wz-foto-overlay';
  overlay.innerHTML = '<button class="wz-foto-action replace" onclick="event.stopPropagation();wzFotoClick(\'' + slotId + '\')" type="button">Ganti</button>'
    + '<button class="wz-foto-action del" onclick="event.stopPropagation();wzFotoDelete(\'' + slotId + '\')" type="button">Hapus</button>';
  slot.appendChild(overlay);
  slot.classList.add('has-photo');
}

function wzFotoDelete(slotId) {
  idbDel(slotId);
  wzUpdatePhotoState(slotId);
  var slot = document.getElementById('slot-' + slotId);
  if (slot) {
    slot.innerHTML = '<i data-lucide="camera" style="width:24px;height:24px;color:var(--era-muted)"></i>'
      + '<span class="wz-foto-slot-label">Ambil / Pilih</span>'
      + '<div class="wz-foto-overlay"><button class="wz-foto-action replace" onclick="event.stopPropagation();wzFotoClick(\'' + slotId + '\')" type="button">Ganti</button><button class="wz-foto-action del" onclick="event.stopPropagation();wzFotoDelete(\'' + slotId + '\')" type="button">Hapus</button></div>';
    slot.classList.remove('has-photo');
    lucide.createIcons();
  }
  wzSaveDraft();
}

function wzUpdatePhotoState(slotId) {
  // slotId format: wb-{key}-{1|2}
  var parts = slotId.split('-');
  if (parts[0] === 'wb') {
    var brand = wzKeyToBrand(parts.slice(1, -1).join('-'));
    if (brand && _wz.wallbay[brand]) {
      idbGet(slotId).then(function(data) {
        var num = parts[parts.length - 1];
        if (num === '1') _wz.wallbay[brand].foto1 = !!data;
        if (num === '2') _wz.wallbay[brand].foto2 = !!data;
      });
    }
  }
  // wbr-{key} for wall-branding foto
  if (parts[0] === 'wbr') {
    var typeKey = parts[1];
    if (_wz.wb[typeKey]) {
      idbGet(slotId).then(function(data) {
        _wz.wb[typeKey].foto = !!data;
      });
    }
  }
}

// brand ↔ key helpers
function wzBrandKey(brand) {
  return brand.replace(/[\s\/]+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
}

var _brandKeyMap = {};
function wzKeyToBrand(key) {
  if (_brandKeyMap[key]) return _brandKeyMap[key];
  var allBrands = CONFIG.BRAND_WALLBAY_COLUMNS.concat(CONFIG.BRAND_LDU_COLUMNS);
  for (var i = 0; i < allBrands.length; i++) {
    if (wzBrandKey(allBrands[i]) === key) { _brandKeyMap[key] = allBrands[i]; return allBrands[i]; }
  }
  return null;
}

// ── Rak Samsung panel ─────────────────────────────────────────────────
function wzRenderRak(el) {
  if (!_wz.rakCfg || !_wz.rakCfg.items) {
    el.innerHTML = '<div style="font-size:13px;color:var(--era-muted);padding:16px 0">Memuat data aksesoris...</div>';
    fetch('assets/data/rak-samsung.json').then(function(r) { return r.json(); }).then(function(c) {
      _wz.rakCfg = c;
      c.items.forEach(function(it) { if (!_wz.rak[it.key]) _wz.rak[it.key] = { qty:0, target:it.target }; });
      wzRenderRak(el);
    });
    return;
  }

  var itemMap = {};
  _wz.rakCfg.items.forEach(function(it) { itemMap[it.key] = it; });

  el.innerHTML = '<div style="font-size:13px;color:var(--era-muted);margin-bottom:12px">Masukkan jumlah aksesoris yang ada di rak display.</div>'
    + RAK_CATEGORIES.map(function(cat) {
        var catItems = cat.keys.map(function(k) { return itemMap[k]; }).filter(Boolean);
        if (!catItems.length) return '';
        return '<div class="wz-rak-cat">'
          + '<div class="wz-rak-cat-head">' + cat.icon + ' ' + wzEsc(cat.label) + '</div>'
          + catItems.map(function(it) {
              var qty = (_wz.rak[it.key] || {}).qty || 0;
              return '<div class="wz-rak-item">'
                + '<span class="wz-rak-name">' + wzEsc(it.name) + '</span>'
                + '<span class="wz-rak-target">Target: ' + it.target + '</span>'
                + '<div class="wz-qty-stepper">'
                + '<button class="wz-qty-step-btn" type="button" onclick="wzRakStep(\'' + it.key + '\',-1)">−</button>'
                + '<input class="wz-qty-step-val" type="number" min="0" max="99" value="' + qty + '" id="rak-qty-' + it.key + '" oninput="wzRakQty(\'' + it.key + '\',this)" aria-label="' + wzEsc(it.name) + '">'
                + '<button class="wz-qty-step-btn" type="button" onclick="wzRakStep(\'' + it.key + '\',1)">＋</button>'
                + '</div>'
                + '</div>';
            }).join('')
          + '</div>';
      }).join('');
}

function wzRakStep(key, delta) {
  var input = document.getElementById('rak-qty-' + key);
  var cur   = parseInt((input && input.value) || 0);
  var next  = Math.max(0, cur + delta);
  if (input) input.value = next;
  if (!_wz.rak[key]) _wz.rak[key] = { qty: 0 };
  _wz.rak[key].qty = next;
  wzSaveDraft();
}

function wzRakQty(key, input) {
  if (!_wz.rak[key]) _wz.rak[key] = { qty: 0 };
  _wz.rak[key].qty = Math.max(0, parseInt(input.value) || 0);
  wzSaveDraft();
}

// ── Wall Branding panel ───────────────────────────────────────────────
function wzRenderWb(el) {
  el.innerHTML = '<div style="font-size:13px;color:var(--era-muted);margin-bottom:12px">Laporkan status pemasangan tiap titik wall branding beserta ukuran dan dokumentasi foto.</div>'
    + WB_TYPES.map(function(t) {
        var state   = _wz.wb[t.key] || {};
        var instOn  = state.installed ? ' on' : '';
        var instOff = !state.installed ? ' off' : '';
        var slotId  = 'wbr-' + t.key;
        return '<div class="wz-wb-titik" id="wbtitik-' + t.key + '">'
          + '<div class="wz-wb-titik-head">' + t.icon + ' ' + wzEsc(t.label) + '</div>'
          + '<div class="wz-status-toggle">'
          + '<button class="wz-toggle-btn' + instOn + '" type="button" onclick="wzWbStatus(\'' + t.key + '\',true)" id="wb-on-' + t.key + '">✓ Terpasang</button>'
          + '<button class="wz-toggle-btn' + instOff + '" type="button" onclick="wzWbStatus(\'' + t.key + '\',false)" id="wb-off-' + t.key + '">✗ Belum Terpasang</button>'
          + '</div>'
          + '<div class="wz-dim-row">'
          + '<div><div style="font-size:11px;font-weight:600;color:var(--era-muted);margin-bottom:4px">Lebar</div>'
          + '<input type="text" class="wz-dim-input" placeholder="cth: 120" value="' + wzEsc(state.lebar||'') + '" id="wb-l-' + t.key + '" oninput="wzWbDim(\'' + t.key + '\')" aria-label="Lebar ' + t.label + '"></div>'
          + '<div><div style="font-size:11px;font-weight:600;color:var(--era-muted);margin-bottom:4px">Tinggi</div>'
          + '<input type="text" class="wz-dim-input" placeholder="cth: 240" value="' + wzEsc(state.tinggi||'') + '" id="wb-t-' + t.key + '" oninput="wzWbDim(\'' + t.key + '\')" aria-label="Tinggi ' + t.label + '"></div>'
          + '</div>'
          + '<div style="font-size:11px;font-weight:600;color:var(--era-muted);margin-bottom:4px">Foto Dokumentasi</div>'
          + '<div class="wz-foto-row" style="grid-template-columns:1fr">'
          + wzFotoSlot(slotId, 'Foto Wall Branding', t.label, '')
          + '</div>'
          + '</div>';
      }).join('');
  // Load existing photos
  WB_TYPES.forEach(function(t) {
    idbGet('wbr-' + t.key).then(function(data) {
      if (data) wzFotoRender('wbr-' + t.key, data);
    });
  });
  lucide.createIcons();
}

function wzWbStatus(key, installed) {
  if (!_wz.wb[key]) _wz.wb[key] = { installed: false, lebar: '', tinggi: '', foto: null };
  _wz.wb[key].installed = installed;
  var on  = document.getElementById('wb-on-'  + key);
  var off = document.getElementById('wb-off-' + key);
  if (on)  { on.className  = 'wz-toggle-btn' + (installed  ? ' on'  : ''); }
  if (off) { off.className = 'wz-toggle-btn' + (!installed ? ' off' : ''); }
  wzSaveDraft();
}

function wzWbDim(key) {
  if (!_wz.wb[key]) _wz.wb[key] = { installed: false, lebar: '', tinggi: '', foto: null };
  var l = document.getElementById('wb-l-' + key);
  var t = document.getElementById('wb-t-' + key);
  _wz.wb[key].lebar  = l ? l.value : '';
  _wz.wb[key].tinggi = t ? t.value : '';
  wzSaveDraft();
}

// ── Step 4: Review ────────────────────────────────────────────────────
function wzRenderStep4() {
  var el = document.getElementById('wz-review-content');
  if (!el) return;
  var store = _wz.store || {};
  var html  = '';

  // Store header
  html += '<div style="padding:14px;background:var(--era-ice);border-radius:10px;margin-bottom:16px">'
    + '<div style="font-weight:700;font-size:15px;color:var(--era-navy)">' + wzEsc(store['Store Name'] || '') + '</div>'
    + '<div style="font-size:12px;color:var(--era-muted);margin-top:2px">' + wzEsc(store['Plant Code']||'') + ' · ' + wzEsc(store.brand||'') + ' · ' + wzCurrentPeriodLabel() + '</div>'
    + '</div>';

  _wz.modules.forEach(function(mod, i) {
    var meta = WZ_MODULE_META[mod];
    var st   = wzModuleStatus(mod);
    html += '<div class="wz-review-mod">'
      + '<div class="wz-review-mod-head">'
      + meta.icon + ' ' + meta.name
      + '<button onclick="wzGoStep(3);wzSwitchModule(' + i + ')" style="font-size:11px;color:var(--era-blue);font-weight:600;background:none;border:none;cursor:pointer">Edit</button>'
      + '</div>';

    if (mod === 'ldu') {
      var lduFilled = CONFIG.BRAND_LDU_COLUMNS.filter(function(b) { return (_wz.ldu[b]||{}).qty > 0; });
      var total     = lduFilled.reduce(function(a, b) { return a + ((_wz.ldu[b]||{}).qty||0); }, 0);
      html += '<div class="wz-review-row"><span class="wz-review-key">Total device</span><span class="wz-review-val">' + total + '</span></div>';
      html += '<div class="wz-review-row"><span class="wz-review-key">Brand terisi</span><span class="wz-review-val">' + lduFilled.length + ' brand</span></div>';
      if (lduFilled.length > 0) {
        html += '<div class="wz-review-row"><span class="wz-review-key">Detail</span><span class="wz-review-val" style="text-align:right">'
          + lduFilled.map(function(b) { return wzEsc(b) + ': ' + (_wz.ldu[b]||{}).qty; }).join(', ')
          + '</span></div>';
      }
    }

    if (mod === 'wallbay') {
      var wbFilled = CONFIG.BRAND_WALLBAY_COLUMNS.filter(function(b) {
        return _wz.wallbay[b] && (_wz.wallbay[b].foto1 || _wz.wallbay[b].foto2);
      });
      html += '<div class="wz-review-row"><span class="wz-review-key">Brand dengan foto</span><span class="wz-review-val">' + wbFilled.length + ' / ' + CONFIG.BRAND_WALLBAY_COLUMNS.length + '</span></div>';
    }

    if (mod === 'rak') {
      var rakFilled = Object.keys(_wz.rak).filter(function(k) { return (_wz.rak[k]||{}).qty > 0; });
      var rakTotal  = rakFilled.reduce(function(a,k) { return a + (_wz.rak[k]||{}).qty; }, 0);
      html += '<div class="wz-review-row"><span class="wz-review-key">Total qty display</span><span class="wz-review-val">' + rakTotal + '</span></div>';
      html += '<div class="wz-review-row"><span class="wz-review-key">Item terisi</span><span class="wz-review-val">' + rakFilled.length + ' item</span></div>';
    }

    if (mod === 'wb') {
      WB_TYPES.forEach(function(t) {
        var s = _wz.wb[t.key] || {};
        var label = s.installed ? 'Terpasang' : 'Belum';
        var dim   = (s.lebar || s.tinggi) ? ' · ' + (s.lebar||'?') + '×' + (s.tinggi||'?') : '';
        html += '<div class="wz-review-row">'
          + '<span class="wz-review-key">' + t.icon + ' ' + wzEsc(t.label) + '</span>'
          + '<span class="wz-review-val">' + label + dim + '</span>'
          + '</div>';
      });
    }

    html += '<div style="margin-top:8px"><span class="wz-mod-status ' + st.cls + '">' + st.label + '</span></div>'
      + '</div>';
  });

  el.innerHTML = html;
  wzSetNextBtn(true, '📤 Kirim Semua Data', false, 'danger');
}

// ── Navigation ────────────────────────────────────────────────────────
function wzGoStep(n) {
  _wz.step = n;
  wzSetStep(n);
  if (n === 2) wzRenderStep2();
  if (n === 3) {
    if (!Object.keys(_wz.ldu).length) wzInitModuleState();
    wzRenderStep3();
  }
  if (n === 4) wzRenderStep4();
  wzRenderSidebar();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function wzSetStep(n) {
  ['wz-s1','wz-s2','wz-s3','wz-s4'].forEach(function(id, i) {
    var el = document.getElementById(id);
    if (el) el.style.display = (i + 1 === n) ? 'block' : 'none';
  });
  [1,2,3,4].forEach(function(i) {
    var prog = document.getElementById('wz-prog-' + i);
    if (!prog) return;
    prog.className = 'wz-step' + (i < n ? ' done' : i === n ? ' active' : '');
  });
  var backBtn = document.getElementById('wz-btn-back');
  if (backBtn) backBtn.style.display = n > 1 ? 'flex' : 'none';

  if (n === 1) wzSetNextBtn(!!_wz.store, _wz.store ? 'Konfirmasi Toko →' : 'Verifikasi dulu');
  if (n === 2) wzSetNextBtn(true, 'Mulai Isi Data →');
  if (n === 3) wzUpdateStep3Nav();
  if (n === 4) wzSetNextBtn(true, '📤 Kirim Semua Data', false, 'danger');
}

function wzNext() {
  if (_wz.submitting) return;
  if (_wz.step === 1) {
    if (!_wz.store) { EraUI.toast('Verifikasi Plant Code terlebih dahulu.', 'warning'); return; }
    wzGoStep(2);
  } else if (_wz.step === 2) {
    wzGoStep(3);
  } else if (_wz.step === 3) {
    if (_wz.activeModule < _wz.modules.length - 1) {
      wzSwitchModule(_wz.activeModule + 1);
    } else {
      wzGoStep(4);
    }
  } else if (_wz.step === 4) {
    wzSubmitAll();
  }
}

function wzBack() {
  if (_wz.step === 2) wzGoStep(1);
  else if (_wz.step === 3) {
    if (_wz.activeModule > 0) {
      wzSwitchModule(_wz.activeModule - 1);
    } else {
      wzGoStep(2);
    }
  }
  else if (_wz.step === 4) wzGoStep(3);
}

function wzSetNextBtn(enabled, label, loading, variant) {
  var btn = document.getElementById('wz-btn-next');
  if (!btn) return;
  btn.disabled = !enabled;
  btn.className = 'wz-btn-next' + (variant === 'danger' ? ' danger' : '');
  if (loading) {
    btn.innerHTML = '<span class="era-spinner" style="width:18px;height:18px;border-color:#fff;border-top-color:transparent"></span> ' + (label || '');
  } else {
    btn.innerHTML = label || '';
  }
}

// ── Sidebar (desktop) ─────────────────────────────────────────────────
function wzRenderSidebar() {
  var el = document.getElementById('wz-sidebar-content');
  if (!el) return;
  if (!_wz.store) { el.innerHTML = '<div style="color:var(--era-muted);font-size:12px">Verifikasi toko untuk memulai.</div>'; return; }
  var html = '<div style="padding:10px;background:var(--era-ice);border-radius:8px;margin-bottom:12px">'
    + '<div style="font-weight:700;font-size:13px;color:var(--era-navy)">' + wzEsc(_wz.store['Store Name']||'') + '</div>'
    + '<div style="font-size:11px;color:var(--era-muted)">' + wzEsc(_wz.store['Plant Code']||'') + ' · ' + wzCurrentPeriodLabel() + '</div>'
    + '</div>';
  _wz.modules.forEach(function(mod) {
    var meta = WZ_MODULE_META[mod];
    var st   = wzModuleStatus(mod);
    html += '<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--era-border-soft)">'
      + '<span style="font-size:14px">' + meta.icon + '</span>'
      + '<span style="flex:1;font-size:12px;color:var(--era-secondary)">' + meta.name + '</span>'
      + '<span class="wz-mod-status ' + st.cls + '" style="font-size:10px">' + st.label + '</span>'
      + '</div>';
  });
  el.innerHTML = html;
}

// ── Submit ────────────────────────────────────────────────────────────
async function wzSubmitAll() {
  if (_wz.submitting) { EraUI.toast('Sedang mengirim, harap tunggu.', 'warning'); return; }
  if (!_wz.store) { EraUI.toast('Data toko tidak ditemukan.', 'danger'); return; }

  _wz.submitting = true;
  var guard = document.getElementById('wz-submit-guard');
  var upWrap = document.getElementById('wz-upload-wrap');
  var upLabel = document.getElementById('wz-upload-label');
  if (guard) guard.style.display = 'block';
  wzSetNextBtn(false, 'Mengirim...', true);

  try {
    // 1. Upload LDU
    if (_wz.modules.indexOf('ldu') >= 0) {
      if (upLabel) upLabel.textContent = 'Mengirim data LDU...';
      if (upWrap) upWrap.style.display = 'block';
      await wzSubmitLdu();
    }

    // 2. Upload Wallbay photos (if any)
    if (_wz.modules.indexOf('wallbay') >= 0) {
      var hasFoto = CONFIG.BRAND_WALLBAY_COLUMNS.some(function(b) {
        return _wz.wallbay[b] && (_wz.wallbay[b].foto1 || _wz.wallbay[b].foto2);
      });
      if (hasFoto) {
        if (upLabel) upLabel.textContent = 'Mengirim foto Wallbay...';
        await wzSubmitWallbay();
      }
    }

    // 3. Submit Rak Samsung
    if (_wz.modules.indexOf('rak') >= 0) {
      var hasRakQty = Object.keys(_wz.rak).some(function(k) { return (_wz.rak[k]||{}).qty > 0; });
      if (hasRakQty) {
        if (upLabel) upLabel.textContent = 'Mengirim data Rak Samsung...';
        await wzSubmitRak();
      }
    }

    // 4. Submit Wall Branding
    if (_wz.modules.indexOf('wb') >= 0) {
      if (upLabel) upLabel.textContent = 'Mengirim data Wall Branding...';
      await wzSubmitWb();
    }

    // All success
    if (upWrap) upWrap.style.display = 'none';
    wzClearDraftAfterSubmit();
    wzShowSuccess();

  } catch(e) {
    _wz.submitting = false;
    if (guard) guard.style.display = 'none';
    if (upWrap) upWrap.style.display = 'none';
    wzSetNextBtn(true, '📤 Coba Lagi', false, 'danger');
    EraUI.toast('Gagal: ' + e.message + '. Cek koneksi dan coba lagi.', 'danger');
  }
}

function wzSubmitLdu() {
  return new Promise(function(resolve, reject) {
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action', 'submit');
    url.searchParams.set('store', _wz.store['Plant Code']);
    url.searchParams.set('storeName', _wz.store['Store Name'] || '');

    // Build brand map (preserve existing payload exactly)
    var brandMap = {};
    CONFIG.BRAND_LDU_COLUMNS.forEach(function(col) { brandMap[col.toUpperCase()] = col; });

    CONFIG.BRAND_LDU_COLUMNS.forEach(function(brand) {
      var state  = _wz.ldu[brand] || { qty: 0, status: 'display' };
      var qty    = state.qty || 0;
      var status = state.status || 'display';
      url.searchParams.set(brand, qty);
      url.searchParams.set(brand + '_Display',      status === 'display' ? qty : 0);
      url.searchParams.set(brand + '_TidakDisplay', status === 'tidak'   ? qty : 0);
      url.searchParams.set(brand + '_Rusak',         status === 'rusak'   ? qty : 0);
    });

    fetch(url.toString())
      .then(function(r) { return r.json(); })
      .then(function(j) {
        if (j.status === 'success') resolve(j);
        else reject(new Error('LDU: ' + (j.message || 'Gagal menyimpan.')));
      })
      .catch(function(e) { reject(new Error('LDU: ' + (e.message || 'Koneksi gagal.'))); });
  });
}

function wzSubmitWallbay() {
  // Collect photos from IndexedDB then upload via Apps Script
  var prefix = 'wb-';
  return idbGetAll(prefix).then(function(photos) {
    if (!Object.keys(photos).length) return;
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action', 'submitWallbay');
    url.searchParams.set('store', _wz.store['Plant Code']);
    url.searchParams.set('storeName', _wz.store['Store Name'] || '');

    // Add base64 photos per brand slot
    Object.keys(photos).forEach(function(slotId) {
      url.searchParams.set(slotId, photos[slotId]);
    });

    return fetch(url.toString()).then(function(r) { return r.json(); }).then(function(j) {
      if (j.status !== 'success') throw new Error('Wallbay: ' + (j.message || 'Gagal menyimpan foto.'));
    });
  });
}

function wzSubmitRak() {
  return new Promise(function(resolve, reject) {
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action', 'submitRakSamsung');
    url.searchParams.set('store', _wz.store['Plant Code']);
    url.searchParams.set('storeName', _wz.store['Store Name'] || '');

    Object.keys(_wz.rak).forEach(function(key) {
      url.searchParams.set(key, (_wz.rak[key]||{}).qty || 0);
    });

    fetch(url.toString())
      .then(function(r) { return r.json(); })
      .then(function(j) {
        if (j.status === 'success') resolve(j);
        else reject(new Error('Rak: ' + (j.message || 'Gagal menyimpan.')));
      })
      .catch(function(e) { reject(new Error('Rak: ' + (e.message || 'Koneksi gagal.'))); });
  });
}

function wzSubmitWb() {
  return idbGetAll('wbr-').then(function(photos) {
    return new Promise(function(resolve, reject) {
      var url = new URL(CONFIG.API_URL);
      url.searchParams.set('action', 'submitWallBranding');
      url.searchParams.set('store', _wz.store['Plant Code']);
      url.searchParams.set('storeName', _wz.store['Store Name'] || '');

      WB_TYPES.forEach(function(t) {
        var s = _wz.wb[t.key] || {};
        url.searchParams.set(t.key + '_installed', s.installed ? '1' : '0');
        url.searchParams.set(t.key + '_lebar',     s.lebar  || '');
        url.searchParams.set(t.key + '_tinggi',    s.tinggi || '');
        var photoKey = 'wbr-' + t.key;
        if (photos[photoKey]) url.searchParams.set(t.key + '_foto', photos[photoKey]);
      });

      fetch(url.toString())
        .then(function(r) { return r.json(); })
        .then(function(j) {
          if (j.status === 'success') resolve(j);
          else reject(new Error('Wall Branding: ' + (j.message || 'Gagal menyimpan.')));
        })
        .catch(function(e) { reject(new Error('Wall Branding: ' + (e.message || 'Koneksi gagal.'))); });
    });
  });
}

// ── Post-submit ────────────────────────────────────────────────────────
function wzClearDraftAfterSubmit() {
  try { localStorage.removeItem(wzDraftKey()); } catch(e) {}
  if (_wz.store) idbDelPrefix((_wz.store['Plant Code'] || '') + ':');
}

function wzShowSuccess() {
  _wz.submitting = false;
  var store = _wz.store || {};
  var sub   = document.getElementById('wz-success-sub');
  if (sub) sub.textContent = store['Store Name'] + ' · ' + wzCurrentPeriodLabel() + ' · ' + _wz.modules.length + ' modul dikirim';
  var succ = document.getElementById('wz-success');
  if (succ) succ.classList.add('open');
  lucide.createIcons();
}

function wzReset() {
  _wz.store = null; _wz.modules = []; _wz.activeModule = 0;
  _wz.ldu = {}; _wz.wallbay = {}; _wz.rak = {}; _wz.wb = {};
  _wz.submitting = false;
  var succ = document.getElementById('wz-success');
  if (succ) succ.classList.remove('open');
  var pcInput = document.getElementById('wz-plant-code');
  if (pcInput) pcInput.value = '';
  var card = document.getElementById('wz-store-card');
  if (card) card.style.display = 'none';
  var sub = document.getElementById('wz-header-sub');
  if (sub) sub.textContent = 'Region 5';
  wzGoStep(1);
  wzSetNextBtn(false, 'Verifikasi dulu');
}

// ── Helpers ────────────────────────────────────────────────────────────
function wzEsc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function wzShowErr(msgEl, errEl, msg) {
  if (msgEl) msgEl.innerHTML = msg;
  if (errEl) errEl.style.display = 'flex';
}
