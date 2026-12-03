// assets/js/wallbay-dashboard.js — dashboard Wallbay (foto compliance per brand)
// Requires: config.js, rak-common.js (dipakai untuk helper format/escape bersama)
// Sumber data: Apps Script default GET (sheet ERA-PLANOGRAM) — kolom <Brand>_Wallbay_Foto / <Brand>_Wallbay2_Foto.

var DISPLAY_BRANDS = CONFIG.BRAND_LDU_DISPLAY; // ['Apple','Samsung','Oppo','Xiaomi','Huawei']
var _wb = { month: '', months: [], stores: [], filtered: [], qf: '' };

document.addEventListener('DOMContentLoaded', function() {
  fetch('assets/data/store-areas.json')
    .then(function(r) { return r.json(); })
    .then(function(data) { _storeAreas = data; })
    .catch(function() {})
    .finally(function() { loadMonth(''); });
});

var _storeAreas = {};

function showError(msg) {
  document.getElementById('tb').innerHTML = '<tr><td colspan="7" class="state-cell">⚠️ ' + rakEsc(msg) + '</td></tr>';
}

// "2026-07-15T.." / row['Submit_Month'] → "2026-07"
function rowSubmitMonth(row) {
  var v = row['Submit_Month'];
  if (!v) return '';
  var d = new Date(v);
  if (isNaN(d.getTime())) return String(v).trim();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function loadMonth(month) {
  document.getElementById('tb').innerHTML = '<tr><td colspan="7" class="state-cell"><span class="spinner"></span>Memuat data...</td></tr>';
  var url = new URL(CONFIG.API_URL);
  if (month) url.searchParams.set('month', month);
  fetch(url.toString()).then(function(r) { return r.json(); }).then(function(j) {
    if (j.status !== 'success') throw new Error(j.message || 'API error');
    _wb.month  = j.activeMonth || month;
    _wb.months = j.availableMonths && j.availableMonths.length ? j.availableMonths.slice(0, 2) : [_wb.month];
    buildStores(j.data || []);
    rakTopbarTime();
    renderAll();
  }).catch(function(err) {
    showError('Gagal memuat data. ' + err.message);
    ['kpis', 'area-cards', 'wb-chart', 'donut-card', 'period-row'].forEach(function(id) {
      var el = document.getElementById(id); if (el) el.innerHTML = '';
    });
    console.error('wallbay-dashboard load error:', err);
  });
}

function buildStores(rows) {
  _wb.stores = rows.map(function(row) {
    var code = (row['Plant Code'] || '').toString().trim().toUpperCase();
    var name = (row['Store Name'] || code).toString();
    var area = _storeAreas[code] || '-';
    var sub  = row['Status'] === 'Submitted' && rowSubmitMonth(row) === _wb.month;

    var filledSlots = 0, completeBrands = 0;
    var perBrand = DISPLAY_BRANDS.map(function(b) {
      var f1 = !!row[b + '_Wallbay_Foto'], f2 = !!row[b + '_Wallbay2_Foto'];
      var filled = (f1 ? 1 : 0) + (f2 ? 1 : 0);
      filledSlots += filled;
      if (filled === 2) completeBrands++;
      return { brand: b, filled: filled };
    });

    return {
      code: code, name: name, area: area, sub: sub, last: row['Last Submit'] || '',
      filledSlots: filledSlots, totalSlots: DISPLAY_BRANDS.length * 2,
      completeBrands: completeBrands, perBrand: perBrand,
      pct: rakPct(filledSlots, DISPLAY_BRANDS.length * 2)
    };
  }).sort(function(a, b) { return a.code < b.code ? -1 : a.code > b.code ? 1 : 0; });
}

function renderAll() {
  var S = _wb.stores, total = S.length, subs = S.filter(function(d) { return d.sub; });
  var nSub = subs.length, nPend = total - nSub, pct = rakPct(nSub, total);
  var slotsTotal = rakSum(subs.map(function(d) { return d.totalSlots; }));
  var slotsFilled = rakSum(subs.map(function(d) { return d.filledSlots; }));
  var slotsPct = rakPct(slotsFilled, slotsTotal);
  var gapStores = subs.filter(function(d) { return d.completeBrands < DISPLAY_BRANDS.length; }).length;
  var bulan = rakMonthLabel(_wb.month);

  document.getElementById('kpis').innerHTML =
    '<div class="summary-card sc--accent"><div class="sc-top"><div class="sc-icon">🗂️</div><div class="sc-badge">' + pct + '% Rate</div></div>' +
      '<div class="sc-value">' + nSub + '<span>/' + total + '</span></div><div class="sc-label">Toko Sudah Submit Bulan Ini</div>' +
      '<div class="sc-bar"><div class="sc-bar-fill" style="width:' + pct + '%"></div></div><div class="sc-foot">📆 ' + bulan + ' · ' + nPend + ' toko belum submit</div></div>' +
    '<div class="summary-card sc--month"><div class="sc-top"><div class="sc-icon">📷</div><div class="sc-badge sc-badge--month">Target ≥ ' + RAK_TARGET_PCT + '%</div></div>' +
      '<div class="sc-value sc-value--month">' + slotsPct + '<span>%</span></div><div class="sc-label">Pemenuhan Foto Wallbay</div>' +
      '<div class="sc-bar"><div class="sc-bar-fill sc-bar-fill--month" style="width:' + slotsPct + '%"></div></div><div class="sc-foot">✅ ' + slotsFilled + ' dari ' + slotsTotal + ' slot foto terisi</div></div>' +
    '<div class="summary-card sc--pending"><div class="sc-top"><div class="sc-icon">⏳</div><div class="sc-badge">' + (100 - pct) + '%</div></div>' +
      '<div class="sc-value">' + nPend + '</div><div class="sc-label">Toko Belum Submit Bulan Ini</div>' +
      '<div class="sc-bar"><div class="sc-bar-fill" style="width:' + (100 - pct) + '%"></div></div><div class="sc-foot">📣 Bisa dikirim Auto Reminder WhatsApp</div></div>' +
    '<div class="summary-card sc--rusak"><div class="sc-top"><div class="sc-icon">🧩</div><div class="sc-badge sc-badge--rusak">' + gapStores + ' toko</div></div>' +
      '<div class="sc-value sc-value--rusak">' + gapStores + '</div><div class="sc-label">Toko Foto Wallbay Belum Lengkap</div>' +
      '<div class="sc-bar"><div class="sc-bar-fill sc-bar-fill--rusak" style="width:' + (nSub ? gapStores / nSub * 100 : 0) + '%"></div></div><div class="sc-foot">⚠️ Ada brand belum 2 foto Wallbay</div></div>';

  renderAreas(); renderBrandChart(subs); renderDonut(nSub, nPend, total, pct); renderPeriods(); populateAreaFilter();
  document.getElementById('qc-all').textContent  = total;
  document.getElementById('qc-sub').textContent  = nSub;
  document.getElementById('qc-pend').textContent = nPend;
  applyFilters();
}

function renderAreas() {
  var areas = [], S = _wb.stores;
  S.forEach(function(d) { if (areas.indexOf(d.area) === -1) areas.push(d.area); });
  areas.sort();
  document.getElementById('area-cards').innerHTML = areas.map(function(a) {
    var ds = S.filter(function(d) { return d.area === a; }), sd = ds.filter(function(d) { return d.sub; }).length, p = rakPct(sd, ds.length);
    var bg = p >= 80 ? '#dcfce7' : p >= 50 ? '#fef9c3' : '#fee2e2', fg = p >= 80 ? '#15803d' : p >= 50 ? '#a16207' : '#b91c1c';
    return '<div class="brand-card"><div class="brand-card-top"><div class="brand-avatar" style="background:var(--accent);font-size:18px">📍</div>' +
      '<div class="brand-pct-badge" style="background:' + bg + ';color:' + fg + '">' + p + '%</div></div>' +
      '<div class="brand-card-name">' + rakEsc(a) + '</div><div class="brand-card-count">' + sd + ' / ' + ds.length + ' toko submit</div>' +
      '<div class="brand-bar"><div class="brand-bar-fill" style="width:' + p + '%;background:var(--accent)"></div></div></div>';
  }).join('');
}

// % toko (yang sudah submit) dengan 2 foto Wallbay lengkap, per brand
function renderBrandChart(subs) {
  document.getElementById('wb-chart').innerHTML = DISPLAY_BRANDS.map(function(b, i) {
    var t = subs.length, a = 0;
    subs.forEach(function(d) { if (d.perBrand[i] && d.perBrand[i].filled === 2) a++; });
    var p = rakPct(a, t), c = rakColor(p);
    var none = t === 0;
    return '<div class="acc-row" title="' + rakEsc(b) + ': ' + a + ' dari ' + t + ' toko lengkap foto Wallbay (2 foto)">' +
      '<div class="acc-name">' + rakEsc(b) + '</div>' +
      '<div class="acc-bar"><div style="width:' + (none ? 0 : p) + '%;background:' + c + '"></div></div>' +
      '<div class="acc-val" style="color:' + (none ? 'var(--gray-400)' : c) + '">' + (none ? '—' : p + '%') + '</div></div>';
  }).join('');
}

function renderDonut(nSub, nPend, total, pct) {
  var C = 2 * Math.PI * 62, dash = total ? C * nSub / total : 0;
  document.getElementById('donut-card').innerHTML =
    '<div class="chart-card" style="display:flex;flex-direction:column;align-items:center;height:100%">' +
    '<div class="chart-card-header" style="width:100%"><div><div class="chart-title">📊 Status Submit</div><div class="chart-sub">Wallbay</div></div></div>' +
    '<div class="donut-wrap"><svg width="160" height="160" viewBox="0 0 160 160">' +
      '<circle cx="80" cy="80" r="62" fill="none" stroke="#f43f5e" stroke-width="18"/>' +
      '<circle cx="80" cy="80" r="62" fill="none" stroke="var(--accent)" stroke-width="18" stroke-dasharray="' + dash + ' ' + C + '" transform="rotate(-90 80 80)"/></svg>' +
      '<div class="donut-center"><div class="donut-total">' + total + '</div><div class="donut-label">Total Toko</div></div></div>' +
    '<div class="donut-legend" style="width:100%">' +
      '<div class="donut-legend-item"><span class="donut-dot" style="background:var(--accent)"></span>Sudah Submit (' + nSub + ')<b style="margin-left:auto;color:var(--accent)">' + pct + '%</b></div>' +
      '<div class="donut-legend-item"><span class="donut-dot" style="background:#f43f5e"></span>Belum Submit (' + nPend + ')<b style="margin-left:auto;color:#f43f5e">' + (100 - pct) + '%</b></div>' +
    '</div></div>';
}

function renderPeriods() {
  var row = document.getElementById('period-row');
  row.style.display = 'flex';
  row.innerHTML = '<span>Periode:</span>' + _wb.months.map(function(m) {
    return '<button class="period-btn' + (m === _wb.month ? ' active' : '') + '" onclick="loadMonth(\'' + m + '\')">' + rakMonthLabel(m) + '</button>';
  }).join('');
}

function populateAreaFilter() {
  var sel = document.getElementById('f-area'), cur = sel.value, areas = [];
  _wb.stores.forEach(function(d) { if (areas.indexOf(d.area) === -1) areas.push(d.area); });
  areas.sort();
  sel.innerHTML = '<option value="">Semua Area</option>' + areas.map(function(a) {
    return '<option' + (a === cur ? ' selected' : '') + '>' + rakEsc(a) + '</option>';
  }).join('');
}

function setQf(v) {
  _wb.qf = v;
  [['qf-all', ''], ['qf-sub', 'sub'], ['qf-pend', 'pend']].forEach(function(p) {
    document.getElementById(p[0]).classList.toggle('active', p[1] === v);
  });
  applyFilters();
}

function applyFilters() {
  var q = (document.getElementById('q').value || '').toLowerCase();
  var area = document.getElementById('f-area').value, st = document.getElementById('f-status').value;
  _wb.filtered = _wb.stores.filter(function(d) {
    if (_wb.qf === 'sub'  && !d.sub) return false;
    if (_wb.qf === 'pend' && d.sub)  return false;
    if (area && d.area !== area) return false;
    if (q && d.name.toLowerCase().indexOf(q) === -1 && d.code.toLowerCase().indexOf(q) === -1) return false;
    if (st === 'full' && !(d.sub && d.completeBrands === DISPLAY_BRANDS.length)) return false;
    if (st === 'gap'  && !(d.sub && d.completeBrands < DISPLAY_BRANDS.length))   return false;
    return true;
  });
  renderTable();
}

function renderTable() {
  var bulan = rakMonthLabel(_wb.month), D = _wb.filtered;
  document.getElementById('fc').textContent = D.length + ' toko';
  document.getElementById('tb').innerHTML = D.length === 0
    ? '<tr><td colspan="7" class="state-cell">Tidak ada data sesuai filter</td></tr>'
    : D.map(function(d) {
        var status = d.sub ? '<span class="badge badge-period badge-period--this">✅ Submit ' + bulan + '</span>'
          : d.last ? '<span class="badge badge-period badge-period--last">⚠️ Belum Submit ' + bulan + '</span>'
          : '<span class="badge badge-period badge-period--never">❌ Belum Submit</span>';
        var foto = d.sub
          ? '<div class="score"><div class="score-bar"><div style="width:' + d.pct + '%;background:' + rakColor(d.pct) + '"></div></div>' +
            '<b style="color:' + rakColor(d.pct) + ';font-size:12px;white-space:nowrap">' + d.filledSlots + '<span class="muted" style="font-weight:600">/' + d.totalSlots + '</span></b></div>'
          : '<span class="muted">—</span>';
        var lengkap = !d.sub ? '<span class="muted">—</span>' : d.completeBrands === DISPLAY_BRANDS.length ? '<span class="badge-ok">Lengkap</span>'
          : '<span class="' + (d.completeBrands === 0 ? 'badge-bad' : 'badge-warn') + '">' + d.completeBrands + '/' + DISPLAY_BRANDS.length + ' brand</span>';
        return '<tr class="' + (d.sub ? '' : 'row-pending') + '"><td><code>' + rakEsc(d.code) + '</code></td>' +
          '<td class="col-store">' + rakEsc(d.name) +
            '<div style="font-size:11px;color:var(--gray-400);margin-top:2px;font-weight:500">📍 ' + rakEsc(d.area) + '</div></td>' +
          '<td>' + status + '</td><td>' + foto + '</td><td style="text-align:center">' + lengkap + '</td>' +
          '<td style="color:var(--gray-600);font-size:12px">' + (d.last ? rakFmtDate(d.last) : '-') + '</td>' +
          '<td><a class="btn btn-xs" href="store-detail.html?code=' + encodeURIComponent(d.code) + (_wb.month ? '&month=' + encodeURIComponent(_wb.month) : '') + '">Detail</a></td></tr>';
      }).join('');
}

// ── Export Excel: mengikuti tab (Sudah/Belum Submit) + filter yang sedang tampil ──
function exportWallbayExcel() {
  var D = _wb.filtered;
  if (!D.length) { alert('Tidak ada data untuk diexport.'); return; }
  var bulan = rakMonthLabel(_wb.month);

  var rows = D.map(function(d) {
    var o = {
      'Plant Code': d.code, 'Store Name': d.name, 'Area': d.area,
      'Status': (d.sub ? 'Sudah Submit ' : 'Belum Submit ') + bulan,
      'Last Submit': d.last ? rakFmtDate(d.last) : '',
      'Slot Foto Terisi': d.sub ? d.filledSlots : '', 'Total Slot': d.sub ? d.totalSlots : '',
      'Pemenuhan (%)': d.sub ? d.pct : '', 'Brand Lengkap': d.sub ? d.completeBrands + '/' + DISPLAY_BRANDS.length : ''
    };
    d.perBrand.forEach(function(pb) { o[pb.brand + ' Wallbay'] = d.sub ? pb.filled + '/2' : ''; });
    return o;
  });

  var wb = XLSX.utils.book_new();
  var ws1 = XLSX.utils.json_to_sheet(rows);
  ws1['!cols'] = Object.keys(rows[0]).map(function(k) { return { wch: Math.max(k.length + 2, 12) }; });
  XLSX.utils.book_append_sheet(wb, ws1, 'Wallbay');

  var now = new Date(), ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  XLSX.writeFile(wb, 'ERA-PLANOGRAM-WALLBAY_' + bulan.toUpperCase().replace(/\s+/g, '-') + '_' + ymd + '.xlsx');
}
