/* wall-branding-dashboard.js — ERA-PLANOGRAM v2.0
   Wall Branding Erafone · Action-First Branding Compliance Center
   Preserves: loadWbCfg, loadErafoneUniverse, wbApi business logic */

'use strict';

// ── State ─────────────────────────────────────────────────────────────
var _wb = {
  month: '', months: [], stores: [], filtered: [],
  qf: '', activeType: '', activeArea: '',
  page: 1, pageSize: 25,
  json: null, cfg: null, universe: {}
};

var WB_TYPES = [
  { key: 'instore', label: 'Instore',  icon: '🏪', name: 'Wallbranding Instore' },
  { key: 'pilar',   label: 'Pilar',    icon: '🏛️', name: 'Wallbranding Pilar'  },
  { key: 'kasir',   label: 'Kasir',    icon: '🖥️', name: 'Wallbranding Kasir'  },
  { key: 'custom',  label: 'Custom',   icon: '✨', name: 'Wallbranding Custom' }
];

// ── Bootstrap ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  Promise.all([loadWbCfg(), loadErafoneUniverse()])
    .then(function() { wbLoad(''); })
    .catch(function(e) { wbShowError(e.message); });
});

// ── Config loaders ────────────────────────────────────────────────────
function loadWbCfg() {
  return fetch('assets/data/wall-branding.json')
    .then(function(r) { return r.json(); })
    .then(function(c) { _wb.cfg = c; });
}

function loadErafoneUniverse() {
  return Promise.all([
    fetch(CONFIG.API_URL).then(function(r) { return r.json(); }),
    fetch('assets/data/store-areas.json').then(function(r) { return r.json(); }).catch(function() { return {}; })
  ]).then(function(res) {
    var j = res[0], areas = res[1] || {};
    (j.data || []).forEach(function(row) {
      if (CONFIG.detectBrandToko(row['Store Name']) !== 'Erafone') return;
      var code = String(row['Plant Code'] || '').trim().toUpperCase();
      _wb.universe[code] = { name: row['Store Name'], area: areas[code] || '-' };
    });
  });
}

// ── API ───────────────────────────────────────────────────────────────
function wbApi(params) {
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getWallBranding');
  Object.keys(params || {}).forEach(function(k) {
    if (params[k]) u.searchParams.set(k, params[k]);
  });
  return fetch(u.toString())
    .then(function(r) { return r.json(); })
    .then(function(j) {
      if (j.status !== 'success') throw new Error(j.message || 'API error');
      if (typeof j.month !== 'string') throw new Error('Backend lama – harap redeploy Apps Script');
      return j;
    });
}

// ── Load & build ──────────────────────────────────────────────────────
function wbLoad(month) {
  wbShowSkeleton();
  wbApi({ month: month })
    .then(function(j) {
      _wb.json = j;
      _wb.month = j.month || j.activeMonth || '';
      _wb.months = j.availableMonths || (j.month ? [j.month] : []);
      wbBuildStores(j);
      wbRenderAll();
      wbUpdatePeriodUI();
      wbRenderPeriodList();
      if (j.lastUpdated) {
        var el = document.getElementById('wb-updated');
        if (el) el.textContent = rakFmtDate(j.lastUpdated);
        rakTopbarTime(j.lastUpdated);
      }
    })
    .catch(function(e) { wbShowError(e.message); });
}

function wbBuildStores(j) {
  var byCode = {};
  (j.data || []).forEach(function(r) {
    var code = String(r.plantCode || r['Plant Code'] || '').trim().toUpperCase();
    if (code) byCode[code] = r;
  });

  _wb.stores = Object.keys(_wb.universe).sort().map(function(code) {
    var info = _wb.universe[code];
    var row  = byCode[code];
    var sub  = !!row;
    var last = row ? (row.submittedAt || row.lastSubmit || '') : '';

    var types = WB_TYPES.map(function(t) {
      if (!row) return { key: t.key, label: t.label, icon: t.icon, qty: 0, lebar: '', tinggi: '', photoUrl: '', hasPhoto: false, installed: false };
      var item = (row.items || []).find(function(it) { return it.key === t.key; }) || {};
      return {
        key:      t.key,
        label:    t.label,
        icon:     t.icon,
        qty:      item.qty   != null ? Number(item.qty)   : 0,
        lebar:    item.lebar != null ? item.lebar         : '',
        tinggi:   item.tinggi!= null ? item.tinggi        : '',
        photoUrl: item.photoUrl || '',
        hasPhoto: !!(item.photoUrl),
        installed: (item.qty != null ? Number(item.qty) : 0) >= 1
      };
    });

    var totalTarget  = (_wb.cfg ? (_wb.cfg.items || WB_TYPES).length : WB_TYPES.length);
    var actual       = sub ? types.filter(function(t) { return t.installed; }).length : 0;
    var gaps         = sub ? types.filter(function(t) { return !t.installed; }).length : 0;
    var foto         = sub ? types.filter(function(t) { return t.hasPhoto; }).length    : 0;
    var pct          = sub ? rakPct(actual, totalTarget) : 0;

    return { code: code, name: info.name, area: info.area, sub: sub, last: last, types: types, actual: actual, totalTarget: totalTarget, gaps: gaps, foto: foto, pct: pct };
  });
}

// ── Render all ────────────────────────────────────────────────────────
function wbRenderAll() {
  wbApplyFilters();
  wbRenderKpi();
  wbRenderTypeCards();
  wbRenderAreaGrid();
  wbRenderTypeBars();
  wbRenderDonut();
  wbRenderAlert();
  lucide.createIcons();
}

// ── Filter & pagination ───────────────────────────────────────────────
function wbApplyFilters() {
  var q    = (document.getElementById('wb-q')       || {}).value || '';
  var area = (document.getElementById('wb-f-area')  || {}).value || '';
  var stat = (document.getElementById('wb-f-status')|| {}).value || '';
  q = q.toLowerCase();

  var arr = _wb.stores.filter(function(s) {
    if (_wb.activeType) {
      var t = s.types.find(function(x) { return x.key === _wb.activeType; });
      if (!t) return false;
    }
    if (_wb.activeArea && s.area !== _wb.activeArea) return false;
    if (area && s.area !== area) return false;
    if (_wb.qf === 'sub'  && !s.sub)  return false;
    if (_wb.qf === 'pend' && s.sub)   return false;
    if (_wb.qf === 'gap'  && (!s.sub || s.gaps === 0)) return false;
    if (stat === 'sub'    && !s.sub)  return false;
    if (stat === 'pend'   && s.sub)   return false;
    if (stat === 'full'   && (!s.sub || s.gaps > 0))  return false;
    if (stat === 'gap'    && (!s.sub || s.gaps === 0)) return false;
    if (q && s.code.toLowerCase().indexOf(q) < 0 && s.name.toLowerCase().indexOf(q) < 0) return false;
    return true;
  });

  _wb.filtered = arr;
  _wb.page = 1;
  wbUpdateCounts();
  wbRenderTable();
  wbRenderCards();
  wbRenderPagination();
  wbPopulateAreaFilter();
}

function wbUpdateCounts() {
  var subs = _wb.stores.filter(function(s) { return s.sub; }).length;
  var pend = _wb.stores.length - subs;
  var setText = function(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
  setText('qc-all', _wb.stores.length);
  setText('qc-sub', subs);
  setText('qc-pend', pend);
  var fc = document.getElementById('wb-fc');
  if (fc) fc.textContent = _wb.filtered.length + ' toko';
}

function wbSetQf(btn, qf) {
  _wb.qf = qf;
  document.querySelectorAll('[data-qf]').forEach(function(b) { b.classList.remove('active'); });
  document.querySelectorAll('[data-qf="' + qf + '"]').forEach(function(b) { b.classList.add('active'); });
  wbApplyFilters();
}

function wbClearTypeFilter() { _wb.activeType = ''; wbSetTypeActive(null); wbApplyFilters(); }
function wbClearAreaFilter() { _wb.activeArea = ''; wbRenderAreaGrid(); wbApplyFilters(); document.getElementById('wb-area-filter-active').style.display = 'none'; }

// ── KPI ───────────────────────────────────────────────────────────────
function wbRenderKpi() {
  var subs    = _wb.stores.filter(function(s) { return s.sub; });
  var pend    = _wb.stores.filter(function(s) { return !s.sub; });
  var total   = _wb.stores.length;
  var subPct  = rakPct(subs.length, total);
  var fotoPct = subs.length ? rakPct(
    subs.reduce(function(a, s) { return a + s.foto; }, 0),
    subs.reduce(function(a, s) { return a + s.totalTarget; }, 0)
  ) : 0;
  var gapStores = subs.filter(function(s) { return s.gaps > 0; });
  var titikKurang = gapStores.reduce(function(a, s) { return a + s.gaps; }, 0);

  var grid = document.getElementById('wb-kpi-grid');
  if (!grid) return;
  grid.innerHTML = [
    kpiCard('Toko Submit', '<span class="era-kpi-val">' + subs.length + '</span><span class="era-kpi-of"> / ' + total + '</span>', subPct, colorCls(subPct), 'dari universe Erafone', 'check-circle'),
    kpiCard('Pemenuhan Titik', '<span class="era-kpi-val">' + (subs.length ? subs.reduce(function(a,s){return a+s.actual;},0) : 0) + '</span><span class="era-kpi-of"> / ' + (subs.length ? subs.reduce(function(a,s){return a+s.totalTarget;},0) : 0) + '</span>', subs.length ? fotoPct : null, subs.length ? colorCls(fotoPct) : 'muted', subs.length ? 'dari toko yang sudah submit' : 'belum ada yang submit', 'layout-grid'),
    kpiCard('Belum Submit', '<span class="era-kpi-val">' + pend.length + '</span>', pend.length === 0 ? 100 : rakPct(total - pend.length, total), pend.length === 0 ? 'success' : 'danger', 'toko belum melaporkan', 'clock'),
    kpiCard('Titik Belum Terpasang', '<span class="era-kpi-val">' + titikKurang + '</span>', titikKurang === 0 ? 100 : rakPct(subs.reduce(function(a,s){return a+s.actual;},0), subs.reduce(function(a,s){return a+s.totalTarget;},0)), titikKurang === 0 ? 'success' : 'warning', 'di ' + gapStores.length + ' toko yang submit', 'alert-triangle')
  ].join('');
  lucide.createIcons();
}

function kpiCard(title, valueHtml, pct, cls, foot, icon) {
  var pctHtml = pct != null
    ? '<div class="era-progress-wrap" style="margin:8px 0 4px"><div class="era-progress-bar" style="height:4px"><div class="era-progress-fill ' + cls + '" style="width:' + Math.min(pct, 100) + '%"></div></div><div class="era-progress-target" style="left:90%"></div></div><div class="era-kpi-pct ' + cls + '">' + pct + '%</div>'
    : '<div class="era-kpi-pct muted">N/A</div>';
  return '<div class="era-kpi ' + cls + '">'
    + '<div class="era-kpi-label"><i data-lucide="' + icon + '" style="width:14px;height:14px"></i> ' + rakEsc(title) + '</div>'
    + '<div class="era-kpi-num">' + valueHtml + '</div>'
    + pctHtml
    + '<div class="era-kpi-foot">' + rakEsc(foot) + '</div>'
    + '</div>';
}

function colorCls(p) { return p >= 90 ? 'success' : p >= 50 ? 'warning' : 'danger'; }

// ── Type cards ────────────────────────────────────────────────────────
function wbRenderTypeCards() {
  var subs = _wb.stores.filter(function(s) { return s.sub; });
  var grid = document.getElementById('wb-type-grid');
  if (!grid) return;
  grid.innerHTML = WB_TYPES.map(function(t) {
    var installed = subs.filter(function(s) {
      var ti = s.types.find(function(x) { return x.key === t.key; });
      return ti && ti.installed;
    }).length;
    var pct = subs.length ? rakPct(installed, subs.length) : 0;
    var gap = subs.length - installed;
    var cls = subs.length ? colorCls(pct) : 'muted';
    var fillColor = cls === 'success' ? 'var(--era-success)' : cls === 'warning' ? '#d97706' : cls === 'danger' ? 'var(--era-danger)' : 'var(--era-muted)';
    var active = _wb.activeType === t.key ? ' active' : '';
    return '<div class="wb-type-card' + active + '" onclick="wbToggleTypeFilter(\'' + t.key + '\')" tabindex="0" role="button" aria-pressed="' + (_wb.activeType === t.key ? 'true' : 'false') + '">'
      + '<div class="wb-type-icon">' + t.icon + '</div>'
      + '<div class="wb-type-name">' + rakEsc(t.label) + '</div>'
      + '<div class="wb-type-pct ' + cls + '">' + (subs.length ? pct + '%' : 'N/A') + '</div>'
      + '<div class="wb-type-bar"><div class="wb-type-fill" style="width:' + (subs.length ? Math.min(pct, 100) : 0) + '%;background:' + fillColor + '"></div><div class="wb-type-target"></div></div>'
      + '<div class="wb-type-gap">' + (subs.length ? (gap > 0 ? '<strong>' + gap + ' titik kurang</strong>' : '✓ Semua terpasang') : '—') + '</div>'
      + '</div>';
  }).join('');
  lucide.createIcons();
}

function wbToggleTypeFilter(key) {
  _wb.activeType = (_wb.activeType === key) ? '' : key;
  wbSetTypeActive(_wb.activeType || null);
  wbApplyFilters();
  wbRenderTypeCards();
  var lbl = document.getElementById('wb-type-filter-label');
  if (lbl) lbl.style.display = _wb.activeType ? 'inline-flex' : 'none';
}

function wbSetTypeActive(key) {
  document.querySelectorAll('.wb-type-card').forEach(function(c) {
    c.classList.remove('active');
    c.setAttribute('aria-pressed', 'false');
  });
  if (key) {
    var idx = WB_TYPES.findIndex(function(t) { return t.key === key; });
    var cards = document.querySelectorAll('.wb-type-card');
    if (cards[idx]) { cards[idx].classList.add('active'); cards[idx].setAttribute('aria-pressed', 'true'); }
  }
}

// ── Area grid ─────────────────────────────────────────────────────────
function wbRenderAreaGrid() {
  var areas = {};
  _wb.stores.forEach(function(s) {
    if (!areas[s.area]) areas[s.area] = { name: s.area, total: 0, subs: 0, actual: 0, target: 0 };
    areas[s.area].total++;
    if (s.sub) { areas[s.area].subs++; areas[s.area].actual += s.actual; areas[s.area].target += s.totalTarget; }
  });

  var sorted = Object.values(areas).sort(function(a, b) {
    if (!a.subs && !b.subs) return 0;
    if (!a.subs) return 1; if (!b.subs) return -1;
    return rakPct(a.actual, a.target) - rakPct(b.actual, b.target);
  });

  var grid = document.getElementById('wb-area-grid');
  if (!grid) return;
  grid.innerHTML = sorted.map(function(ar) {
    var pct = ar.subs ? rakPct(ar.actual, ar.target) : null;
    var cls = pct != null ? colorCls(pct) : 'muted';
    var active = _wb.activeArea === ar.name ? ' active' : '';
    return '<div class="wb-area-card' + active + '" onclick="wbToggleAreaFilter(\'' + rakEsc(ar.name).replace(/'/g, "\\'") + '\')" tabindex="0" role="button">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
      + '<span style="font-size:12px;font-weight:600;color:var(--era-secondary)">' + rakEsc(ar.name) + '</span>'
      + '<span class="era-badge ' + cls + '">' + (pct != null ? pct + '%' : 'N/A') + '</span>'
      + '</div>'
      + '<div style="font-size:11px;color:var(--era-muted);margin-bottom:6px">' + ar.subs + ' / ' + ar.total + ' submit</div>'
      + '<div class="era-progress-wrap" style="position:relative">'
      + '<div class="era-progress-bar" style="height:5px"><div class="era-progress-fill ' + cls + '" style="width:' + (pct != null ? Math.min(pct,100) : 0) + '%"></div></div>'
      + '<div class="era-progress-target" style="position:absolute;top:-2px;bottom:-2px;left:90%;width:2px;background:var(--era-navy);opacity:.3;border-radius:1px"></div>'
      + '</div>'
      + '</div>';
  }).join('');
  lucide.createIcons();
}

function wbToggleAreaFilter(area) {
  _wb.activeArea = (_wb.activeArea === area) ? '' : area;
  var lbl = document.getElementById('wb-area-filter-active');
  if (lbl) lbl.style.display = _wb.activeArea ? 'inline-flex' : 'none';
  wbRenderAreaGrid();
  wbApplyFilters();
}

// ── Type bars chart ───────────────────────────────────────────────────
function wbRenderTypeBars() {
  var subs = _wb.stores.filter(function(s) { return s.sub; });
  var el   = document.getElementById('wb-type-bars');
  if (!el) return;
  if (!subs.length) { el.innerHTML = '<div style="color:var(--era-muted);font-size:13px;text-align:center;padding:16px">Belum ada data</div>'; return; }

  var rows = WB_TYPES.map(function(t) {
    var installed = subs.filter(function(s) {
      var ti = s.types.find(function(x) { return x.key === t.key; });
      return ti && ti.installed;
    }).length;
    return { label: t.label, icon: t.icon, installed: installed, total: subs.length, pct: rakPct(installed, subs.length) };
  }).sort(function(a, b) { return a.pct - b.pct; });

  el.innerHTML = rows.map(function(r) {
    var cls = colorCls(r.pct);
    return '<div style="display:grid;grid-template-columns:100px 1fr 48px;align-items:center;gap:10px">'
      + '<div style="font-size:12px;font-weight:600;color:var(--era-secondary)">' + r.icon + ' ' + rakEsc(r.label) + '</div>'
      + '<div style="position:relative;height:8px;border-radius:4px;background:var(--era-bg)">'
      + '<div style="height:100%;width:' + r.pct + '%;border-radius:4px;background:' + (cls === 'success' ? 'var(--era-success)' : cls === 'warning' ? '#d97706' : 'var(--era-danger)') + '"></div>'
      + '<div style="position:absolute;top:-4px;bottom:-4px;left:90%;width:2px;background:var(--era-navy);opacity:.3;border-radius:1px"></div>'
      + '</div>'
      + '<div style="font-size:12px;font-weight:700;color:' + (cls === 'success' ? 'var(--era-success)' : cls === 'warning' ? '#b45309' : 'var(--era-danger)') + ';text-align:right">' + r.pct + '%</div>'
      + '</div>';
  }).join('');
}

// ── Donut ─────────────────────────────────────────────────────────────
function wbRenderDonut() {
  var subs = _wb.stores.filter(function(s) { return s.sub; }).length;
  var pend = _wb.stores.length - subs;
  var el   = document.getElementById('wb-donut');
  if (!el) return;

  var size = 140, r = 54, cx = 70, cy = 70, stroke = 18;
  var circ = 2 * Math.PI * r;
  var subPct = _wb.stores.length ? (subs / _wb.stores.length) : 0;
  var subDash = circ * subPct, pendDash = circ - subDash;

  el.innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">'
    + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--era-bg)" stroke-width="' + stroke + '"/>'
    + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--era-blue)" stroke-width="' + stroke + '" stroke-dasharray="' + subDash + ' ' + pendDash + '" stroke-dashoffset="' + (circ * 0.25) + '" stroke-linecap="round" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>'
    + '<text x="' + cx + '" y="' + (cy - 8) + '" text-anchor="middle" font-size="20" font-weight="700" fill="var(--era-navy)">' + subs + '</text>'
    + '<text x="' + cx + '" y="' + (cy + 10) + '" text-anchor="middle" font-size="10" fill="var(--era-muted)">Submit</text>'
    + '<text x="' + cx + '" y="' + (cy + 24) + '" text-anchor="middle" font-size="9" fill="var(--era-muted)">/ ' + _wb.stores.length + ' toko</text>'
    + '</svg>'
    + '<div class="wb-donut-legend">'
    + '<div class="wb-donut-legend-item"><div class="wb-donut-dot" style="background:var(--era-blue)"></div><span>Sudah Submit (' + subs + ')</span></div>'
    + '<div class="wb-donut-legend-item"><div class="wb-donut-dot" style="background:var(--era-bg);border:1px solid var(--era-border)"></div><span>Belum Submit (' + pend + ')</span></div>'
    + '</div>';
}

// ── Alert banner ──────────────────────────────────────────────────────
function wbRenderAlert() {
  var pend = _wb.stores.filter(function(s) { return !s.sub; }).length;
  var el   = document.getElementById('wb-alert');
  var cnt  = document.getElementById('wb-alert-count');
  if (!el) return;
  if (pend > 0) {
    el.style.display = 'flex';
    if (cnt) cnt.textContent = pend + ' toko';
  } else {
    el.style.display = 'none';
  }
}

// ── Area filter dropdown ──────────────────────────────────────────────
function wbPopulateAreaFilter() {
  var sel = document.getElementById('wb-f-area');
  if (!sel || sel.dataset.populated) return;
  var areas = {};
  _wb.stores.forEach(function(s) { areas[s.area] = 1; });
  Object.keys(areas).sort().forEach(function(a) {
    var opt = document.createElement('option');
    opt.value = a; opt.textContent = a;
    sel.appendChild(opt);
  });
  sel.dataset.populated = '1';
}

// ── Desktop table ─────────────────────────────────────────────────────
function wbRenderTable() {
  var tbody = document.getElementById('wb-tbody');
  if (!tbody) return;
  var page  = wbPage();
  if (!page.length) {
    tbody.innerHTML = '<tr><td colspan="8"><div class="era-empty"><i data-lucide="inbox"></i><span>Tidak ada toko ditemukan</span></div></td></tr>';
    lucide.createIcons(); return;
  }
  tbody.innerHTML = page.map(function(s) {
    var statusBadge = s.sub
      ? '<span class="era-badge success" style="font-size:10px">Submit</span>'
      : '<span class="era-badge muted"  style="font-size:10px">Belum</span>';
    var pctHtml = s.sub
      ? '<div style="display:flex;align-items:center;gap:8px">'
        + '<div style="flex:1;position:relative;height:6px;border-radius:3px;background:var(--era-bg)">'
        + '<div style="height:100%;width:' + s.pct + '%;border-radius:3px;background:' + (s.pct>=90?'var(--era-success)':s.pct>=50?'#d97706':'var(--era-danger)') + '"></div>'
        + '<div style="position:absolute;top:-2px;bottom:-2px;left:90%;width:1.5px;background:var(--era-navy);opacity:.3;border-radius:1px"></div>'
        + '</div>'
        + '<span style="font-size:12px;font-weight:700;color:' + (s.pct>=90?'var(--era-success)':s.pct>=50?'#b45309':'var(--era-danger)') + ';min-width:35px;text-align:right">' + s.pct + '%</span>'
        + '</div>'
      : '<span style="font-size:12px;color:var(--era-muted)">N/A</span>';
    var gapHtml = s.sub
      ? (s.gaps > 0 ? '<span style="color:var(--era-danger);font-weight:600">' + s.gaps + ' titik</span>' : '<span style="color:var(--era-success)">✓</span>')
      : '—';
    var fotoHtml = s.sub
      ? (s.foto + ' / ' + s.totalTarget)
      : '—';
    return '<tr class="' + (s.sub ? '' : 'row-pending') + '" data-code="' + rakEsc(s.code) + '">'
      + '<td style="font-weight:600;color:var(--era-secondary);font-size:12px">' + rakEsc(s.code) + '</td>'
      + '<td>'
        + '<div style="font-weight:600;font-size:13px;color:var(--era-navy)">' + rakEsc(s.name) + '</div>'
        + '<div style="font-size:11px;color:var(--era-muted)">' + rakEsc(s.area) + '</div>'
      + '</td>'
      + '<td>' + statusBadge + '</td>'
      + '<td style="min-width:140px">' + pctHtml + '</td>'
      + '<td>' + gapHtml + '</td>'
      + '<td style="font-size:12px;color:var(--era-secondary)">' + fotoHtml + '</td>'
      + '<td style="font-size:11px;color:var(--era-muted)">' + (s.last ? rakFmtDate(s.last) : '—') + '</td>'
      + '<td>'
        + (s.sub
          ? '<button class="era-btn era-btn-ghost era-btn-icon" onclick="wbToggleInspector(\'' + rakEsc(s.code) + '\')" aria-label="Lihat detail" title="Lihat titik">'
            + '<i data-lucide="chevron-down" style="width:16px;height:16px"></i></button>'
          : '')
      + '</td>'
      + '</tr>';
  }).join('');
  lucide.createIcons();
}

// ── Inspector row (desktop expandable) ───────────────────────────────
function wbToggleInspector(code) {
  var existRow = document.querySelector('.wb-insp-row[data-insp="' + code + '"]');
  if (existRow) { existRow.remove(); return; }

  var store = _wb.stores.find(function(s) { return s.code === code; });
  if (!store || !store.sub) return;

  var targetRow = document.querySelector('[data-code="' + code + '"]');
  if (!targetRow) return;

  var html = '<tr class="wb-insp-row" data-insp="' + code + '"><td colspan="8">'
    + '<div class="wb-insp-grid">'
    + store.types.map(function(t) {
        var dimHtml = (t.lebar || t.tinggi) ? '<div class="wb-insp-dim">' + (t.lebar ? t.lebar + (t.lebar && !isNaN(t.lebar) ? ' cm' : '') : '') + (t.lebar && t.tinggi ? ' × ' : '') + (t.tinggi ? t.tinggi + (t.tinggi && !isNaN(t.tinggi) ? ' cm' : '') : '') + '</div>' : '';
        var photoHtml = t.photoUrl
          ? '<img class="wb-insp-thumb" src="' + rakEsc(wbThumbUrl(t.photoUrl)) + '" alt="Foto ' + rakEsc(t.label) + '" onclick="wbOpenPhoto(\'' + encodeURIComponent(t.photoUrl) + '\',\'' + rakEsc(t.label) + ' — ' + rakEsc(store.name) + '\')" loading="lazy">'
          : '<div class="wb-insp-nophoto"><i data-lucide="image-off" style="width:18px;height:18px"></i><span>Tidak ada foto</span></div>';
        var statusCls  = t.installed ? 'success' : 'danger';
        var statusText = t.installed ? 'Terpasang' : 'Belum terpasang';
        var docMiss    = (t.installed && !t.hasPhoto) ? '<div class="wb-insp-doc-miss">⚠ Foto belum diupload</div>' : '';
        return '<div class="wb-insp-card">'
          + '<div class="wb-insp-title">' + t.icon + ' ' + rakEsc(t.label) + '</div>'
          + '<div class="wb-insp-status ' + statusCls + '">' + statusText + '</div>'
          + dimHtml
          + photoHtml
          + docMiss
          + '</div>';
      }).join('')
    + '</div></td></tr>';

  targetRow.insertAdjacentHTML('afterend', html);
  lucide.createIcons();
}

// ── Mobile cards ──────────────────────────────────────────────────────
function wbRenderCards() {
  var list = document.getElementById('wb-card-list');
  if (!list) return;
  var page = wbPage();
  if (!page.length) { list.innerHTML = '<div class="era-empty"><i data-lucide="inbox"></i><span>Tidak ada toko</span></div>'; lucide.createIcons(); return; }
  list.innerHTML = page.map(function(s) {
    var subBadge = s.sub
      ? '<span class="era-badge success" style="font-size:10px">Submit</span>'
      : '<span class="era-badge muted"   style="font-size:10px">Belum</span>';
    var typeTiles = s.sub ? ('<div class="wb-store-types">' + s.types.map(function(t) {
      var thumbHtml = t.photoUrl
        ? '<img class="wb-store-type-thumb" src="' + rakEsc(wbThumbUrl(t.photoUrl)) + '" alt="Foto ' + rakEsc(t.label) + '" onclick="wbOpenPhotoMobile(\'' + encodeURIComponent(t.photoUrl) + '\',\'' + rakEsc(t.label + ' — ' + s.name) + '\')" loading="lazy">'
        : '<div class="wb-store-type-nophoto">Tidak ada foto</div>';
      var statusCls  = t.installed ? 'success' : 'danger';
      var statusText = t.installed ? 'Terpasang' : 'Belum';
      var dimText    = (t.lebar || t.tinggi) ? (t.lebar || '') + (t.lebar && t.tinggi ? '×' : '') + (t.tinggi || '') + ' cm' : '';
      return '<div class="wb-store-type-tile">'
        + '<div class="wb-store-type-label">' + t.icon + ' ' + rakEsc(t.label) + '</div>'
        + '<div class="wb-store-type-status ' + statusCls + '">' + statusText + '</div>'
        + (dimText ? '<div class="wb-store-type-dim">' + rakEsc(dimText) + '</div>' : '')
        + thumbHtml
        + '</div>';
    }).join('') + '</div>') : '<div style="font-size:12px;color:var(--era-muted);padding:8px 0">Toko belum submit</div>';

    return '<div class="wb-store-card" id="card-' + rakEsc(s.code) + '">'
      + '<div class="wb-store-card-head" onclick="wbToggleCard(\'' + rakEsc(s.code) + '\')">'
      + '<div class="wb-store-card-info">'
      + '<div class="wb-store-card-name">' + rakEsc(s.name) + '</div>'
      + '<div class="wb-store-card-meta">' + rakEsc(s.code) + ' · ' + rakEsc(s.area)
        + (s.sub ? ' · ' + s.pct + '% titik' : '') + '</div>'
      + '</div>'
      + subBadge
      + '<i data-lucide="chevron-down" style="width:16px;height:16px;color:var(--era-muted);flex-shrink:0;margin-left:4px"></i>'
      + '</div>'
      + '<div class="wb-store-card-body">'
      + typeTiles
      + (s.last ? '<div style="font-size:11px;color:var(--era-muted);margin-top:8px">Last submit: ' + rakFmtDate(s.last) + '</div>' : '')
      + '</div>'
      + '</div>';
  }).join('');
  lucide.createIcons();
}

function wbToggleCard(code) {
  var card = document.getElementById('card-' + code);
  if (card) card.classList.toggle('expanded');
}

// ── Pagination ────────────────────────────────────────────────────────
function wbPage() {
  var start = (_wb.page - 1) * _wb.pageSize;
  return _wb.filtered.slice(start, start + _wb.pageSize);
}

function wbRenderPagination() {
  var total = Math.ceil(_wb.filtered.length / _wb.pageSize);
  var html  = '';
  if (total <= 1) { html = ''; }
  else {
    html += '<button class="wb-page-btn" onclick="wbGoPage(' + Math.max(1, _wb.page - 1) + ')" ' + (_wb.page === 1 ? 'disabled' : '') + '>‹</button>';
    for (var i = 1; i <= total; i++) {
      if (i === 1 || i === total || Math.abs(i - _wb.page) <= 2) {
        html += '<button class="wb-page-btn' + (i === _wb.page ? ' active' : '') + '" onclick="wbGoPage(' + i + ')">' + i + '</button>';
      } else if (Math.abs(i - _wb.page) === 3) {
        html += '<span class="wb-page-btn" style="cursor:default">…</span>';
      }
    }
    html += '<button class="wb-page-btn" onclick="wbGoPage(' + Math.min(total, _wb.page + 1) + ')" ' + (_wb.page === total ? 'disabled' : '') + '>›</button>';
  }
  ['wb-pagination', 'wb-pagination-mobile'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = html;
  });
}

function wbGoPage(n) { _wb.page = n; wbRenderTable(); wbRenderCards(); wbRenderPagination(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

// ── Period UI ─────────────────────────────────────────────────────────
function wbUpdatePeriodUI() {
  var el = document.getElementById('wb-period-label');
  if (el) el.textContent = _wb.month ? rakMonthLabel(_wb.month) : 'Semua Data';
}

function wbRenderPeriodList() {
  var el = document.getElementById('wb-period-list');
  if (!el) return;
  var months = _wb.months.length ? _wb.months : (_wb.month ? [_wb.month] : []);
  el.innerHTML = [{ v: '', label: 'Semua Data' }]
    .concat(months.map(function(m) { return { v: m, label: rakMonthLabel(m) }; }))
    .map(function(item) {
      var active = item.v === _wb.month;
      return '<button onclick="wbPickMonth(\'' + item.v + '\')" style="padding:8px 12px;border:none;background:' + (active ? 'var(--era-ice)' : 'transparent') + ';border-radius:8px;text-align:left;font-size:13px;font-weight:' + (active ? '700' : '400') + ';color:' + (active ? 'var(--era-blue)' : 'var(--era-secondary)') + ';cursor:pointer;display:block;width:100%">' + item.label + '</button>';
    }).join('');
}

function wbPickMonth(m) {
  document.getElementById('wb-period-popover').style.display = 'none';
  _wb.month = m;
  wbLoad(m);
}

// ── Photo lightbox / bottom sheet ────────────────────────────────────
function wbOpenPhoto(encodedUrl, label) {
  var url = decodeURIComponent(encodedUrl);
  var thumb = wbThumbUrl(url);
  if (window.innerWidth < 768) {
    wbOpenPhotoMobile(encodedUrl, label);
  } else {
    var lb = document.getElementById('wb-lightbox');
    var img = document.getElementById('wb-lightbox-img');
    var info = document.getElementById('wb-lightbox-info');
    if (!lb || !img) return;
    img.src = thumb;
    img.alt = label || 'Foto Wall Branding';
    if (info) info.textContent = label || '';
    lb.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function wbOpenPhotoMobile(encodedUrl, label) {
  var url   = decodeURIComponent(encodedUrl);
  var thumb = wbThumbUrl(url);
  var sh  = document.getElementById('wb-sheet');
  var img = document.getElementById('wb-sheet-img');
  var lbl = document.getElementById('wb-sheet-label');
  if (!sh || !img) return;
  img.src = thumb;
  img.alt = label || 'Foto Wall Branding';
  if (lbl) lbl.textContent = label || '';
  sh.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function wbLightboxClose(e) {
  if (e && e.target !== e.currentTarget && e.target.id !== 'wb-lightbox-close') return;
  var lb = document.getElementById('wb-lightbox');
  if (lb) lb.classList.remove('open');
  document.body.style.overflow = '';
}

function wbSheetClose() {
  var sh = document.getElementById('wb-sheet');
  if (sh) sh.classList.remove('open');
  document.body.style.overflow = '';
}

// ── Thumbnail helper ──────────────────────────────────────────────────
function wbThumbUrl(url) {
  var id = wbPhotoFileId(url);
  if (!id) return '';
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w400';
}

function wbPhotoFileId(url) {
  if (!url) return '';
  if (typeof rakFileId === 'function') return rakFileId({ photoUrl: url });
  var m = url.match(/\/d\/([a-zA-Z0-9_-]{15,})/);
  if (m) return m[1];
  m = url.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (m) return m[1];
  return '';
}

// ── Export ────────────────────────────────────────────────────────────
function wbExportExcel() {
  if (typeof XLSX === 'undefined') { EraUI.toast('XLSX library tidak tersedia', 'danger'); return; }
  var rows = [['Kode', 'Nama Toko', 'Area', 'Status', 'Pemenuhan (%)', 'Titik Kurang', 'Foto Terupload', 'Last Submit']];
  _wb.stores.forEach(function(s) {
    rows.push([s.code, s.name, s.area, s.sub ? 'Submit' : 'Belum', s.sub ? s.pct : 'N/A', s.sub ? s.gaps : 'N/A', s.sub ? s.foto : 'N/A', s.last ? s.last : '']);
  });
  var ws = XLSX.utils.aoa_to_sheet(rows);
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Wall Branding');
  XLSX.writeFile(wb, 'wall-branding-' + (_wb.month || 'all') + '.xlsx');
  EraUI.toast('Export berhasil', 'success');
}

// ── Skeleton / Error ──────────────────────────────────────────────────
function wbShowSkeleton() {
  var kpi = document.getElementById('wb-kpi-grid');
  if (kpi) kpi.innerHTML = [1,2,3,4].map(function() {
    return '<div class="era-card era-skeleton" style="height:110px"></div>';
  }).join('');
  var tbody = document.getElementById('wb-tbody');
  if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="era-state-cell"><span class="era-spinner"></span> Memuat data...</td></tr>';
}

function wbShowError(msg) {
  var kpi = document.getElementById('wb-kpi-grid');
  if (kpi) kpi.innerHTML = '<div class="era-error-banner" style="grid-column:1/-1"><i data-lucide="alert-triangle"></i> ' + rakEsc(msg) + '</div>';
  lucide.createIcons();
  EraUI.toast('Gagal memuat data: ' + msg, 'danger');
}
