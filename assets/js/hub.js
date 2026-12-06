// assets/js/hub.js v2 — ERA-PLANOGRAM Hub / Home
// Requires: config.js, era-ui.js

'use strict';

/* ── STATE ── */
var _hubLdu        = null;   // { total, submitted, belumSubmit, totalUnits, activeMonth }
var _hubWallbay    = null;   // { submit, filled, slots, pct }
var _hubRak        = null;   // { submit, actual, target, pct }
var _hubWallBrand  = null;   // { submit, actual, target, pct }
var _hubIssues     = null;   // { total, rusak, tidakDisplay }
var _toastTimer;

/* ── HELPERS ── */
function hubFmt(n)   { return n == null ? '—' : Number(n).toLocaleString('id-ID'); }
function hubPct(a,t) { return t ? Math.round(a / t * 100) : null; }
function hubPctStr(a,t) {
  if (!t) return 'N/A';
  return Math.round(a / t * 100) + '%';
}
function hubSemType(pct) {
  if (pct == null || isNaN(pct)) return 'muted';
  if (pct >= 90) return 'success';
  if (pct >= 50) return 'warning';
  return 'danger';
}
function hubSemLabel(pct) {
  if (pct == null || isNaN(pct)) return 'N/A';
  return pct + '%';
}
function hubMonthLabel(ym) {
  if (!ym) return '';
  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var p = String(ym).split('-');
  if (p.length === 2) return months[parseInt(p[1],10) - 1] + ' ' + p[0];
  return ym;
}
function hubRowIsSubmit(row, activeMonth) {
  var v = row['Submit_Month'];
  if (!v) return false;
  var d = new Date(v);
  var m = isNaN(d.getTime()) ? String(v).trim() : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  return row['Status'] === 'Submitted' && m === activeMonth;
}
function hubToast(msg) {
  var el = document.getElementById('era-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(function() { el.hidden = true; }, 4000);
}

/* ── PROGRESS BAR HTML ── */
function hubProgressBar(pct, type) {
  var clamped = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  var t = type || hubSemType(pct);
  return '<div class="era-progress-wrap">' +
    '<div class="era-progress-bar ' + t + '" style="width:' + clamped + '%" ' +
    'role="progressbar" aria-valuenow="' + clamped + '" aria-valuemin="0" aria-valuemax="100"></div>' +
    '</div>';
}

/* ── BADGE HTML ── */
function hubBadge(pct) {
  var type  = hubSemType(pct);
  var label = pct == null ? 'N/A' : (pct + '%');
  return '<span class="era-badge ' + type + '"><span class="era-badge-dot"></span>' + label + '</span>';
}

/* ── MODULE CARD HTML ── */
function hubModuleCard(opts) {
  /*
    opts: {
      href, iconName, iconBg, iconColor, eyebrow, eyebrowColor,
      title, sub,
      primaryVal, primaryUnit, pct,
      metric1Val, metric1Label, metric2Val, metric2Label
    }
  */
  var pct  = opts.pct;
  var type = hubSemType(pct);
  return '<a href="' + opts.href + '" class="hub-card" aria-label="Buka ' + opts.title + '">' +
    '<div class="hub-card-top">' +
      '<div class="hub-card-icon" style="background:' + opts.iconBg + ';color:' + opts.iconColor + '">' +
        '<i data-lucide="' + opts.iconName + '"></i>' +
      '</div>' +
      hubBadge(pct) +
    '</div>' +
    '<div>' +
      '<div class="hub-card-eyebrow" style="color:' + opts.eyebrowColor + '">' + opts.eyebrow + '</div>' +
      '<div class="hub-card-title">' + opts.title + '</div>' +
    '</div>' +
    '<p class="hub-card-sub">' + opts.sub + '</p>' +
    '<div class="hub-card-metric">' +
      '<span class="hub-card-metric-val ' +
        (type === 'success' ? 'era-text-success' : type === 'warning' ? 'era-text-warning' : type === 'danger' ? 'era-text-danger' : '') +
      '">' + opts.primaryVal + '</span>' +
      (opts.primaryUnit ? '<span class="hub-card-metric-unit">' + opts.primaryUnit + '</span>' : '') +
    '</div>' +
    '<div>' +
      '<div class="hub-card-progress-label">' +
        '<span>Pemenuhan bulan ini</span>' +
        '<strong class="' +
          (type === 'success' ? 'era-text-success' : type === 'warning' ? 'era-text-warning' : type === 'danger' ? 'era-text-danger' : 'era-text-muted') +
        '">' + (pct != null ? pct + '%' : 'N/A') + '</strong>' +
      '</div>' +
      hubProgressBar(pct, type) +
    '</div>' +
    '<div class="hub-card-metrics">' +
      '<div class="hub-metric-item">' +
        '<div class="hub-metric-val">' + opts.metric1Val + '</div>' +
        '<div class="hub-metric-label">' + opts.metric1Label + '</div>' +
      '</div>' +
      '<div class="hub-metric-item">' +
        '<div class="hub-metric-val">' + opts.metric2Val + '</div>' +
        '<div class="hub-metric-label">' + opts.metric2Label + '</div>' +
      '</div>' +
    '</div>' +
  '</a>';
}

/* ── RENDER REGION SUMMARY ── */
function renderSummary() {
  var el = document.getElementById('hub-summary');
  if (!el) return;

  var totalToko    = _hubLdu ? _hubLdu.total : null;
  var belum        = _hubLdu ? _hubLdu.belumSubmit : null;
  var issueCount   = _hubIssues ? _hubIssues.total : null;

  el.innerHTML =
    '<div class="hub-summary-card">' +
      '<div class="hub-summary-icon" style="background:var(--era-ice);color:var(--era-blue)">' +
        '<i data-lucide="store"></i>' +
      '</div>' +
      '<div>' +
        '<div class="hub-summary-val">' + (totalToko != null ? hubFmt(totalToko) : '—') + '</div>' +
        '<div class="hub-summary-label">Total toko aktif</div>' +
      '</div>' +
    '</div>' +

    '<div class="hub-summary-card">' +
      '<div class="hub-summary-icon" style="background:var(--era-warning-bg);color:var(--era-warning)">' +
        '<i data-lucide="clock"></i>' +
      '</div>' +
      '<div>' +
        '<div class="hub-summary-val" style="color:' + (belum > 0 ? 'var(--era-warning)' : 'var(--era-navy)') + '">' +
          (belum != null ? hubFmt(belum) : '—') +
        '</div>' +
        '<div class="hub-summary-label">Belum submit LDU</div>' +
      '</div>' +
    '</div>' +

    '<div class="hub-summary-card">' +
      '<div class="hub-summary-icon" style="background:var(--era-danger-bg);color:var(--era-danger)">' +
        '<i data-lucide="triangle-alert"></i>' +
      '</div>' +
      '<div>' +
        '<div class="hub-summary-val" style="color:' + (issueCount > 0 ? 'var(--era-danger)' : 'var(--era-navy)') + '">' +
          (issueCount != null ? hubFmt(issueCount) : '—') +
        '</div>' +
        '<div class="hub-summary-label">Device issues</div>' +
      '</div>' +
    '</div>';

  if (window.lucide) window.lucide.createIcons();
}

/* ── RENDER MODULE GRID ── */
function renderGrid() {
  var el = document.getElementById('hub-grid');
  if (!el) return;

  /* LDU */
  var lduSubmit = _hubLdu ? _hubLdu.submitted : null;
  var lduTotal  = _hubLdu ? _hubLdu.total : null;
  var lduPct    = hubPct(lduSubmit, lduTotal);
  var lduUnits  = _hubLdu ? _hubLdu.totalUnits : null;

  /* Wallbay */
  var wbFilled = _hubWallbay ? _hubWallbay.filled : null;
  var wbSlots  = _hubWallbay ? _hubWallbay.slots  : null;
  var wbPct    = _hubWallbay ? _hubWallbay.pct    : null;
  var wbSubmit = _hubWallbay ? _hubWallbay.submit  : null;

  /* Rak */
  var rakActual = _hubRak ? _hubRak.actual  : null;
  var rakTarget = _hubRak ? _hubRak.target  : null;
  var rakPct    = _hubRak ? _hubRak.pct     : null;
  var rakSubmit = _hubRak ? _hubRak.submit  : null;

  /* Wall Branding */
  var wbdActual = _hubWallBrand ? _hubWallBrand.actual  : null;
  var wbdTarget = _hubWallBrand ? _hubWallBrand.target  : null;
  var wbdPct    = _hubWallBrand ? _hubWallBrand.pct     : null;
  var wbdSubmit = _hubWallBrand ? _hubWallBrand.submit  : null;

  el.innerHTML =

    /* 1. LDU */
    hubModuleCard({
      href: 'ldu-dashboard.html',
      iconName: 'smartphone', iconBg: '#EAF7FF', iconColor: '#0068BC',
      eyebrow: 'MODUL VMD', eyebrowColor: '#0068BC',
      title: 'LDU',
      sub: 'Checklist unit Live Demo per brand di tiap toko.',
      primaryVal: lduSubmit != null ? hubFmt(lduSubmit) : '—',
      primaryUnit: lduTotal != null ? '/ ' + hubFmt(lduTotal) + ' toko' : 'toko',
      pct: lduPct,
      metric1Val: lduUnits != null ? hubFmt(lduUnits) : '—',
      metric1Label: 'Unit LDU',
      metric2Val: lduTotal != null && lduSubmit != null ? hubFmt(lduTotal - lduSubmit) : '—',
      metric2Label: 'Belum Submit'
    }) +

    /* 2. Wallbay */
    hubModuleCard({
      href: 'wallbay-dashboard.html',
      iconName: 'image', iconBg: '#f0fdfa', iconColor: '#0d9488',
      eyebrow: 'MODUL VMD', eyebrowColor: '#0d9488',
      title: 'Wallbay',
      sub: 'Compliance foto Wallbay per brand — 2 foto wajib per brand.',
      primaryVal: wbFilled != null ? hubFmt(wbFilled) : '—',
      primaryUnit: wbSlots != null ? '/ ' + hubFmt(wbSlots) + ' slot' : 'slot',
      pct: wbPct,
      metric1Val: wbSubmit != null ? hubFmt(wbSubmit) : '—',
      metric1Label: 'Toko Submit',
      metric2Val: wbSlots != null && wbFilled != null ? hubFmt(wbSlots - wbFilled) : '—',
      metric2Label: 'Slot Kosong'
    }) +

    /* 3. Rak Aksesoris */
    hubModuleCard({
      href: 'rak-dashboard.html',
      iconName: 'box', iconBg: '#f5f3ff', iconColor: '#7c3aed',
      eyebrow: 'MODUL VMD', eyebrowColor: '#7c3aed',
      title: 'Rak Aksesoris',
      sub: 'Qty display aksesoris Samsung per toko + foto bukti pemasangan.',
      primaryVal: rakActual != null ? hubFmt(rakActual) : '—',
      primaryUnit: rakTarget != null ? '/ ' + hubFmt(rakTarget) + ' target' : 'unit',
      pct: rakPct,
      metric1Val: rakSubmit != null ? hubFmt(rakSubmit) : '—',
      metric1Label: 'Toko Submit',
      metric2Val: rakTarget != null && rakActual != null ? hubFmt(rakTarget - rakActual) : '—',
      metric2Label: 'Gap ke Target'
    }) +

    /* 4. Wall Branding */
    hubModuleCard({
      href: 'wall-branding-dashboard.html',
      iconName: 'layout', iconBg: '#fffbeb', iconColor: '#d97706',
      eyebrow: 'MODUL VMD', eyebrowColor: '#d97706',
      title: 'Wall Branding',
      sub: 'Lebar/Tinggi dan foto titik Wall Branding toko Erafone.',
      primaryVal: wbdActual != null ? hubFmt(wbdActual) : '—',
      primaryUnit: wbdTarget != null ? '/ ' + hubFmt(wbdTarget) + ' target' : 'titik',
      pct: wbdPct,
      metric1Val: wbdSubmit != null ? hubFmt(wbdSubmit) : '—',
      metric1Label: 'Toko Submit',
      metric2Val: wbdTarget != null && wbdActual != null ? hubFmt(wbdTarget - wbdActual) : '—',
      metric2Label: 'Gap ke Target'
    });

  if (window.lucide) window.lucide.createIcons();
}

/* ── RENDER HEADER PERIOD ── */
function renderPeriod(activeMonth) {
  var el = document.getElementById('hub-period');
  if (el && activeMonth) el.textContent = hubMonthLabel(activeMonth);
  var upd = document.getElementById('hub-updated');
  if (upd) {
    var now = new Date();
    upd.textContent = 'Diperbarui ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) +
      (activeMonth ? ' · Periode ' + hubMonthLabel(activeMonth) : '');
  }
}

/* ── API CALLS ── */
function loadLduWallbay() {
  return fetch(CONFIG.API_URL)
    .then(function(r) { return r.json(); })
    .then(function(j) {
      if (j.status !== 'success' || !Array.isArray(j.data)) throw new Error(j.message || 'API error');
      var rows = j.data;
      var activeMonth = j.activeMonth || '';

      /* LDU */
      var total     = rows.length;
      var submitted = rows.filter(function(r) { return hubRowIsSubmit(r, activeMonth); }).length;
      var totalLdu  = rows.reduce(function(s, r) { return s + CONFIG.calcTotalLDU(r); }, 0);
      _hubLdu = {
        total: total,
        submitted: submitted,
        belumSubmit: total - submitted,
        totalUnits: totalLdu,
        activeMonth: activeMonth
      };

      /* Wallbay */
      var subs   = rows.filter(function(r) { return hubRowIsSubmit(r, activeMonth); });
      var slots  = subs.length * CONFIG.BRAND_WALLBAY_COLUMNS.length * 2;
      var filled = 0;
      subs.forEach(function(r) {
        CONFIG.BRAND_WALLBAY_COLUMNS.forEach(function(b) {
          if (r[b + '_Wallbay_Foto'])  filled++;
          if (r[b + '_Wallbay2_Foto']) filled++;
        });
      });
      _hubWallbay = {
        submit: subs.length,
        filled: filled,
        slots: slots,
        pct: slots ? Math.round(filled / slots * 100) : null
      };

      renderPeriod(activeMonth);
      renderSummary();
      renderGrid();
    });
}

function loadRak() {
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getRakSamsung');
  return fetch(u.toString())
    .then(function(r) { return r.json(); })
    .then(function(j) {
      if (j.status !== 'success' || typeof j.month !== 'string') throw new Error(j.message || 'API lama');
      var rows   = j.data || [];
      var actual = rows.reduce(function(s, r) { return s + (Number(r.qtyActual) || 0); }, 0);
      var target = rows.reduce(function(s, r) { return s + (Number(r.qtyTarget) || 0); }, 0);
      _hubRak = {
        submit: rows.length,
        actual: actual,
        target: target,
        pct: target ? Math.round(actual / target * 100) : null
      };
      renderGrid();
    });
}

function loadWallBranding() {
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getWallBranding');
  return fetch(u.toString())
    .then(function(r) { return r.json(); })
    .then(function(j) {
      if (j.status !== 'success' || typeof j.month !== 'string') throw new Error(j.message || 'API lama');
      var rows   = j.data || [];
      var actual = rows.reduce(function(s, r) { return s + (Number(r.qtyActual) || 0); }, 0);
      var target = rows.reduce(function(s, r) { return s + (Number(r.qtyTarget) || 0); }, 0);
      _hubWallBrand = {
        submit: rows.length,
        actual: actual,
        target: target,
        pct: target ? Math.round(actual / target * 100) : null
      };
      renderGrid();
    });
}

function loadIssues() {
  /* Issues belum ada endpoint terpisah di Apps Script lama — coba action getDeviceIssues,
     fallback ke 0 tanpa error jika tidak tersedia. */
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getDeviceIssues');
  return fetch(u.toString())
    .then(function(r) { return r.json(); })
    .then(function(j) {
      if (j.status !== 'success') return;
      var rows = Array.isArray(j.data) ? j.data : [];
      _hubIssues = {
        total: rows.length,
        rusak: rows.filter(function(x) { return x.status === 'Rusak' || x.Status === 'Rusak'; }).length,
        tidakDisplay: rows.filter(function(x) { return x.status === 'Tidak Display' || x.Status === 'Tidak Display'; }).length
      };
      renderSummary();
    })
    .catch(function() {
      /* Endpoint belum ada — abaikan, ringkasan region tetap tampil tanpa angka issues */
    });
}

/* ── LOAD ALL ── */
function hubLoad() {
  loadLduWallbay().catch(function(err) {
    console.error('hub ldu/wallbay error:', err);
    var upd = document.getElementById('hub-updated');
    if (upd) upd.textContent = 'Gagal memuat data LDU. Periksa koneksi.';
  });
  loadRak().catch(function(err) {
    console.error('hub rak error:', err);
  });
  loadWallBranding().catch(function(err) {
    console.error('hub wall branding error:', err);
  });
  loadIssues();
}

/* ── REFRESH ── */
document.addEventListener('DOMContentLoaded', function() {
  hubLoad();

  var refreshBtn = document.getElementById('hub-refresh');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', function() {
      hubToast('Memperbarui data…');
      hubLoad();
    });
  }

  if (window.lucide) window.lucide.createIcons();
});

/* ── BACKWARD COMPAT: expose renderHub for any other page that might call it ── */
function renderHub(stats) {
  /* no-op — legacy callers won't break */
}
