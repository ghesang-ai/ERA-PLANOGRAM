// assets/js/wall-branding-detail.js — detail Wall Branding Erafone per toko: collage foto + Qty/Ukuran
// URL: wall-branding-detail.html?code=E027&month=2026-09
// Requires: config.js, rak-common.js, SheetJS (Export)
//
// Mirip rak-erafone-detail.js (toko diverifikasi async ke sheet master + detectBrandToko === 'Erafone',
// tanpa katalog toko statis), bedanya tiap titik lokasi punya field tambahan "ukuran" yang ditampilkan
// di tabel Qty & di collage foto.

var _d = { code: '', store: null, month: '', months: [], row: null, tab: 'foto', items: [], byKey: {}, cfg: null };

document.addEventListener('DOMContentLoaded', function() {
  var q = new URLSearchParams(location.search);
  _d.code  = (q.get('code') || '').toUpperCase();
  _d.month = q.get('month') || '';
  _d.tab   = q.get('tab') === 'qty' ? 'qty' : 'foto';

  Promise.all([
    fetch('assets/data/wall-branding.json').then(function(r) { return r.json(); }),
    lookupErafoneStore(_d.code)
  ]).then(function(res) {
    _d.cfg = res[0];
    _d.items = _d.cfg.items;
    _d.store = res[1];
    if (!_d.store) return showFail('Toko <b>' + rakEsc(_d.code || '-') + '</b> tidak ditemukan atau bukan toko Erafone.');
    load();
  }).catch(function(err) { showFail('Gagal memuat data toko. ' + rakEsc(err.message)); });
});

// Verifikasi toko dari sheet master (bukan katalog statis) — harus brand toko "Erafone"
function lookupErafoneStore(code) {
  if (!code) return Promise.resolve(null);
  return Promise.all([
    fetch(new URL('?store=' + encodeURIComponent(code), CONFIG.API_URL).toString()).then(function(r) { return r.json(); }),
    fetch('assets/data/store-areas.json').then(function(r) { return r.json(); }).catch(function() { return {}; })
  ]).then(function(res) {
    var j = res[0], areas = res[1] || {};
    if (j.status !== 'success') throw new Error(j.message || 'Gagal memeriksa toko');
    var row = (j.data && j.data[0]) || null;
    var name = row ? row['Store Name'] : '';
    if (!name || CONFIG.detectBrandToko(name) !== 'Erafone') return null;
    return { name: name, area: areas[code] || '-' };
  });
}

// GET action=getWallBranding (&store=&month=)
function wbApi(params) {
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getWallBranding');
  Object.keys(params || {}).forEach(function(k) { if (params[k]) u.searchParams.set(k, params[k]); });
  return fetch(u.toString()).then(function(r) { return r.json(); }).then(function(j) {
    if (j.status !== 'success') throw new Error(j.message || 'API error');
    if (typeof j.month !== 'string') throw new Error(RAK_OLD_BACKEND_MSG);
    return j;
  });
}

function showFail(html) {
  document.getElementById('view').innerHTML = '<div class="state-cell">⚠️ ' + html + '<br><br><a class="btn btn-blue" href="wall-branding-dashboard.html">← Kembali ke dashboard</a></div>';
}

function load() {
  document.getElementById('view').innerHTML = '<div class="state-cell"><span class="spinner"></span>Memuat data...</div>';
  wbApi({ store: _d.code, month: _d.month }).then(function(j) {
    _d.month  = j.month;
    _d.months = j.availableMonths && j.availableMonths.length ? j.availableMonths : [j.month];
    _d.row    = j.data || null;
    _d.byKey  = {};
    ((_d.row && _d.row.items) || []).forEach(function(it) { _d.byKey[it.key] = it; });
    history.replaceState(null, '', 'wall-branding-detail.html?code=' + encodeURIComponent(_d.code) + '&month=' + encodeURIComponent(_d.month) + (_d.tab === 'qty' ? '&tab=qty' : ''));
    render();
  }).catch(function(err) { showFail(err.message === RAK_OLD_BACKEND_MSG ? rakEsc(err.message) : 'Gagal memuat data. ' + rakEsc(err.message)); });
}

function setTab(t) { _d.tab = t; history.replaceState(null, '', location.search.replace(/&tab=\w+/, '') + (t === 'qty' ? '&tab=qty' : '')); render(); }
function setMonth(m) { _d.month = m; load(); }

// qty, ukuran (Lebar x Tinggi, cm — konsep sama seperti Wallbay) & foto satu titik lokasi dari data tersimpan
function stateOf(it) {
  var s = _d.byKey[it.key];
  var lebar = s ? (s.lebar || '') : '', tinggi = s ? (s.tinggi || '') : '';
  var ukuran = (lebar || tinggi) ? (lebar || '?') + ' x ' + (tinggi || '?') + ' cm' : '';
  return { has: !!(s && s.photoUrl), qty: s ? Number(s.qty) || 0 : 0, ok: s && s.ok ? s.ok : [], ukuran: ukuran, lebar: lebar, tinggi: tinggi, s: s || null };
}

function totals() {
  var target = 0, actual = 0, foto = 0, gaps = 0;
  _d.items.forEach(function(it) {
    var st = stateOf(it); target += it.target; actual += st.qty; if (st.has) foto++; if (st.qty < it.target) gaps++;
  });
  return { target: target, actual: actual, foto: foto, gaps: gaps, pct: rakPct(actual, target) };
}

function render() {
  var sub = !!_d.row, t = totals(), bulan = rakMonthLabel(_d.month);
  var statusBadge = sub ? '<span class="badge-ok">Submitted ' + bulan + '</span>' : '<span class="badge-warn">Belum Submit ' + bulan + '</span>';
  var warn = sub ? '' : '<div class="sd-warn">⏳ Toko ini belum submit Wall Branding periode ' + bulan + '. Bingkai di bawah masih kosong (placeholder).' +
    (_d.months.length > 1 ? ' Coba pilih periode lain.' : '') + '</div>';

  document.getElementById('view').innerHTML =
    '<div class="sd-head"><h1>' + rakEsc(_d.store.name) + '</h1><div class="sd-meta">' +
      '<span>📍 Plant Code: <b>' + rakEsc(_d.code) + '</b></span><span>🏷️ Brand: <b>Erafone</b></span><span>🗺️ Region 5 · ' + rakEsc(_d.store.area || '-') + '</span>' +
      '<span>Status: ' + statusBadge + '</span><span>Last Submit: <b>' + (sub ? rakFmtDate(_d.row.lastUpdated) : '-') + '</b></span>' +
      '<span>Qty Display: <b style="color:' + (sub ? rakColor(t.pct) : 'var(--gray-400)') + '">' + (sub ? t.actual + ' / ' + t.target + ' titik (' + t.pct + '%)' : '—') + '</b></span>' +
    '</div></div>' +

    '<div class="sd-bar no-print">' +
      '<button class="sd-tab' + (_d.tab === 'qty' ? ' active' : '') + '" onclick="setTab(\'qty\')">📊 Qty &amp; Ukuran</button>' +
      '<button class="sd-tab' + (_d.tab === 'foto' ? ' active' : '') + '" onclick="setTab(\'foto\')">📸 Foto Wall Branding</button>' +
      '<div class="sd-spacer"></div>' +
      (_d.months.length > 1 ? '<div class="period-row" style="padding:0"><span>Periode:</span>' + _d.months.map(function(m) {
        return '<button class="period-btn' + (m === _d.month ? ' active' : '') + '" onclick="setMonth(\'' + m + '\')">' + rakMonthLabel(m) + '</button>';
      }).join('') + '</div>' : '') +
    '</div>' + warn +
    (_d.tab === 'foto' ? fotoHtml(sub) : qtyHtml(sub, t));
}

function fotoHtml(sub) {
  var frames = _d.items.map(function(it) {
    var label = rakEsc(it.name.toUpperCase());
    var st = stateOf(it);
    var badge = sub ? '<span class="cg-qty" style="color:' + (st.qty >= it.target ? '#15803d' : st.qty ? '#b45309' : '#b91c1c') + '">' + (st.ukuran ? rakEsc(st.ukuran) : (st.qty + '/' + it.target)) + '</span>' : '';
    var body;
    if (st.has) {
      var m = st.s.meta, tip = m ? 'Diambil ' + (m.takenAt ? rakFmtDate(m.takenAt) : '-') + (m.device ? ' · ' + m.device : '') + (m.address ? ' · ' + m.address : '') : '';
      body = '<div class="cg-photo" title="' + rakEsc(tip) + '"><a href="' + rakEsc(st.s.photoUrl) + '" target="_blank" rel="noopener">' +
        '<img src="' + rakThumb(rakFileId(st.s), 500) + '" alt="' + label + '" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.innerHTML=\'📷\'"></a>' + badge + '</div>';
    } else {
      body = '<div class="cg-photo empty">' + badge + '</div>';
    }
    return '<div class="cg-frame"><div class="cg-label">' + label + '</div>' + body + '</div>';
  }).join('');

  return '<div class="sd-bar no-print" style="margin-bottom:8px"><div class="sd-title">Foto Wall Branding Erafone</div><div class="sd-spacer"></div>' +
      '<label class="sd-check"><input type="checkbox" checked onchange="document.getElementById(\'collage\').classList.toggle(\'hide-qty\',!this.checked)"> Tampilkan ukuran di frame</label>' +
      '<button class="btn-shot" id="btn-shot" onclick="screenshotCollage()">📸 Screenshot</button>' +
      '<button class="btn-pdf" id="btn-pdf" onclick="exportCollagePdf()">📥 Export PDF</button></div>' +
    '<div class="collage" id="collage">' +
      '<div class="cg-title">(' + rakEsc(_d.code) + ') ' + rakEsc(_d.store.name) + '</div>' +
      '<div class="cg-grid">' + frames + '</div>' +
      '<div class="cg-note"><ul>' +
        '<li>Upload foto dengan mode potrait / vertical dengan ukuran 3:4 agar pas di frame</li>' +
        '<li>Jangan mengupload foto screenshoot, karena ukuran akan tidak pas di frame</li>' +
        '<li>Jika ada salah satu titik yg kosong tidak perlu upload pada titik tersebut</li>' +
        '<li>Jangan meresize atau merubah posisi apapun di dalam design templete</li></ul></div>' +
    '</div>';
}

function qtyHtml(sub, t) {
  var rows = _d.items.map(function(it, k) {
    var st = stateOf(it);
    var status = !sub ? '<span class="muted">—</span>' : st.qty >= it.target ? '<span class="badge-ok">Lengkap</span>' : st.qty ? '<span class="badge-warn">Kurang</span>' : '<span class="badge-bad">Kosong</span>';
    var foto = st.has ? '<a href="' + rakEsc(st.s.photoUrl) + '" target="_blank" rel="noopener" title="Buka foto">📷</a>' : '<span class="muted">—</span>';
    var ukuran = st.ukuran ? '<b>' + rakEsc(st.ukuran) + '</b>' : '<span class="muted">—</span>';
    return '<tr><td class="col-num">' + (k + 1) + '</td><td class="col-store">' + rakEsc(it.name) + '</td>' +
      '<td style="text-align:center">' + ukuran + '</td>' +
      '<td class="col-num">' + it.target + '</td>' +
      '<td class="col-num" style="color:' + (!sub ? 'var(--gray-400)' : st.qty >= it.target ? '#15803d' : '#b45309') + '">' + (sub ? st.qty : '—') + '</td>' +
      '<td style="text-align:center">' + status + '</td><td style="text-align:center">' + foto + '</td></tr>';
  }).join('');

  return '<div class="sd-title" style="margin-bottom:12px">Update Qty &amp; Ukuran Wall Branding</div><div class="table-wrap"><table class="data-table">' +
    '<thead><tr><th style="text-align:center">No</th><th>Titik Lokasi</th><th style="text-align:center">Ukuran</th><th style="text-align:center">Target Display</th><th style="text-align:center">Aktual</th><th style="text-align:center">Status</th><th style="text-align:center">Foto</th></tr></thead>' +
    '<tbody>' + rows + '<tr class="qty-total"><td></td><td>TOTAL</td><td></td><td class="col-num">' + t.target + '</td><td class="col-num">' + (sub ? t.actual : '—') +
    '</td><td style="text-align:center">' + (sub ? t.pct + '%' : '—') + '</td><td style="text-align:center">' + (sub ? t.foto + '/' + _d.items.length : '—') + '</td></tr></tbody></table></div>';
}

// Export Excel: tabel Qty & Ukuran toko ini untuk periode terpilih
function exportStoreWb() {
  if (!_d.store) return;
  var rows = _d.items.map(function(it, k) {
    var st = stateOf(it), m = st.s && st.s.meta;
    return {
      'No': k + 1, 'Titik Lokasi': it.name, 'Ukuran': st.ukuran || '', 'Target Display': it.target,
      'Aktual': _d.row ? st.qty : '', 'Status': !_d.row ? '' : st.qty >= it.target ? 'Lengkap' : st.qty ? 'Kurang' : 'Kosong',
      'Link Foto': st.has ? st.s.photoUrl : '', 'Foto Diambil': m && m.takenAt ? rakFmtDate(m.takenAt) : '', 'Lokasi Foto': m && m.address ? m.address : ''
    };
  });
  var wb = XLSX.utils.book_new(), ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 16 }, { wch: 14 }, { wch: 8 }, { wch: 10 }, { wch: 46 }, { wch: 14 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Wall Branding');
  var now = new Date(), ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  XLSX.writeFile(wb, 'ERA-PLANOGRAM-WALL-BRANDING-' + _d.code + '-' + rakMonthLabel(_d.month).toUpperCase().replace(/\s+/g, '-') + '_' + ymd + '.xlsx');
}

// ══════════════════════════════════════════════════════════════
// Screenshot (PNG 16:9) & Export PDF — collage digambar langsung ke <canvas> 1920×1080
// ══════════════════════════════════════════════════════════════
var CG_W = 1920, CG_H = 1080, CG_BLUE = '#0a4fb0';
var CG_NOTES = [
  'Upload foto dengan mode potrait / vertical dengan ukuran 3:4 agar pas di frame',
  'Jangan mengupload foto screenshoot, karena ukuran akan tidak pas di frame',
  'Jika ada salah satu titik yg kosong tidak perlu upload pada titik tersebut',
  'Jangan meresize atau merubah posisi apapun di dalam design templete'
];

function cgPath(ctx, x, y, w, h, r) {
  var c = typeof r === 'number' ? [r, r, r, r] : r;
  ctx.beginPath();
  ctx.moveTo(x + c[0], y); ctx.lineTo(x + w - c[1], y); ctx.quadraticCurveTo(x + w, y, x + w, y + c[1]);
  ctx.lineTo(x + w, y + h - c[2]); ctx.quadraticCurveTo(x + w, y + h, x + w - c[2], y + h);
  ctx.lineTo(x + c[3], y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - c[3]);
  ctx.lineTo(x, y + c[0]); ctx.quadraticCurveTo(x, y, x + c[0], y); ctx.closePath();
}
function cgLoadImg(url, tries) {
  tries = tries == null ? 1 : tries;
  return new Promise(function(resolve) {
    var im = new Image(), t = setTimeout(function() { resolve(null); }, 25000);
    im.crossOrigin = 'anonymous';
    im.referrerPolicy = 'no-referrer';
    im.onload  = function() { clearTimeout(t); resolve(im); };
    im.onerror = function() {
      clearTimeout(t);
      if (tries > 0) setTimeout(function() { cgLoadImg(url, tries - 1).then(resolve); }, 1500); else resolve(null);
    };
    im.src = url;
  });
}
function cgWrap(ctx, text, maxW) {
  var words = text.split(' '), lines = [], cur = '';
  words.forEach(function(w) {
    var test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
  });
  if (cur) lines.push(cur);
  return lines;
}
function cgCover(ctx, im, x, y, w, h) {
  var s = Math.max(w / im.width, h / im.height), sw = w / s, sh = h / s;
  ctx.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y, w, h);
}
function cgEmptyPhoto(ctx, x, y, w, h) {
  var g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#9fd4ff'); g.addColorStop(1, '#f1f9ff');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  var sx = w / 120, sy = h / 160;
  ctx.fillStyle = '#fff';
  [[40, 50, 20, 11], [60, 42, 14, 12], [78, 52, 16, 10]].forEach(function(e) {
    ctx.beginPath(); ctx.ellipse(x + e[0] * sx, y + e[1] * sy, e[2] * sx, e[3] * sy, 0, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#8ea60a'; ctx.beginPath(); ctx.moveTo(x, y + 126 * sy); ctx.quadraticCurveTo(x + 40 * sx, y + 96 * sy, x + w, y + 130 * sy); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
  ctx.fillStyle = '#a7bd1c'; ctx.beginPath(); ctx.moveTo(x, y + 140 * sy); ctx.quadraticCurveTo(x + 60 * sx, y + 116 * sy, x + w, y + 142 * sy); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
}

async function buildCollageCanvas(showQty) {
  if (document.fonts && document.fonts.load) {
    try { await Promise.all(['900 46px Inter','700 22px Inter','600 16px Inter'].map(function(f){return document.fonts.load(f);})); } catch(e) {}
  }
  var FONT = 'Inter, -apple-system, "Segoe UI", Arial, sans-serif';
  var items = _d.items.map(function(it) { return { it: it, na: false, st: stateOf(it), img: null }; });
  var queue = items.filter(function(f) { return f.st.has && rakFileId(f.st.s); }), qi = 0;
  async function worker() {
    while (qi < queue.length) {
      var f = queue[qi++];
      f.img = await cgLoadImg('https://lh3.googleusercontent.com/d/' + encodeURIComponent(rakFileId(f.st.s)) + '=w800');
    }
  }
  await Promise.all([0, 1, 2, 3, 4, 5].map(worker));

  var canvas = document.createElement('canvas'); canvas.width = CG_W; canvas.height = CG_H;
  var ctx = canvas.getContext('2d');

  // Dark navy background
  ctx.fillStyle = '#0d1b3e'; ctx.fillRect(0, 0, CG_W, CG_H);

  var PAD = 28, titleH = 90;
  var title = '(' + _d.code + ') ' + _d.store.name;
  var subtitle = (_d.store.region || '') + (_d.store.city ? ' · ' + _d.store.city : '') + ' · ' + (_d.store.brand || 'Erafone');

  // Title header
  ctx.font = '900 46px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  var tw = Math.min(CG_W - 80, ctx.measureText(title).width + 120);
  cgPath(ctx, (CG_W - tw) / 2, PAD, tw, titleH, 18); ctx.fillStyle = CG_BLUE; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.fillText(title, CG_W / 2, PAD + titleH / 2 - 12, tw - 60);
  ctx.font = '500 18px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText(subtitle, CG_W / 2, PAD + titleH / 2 + 24, tw - 60);

  // Notes 2-column
  var noteH = 90, noteW = 1640, noteX = (CG_W - noteW) / 2, noteY = CG_H - PAD - noteH;
  cgPath(ctx, noteX, noteY, noteW, noteH, 20);
  ctx.fillStyle = 'rgba(21,101,216,0.4)'; ctx.fill();
  ctx.strokeStyle = 'rgba(99,160,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '500 15px ' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  var col1 = CG_NOTES.slice(0, 2), col2 = CG_NOTES.slice(2);
  col1.forEach(function(t, i) { ctx.fillText('•  ' + t, noteX + 40, noteY + 26 + i * 30); });
  col2.forEach(function(t, i) { ctx.fillText('•  ' + t, noteX + noteW / 2 + 20, noteY + 26 + i * 30); });

  var COLS = 9, GAP = 16, HEAD = 78;
  var gridTop = PAD + titleH + 20, gridBot = noteY - 20, rows = Math.ceil(items.length / COLS);
  var fh = (gridBot - gridTop - (rows - 1) * GAP) / rows;
  var maxInRow = Math.min(COLS, items.length);
  var fw = (CG_W - 2 * PAD - (maxInRow - 1) * GAP) / maxInRow;
  var ph = fh - HEAD;

  var failed = 0;
  items.forEach(function(f, i) {
    var row = Math.floor(i / COLS), inRow = Math.min(COLS, items.length - row * COLS), col = i % COLS;
    var rowW = inRow * fw + (inRow - 1) * GAP, x = (CG_W - rowW) / 2 + col * (fw + GAP), y = gridTop + row * (fh + GAP);

    // Card background
    cgPath(ctx, x, y, fw, fh, 16); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1; ctx.stroke();

    // Label header
    cgPath(ctx, x, y, fw, HEAD, [16, 16, 0, 0]); ctx.fillStyle = CG_BLUE; ctx.fill();

    // Label text — 2 lines: "WALLBRANDING" then type
    var words = f.it.name.toUpperCase().split(' ');
    var line1 = words[0], line2 = words.slice(1).join(' ');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = '900 22px ' + FONT; ctx.fillText(line1, x + fw / 2, y + HEAD / 2 - 13, fw - 20);
    ctx.font = '700 20px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(line2 || line1, x + fw / 2, y + HEAD / 2 + 15, fw - 20);

    // Photo area
    var px = x, py = y + HEAD;
    ctx.save(); cgPath(ctx, px, py, fw, ph, [0, 0, 16, 16]); ctx.clip();
    if (f.img) cgCover(ctx, f.img, px, py, fw, ph);
    else if (f.st.has) {
      ctx.fillStyle = '#1e293b'; ctx.fillRect(px, py, fw, ph);
      ctx.fillStyle = '#64748b'; ctx.font = '600 16px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Foto gagal dimuat', px + fw / 2, py + ph / 2); failed++;
    } else cgEmptyPhoto(ctx, px, py, fw, ph);
    ctx.restore();

    // Size badge — full width, centered, bottom of photo
    if (showQty && _d.row) {
      var txt = f.st.ukuran || (f.st.qty + '/' + f.it.target);
      var bh = 48, bx = px + 16, by = py + ph - bh - 14, bw = fw - 32;
      cgPath(ctx, bx, by, bw, bh, 12);
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.font = '900 24px ' + FONT; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx + bw / 2, by + bh / 2);
    }
  });
  return { canvas: canvas, failed: failed };
}

function cgFileName(ext) {
  var now = new Date(), ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  return 'ERA-PLANOGRAM-WALL-BRANDING-' + _d.code + '-' + rakMonthLabel(_d.month).toUpperCase().replace(/\s+/g, '-') + '_' + ymd + '.' + ext;
}
function cgBusy(on, txt) {
  ['btn-shot', 'btn-pdf'].forEach(function(id) { var b = document.getElementById(id); if (b) b.disabled = on; });
  var s = document.getElementById('btn-shot'); if (s && !on) s.innerHTML = '📸 Screenshot';
  var p = document.getElementById('btn-pdf');  if (p && !on) p.innerHTML = '📥 Export PDF';
  if (on && txt) { var t = document.getElementById(txt === 'pdf' ? 'btn-pdf' : 'btn-shot'); if (t) t.innerHTML = '⏳ Memproses...'; }
}
function cgShowQty() { var c = document.getElementById('collage'); return !(c && c.classList.contains('hide-qty')); }
function cgDownload(href, name) { var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }

async function screenshotCollage() {
  cgBusy(true, 'shot');
  try {
    var r = await buildCollageCanvas(cgShowQty());
    var blob = await new Promise(function(res) { r.canvas.toBlob(res, 'image/png'); });
    if (!blob) throw new Error('Gagal membuat gambar');
    var url = URL.createObjectURL(blob); cgDownload(url, cgFileName('png')); setTimeout(function() { URL.revokeObjectURL(url); }, 4000);
    rakToast(r.failed ? '⚠️ Screenshot tersimpan, tetapi ' + r.failed + ' foto gagal dimuat' : '✅ Screenshot tersimpan (PNG 1920×1080)');
  } catch (err) { rakToast('❌ Screenshot gagal: ' + err.message); console.error(err); }
  cgBusy(false);
}

async function exportCollagePdf() {
  if (!window.jspdf) { rakToast('❌ Pustaka PDF belum termuat. Muat ulang halaman lalu coba lagi.'); return; }
  cgBusy(true, 'pdf');
  try {
    var r = await buildCollageCanvas(cgShowQty());
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'px', format: [CG_W, CG_H], compress: true });
    doc.addImage(r.canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, CG_W, CG_H);
    doc.save(cgFileName('pdf'));
    rakToast(r.failed ? '⚠️ PDF tersimpan, tetapi ' + r.failed + ' foto gagal dimuat' : '✅ PDF tersimpan');
  } catch (err) { rakToast('❌ Export PDF gagal: ' + err.message); console.error(err); }
  cgBusy(false);
}
