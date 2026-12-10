// assets/js/rak-erafone-dashboard.js — dashboard Rak Aksesoris Erafone
// Requires: config.js, rak-common.js (helper umum: rakEsc/rakMonthLabel/rakFmtDate/rakPct/rakColor/
//           rakSum/rakToast/rakTopbarTime), SheetJS (untuk Export)
//
// Beda dari rak-dashboard.js (Samsung): TIDAK ada katalog toko statis (rak-samsung.json "stores").
// Universe toko Erafone diturunkan dinamis dari sheet master (CONFIG.API_URL, default action)
// dengan CONFIG.detectBrandToko(storeName) === 'Erafone', lalu digabung dengan data submit
// Rak Erafone (action=getRakErafone, sheet RAK_ERAFONE).

var _ef = { month: '', months: [], stores: [], filtered: [], qf: '', json: null, cfg: null, universe: {},
            activeArea: '', page: 1, pageSize: 25 };

document.addEventListener('DOMContentLoaded', function() {
  Promise.all([loadEfCfg(), loadErafoneUniverse()])
    .then(function() { loadMonth(''); })
    .catch(function(err) { showError('Gagal memuat data toko. ' + err.message); });
});

function loadEfCfg() {
  return fetch('assets/data/rak-erafone.json?v=2').then(function(r) { return r.json(); }).then(function(c) { _ef.cfg = c; return c; });
}

// Toko Erafone = semua Plant Code di sheet master yang nama tokonya dideteksi brand "Erafone"
// (CONFIG.detectBrandToko). Diambil dari respons default (tanpa filter store/month) supaya
// mencakup toko yang belum pernah submit Rak Erafone sama sekali.
function loadErafoneUniverse() {
  return Promise.all([
    fetch(CONFIG.API_URL).then(function(r) { return r.json(); }),
    fetch('assets/data/store-areas.json').then(function(r) { return r.json(); }).catch(function() { return {}; })
  ]).then(function(res) {
    var j = res[0], areas = res[1] || {};
    if (j.status !== 'success' || !Array.isArray(j.data)) throw new Error(j.message || 'Gagal memuat data toko master.');
    var uni = {};
    j.data.forEach(function(row) {
      var name = row['Store Name'] || '';
      if (CONFIG.detectBrandToko(name) !== 'Erafone') return;
      var code = (row['Plant Code'] || '').toString().trim().toUpperCase();
      if (!code) return;
      uni[code] = { name: name, area: areas[code] || '-' };
    });
    _ef.universe = uni;
  });
}

// GET action=getRakErafone (&store=&month=)
function erfApi(params) {
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getRakErafone');
  Object.keys(params || {}).forEach(function(k) { if (params[k]) u.searchParams.set(k, params[k]); });
  return fetch(u.toString()).then(function(r) { return r.json(); }).then(function(j) {
    if (j.status !== 'success') throw new Error(j.message || 'API error');
    if (typeof j.month !== 'string') throw new Error(RAK_OLD_BACKEND_MSG);
    return j;
  });
}

function showError(msg) {
  document.getElementById('rk-tbody').innerHTML =
    '<tr><td colspan="8" class="era-state-cell"><i data-lucide="wifi-off"></i> ' + rakEsc(msg) + '</td></tr>';
  document.getElementById('rk-card-list').innerHTML =
    '<div style="padding:32px 16px;text-align:center;color:var(--era-danger);font-size:13px">' + rakEsc(msg) + '</div>';
  ['rk-kpi-grid', 'rk-area-grid', 'rk-acc-list', 'rk-gudang-list'].forEach(function(id) { document.getElementById(id).innerHTML = ''; });
  document.getElementById('rk-donut').innerHTML =
    '<div style="color:var(--era-danger);text-align:center;padding:20px;font-size:13px">' + rakEsc(msg) + '</div>';
  if (window.lucide) lucide.createIcons();
}

function efShowSkeleton() {
  document.getElementById('rk-kpi-grid').innerHTML =
    '<div class="era-card era-skeleton" style="height:110px"></div>'.repeat(4);
  document.getElementById('rk-tbody').innerHTML =
    '<tr><td colspan="8" class="era-state-cell"><span class="era-spinner"></span> Memuat data...</td></tr>';
  document.getElementById('rk-card-list').innerHTML = '';
}

function loadMonth(month) {
  efShowSkeleton();
  erfApi({ month: month }).then(function(j) {
    _ef.json   = j;
    _ef.month  = j.month;
    _ef.months = j.availableMonths && j.availableMonths.length ? j.availableMonths.slice(0, 2) : [j.month];
    buildStores(j);
    efUpdateHeader();
    renderAll();
  }).catch(function(err) {
    showError(err.message === RAK_OLD_BACKEND_MSG ? err.message : 'Gagal memuat data. ' + err.message);
    console.error('rak-erafone-dashboard load error:', err);
  });
}

// Header: label periode, jam update, daftar periode di popover kalender (sama seperti Samsung)
function efUpdateHeader() {
  document.getElementById('rk-period-label').textContent = rakMonthLabel(_ef.month);
  var now = new Date();
  document.getElementById('rk-updated').textContent =
    'Diperbarui ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  document.getElementById('rk-period-list').innerHTML = _ef.months.map(function(m) {
    var on = m === _ef.month;
    return '<button onclick="loadMonth(\'' + m + '\');document.getElementById(\'rk-period-popover\').style.display=\'none\'" style="display:block;width:100%;text-align:left;padding:8px 12px;border-radius:8px;border:none;cursor:pointer;font-size:14px;background:' + (on ? 'var(--era-ice)' : 'transparent') + ';color:' + (on ? 'var(--era-blue)' : 'var(--era-navy)') + ';font-weight:' + (on ? '600' : '400') + '">' + rakMonthLabel(m) + '</button>';
  }).join('');
}

// Satu baris per toko Erafone (dari universe dinamis); digabung dengan data submit bulan terpilih
function buildStores(j) {
  var byCode = {};
  (j.data || []).forEach(function(r) { byCode[String(r.plantCode).toUpperCase()] = r; });
  var lastBy = j.lastByStore || {};
  var items = _ef.cfg.items;
  var target = rakSum(items.map(function(i) { return i.target; }));
  _ef.stores = Object.keys(_ef.universe).sort().map(function(code) {
    var st = _ef.universe[code], row = byCode[code] || null;
    var actual = 0, gaps = 0, foto = 0;
    if (row) {
      var byKey = {};
      (row.items || []).forEach(function(x) { byKey[x.key] = x; });
      items.forEach(function(it) {
        var s = byKey[it.key], q = s ? Number(s.qty) || 0 : 0;
        actual += q; if (q < it.target) gaps++; if (s && s.photoUrl) foto++;
      });
    }
    return {
      code: code, name: st.name, area: st.area || '-', row: row, sub: !!row,
      target: target, actual: actual, pct: row ? rakPct(actual, target) : 0,
      gaps: gaps, foto: foto, frames: items.length,
      last: row ? row.lastUpdated : (lastBy[code] || '')
    };
  });
}

// Warna ambang mengikuti dashboard Samsung / design system (≥90 hijau, ≥50 amber, <50 merah)
function efColor(p) {
  if (p == null) return 'var(--era-muted)';
  if (p >= 90) return 'var(--era-success)';
  if (p >= 50) return 'var(--era-warning)';
  return 'var(--era-danger)';
}
function efCls(p) { return p == null ? 'muted' : p >= 90 ? 'success' : p >= 50 ? 'warning' : 'danger'; }

function renderAll() {
  var S = _ef.stores, total = S.length, subs = S.filter(function(d) { return d.sub; });
  var nSub = subs.length, nPend = total - nSub, pct = rakPct(nSub, total);
  var tgt = rakSum(subs.map(function(d) { return d.target; })), act = rakSum(subs.map(function(d) { return d.actual; }));
  var qtyPct = tgt ? rakPct(act, tgt) : null, gapStores = subs.filter(function(d) { return d.gaps > 0; }).length;

  renderKpi(nSub, total, pct, qtyPct, act, tgt, nPend, gapStores);
  renderAreas(); renderAccChart(subs); renderGudangChart(subs); renderDonut(nSub, nPend, total, pct); renderBelum();
  populateAreaFilter();
  document.getElementById('qc-all').textContent  = total;
  document.getElementById('qc-sub').textContent  = nSub;
  document.getElementById('qc-pend').textContent = nPend;
  _ef.page = 1;
  applyFilters();
  if (window.lucide) lucide.createIcons();
}

function renderKpi(nSub, total, pct, qtyPct, act, tgt, nPend, gapStores) {
  function kpiCard(title, valueHtml, barPct, cls, foot, icon) {
    var w = barPct != null && !isNaN(barPct) ? Math.min(100, barPct) : 0;
    return '<div class="era-kpi era-kpi-' + cls + '">' +
      '<div class="era-kpi-head"><span class="era-kpi-icon"><i data-lucide="' + icon + '"></i></span><span class="era-kpi-label">' + title + '</span></div>' +
      '<div class="era-kpi-value">' + valueHtml + '</div>' +
      (barPct != null
        ? '<div class="era-progress-wrap"><div class="era-progress-bar ' + cls + '" style="width:' + w + '%"></div>' +
          '<div class="era-progress-target" style="left:' + RAK_TARGET_PCT + '%"></div></div>'
        : '') +
      '<div class="era-kpi-foot">' + rakEsc(foot) + '</div></div>';
  }
  var missing = tgt - act;
  var pendCls = nPend === 0 ? 'success' : nPend <= 5 ? 'warning' : 'danger';
  var gapCls  = gapStores === 0 ? 'success' : 'warning';
  document.getElementById('rk-kpi-grid').innerHTML =
    kpiCard('Toko Submit Bulan Ini',
      nSub + '<span class="era-kpi-denom">/' + total + '</span>', pct, efCls(pct),
      pct + '% submission rate · ' + nPend + ' belum submit', 'store') +
    kpiCard('Pemenuhan Qty Display',
      qtyPct != null ? qtyPct + '<span class="era-kpi-denom">%</span>' : '<span style="font-size:22px">N/A</span>',
      qtyPct, efCls(qtyPct),
      qtyPct != null ? act + ' dari ' + tgt + ' unit terpajang · target ≥ ' + RAK_TARGET_PCT + '%' : 'Belum ada data submit',
      'package') +
    kpiCard('Toko Belum Submit',
      nPend, nPend === 0 ? 100 : rakPct(nPend, total), pendCls,
      nPend === 0 ? 'Semua toko sudah submit ✓' : 'Bisa dikirim Auto Reminder WA', 'clock') +
    kpiCard('Unit Belum Terpajang',
      missing, gapStores === 0 ? 100 : rakPct(gapStores, nSub || 1), gapCls,
      gapStores === 0 ? 'Semua display lengkap ✓' : gapStores + ' toko masih ada brand kurang', 'package-open');
}

function renderAreas() {
  var areaMap = {};
  _ef.stores.forEach(function(d) {
    var r = areaMap[d.area] || (areaMap[d.area] = { tot: 0, sub: 0, act: 0, tgt: 0 });
    r.tot++;
    if (d.sub) { r.sub++; r.act += d.actual; r.tgt += d.target; }
  });
  var areas = Object.keys(areaMap).sort().map(function(a) {
    var r = areaMap[a];
    return { name: a, sub: r.sub, tot: r.tot, subPct: rakPct(r.sub, r.tot), dispPct: r.tgt ? rakPct(r.act, r.tgt) : null };
  });
  document.getElementById('rk-area-grid').innerHTML = areas.map(function(a) {
    var color = efColor(a.subPct), active = _ef.activeArea === a.name;
    return '<div class="rk-area-card' + (active ? ' active' : '') + '" onclick="efSetAreaFilter(\'' + rakEsc(a.name).replace(/'/g, "\\'") + '\')" role="button" tabindex="0" aria-pressed="' + active + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
        '<span style="font-size:12px;font-weight:600;color:var(--era-navy)">' + rakEsc(a.name) + '</span>' +
        '<span class="rk-area-pct" style="color:' + color + '">' + a.subPct + '%</span>' +
      '</div>' +
      '<div style="height:6px;border-radius:3px;background:var(--era-ice);position:relative;overflow:visible">' +
        '<div style="width:' + Math.min(100, a.subPct) + '%;height:100%;border-radius:3px;background:' + color + ';transition:width .4s"></div>' +
      '</div>' +
      '<div class="rk-area-sub" style="margin-top:6px">' + a.sub + '/' + a.tot + ' toko submit · display ' + (a.dispPct != null ? a.dispPct + '%' : 'N/A') + '</div>' +
    '</div>';
  }).join('');
}

function efSetAreaFilter(area) {
  _ef.activeArea = _ef.activeArea === area ? '' : area;
  document.getElementById('rk-f-area').value = _ef.activeArea;
  document.getElementById('rk-area-filter-active').style.display = _ef.activeArea ? 'inline-flex' : 'none';
  renderAreas();
  applyFilters();
}
function efClearAreaFilter() { efSetAreaFilter(''); }
function efOnAreaSelect() {
  _ef.activeArea = document.getElementById('rk-f-area').value;
  document.getElementById('rk-area-filter-active').style.display = _ef.activeArea ? 'inline-flex' : 'none';
  renderAreas();
  applyFilters();
}

// Pemenuhan per brand aksesoris dari toko yang sudah submit
function renderAccChart(subs) {
  var below = 0;
  document.getElementById('rk-acc-list').innerHTML = _ef.cfg.items.map(function(it) {
    var t = subs.length * it.target, a = 0;
    subs.forEach(function(d) {
      var saved = (d.row.items || []).filter(function(x) { return x.key === it.key; })[0];
      a += saved ? Number(saved.qty) || 0 : 0;
    });
    var p = rakPct(a, t), none = subs.length === 0, c = none ? 'var(--era-muted)' : efColor(p);
    if (!none && p < RAK_TARGET_PCT) below++;
    return '<div class="rk-acc-row' + (!none && p < RAK_TARGET_PCT ? ' below-target' : '') + '" data-name="' + rakEsc(it.name.toLowerCase()) + '" title="' + rakEsc(it.name) + ': ' + a + ' dari ' + t + ' unit terpajang di ' + subs.length + ' toko">' +
      '<div class="rk-acc-name">' + rakEsc(it.name) + '</div>' +
      '<div class="rk-acc-bar"><div class="rk-acc-fill" style="width:' + (none ? 0 : Math.min(100, p)) + '%;background:' + c + '"></div>' +
        '<div class="rk-acc-target" style="left:' + RAK_TARGET_PCT + '%"></div></div>' +
      '<div class="rk-acc-val" style="color:' + c + '">' + (none ? '—' : p + '%') + '</div></div>';
  }).join('');
  var sum = document.getElementById('rk-acc-summary');
  if (below > 0) {
    document.getElementById('rk-acc-summary-text').innerHTML =
      '<strong>' + below + ' dari ' + _ef.cfg.items.length + ' brand</strong> di bawah target ' + RAK_TARGET_PCT + '%';
    sum.style.display = 'flex';
  } else {
    sum.style.display = 'none';
  }
  efFilterAcc();
}

function efFilterAcc() {
  var q = (document.getElementById('rk-acc-q').value || '').toLowerCase().trim(), shown = 0;
  var rows = document.querySelectorAll('#rk-acc-list .rk-acc-row');
  rows.forEach(function(r) {
    var ok = !q || r.getAttribute('data-name').indexOf(q) !== -1;
    r.style.display = ok ? '' : 'none';
    if (ok) shown++;
  });
  var list = document.getElementById('rk-acc-list'), empty = list.querySelector('.rk-acc-empty');
  if (rows.length && !shown && !empty) list.insertAdjacentHTML('beforeend', '<div class="rk-acc-empty">Brand tidak ditemukan</div>');
  if (shown && empty) empty.remove();
}

// Brand yang ditandai "Gudang" (stock ada, belum dipajang) oleh toko yang sudah submit —
// diurutkan dari yang paling sering numpuk di gudang, supaya kelihatan brand mana yang jarang di-display.
function computeGudangSummary(subs) {
  return _ef.cfg.items.map(function(it) {
    var stores = 0, qty = 0;
    subs.forEach(function(d) {
      var saved = (d.row.items || []).filter(function(x) { return x.key === it.key; })[0];
      if (saved && saved.gudang) { stores++; qty += Number(saved.gudangQty) || 0; }
    });
    return { key: it.key, name: it.name, stores: stores, qty: qty };
  }).filter(function(r) { return r.stores > 0; }).sort(function(a, b) { return b.stores - a.stores; });
}

function renderGudangChart(subs) {
  var el = document.getElementById('rk-gudang-list');
  if (!el) return;
  var data = computeGudangSummary(subs);
  if (data.length === 0) {
    el.innerHTML = '<div class="rk-acc-empty">Belum ada brand yang ditandai stock Gudang bulan ini</div>';
    return;
  }
  var max = data[0].stores;
  el.innerHTML = data.map(function(r) {
    var p = max ? Math.round(r.stores / max * 100) : 0;
    return '<div class="rk-acc-row" title="' + rakEsc(r.name) + ': ' + r.stores + ' toko ada stock gudang, total ' + r.qty + ' unit">' +
      '<div class="rk-acc-name">' + rakEsc(r.name) + '</div>' +
      '<div class="rk-acc-bar"><div class="rk-acc-fill" style="width:' + p + '%;background:var(--era-warning)"></div></div>' +
      '<div class="rk-acc-val" style="color:var(--era-warning)">' + r.stores + ' toko</div></div>';
  }).join('');
}

function renderDonut(nSub, nPend, total, pct) {
  var C = 2 * Math.PI * 56, dash = total ? C * nSub / total : 0;
  document.getElementById('rk-donut').innerHTML =
    '<div style="position:relative;width:140px;height:140px">' +
      '<svg width="140" height="140" viewBox="0 0 140 140">' +
        '<circle cx="70" cy="70" r="56" fill="none" stroke="var(--era-danger)" stroke-width="16"/>' +
        '<circle cx="70" cy="70" r="56" fill="none" stroke="var(--era-blue)" stroke-width="16"' +
          ' stroke-dasharray="' + dash.toFixed(2) + ' ' + C.toFixed(2) + '" transform="rotate(-90 70 70)"/>' +
      '</svg>' +
      '<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);text-align:center">' +
        '<div style="font-size:24px;font-weight:700;color:var(--era-navy);font-variant-numeric:tabular-nums">' + total + '</div>' +
        '<div style="font-size:11px;color:var(--era-muted)">Toko</div>' +
      '</div>' +
    '</div>' +
    '<div class="rk-donut-legend">' +
      '<div class="rk-donut-legend-item"><span class="rk-donut-dot" style="background:var(--era-blue)"></span>Sudah Submit (' + nSub + ')<b style="margin-left:auto;color:var(--era-blue)">' + pct + '%</b></div>' +
      '<div class="rk-donut-legend-item"><span class="rk-donut-dot" style="background:var(--era-danger)"></span>Belum Submit (' + nPend + ')<b style="margin-left:auto;color:var(--era-danger)">' + (100 - pct) + '%</b></div>' +
    '</div>';
}

function efDetailUrl(d) {
  return 'rak-erafone-detail.html?code=' + encodeURIComponent(d.code) + '&month=' + encodeURIComponent(_ef.month);
}

function renderBelum() {
  var belum = _ef.stores.filter(function(d) { return !d.sub; });
  document.getElementById('rk-belum-count').textContent = belum.length;
  document.getElementById('rk-belum-section').style.display = belum.length > 0 ? 'block' : 'none';
  document.getElementById('rk-belum-list').innerHTML = belum.map(function(d) {
    return '<div class="rk-belum-item">' +
      '<div class="rk-belum-item-info">' +
        '<div class="rk-belum-item-name">' + rakEsc(d.name) + '</div>' +
        '<div class="rk-belum-item-meta"><code>' + rakEsc(d.code) + '</code> · ' + rakEsc(d.area) + (d.last ? ' · Last: ' + rakFmtDate(d.last) : '') + '</div>' +
      '</div>' +
      '<a href="' + efDetailUrl(d) + '" class="era-btn era-btn-ghost" style="font-size:12px;padding:4px 10px">Detail</a>' +
    '</div>';
  }).join('');
}

function efToggleBelum() {
  var body = document.getElementById('rk-belum-body'), open = body.classList.toggle('open');
  document.getElementById('rk-belum-toggle').setAttribute('aria-expanded', open);
  document.getElementById('rk-belum-icon').setAttribute('data-lucide', open ? 'chevron-up' : 'chevron-down');
  if (window.lucide) lucide.createIcons();
}

function populateAreaFilter() {
  var sel = document.getElementById('rk-f-area'), cur = sel.value, areas = [];
  _ef.stores.forEach(function(d) { if (areas.indexOf(d.area) === -1) areas.push(d.area); });
  areas.sort();
  sel.innerHTML = '<option value="">Semua Area</option>' + areas.map(function(a) {
    return '<option' + (a === cur ? ' selected' : '') + '>' + rakEsc(a) + '</option>';
  }).join('');
}

function setQf(v) {
  _ef.qf = v;
  document.querySelectorAll('#rk-qf-seg .era-segments-btn').forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-qf') === v);
  });
  applyFilters();
}

function applyFilters() {
  var q = (document.getElementById('rk-q').value || '').toLowerCase().trim();
  var area = document.getElementById('rk-f-area').value, st = document.getElementById('rk-f-status').value;
  _ef.filtered = _ef.stores.filter(function(d) {
    if (_ef.qf === 'sub'  && !d.sub) return false;
    if (_ef.qf === 'pend' && d.sub)  return false;
    if (area && d.area !== area) return false;
    if (q && d.name.toLowerCase().indexOf(q) === -1 && d.code.toLowerCase().indexOf(q) === -1) return false;
    if (st === 'sub'  && !d.sub) return false;
    if (st === 'pend' && d.sub)  return false;
    if (st === 'full' && !(d.sub && d.gaps === 0)) return false;
    if (st === 'gap'  && !(d.sub && d.gaps > 0))   return false;
    return true;
  });
  _ef.page = 1;
  document.getElementById('rk-fc').textContent = _ef.filtered.length + ' toko';
  renderTable(); renderCards(); renderPagination();
}

function efPageSlice() {
  var from = (_ef.page - 1) * _ef.pageSize;
  return _ef.filtered.slice(from, from + _ef.pageSize);
}

function renderTable() {
  var bulan = rakMonthLabel(_ef.month), page = efPageSlice();
  document.getElementById('rk-tbody').innerHTML = page.length === 0
    ? '<tr><td colspan="8" class="era-state-cell"><i data-lucide="inbox"></i> Tidak ada data sesuai filter</td></tr>'
    : page.map(function(d) {
        var status = d.sub ? '<span class="era-badge success">Submit ' + bulan + '</span>'
          : d.last ? '<span class="era-badge warning">Belum ' + bulan + '</span>'
          : '<span class="era-badge danger">Belum Submit</span>';
        var c = efColor(d.pct);
        var qty = d.sub
          ? '<div style="display:flex;align-items:center;gap:8px">' +
              '<div style="flex:1;height:6px;border-radius:3px;background:var(--era-ice)">' +
                '<div style="width:' + Math.min(100, d.pct) + '%;height:100%;border-radius:3px;background:' + c + '"></div>' +
              '</div>' +
              '<b style="color:' + c + ';font-size:12px;white-space:nowrap">' + d.actual + '/' + d.target + '</b>' +
            '</div>'
          : '<span style="color:var(--era-muted)">—</span>';
        var gap = !d.sub ? '<span style="color:var(--era-muted)">—</span>'
          : d.gaps === 0 ? '<span class="era-badge success">Lengkap</span>'
          : '<span class="era-badge ' + (d.gaps > 3 ? 'danger' : 'warning') + '">' + d.gaps + ' brand</span>';
        var foto = d.sub
          ? '<span style="font-size:12px;color:var(--era-secondary)">' + d.foto + '/' + d.frames + '</span>'
          : '<span style="color:var(--era-muted)">—</span>';
        return '<tr class="' + (d.sub ? '' : 'row-pending') + '">' +
          '<td style="font-family:monospace;font-size:12px;font-weight:600">' + rakEsc(d.code) + '</td>' +
          '<td><div style="font-weight:600;color:var(--era-navy)">' + rakEsc(d.name) + '</div>' +
            '<div style="font-size:11px;color:var(--era-muted)"><i data-lucide="map-pin" style="width:10px;height:10px"></i> ' + rakEsc(d.area) + '</div></td>' +
          '<td>' + status + '</td><td>' + qty + '</td>' +
          '<td style="text-align:center">' + gap + '</td>' +
          '<td style="text-align:center">' + foto + '</td>' +
          '<td style="color:var(--era-muted);font-size:12px">' + (d.last ? rakFmtDate(d.last) : '—') + '</td>' +
          '<td><a class="era-btn era-btn-ghost" style="font-size:12px;padding:5px 10px" href="' + efDetailUrl(d) + '">Detail</a></td></tr>';
      }).join('');
  if (window.lucide) lucide.createIcons();
}

function renderCards() {
  var bulan = rakMonthLabel(_ef.month), page = efPageSlice();
  document.getElementById('rk-card-list').innerHTML = page.length === 0
    ? '<div style="padding:40px 16px;text-align:center;color:var(--era-muted)"><i data-lucide="inbox"></i><br>Tidak ada data</div>'
    : page.map(function(d) {
        var color = d.sub ? efColor(d.pct) : 'var(--era-muted)';
        var badge = d.sub
          ? '<span class="era-badge success" style="font-size:11px">Submit ' + bulan + '</span>'
          : '<span class="era-badge ' + (d.last ? 'warning' : 'danger') + '" style="font-size:11px">Belum Submit</span>';
        return '<div class="rk-store-card" id="efcard-' + rakEsc(d.code) + '">' +
          '<div class="rk-store-card-head" onclick="efToggleCard(\'' + rakEsc(d.code) + '\')" role="button">' +
            '<div class="rk-store-card-info">' +
              '<div class="rk-store-card-name">' + rakEsc(d.name) + '</div>' +
              '<div class="rk-store-card-meta"><code>' + rakEsc(d.code) + '</code> · ' + rakEsc(d.area) + '</div>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">' + badge +
              '<span class="rk-store-card-pct" style="color:' + color + '">' + (d.sub ? d.pct + '%' : '—') + '</span>' +
            '</div>' +
            '<i data-lucide="chevron-down" style="width:16px;height:16px;color:var(--era-muted);flex-shrink:0;margin-left:4px"></i>' +
          '</div>' +
          '<div class="rk-store-card-body">' +
            (d.sub
              ? '<div style="margin-bottom:8px">' +
                  '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">' +
                    '<span>Qty Display</span><b style="color:' + color + '">' + d.actual + '/' + d.target + ' (' + d.pct + '%)</b>' +
                  '</div>' +
                  '<div style="height:6px;border-radius:3px;background:var(--era-ice)">' +
                    '<div style="width:' + Math.min(100, d.pct) + '%;height:100%;border-radius:3px;background:' + color + '"></div>' +
                  '</div>' +
                '</div>' +
                '<div style="font-size:12px;color:var(--era-secondary);margin-bottom:6px">' +
                  'Brand kurang: ' + (d.gaps === 0 ? '<span style="color:var(--era-success)">Lengkap ✓</span>' : '<b style="color:var(--era-warning)">' + d.gaps + ' brand</b>') +
                  ' · Foto: ' + d.foto + '/' + d.frames +
                '</div>'
              : '') +
            (d.last ? '<div style="font-size:11px;color:var(--era-muted);margin-bottom:8px">Last submit: ' + rakFmtDate(d.last) + '</div>' : '') +
            '<a href="' + efDetailUrl(d) + '" class="era-btn era-btn-ghost" style="font-size:12px;width:100%;justify-content:center">Lihat Detail</a>' +
          '</div>' +
        '</div>';
      }).join('');
  if (window.lucide) lucide.createIcons();
}

function efToggleCard(code) {
  var card = document.getElementById('efcard-' + code);
  if (card) card.classList.toggle('expanded');
}

function renderPagination() {
  var pages = Math.ceil(_ef.filtered.length / _ef.pageSize), html = '', cur = _ef.page;
  if (pages > 1) {
    for (var i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || (i >= cur - 1 && i <= cur + 1)) {
        html += '<button class="rk-page-btn' + (i === cur ? ' active' : '') + '" onclick="efGoPage(' + i + ')">' + i + '</button>';
      } else if (i === cur - 2 || i === cur + 2) {
        html += '<span class="rk-page-btn" style="cursor:default;border:none">…</span>';
      }
    }
  }
  document.getElementById('rk-pagination').innerHTML = html;
  document.getElementById('rk-pagination-mobile').innerHTML = html;
}

function efGoPage(p) {
  _ef.page = p;
  renderTable(); renderCards(); renderPagination();
  window.scrollTo({ top: document.getElementById('rk-qf-seg').getBoundingClientRect().top + window.scrollY - 140, behavior: 'smooth' });
}

function efSwitchBrand(brand) {
  if (brand === 'samsung') window.location.href = 'rak-dashboard.html';
  // erafone: sudah di halaman ini
}

// ── Export Excel: mengikuti tab (Sudah/Belum Submit) + filter yang sedang tampil ──
function exportRakExcel() {
  var D = _ef.filtered;
  if (!D.length) { if (window.EraUI && EraUI.toast) EraUI.toast('Tidak ada data untuk diexport.'); else alert('Tidak ada data untuk diexport.'); return; }
  var bulan = rakMonthLabel(_ef.month);

  var rows = D.map(function(d) {
    var o = {
      'Plant Code': d.code, 'Store Name': d.name, 'Area': d.area,
      'Status': (d.sub ? 'Sudah Submit ' : 'Belum Submit ') + bulan,
      'Last Submit': d.last ? rakFmtDate(d.last) : '',
      'Qty Display (Aktual)': d.sub ? d.actual : '', 'Qty Display (Target)': d.sub ? d.target : '',
      'Pemenuhan (%)': d.sub ? d.pct : '', 'Brand Kurang': d.sub ? d.gaps : '', 'Jumlah Foto': d.sub ? d.foto : ''
    };
    _ef.cfg.items.forEach(function(it) {
      if (!d.sub) { o[it.name] = ''; return; }
      var saved = (d.row.items || []).filter(function(x) { return x.key === it.key; })[0];
      o[it.name] = (saved ? Number(saved.qty) || 0 : 0) + '/' + it.target;
    });
    return o;
  });

  var summary = _ef.cfg.items.map(function(it) {
    var rel = D.filter(function(d) { return d.sub; });
    var t = rel.length * it.target, a = 0;
    rel.forEach(function(d) { var s = (d.row.items || []).filter(function(x) { return x.key === it.key; })[0]; a += s ? Number(s.qty) || 0 : 0; });
    return { 'Brand Aksesoris': it.name, 'Target per Toko (qty)': it.target, 'Toko Submit': rel.length, 'Qty Terpajang': a, 'Total Target': t, 'Pemenuhan (%)': t ? rakPct(a, t) : '' };
  });

  var wb = XLSX.utils.book_new();
  var ws1 = XLSX.utils.json_to_sheet(rows);
  ws1['!cols'] = Object.keys(rows[0]).map(function(k) { return { wch: Math.max(k.length + 2, 12) }; });
  XLSX.utils.book_append_sheet(wb, ws1, 'Rak Aksesoris Erafone');
  var ws2 = XLSX.utils.json_to_sheet(summary);
  ws2['!cols'] = [{ wch: 30 }, { wch: 22 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Summary Aksesoris');

  var subs = D.filter(function(d) { return d.sub; });
  var gudangSummary = computeGudangSummary(subs);
  if (gudangSummary.length) {
    var ws3 = XLSX.utils.json_to_sheet(gudangSummary.map(function(r) {
      return { 'Brand Aksesoris': r.name, 'Jumlah Toko Ada di Gudang': r.stores, 'Total Qty Gudang': r.qty };
    }));
    ws3['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'Rekap Stock Gudang');

    var gudangDetail = [];
    subs.forEach(function(d) {
      (d.row.items || []).forEach(function(x) {
        if (x.gudang) gudangDetail.push({ 'Plant Code': d.code, 'Nama Toko': d.name, 'Area': d.area, 'Brand': x.name, 'Qty Gudang': Number(x.gudangQty) || 0 });
      });
    });
    var ws4 = XLSX.utils.json_to_sheet(gudangDetail);
    ws4['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 18 }, { wch: 24 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws4, 'Detail Gudang per Toko');
  }

  var label = _ef.qf === 'pend' ? 'BELUM-SUBMIT' : _ef.qf === 'sub' ? 'SUDAH-SUBMIT' : 'SEMUA-TOKO';
  var now = new Date(), ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  XLSX.writeFile(wb, 'ERA-PLANOGRAM-RAK-ERAFONE-' + label + '-' + bulan.toUpperCase().replace(/\s+/g, '-') + '_' + ymd + '.xlsx');
}
