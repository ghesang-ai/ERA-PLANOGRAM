// assets/js/rak-dashboard.js — Rak Aksesoris Samsung (v2 — Accessory Display Compliance Center)
// Requires: config.js, rak-common.js, era-ui.js

// ── Category mapping from master SKU ────────────────────────────────
var RK_CATEGORIES = [
  { id: 'case',    label: 'Case',           icon: '📱',
    keys: ['fold8-ultra-case','fold8-case','flip8-case','s26-ultra-case','s26plus-case','s26-case','s26-fe-case','a37-case','a57-case','a17-case','a27-case'] },
  { id: 'audio',   label: 'Audio',          icon: '🎧',
    keys: ['buds-3-fe','buds-4','buds-4-pro','buds-core'] },
  { id: 'wearable',label: 'Wearable',       icon: '⌚',
    keys: ['watch-ultra2','watch9-44mm','watch9-40mm','strap-watch9','strap-watch-ultra2'] },
  { id: 'charger', label: 'Charger / Power',icon: '🔌',
    keys: ['travel-adaptor','powerbank','car-charger'] },
  { id: 'tablet',  label: 'Tablet',         icon: '📲',
    keys: ['acc-tab-s-series-book-cover'] }
];

var _rk = {
  month: '', months: [], stores: [], filtered: [],
  qf: '', activeArea: '',
  page: 1, pageSize: 25,
  json: null,
  accStats: []  // computed per-item stats
};

// ── Bootstrap ────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  rakLoadCfg()
    .then(function() { rkLoad(''); })
    .catch(function(err) { rkShowError('Gagal memuat konfigurasi. ' + err.message); });
});

// ── Load ─────────────────────────────────────────────────────────────
function rkLoad(month) {
  rkShowSkeleton();
  rakApi({ month: month })
    .then(function(j) {
      _rk.json   = j;
      _rk.month  = j.month;
      _rk.months = j.availableMonths && j.availableMonths.length ? j.availableMonths.slice(0, 2) : [j.month];
      rkBuildStores(j);
      rkUpdateHeader();
      rkRenderAll();
    })
    .catch(function(err) {
      rkShowError(err.message === RAK_OLD_BACKEND_MSG ? err.message : 'Gagal memuat data. ' + err.message);
      console.error('rak-dashboard load error:', err);
    });
}

function rkShowSkeleton() {
  document.getElementById('rk-kpi-grid').innerHTML =
    '<div class="era-card era-skeleton" style="height:110px"></div>'.repeat(4);
  document.getElementById('rk-tbody').innerHTML =
    '<tr><td colspan="8" class="era-state-cell"><span class="era-spinner"></span> Memuat data...</td></tr>';
  document.getElementById('rk-card-list').innerHTML = '';
}

function rkShowError(msg) {
  document.getElementById('rk-tbody').innerHTML =
    '<tr><td colspan="8" class="era-state-cell"><i data-lucide="wifi-off"></i> ' + rakEsc(msg) + '</td></tr>';
  document.getElementById('rk-kpi-grid').innerHTML = '';
  document.getElementById('rk-area-grid').innerHTML = '';
  document.getElementById('rk-cat-list').innerHTML = '';
  document.getElementById('rk-donut').innerHTML =
    '<div style="color:var(--era-danger);text-align:center;padding:20px;font-size:13px">' + rakEsc(msg) + '</div>';
  lucide.createIcons();
}

// ── Build stores (preserve existing logic) ───────────────────────────
function rkBuildStores(j) {
  var byCode = {};
  (j.data || []).forEach(function(r) { byCode[String(r.plantCode).toUpperCase()] = r; });
  var lastBy = j.lastByStore || {};
  _rk.stores = Object.keys(RAK.cfg.stores).sort().map(function(code) {
    var st   = RAK.cfg.stores[code];
    var row  = byCode[code] || null;
    var apps = rakItemsFor(code);
    var target = rakSum(apps.map(function(i) { return i.target; }));
    var actual = 0, gaps = 0, foto = 0;
    if (row) {
      var byKey = {};
      (row.items || []).forEach(function(x) { byKey[x.key] = x; });
      apps.forEach(function(it) {
        var s = byKey[it.key], q = s ? Number(s.qty) || 0 : 0;
        actual += q;
        if (q < it.target) gaps++;
        if (s && s.photoUrl) foto++;
      });
    }
    return {
      code: code, name: st.name, area: st.area || '-',
      row: row, sub: !!row, alloc: rakHasStrap(code),
      target: target, actual: actual, pct: row ? rakPct(actual, target) : 0,
      gaps: gaps, foto: foto, frames: apps.length,
      last: row ? row.lastUpdated : (lastBy[code] || '')
    };
  });
}

// ── Compute per-accessory stats ──────────────────────────────────────
function rkComputeAccStats(subs) {
  _rk.accStats = RAK.cfg.items.map(function(it) {
    var rel = subs.filter(function(d) { return !it.selected || d.alloc; });
    var t = rel.length * it.target, a = 0, gapStores = [];
    rel.forEach(function(d) {
      var saved = (d.row.items || []).filter(function(x) { return x.key === it.key; })[0];
      var qty = saved ? Number(saved.qty) || 0 : 0;
      a += qty;
      if (qty < it.target) gapStores.push({ code: d.code, name: d.name, area: d.area, qty: qty, target: it.target });
    });
    return {
      key: it.key, name: it.name, target: it.target,
      rel: rel.length, totalTarget: t, actual: a,
      pct: rakPct(a, t), gapStores: gapStores,
      selected: it.selected
    };
  });
}

// ── Update header ────────────────────────────────────────────────────
function rkUpdateHeader() {
  document.getElementById('rk-period-label').textContent = rakMonthLabel(_rk.month);
  var now = new Date();
  document.getElementById('rk-updated').textContent =
    'Diperbarui ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  var list = document.getElementById('rk-period-list');
  list.innerHTML = _rk.months.map(function(m) {
    return '<button onclick="rkLoad(\'' + m + '\');document.getElementById(\'rk-period-popover\').style.display=\'none\'" style="display:block;width:100%;text-align:left;padding:8px 12px;border-radius:8px;border:none;cursor:pointer;font-size:14px;background:' + (m === _rk.month ? 'var(--era-ice)' : 'transparent') + ';color:' + (m === _rk.month ? 'var(--era-blue)' : 'var(--era-navy)') + ';font-weight:' + (m === _rk.month ? '600' : '400') + '">' + rakMonthLabel(m) + '</button>';
  }).join('');
}

// ── Render all ───────────────────────────────────────────────────────
function rkRenderAll() {
  var S    = _rk.stores;
  var tot  = S.length;
  var subs = S.filter(function(d) { return d.sub; });
  var nSub = subs.length, nPend = tot - nSub, subPct = rakPct(nSub, tot);
  var tgt  = rakSum(subs.map(function(d) { return d.target; }));
  var act  = rakSum(subs.map(function(d) { return d.actual; }));
  var qtyPct = tgt ? rakPct(act, tgt) : null;
  var gapStores = subs.filter(function(d) { return d.gaps > 0; });
  var totalMissing = rakSum(subs.map(function(d) { return d.target - d.actual; }));

  rkComputeAccStats(subs);
  rkRenderKpi(nSub, tot, subPct, qtyPct, act, tgt, nPend, gapStores.length, totalMissing);
  rkRenderAreas(S);
  rkRenderCategories(subs);
  rkRenderDonut(nSub, nPend, tot, subPct);
  rkRenderBelum(S);
  rkPopulateFilters(S);

  document.getElementById('qc-all').textContent  = tot;
  document.getElementById('qc-sub').textContent  = nSub;
  document.getElementById('qc-pend').textContent = nPend;

  _rk.page = 1;
  rkApplyFilters();
  lucide.createIcons();
}

// ── KPI cards ────────────────────────────────────────────────────────
function rkRenderKpi(nSub, tot, subPct, qtyPct, act, tgt, nPend, nGapStores, totalMissing) {
  function kpiCard(title, valueHtml, pct, cls, foot, icon) {
    var barPct = pct != null && !isNaN(pct) ? Math.min(100, pct) : 0;
    return '<div class="era-kpi era-kpi-' + cls + '">' +
      '<div class="era-kpi-head"><span class="era-kpi-icon"><i data-lucide="' + icon + '"></i></span><span class="era-kpi-label">' + title + '</span></div>' +
      '<div class="era-kpi-value">' + valueHtml + '</div>' +
      (pct != null
        ? '<div class="era-progress-wrap"><div class="era-progress-bar ' + cls + '" style="width:' + barPct + '%"></div>' +
          '<div class="era-progress-target" style="left:90%"></div></div>'
        : '') +
      '<div class="era-kpi-foot">' + rakEsc(foot) + '</div></div>';
  }

  var qtyCls  = qtyPct == null ? 'muted' : qtyPct >= 90 ? 'success' : qtyPct >= 50 ? 'warning' : 'danger';
  var subCls  = subPct >= 90 ? 'success' : subPct >= 50 ? 'warning' : 'danger';
  var pendCls = nPend === 0 ? 'success' : nPend <= 5 ? 'warning' : 'danger';
  var gapCls  = nGapStores === 0 ? 'success' : 'warning';

  var gapPp   = qtyPct != null ? (90 - qtyPct).toFixed(1) : null;

  document.getElementById('rk-kpi-grid').innerHTML =
    kpiCard('Toko Submit Bulan Ini',
      nSub + '<span class="era-kpi-denom">/' + tot + '</span>', subPct, subCls,
      subPct + '% submission rate · ' + nPend + ' belum submit',
      'store') +
    kpiCard('Pemenuhan Qty Display',
      qtyPct != null ? qtyPct + '<span class="era-kpi-denom">%</span>' : '<span style="font-size:22px">N/A</span>',
      qtyPct, qtyCls,
      qtyPct != null
        ? (qtyPct >= 90 ? act + '/' + tgt + ' model terpajang · target tercapai ✓'
            : 'Kurang ' + (gapPp > 0 ? gapPp + 'pp' : '—') + ' dari target 90% · ' + act + '/' + tgt + ' model')
        : 'Belum ada data submit',
      'package') +
    kpiCard('Toko Belum Submit',
      nPend, nPend === 0 ? 100 : rakPct(nPend, tot), pendCls,
      nPend === 0 ? 'Semua toko sudah submit ✓' : 'Bisa dikirim Auto Reminder WA',
      'clock') +
    kpiCard('Kekurangan Display',
      totalMissing, nGapStores === 0 ? 100 : rakPct(nGapStores, nSub || 1), gapCls,
      nGapStores === 0 ? 'Semua display lengkap ✓'
        : totalMissing + ' slot kurang di ' + nGapStores + ' toko · ' + (nSub - nGapStores) + ' toko sudah lengkap',
      'package-open');
}

// ── Area compliance ─────────────────────────────────────────────────
function rkRenderAreas(S) {
  var areaMap = {};
  S.forEach(function(d) {
    if (!areaMap[d.area]) areaMap[d.area] = { tot: 0, sub: 0, act: 0, tgt: 0 };
    areaMap[d.area].tot++;
    if (d.sub) {
      areaMap[d.area].sub++;
      areaMap[d.area].act += d.actual;
      areaMap[d.area].tgt += d.target;
    }
  });
  var areas = Object.keys(areaMap).map(function(a) {
    var r = areaMap[a];
    var subPct = rakPct(r.sub, r.tot);
    var dispPct = r.tgt ? rakPct(r.act, r.tgt) : null;
    return { name: a, sub: r.sub, tot: r.tot, subPct: subPct, dispPct: dispPct };
  }).sort(function(a, b) {
    // Sort by display pct low-to-high; null (no submits) last
    if (a.dispPct == null && b.dispPct == null) return 0;
    if (a.dispPct == null) return 1;
    if (b.dispPct == null) return -1;
    return a.dispPct - b.dispPct;
  });

  document.getElementById('rk-area-grid').innerHTML = areas.map(function(a) {
    var color = a.dispPct != null ? rkThresholdColor(a.dispPct) : 'var(--era-muted)';
    var active = _rk.activeArea === a.name;
    var barW   = a.dispPct != null ? Math.min(100, a.dispPct) : 0;
    return '<div class="rk-area-card' + (active ? ' active' : '') + '" onclick="rkSetAreaFilter(\'' + a.name + '\')" role="button" aria-pressed="' + active + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
        '<span style="font-size:12px;font-weight:600;color:var(--era-navy)">' + rakEsc(a.name) + '</span>' +
        '<span class="rk-area-pct" style="color:' + color + '">' + (a.dispPct != null ? a.dispPct + '%' : 'N/A') + '</span>' +
      '</div>' +
      '<div style="height:6px;border-radius:3px;background:var(--era-ice);position:relative;overflow:visible">' +
        '<div style="width:' + barW + '%;height:100%;border-radius:3px;background:' + color + ';transition:width .4s"></div>' +
        '<div style="position:absolute;top:-2px;bottom:-2px;left:90%;width:2px;background:var(--era-navy);opacity:.3;border-radius:1px"></div>' +
      '</div>' +
      '<div class="rk-area-sub">' + a.sub + '/' + a.tot + ' submit · display ' + (a.dispPct != null ? a.dispPct + '%' : 'N/A') + '</div>' +
    '</div>';
  }).join('');
  lucide.createIcons();
}

function rkThresholdColor(p) {
  if (p == null) return 'var(--era-muted)';
  if (p >= 90) return 'var(--era-success)';
  if (p >= 50) return 'var(--era-warning)';
  return 'var(--era-danger)';
}

// ── Category accordion ───────────────────────────────────────────────
var _rkCatOpenAll = {};  // key: catId → bool (show all items even if pct>=90)

function rkRenderCategories(subs) {
  var q = (document.getElementById('rk-acc-q').value || '').toLowerCase().trim();

  // Compute counts below target
  var totalBelow = _rk.accStats.filter(function(s) { return s.pct < 90 && s.rel > 0; }).length;
  var totalSlotsMissing = rakSum(_rk.accStats.map(function(s) { return s.totalTarget - s.actual; }));
  var uniqueStoresGap   = (function() {
    var set = {};
    _rk.accStats.forEach(function(s) { s.gapStores.forEach(function(g) { set[g.code] = true; }); });
    return Object.keys(set).length;
  })();

  var summaryEl = document.getElementById('rk-acc-summary');
  if (totalBelow > 0) {
    summaryEl.style.display = 'flex';
    document.getElementById('rk-acc-summary-text').innerHTML =
      '<strong>' + totalBelow + ' jenis aksesoris</strong> di bawah target 90% · ' +
      '<strong>' + totalSlotsMissing + ' slot kurang</strong> di <strong>' + uniqueStoresGap + ' toko</strong>';
  } else {
    summaryEl.style.display = 'none';
  }

  document.getElementById('rk-cat-list').innerHTML = RK_CATEGORIES.map(function(cat) {
    // Items in this category with stats
    var items = cat.keys.map(function(k) {
      return _rk.accStats.filter(function(s) { return s.key === k; })[0];
    }).filter(Boolean);

    // Apply accessory search
    var filtered = q ? items.filter(function(s) { return s.name.toLowerCase().indexOf(q) !== -1; }) : items;
    if (filtered.length === 0) return '';

    var belowItems  = filtered.filter(function(s) { return s.pct < 90 && s.rel > 0; });
    var catMinPct   = filtered.length ? Math.min.apply(null, filtered.map(function(s) { return s.rel > 0 ? s.pct : 100; })) : 100;
    var catBelowCnt = belowItems.length;
    var showAll     = _rkCatOpenAll[cat.id] || q;

    // Default: open if any item below 90%
    var isOpen = catBelowCnt > 0 || q;

    // Items to display: default only below-90% (or all if showAll)
    var displayItems = showAll ? filtered : filtered.filter(function(s) { return s.pct < 90 || s.rel === 0; });
    if (displayItems.length === 0 && !showAll) displayItems = []; // all ok, collapsed

    var rowsHtml = displayItems.sort(function(a, b) { return a.pct - b.pct; }).map(function(s) {
      var color = rkThresholdColor(s.pct);
      var barW  = s.rel === 0 ? 0 : Math.min(100, s.pct);
      var cls   = s.pct < 90 && s.rel > 0 ? ' below-target' : '';
      return '<div class="rk-acc-row' + cls + '" onclick="rkDrillDown(\'' + s.key + '\')" title="Klik untuk lihat toko yang belum memenuhi">' +
        '<span class="rk-acc-name">' + rakEsc(s.name) + (s.selected ? ' <span style="font-size:10px;background:#ede9fe;color:#7c3aed;padding:1px 5px;border-radius:4px">STRAP</span>' : '') + '</span>' +
        '<div class="rk-acc-bar">' +
          '<div class="rk-acc-fill" style="width:' + barW + '%;background:' + color + '"></div>' +
          '<div class="rk-acc-target" style="left:90%"></div>' +
        '</div>' +
        '<span class="rk-acc-val" style="color:' + (s.rel === 0 ? 'var(--era-muted)' : color) + '">' + (s.rel === 0 ? '—' : s.pct + '%') + '</span>' +
        '<button class="rk-acc-drill" onclick="event.stopPropagation();rkDrillDown(\'' + s.key + '\')" title="Detail toko" aria-label="Detail ' + rakEsc(s.name) + '"><i data-lucide="chevron-right" style="width:14px;height:14px"></i></button>' +
      '</div>';
    }).join('');

    var toggleHtml = '';
    var hiddenCnt  = filtered.filter(function(s) { return s.pct >= 90 && s.rel > 0; }).length;
    if (hiddenCnt > 0 && !q) {
      if (!showAll) {
        toggleHtml = '<button class="rk-cat-toggle" onclick="rkToggleCatAll(\'' + cat.id + '\')">' +
          'Tampilkan ' + hiddenCnt + ' item sudah memenuhi target ▸</button>';
      } else {
        toggleHtml = '<button class="rk-cat-toggle" onclick="rkToggleCatAll(\'' + cat.id + '\')">' +
          'Sembunyikan item di atas target ▾</button>';
      }
    }

    return '<div class="rk-cat' + (isOpen ? ' open' : '') + '" id="rk-cat-' + cat.id + '">' +
      '<button class="rk-cat-btn" onclick="rkToggleCat(\'' + cat.id + '\')" aria-expanded="' + isOpen + '">' +
        '<span class="rk-cat-icon">' + cat.icon + '</span>' +
        '<span class="rk-cat-title">' + rakEsc(cat.label) + '</span>' +
        '<span class="rk-cat-meta">' +
          '<span>' + filtered.length + ' item</span>' +
          (catBelowCnt > 0
            ? '<span class="rk-cat-below has-gap">' + catBelowCnt + ' di bawah target</span>'
            : '<span class="rk-cat-below ok">Semua memenuhi target ✓</span>') +
        '</span>' +
        '<i data-lucide="chevron-down" style="width:16px;height:16px;color:var(--era-muted);flex-shrink:0;transition:transform .2s"></i>' +
      '</button>' +
      '<div class="rk-cat-body">' +
        (rowsHtml || '<div style="color:var(--era-muted);font-size:13px;padding:8px 10px">Semua item memenuhi target ✓</div>') +
        toggleHtml +
      '</div>' +
    '</div>';
  }).join('');
  lucide.createIcons();
}

function rkToggleCat(catId) {
  var el = document.getElementById('rk-cat-' + catId);
  if (!el) return;
  el.classList.toggle('open');
  var btn = el.querySelector('.rk-cat-btn');
  if (btn) btn.setAttribute('aria-expanded', el.classList.contains('open'));
  lucide.createIcons();
}

function rkToggleCatAll(catId) {
  _rkCatOpenAll[catId] = !_rkCatOpenAll[catId];
  var subs = _rk.stores.filter(function(d) { return d.sub; });
  rkRenderCategories(subs);
}

function rkFilterAcc() {
  var subs = _rk.stores.filter(function(d) { return d.sub; });
  rkRenderCategories(subs);
}

// ── Drill-down ───────────────────────────────────────────────────────
function rkDrillDown(itemKey) {
  var stat = _rk.accStats.filter(function(s) { return s.key === itemKey; })[0];
  if (!stat) return;

  var title = stat.name;
  var sub   = stat.rel + ' toko submit · target ' + stat.target + ' model per toko';

  var storesBelowFirst = stat.gapStores.slice().sort(function(a, b) { return a.qty - b.qty; });
  var bodyHtml;
  if (storesBelowFirst.length === 0) {
    bodyHtml = '<div style="text-align:center;padding:24px;color:var(--era-success);font-size:13px">' +
      '<i data-lucide="check-circle" style="width:32px;height:32px;margin-bottom:8px;display:block;margin-left:auto;margin-right:auto"></i>' +
      'Semua ' + stat.rel + ' toko sudah memenuhi target ' + stat.target + ' model ✓</div>';
  } else {
    var headerHtml = '<div style="display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px;padding:0 0 10px;border-bottom:1px solid var(--era-border);margin-bottom:12px">' +
      '<span style="font-size:12px;color:var(--era-muted)">' + storesBelowFirst.length + ' toko belum memenuhi target</span>' +
      '<span class="era-badge danger">' + (stat.actual < stat.totalTarget ? (stat.totalTarget - stat.actual) + ' slot kurang' : 'oke') + '</span></div>';
    bodyHtml = headerHtml + storesBelowFirst.map(function(g) {
      var pct = rakPct(g.qty, g.target);
      var color = rkThresholdColor(pct);
      return '<div class="rk-drill-item">' +
        '<div class="rk-drill-info">' +
          '<div class="rk-drill-name">' + rakEsc(g.name) + '</div>' +
          '<div class="rk-drill-meta"><code>' + rakEsc(g.code) + '</code> · ' + rakEsc(g.area) + '</div>' +
        '</div>' +
        '<span class="rk-drill-qty" style="color:' + color + '">' + g.qty + '/' + g.target + '</span>' +
      '</div>';
    }).join('');
  }

  if (window.innerWidth < 768) {
    document.getElementById('rk-sheet-title').textContent = title;
    document.getElementById('rk-sheet-sub').textContent   = sub;
    document.getElementById('rk-sheet-body').innerHTML    = bodyHtml;
    document.getElementById('rk-sheet').classList.add('open');
    document.body.style.overflow = 'hidden';
  } else {
    document.getElementById('rk-modal-title').textContent = title;
    document.getElementById('rk-modal-body').innerHTML =
      '<div style="font-size:12px;color:var(--era-muted);margin-bottom:16px">' + sub + '</div>' + bodyHtml;
    document.getElementById('rk-modal').classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  lucide.createIcons();
}

function rkModalClose(e) {
  if (e && e.target !== document.getElementById('rk-modal') && e.target !== document.getElementById('rk-modal-close') && !document.getElementById('rk-modal-close').contains(e.target)) return;
  document.getElementById('rk-modal').classList.remove('open');
  document.body.style.overflow = '';
}

function rkSheetClose() {
  document.getElementById('rk-sheet').classList.remove('open');
  document.body.style.overflow = '';
}

// ── Donut ────────────────────────────────────────────────────────────
function rkRenderDonut(nSub, nPend, tot, subPct) {
  var C = 2 * Math.PI * 56;
  var dash = tot ? C * nSub / tot : 0;
  document.getElementById('rk-donut').innerHTML =
    '<div style="position:relative;width:140px;height:140px">' +
      '<svg width="140" height="140" viewBox="0 0 140 140">' +
        '<circle cx="70" cy="70" r="56" fill="none" stroke="var(--era-danger)" stroke-width="16"/>' +
        '<circle cx="70" cy="70" r="56" fill="none" stroke="var(--era-blue)" stroke-width="16"' +
          ' stroke-dasharray="' + dash.toFixed(2) + ' ' + C.toFixed(2) + '" transform="rotate(-90 70 70)"/>' +
      '</svg>' +
      '<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);text-align:center">' +
        '<div style="font-size:24px;font-weight:700;color:var(--era-navy);font-variant-numeric:tabular-nums">' + tot + '</div>' +
        '<div style="font-size:11px;color:var(--era-muted)">Toko</div>' +
      '</div>' +
    '</div>' +
    '<div class="rk-donut-legend">' +
      '<div class="rk-donut-legend-item"><span class="rk-donut-dot" style="background:var(--era-blue)"></span>Sudah Submit (' + nSub + ')<b style="margin-left:auto;color:var(--era-blue)">' + subPct + '%</b></div>' +
      '<div class="rk-donut-legend-item"><span class="rk-donut-dot" style="background:var(--era-danger)"></span>Belum Submit (' + nPend + ')<b style="margin-left:auto;color:var(--era-danger)">' + (100 - subPct) + '%</b></div>' +
    '</div>';
}

// ── Belum submit list ────────────────────────────────────────────────
function rkRenderBelum(S) {
  var belum = S.filter(function(d) { return !d.sub; });
  document.getElementById('rk-belum-count').textContent = belum.length;
  document.getElementById('rk-belum-section').style.display = belum.length > 0 ? 'block' : 'none';

  document.getElementById('rk-belum-list').innerHTML = belum.map(function(d) {
    return '<div class="rk-belum-item">' +
      '<div class="rk-belum-item-info">' +
        '<div class="rk-belum-item-name">' + rakEsc(d.name) + '</div>' +
        '<div class="rk-belum-item-meta"><code>' + rakEsc(d.code) + '</code> · ' + rakEsc(d.area) + (d.last ? ' · Last: ' + rakFmtDate(d.last) : '') + '</div>' +
      '</div>' +
      '<a href="rak-detail.html?code=' + encodeURIComponent(d.code) + '&month=' + encodeURIComponent(_rk.month) + '" class="era-btn era-btn-ghost" style="font-size:12px;padding:4px 10px">Detail</a>' +
    '</div>';
  }).join('');
  lucide.createIcons();
}

// ── Filters ──────────────────────────────────────────────────────────
function rkPopulateFilters(S) {
  var areas = [], sel = document.getElementById('rk-f-area'), cur = sel.value;
  S.forEach(function(d) { if (areas.indexOf(d.area) === -1) areas.push(d.area); });
  areas.sort();
  sel.innerHTML = '<option value="">Semua Area</option>' +
    areas.map(function(a) { return '<option' + (a === cur ? ' selected' : '') + '>' + rakEsc(a) + '</option>'; }).join('');
}

function rkSetQf(el, val) {
  _rk.qf = val;
  _rk.page = 1;
  document.querySelectorAll('.era-segments-btn').forEach(function(b) {
    b.classList.toggle('active', b.dataset.qf === val);
  });
  rkApplyFilters();
}

function rkSetAreaFilter(area) {
  _rk.activeArea = _rk.activeArea === area ? '' : area;
  _rk.page = 1;
  document.getElementById('rk-f-area').value = _rk.activeArea;
  document.getElementById('rk-area-filter-active').style.display = _rk.activeArea ? 'inline-flex' : 'none';
  rkRenderAreas(_rk.stores);
  rkApplyFilters();
}

function rkClearAreaFilter() { rkSetAreaFilter(''); }

function rkApplyFilters() {
  var q      = (document.getElementById('rk-q').value || '').toLowerCase().trim();
  var area   = document.getElementById('rk-f-area').value;
  var status = document.getElementById('rk-f-status').value;

  _rk.filtered = _rk.stores.filter(function(d) {
    if (_rk.qf === 'sub'  && !d.sub) return false;
    if (_rk.qf === 'pend' &&  d.sub) return false;
    if (area && d.area !== area)  return false;
    if (q && d.name.toLowerCase().indexOf(q) === -1 && d.code.toLowerCase().indexOf(q) === -1) return false;
    if (status === 'sub'  && !d.sub)  return false;
    if (status === 'pend' &&  d.sub)  return false;
    if (status === 'full' && !(d.sub && d.gaps === 0)) return false;
    if (status === 'gap'  && !(d.sub && d.gaps > 0))   return false;
    return true;
  });

  _rk.page = 1;
  document.getElementById('rk-fc').textContent = _rk.filtered.length + ' toko';
  rkRenderTable();
  rkRenderCards();
  rkRenderPagination();
}

// ── Table ────────────────────────────────────────────────────────────
function rkRenderTable() {
  var D    = _rk.filtered;
  var from = (_rk.page - 1) * _rk.pageSize;
  var page = D.slice(from, from + _rk.pageSize);
  var bulan = rakMonthLabel(_rk.month);

  document.getElementById('rk-tbody').innerHTML = page.length === 0
    ? '<tr><td colspan="8" class="era-state-cell"><i data-lucide="inbox"></i> Tidak ada data sesuai filter</td></tr>'
    : page.map(function(d) {
        var statusHtml = d.sub
          ? '<span class="era-badge success">Submit ' + bulan + '</span>'
          : (d.last ? '<span class="era-badge warning">Belum ' + bulan + '</span>'
                    : '<span class="era-badge danger">Belum Submit</span>');
        var qtyHtml = d.sub
          ? '<div style="display:flex;align-items:center;gap:8px">' +
              '<div style="flex:1;height:6px;border-radius:3px;background:var(--era-ice)">' +
                '<div style="width:' + Math.min(100, d.pct) + '%;height:100%;border-radius:3px;background:' + rkThresholdColor(d.pct) + '"></div>' +
              '</div>' +
              '<b style="color:' + rkThresholdColor(d.pct) + ';font-size:12px;white-space:nowrap">' + d.actual + '/' + d.target + '</b>' +
            '</div>'
          : '<span style="color:var(--era-muted)">—</span>';
        var gapHtml = !d.sub ? '<span style="color:var(--era-muted)">—</span>'
          : d.gaps === 0 ? '<span class="era-badge success">Lengkap</span>'
          : '<span class="era-badge ' + (d.gaps > 3 ? 'danger' : 'warning') + '">' + d.gaps + ' item</span>';
        var fotoHtml = d.sub
          ? '<span style="font-size:12px;color:var(--era-secondary)">' + d.foto + '/' + d.frames + '</span>'
          : '<span style="color:var(--era-muted)">—</span>';
        return '<tr class="' + (d.sub ? '' : 'row-pending') + '">' +
          '<td style="font-family:monospace;font-size:12px;font-weight:600">' + rakEsc(d.code) + '</td>' +
          '<td><div style="font-weight:600;color:var(--era-navy)">' + rakEsc(d.name) +
            (d.alloc ? ' <span style="font-size:10px;background:#ede9fe;color:#7c3aed;padding:1px 5px;border-radius:4px">STRAP</span>' : '') +
            '</div><div style="font-size:11px;color:var(--era-muted)"><i data-lucide="map-pin" style="width:10px;height:10px"></i> ' + rakEsc(d.area) + '</div></td>' +
          '<td>' + statusHtml + '</td>' +
          '<td>' + qtyHtml + '</td>' +
          '<td style="text-align:center">' + gapHtml + '</td>' +
          '<td style="text-align:center">' + fotoHtml + '</td>' +
          '<td style="color:var(--era-muted);font-size:12px">' + (d.last ? rakFmtDate(d.last) : '—') + '</td>' +
          '<td><a class="era-btn era-btn-ghost" style="font-size:12px;padding:5px 10px" href="rak-detail.html?code=' + encodeURIComponent(d.code) + '&month=' + encodeURIComponent(_rk.month) + '">Detail</a></td></tr>';
      }).join('');
  lucide.createIcons();
}

// ── Mobile cards ─────────────────────────────────────────────────────
function rkRenderCards() {
  var D    = _rk.filtered;
  var from = (_rk.page - 1) * _rk.pageSize;
  var page = D.slice(from, from + _rk.pageSize);
  var bulan = rakMonthLabel(_rk.month);

  document.getElementById('rk-card-list').innerHTML = page.length === 0
    ? '<div style="padding:40px 16px;text-align:center;color:var(--era-muted)"><i data-lucide="inbox"></i><br>Tidak ada data</div>'
    : page.map(function(d) {
        var color   = d.sub ? rkThresholdColor(d.pct) : 'var(--era-muted)';
        var pctText = d.sub ? d.pct + '%' : '—';
        var statusBadge = d.sub
          ? '<span class="era-badge success" style="font-size:11px">Submit ' + bulan + '</span>'
          : '<span class="era-badge ' + (d.last ? 'warning' : 'danger') + '" style="font-size:11px">Belum Submit</span>';
        return '<div class="rk-store-card" id="rkcard-' + d.code + '">' +
          '<div class="rk-store-card-head" onclick="rkToggleCard(\'' + d.code + '\')" role="button">' +
            '<div class="rk-store-card-info">' +
              '<div class="rk-store-card-name">' + rakEsc(d.name) + '</div>' +
              '<div class="rk-store-card-meta"><code>' + rakEsc(d.code) + '</code> · ' + rakEsc(d.area) + '</div>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">' +
              statusBadge +
              '<span class="rk-store-card-pct" style="color:' + color + '">' + pctText + '</span>' +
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
                  'Item kurang: ' + (d.gaps === 0 ? '<span style="color:var(--era-success)">Lengkap ✓</span>' : '<b style="color:var(--era-warning)">' + d.gaps + ' item</b>') +
                  ' · Foto: ' + d.foto + '/' + d.frames +
                '</div>'
              : '') +
            (d.last ? '<div style="font-size:11px;color:var(--era-muted);margin-bottom:8px">Last submit: ' + rakFmtDate(d.last) + '</div>' : '') +
            '<a href="rak-detail.html?code=' + encodeURIComponent(d.code) + '&month=' + encodeURIComponent(_rk.month) + '" class="era-btn era-btn-ghost" style="font-size:12px;width:100%;justify-content:center">Lihat Detail</a>' +
          '</div>' +
        '</div>';
      }).join('');
  lucide.createIcons();
}

function rkToggleCard(code) {
  var card = document.getElementById('rkcard-' + code);
  if (!card) return;
  card.classList.toggle('expanded');
  lucide.createIcons();
}

// ── Pagination ───────────────────────────────────────────────────────
function rkRenderPagination() {
  var total = _rk.filtered.length;
  var pages = Math.ceil(total / _rk.pageSize);
  if (pages <= 1) {
    document.getElementById('rk-pagination').innerHTML = '';
    document.getElementById('rk-pagination-mobile').innerHTML = '';
    return;
  }
  var html = '';
  var cur  = _rk.page;
  for (var i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || (i >= cur - 1 && i <= cur + 1)) {
      html += '<button class="rk-page-btn' + (i === cur ? ' active' : '') + '" onclick="rkGoPage(' + i + ')">' + i + '</button>';
    } else if (i === cur - 2 || i === cur + 2) {
      html += '<span class="rk-page-btn" style="cursor:default;border:none">…</span>';
    }
  }
  document.getElementById('rk-pagination').innerHTML = html;
  document.getElementById('rk-pagination-mobile').innerHTML = html;
}

function rkGoPage(p) {
  _rk.page = p;
  rkRenderTable(); rkRenderCards(); rkRenderPagination();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Belum toggle ─────────────────────────────────────────────────────
function rkToggleBelum() {
  var body = document.getElementById('rk-belum-body');
  var toggle = document.getElementById('rk-belum-toggle');
  var icon = document.getElementById('rk-belum-icon');
  var open = body.classList.toggle('open');
  toggle.setAttribute('aria-expanded', open);
  icon.setAttribute('data-lucide', open ? 'chevron-up' : 'chevron-down');
  lucide.createIcons();
}

// ── Brand switch ─────────────────────────────────────────────────────
function rkSwitchBrand(brand) {
  if (brand === 'erafone') {
    window.location.href = 'rak-erafone-dashboard.html';
  }
  // samsung: already here
}

// ── Export Excel (preserve existing logic) ───────────────────────────
function rkExportExcel() {
  var D = _rk.filtered;
  if (!D.length) { EraUI && EraUI.toast && EraUI.toast('Tidak ada data untuk diexport.'); return; }
  var bulan = rakMonthLabel(_rk.month);

  var rows = D.map(function(d) {
    var o = {
      'Plant Code': d.code, 'Store Name': d.name, 'Area': d.area,
      'Status': (d.sub ? 'Sudah Submit ' : 'Belum Submit ') + bulan,
      'Last Submit': d.last ? rakFmtDate(d.last) : '',
      'Qty Display (Aktual)': d.sub ? d.actual : '', 'Qty Display (Target)': d.sub ? d.target : '',
      'Pemenuhan (%)': d.sub ? d.pct : '', 'Item Kurang': d.sub ? d.gaps : '', 'Jumlah Foto': d.sub ? d.foto : ''
    };
    RAK.cfg.items.forEach(function(it) {
      if (it.selected && !d.alloc) { o[it.name] = 'N/A'; return; }
      if (!d.sub) { o[it.name] = ''; return; }
      var saved = (d.row.items || []).filter(function(x) { return x.key === it.key; })[0];
      o[it.name] = (saved ? Number(saved.qty) || 0 : 0) + '/' + it.target;
    });
    return o;
  });

  var summary = RAK.cfg.items.map(function(it) {
    var rel = D.filter(function(d) { return d.sub && (!it.selected || d.alloc); });
    var t = rel.length * it.target, a = 0;
    rel.forEach(function(d) { var s = (d.row.items || []).filter(function(x) { return x.key === it.key; })[0]; a += s ? Number(s.qty) || 0 : 0; });
    return { 'Aksesoris': it.name, 'Target per Toko (model)': it.target, 'Toko Submit': rel.length, 'Model Terpajang': a, 'Total Target': t, 'Pemenuhan (%)': t ? rakPct(a, t) : '' };
  });

  if (typeof XLSX === 'undefined') { alert('XLSX library tidak tersedia.'); return; }
  var wb = XLSX.utils.book_new();
  var ws1 = XLSX.utils.json_to_sheet(rows);
  ws1['!cols'] = Object.keys(rows[0]).map(function(k) { return { wch: Math.max(k.length + 2, 12) }; });
  XLSX.utils.book_append_sheet(wb, ws1, 'Rak Aksesoris Samsung');
  var ws2 = XLSX.utils.json_to_sheet(summary);
  ws2['!cols'] = [{ wch: 30 }, { wch: 22 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Summary Aksesoris');

  var label = _rk.qf === 'pend' ? 'BELUM-SUBMIT' : _rk.qf === 'sub' ? 'SUDAH-SUBMIT' : 'SEMUA-TOKO';
  var now = new Date(), ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  XLSX.writeFile(wb, 'ERA-PLANOGRAM-RAK-SAMSUNG-' + label + '-' + bulan.toUpperCase().replace(/\s+/g, '-') + '_' + ymd + '.xlsx');
}
