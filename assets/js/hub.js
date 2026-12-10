// assets/js/hub.js v3 — ERA-PLANOGRAM Hub / Home
// Requires: config.js, era-ui.js

'use strict';

/* ── STATE ── */
var _hubLdu        = null;   // { total, submitted, belumSubmit, totalUnits, activeMonth }
var _hubWallbay    = null;   // { submit, filled, slots, pct, total }
var _hubRak        = null;   // { submit, actual, target, pct }
var _hubWallBrand  = null;   // { submit, actual, target, pct }
var _hubIssues     = null;   // { total, rusak, tidakDisplay, stores, activeMonth }
var _toastTimer;

/* ── HELPERS ── */
function hubFmt(n)   { return n == null ? '—' : Number(n).toLocaleString('id-ID'); }
function hubFmtPct(pct) {
  if (pct == null || isNaN(pct)) return 'N/A';
  return pct.toFixed(1) + '%';
}
function hubPct(a, t) { return t ? Math.round(a / t * 100) : null; }
function hubSemType(pct) {
  if (pct == null || isNaN(pct)) return 'muted';
  if (pct >= 90) return 'success';
  if (pct >= 50) return 'warning';
  return 'danger';
}
function hubStatusLabel(pct) {
  if (pct == null || isNaN(pct)) return ['muted', 'Tidak berlaku', 'circle-minus'];
  if (pct >= 90) return ['success', 'Memenuhi target', 'circle-check'];
  if (pct >= 50) return ['warning', 'Perlu perhatian', 'triangle-alert'];
  return ['danger', 'Kritis', 'circle-alert'];
}
function hubMonthLabel(ym) {
  if (!ym) return '';
  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var p = String(ym).split('-');
  if (p.length === 2) return months[parseInt(p[1], 10) - 1] + ' ' + p[0];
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

/* ── MODULE CARD HTML ── */
function hubModuleCard(opts) {
  /*
    opts: {
      href, iconName,
      title,
      pct,                          // null = N/A
      metric1Val, metric1Label,
      metric2Val, metric2Label,
      scopeText
    }
  */
  var pct  = opts.pct;
  var type = hubSemType(pct);
  var statusArr = hubStatusLabel(pct);
  var statusType  = statusArr[0];
  var statusText  = statusArr[1];
  var statusIcon  = statusArr[2];
  var clamped = pct == null ? 0 : Math.max(0, Math.min(100, pct));

  return '<a href="' + opts.href + '" class="hub-module' + (opts.theme ? ' hub-module--' + opts.theme : '') + '" aria-label="Buka ' + opts.title + '">' +
    '<div class="hub-module-head">' +
      '<div class="hub-module-icon"><i data-lucide="' + opts.iconName + '"></i></div>' +
      '<div class="hub-module-title">' + opts.title + '</div>' +
      '<i class="hub-module-arrow" data-lucide="arrow-up-right"></i>' +
    '</div>' +

    '<div class="hub-metric">' +
      '<div class="hub-metric-num ' + type + '">' + hubFmtPct(pct) + '</div>' +
      '<span class="hub-metric-label">pemenuhan bulan ini</span>' +
    '</div>' +

    '<div class="hub-track" role="progressbar" aria-valuenow="' + clamped + '" aria-valuemin="0" aria-valuemax="100">' +
      '<div class="hub-fill ' + type + '" style="width:' + clamped + '%"></div>' +
    '</div>' +

    '<div class="hub-status ' + statusType + '">' +
      '<i data-lucide="' + statusIcon + '"></i>' + statusText +
    '</div>' +

    '<div class="hub-support">' +
      '<div><strong>' + opts.metric1Val + '</strong><small>' + opts.metric1Label + '</small></div>' +
      '<div><strong>' + opts.metric2Val + '</strong><small>' + opts.metric2Label + '</small></div>' +
    '</div>' +

    (opts.scopeText ? '<p class="hub-scope">' + opts.scopeText + '</p>' : '') +
  '</a>';
}

/* ── RENDER REGION SUMMARY ── */
function renderSummary() {
  var el = document.getElementById('hub-summary');
  if (!el) return;

  var totalToko  = _hubLdu    ? _hubLdu.total      : null;
  var belum      = _hubLdu    ? _hubLdu.belumSubmit : null;
  var issueCount = _hubIssues ? _hubIssues.total    : null;
  var issueScopeTxt = _hubIssues
    ? ((_hubIssues.activeMonth ? hubMonthLabel(_hubIssues.activeMonth) + ' · ' : '') +
       'dari ' + hubFmt(_hubIssues.stores) + ' toko yang sudah submit')
    : '';

  el.innerHTML =
    '<div class="hub-summary-card">' +
      '<div class="hub-summary-label"><i data-lucide="chart-no-axes-combined"></i>Toko aktif</div>' +
      '<div class="hub-summary-num">' + (totalToko != null ? hubFmt(totalToko) : '—') + '</div>' +
      '<div class="era-caption" style="color:var(--era-muted)">Periode bulan ini</div>' +
    '</div>' +

    '<div class="hub-summary-card">' +
      '<div class="hub-summary-label"><i data-lucide="clipboard-list"></i>Belum submit LDU</div>' +
      '<div class="hub-summary-num' + (belum > 0 ? ' warning' : '') + '">' +
        (belum != null ? hubFmt(belum) : '—') +
      '</div>' +
      '<div class="era-caption" style="color:var(--era-muted)">' +
        (totalToko && belum != null ? hubFmt(totalToko - belum) + ' sudah submit' : 'Dari total toko') +
      '</div>' +
    '</div>' +

    '<a href="issues.html" class="hub-summary-card" aria-label="Lihat detail device issues">' +
      '<div class="hub-summary-label"><i data-lucide="wrench"></i>Device issues</div>' +
      '<div class="hub-summary-num' + (issueCount > 0 ? ' danger' : '') + '">' +
        (issueCount != null ? hubFmt(issueCount) : '—') +
      '</div>' +
      '<div class="era-caption" style="color:var(--era-muted)">' +
        (_hubIssues ? (_hubIssues.rusak + ' rusak · ' + _hubIssues.tidakDisplay + ' tidak display') : 'Perangkat bermasalah') +
      '</div>' +
      (_hubIssues ? '<div class="era-caption" style="color:var(--era-muted);margin-top:2px">' + issueScopeTxt + '</div>' : '') +
      '<i class="hub-summary-card-arrow" data-lucide="arrow-up-right" width="16" height="16"></i>' +
    '</a>';

  /* Reminder strip */
  var reminderEl = document.getElementById('hub-reminder-strip');
  if (reminderEl && _hubLdu) {
    var b = _hubLdu.belumSubmit;
    if (b > 0) {
      reminderEl.innerHTML =
        '<div class="hub-reminder">' +
          '<i data-lucide="bell-ring"></i>' +
          '<div class="hub-reminder-copy">' +
            '<strong>' + hubFmt(b) + ' toko belum submit LDU</strong>' +
            '<div class="era-caption">Tindak lanjuti laporan bulan ini.</div>' +
          '</div>' +
          '<a href="reminder.html" class="era-btn era-btn-secondary">' +
            'Kirim Reminder <i data-lucide="arrow-right"></i>' +
          '</a>' +
        '</div>';
      reminderEl.hidden = false;
    } else {
      reminderEl.hidden = true;
    }
  }

  if (window.lucide) window.lucide.createIcons();
}

/* ── RENDER MODULE GRID ── */
function renderGrid() {
  var el = document.getElementById('hub-modules');
  if (!el) return;

  /* LDU */
  var lduSubmit = _hubLdu ? _hubLdu.submitted   : null;
  var lduTotal  = _hubLdu ? _hubLdu.total        : null;
  var lduBelum  = _hubLdu ? _hubLdu.belumSubmit  : null;
  var lduUnits  = _hubLdu ? _hubLdu.totalUnits   : null;
  var lduPct    = hubPct(lduSubmit, lduTotal);

  /* Wallbay */
  var wbFilled  = _hubWallbay ? _hubWallbay.filled  : null;
  var wbSlots   = _hubWallbay ? _hubWallbay.slots   : null;
  var wbPct     = _hubWallbay ? _hubWallbay.pct     : null;
  var wbSubmit  = _hubWallbay ? _hubWallbay.submit  : null;

  /* Rak */
  var rakActual = _hubRak ? _hubRak.actual  : null;
  var rakTarget = _hubRak ? _hubRak.target  : null;
  var rakPct    = _hubRak ? _hubRak.pct     : null;
  var rakSubmit = _hubRak ? _hubRak.submit  : null;

  /* Wall Branding */
  var wbdActual  = _hubWallBrand ? _hubWallBrand.actual  : null;
  var wbdTarget  = _hubWallBrand ? _hubWallBrand.target  : null;
  var wbdPct     = _hubWallBrand ? _hubWallBrand.pct     : null;
  var wbdSubmit  = _hubWallBrand ? _hubWallBrand.submit  : null;

  el.innerHTML =

    /* 1. LDU */
    hubModuleCard({
      href: 'ldu-dashboard.html',
      iconName: 'smartphone',
      title: 'LDU',
      pct: lduPct,
      metric1Val: lduSubmit != null ? hubFmt(lduSubmit) : '—',
      metric1Label: 'Toko Submit',
      metric2Val: lduUnits != null ? hubFmt(lduUnits) : '—',
      metric2Label: 'Unit LDU',
      scopeText: lduTotal && lduBelum != null
        ? hubFmt(lduSubmit) + ' dari ' + hubFmt(lduTotal) + ' toko eligible · ' + hubFmt(lduBelum) + ' belum submit'
        : ''
    }) +

    /* 2. Wallbay */
    hubModuleCard({
      href: 'wallbay-dashboard.html',
      theme: 'wb',
      iconName: 'image',
      title: 'Wallbay',
      pct: wbPct,
      metric1Val: wbSubmit != null ? hubFmt(wbSubmit) : '—',
      metric1Label: 'Toko Submit',
      metric2Val: wbSlots != null && wbFilled != null ? hubFmt(wbSlots - wbFilled) : '—',
      metric2Label: 'Slot Kosong',
      scopeText: wbSubmit != null && wbSlots != null
        ? hubFmt(wbFilled) + ' dari ' + hubFmt(wbSlots) + ' slot terisi · ' + hubFmt(wbSubmit) + ' toko submit'
        : ''
    }) +

    /* 3. Rak Aksesoris */
    hubModuleCard({
      href: 'rak-dashboard.html',
      theme: 'rak',
      iconName: 'box',
      title: 'Rak Aksesoris',
      pct: rakPct,
      metric1Val: rakSubmit != null ? hubFmt(rakSubmit) : '—',
      metric1Label: 'Toko Submit',
      metric2Val: rakTarget != null && rakActual != null ? hubFmt(rakTarget - rakActual) : '—',
      metric2Label: 'Gap ke Target',
      scopeText: rakActual != null && rakTarget != null
        ? hubFmt(rakActual) + ' dari ' + hubFmt(rakTarget) + ' unit target · ' + hubFmt(rakSubmit) + ' toko submit'
        : ''
    }) +

    /* 4. Wall Branding */
    hubModuleCard({
      href: 'wall-branding-dashboard.html',
      theme: 'wbr',
      iconName: 'layout',
      title: 'Wall Branding',
      pct: wbdPct,
      metric1Val: wbdSubmit != null ? hubFmt(wbdSubmit) : '—',
      metric1Label: 'Toko Submit',
      metric2Val: wbdTarget != null && wbdActual != null ? hubFmt(wbdTarget - wbdActual) : '—',
      metric2Label: 'Gap ke Target',
      scopeText: wbdActual != null && wbdTarget != null
        ? hubFmt(wbdActual) + ' dari ' + hubFmt(wbdTarget) + ' titik · ' + hubFmt(wbdSubmit) + ' toko submit'
        : ''
    });

  if (window.lucide) window.lucide.createIcons();
}

/* ── RENDER INTRO STRIP PERIOD ── */
function renderPeriod(activeMonth) {
  var periodEl = document.getElementById('hub-period-label');
  if (periodEl && activeMonth) periodEl.textContent = hubMonthLabel(activeMonth);

  var tsEl = document.getElementById('hub-timestamp');
  if (tsEl) {
    var now = new Date();
    var t = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    tsEl.textContent = t + (activeMonth ? ' · ' + hubMonthLabel(activeMonth) : '');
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

      /* Wallbay — slot dihitung dari SEMUA toko eligible (bukan cuma yang submit),
         supaya toko yang belum submit menghitung sebagai 0% terisi, bukan dibuang. */
      var subs   = rows.filter(function(r) { return hubRowIsSubmit(r, activeMonth); });
      var slots  = total * CONFIG.BRAND_WALLBAY_COLUMNS.length * 2;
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
  return Promise.all([
    fetch(u.toString()).then(function(r) { return r.json(); }),
    fetch('assets/data/rak-samsung.json').then(function(r) { return r.json(); })
  ]).then(function(res) {
    var j = res[0], cfg = res[1];
    if (j.status !== 'success' || typeof j.month !== 'string') throw new Error(j.message || 'API lama');
    var rows   = j.data || [];
    var actual = rows.reduce(function(s, r) { return s + (Number(r.qtyActual) || 0); }, 0);
    /* Target dihitung dari SEMUA toko eligible di katalog (bukan cuma yang submit),
       supaya toko yang belum submit menghitung sebagai 0% terisi, bukan dibuang. */
    var strapSet = {};
    (cfg.strapStores || []).forEach(function(code) { strapSet[code] = true; });
    var target = Object.keys(cfg.stores || {}).reduce(function(sum, code) {
      var strap = !!strapSet[code];
      return sum + (cfg.items || []).reduce(function(s, it) {
        return s + ((!it.selected || strap) ? it.target : 0);
      }, 0);
    }, 0);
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
  return Promise.all([
    fetch(u.toString()).then(function(r) { return r.json(); }),
    fetch(CONFIG.API_URL).then(function(r) { return r.json(); }),
    fetch('assets/data/wall-branding.json').then(function(r) { return r.json(); })
  ]).then(function(res) {
    var j = res[0], roster = res[1], cfg = res[2];
    if (j.status !== 'success' || typeof j.month !== 'string') throw new Error(j.message || 'API lama');
    var rows   = j.data || [];
    var actual = rows.reduce(function(s, r) { return s + (Number(r.qtyActual) || 0); }, 0);
    /* Target dihitung dari SEMUA toko Erafone eligible (bukan cuma yang submit),
       supaya toko yang belum submit menghitung sebagai 0% terisi, bukan dibuang. */
    var perStoreTarget = (cfg.items || []).reduce(function(s, it) { return s + (it.target || 0); }, 0);
    var eligibleStores = (roster.data || []).filter(function(r) {
      return CONFIG.detectBrandToko(r['Store Name']) === 'Erafone';
    }).length;
    var target = perStoreTarget * eligibleStores;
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
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getIssues');
  return fetch(u.toString())
    .then(function(r) { return r.json(); })
    .then(function(j) {
      if (j.status !== 'success') return;
      var rows = Array.isArray(j.data) ? j.data : [];
      _hubIssues = {
        total: rows.length,
        rusak: rows.filter(function(x) { return x.status === 'rusak'; }).length,
        tidakDisplay: rows.filter(function(x) { return x.status === 'tidak'; }).length,
        stores: new Set(rows.map(function(x) { return x.plantCode; })).size,
        activeMonth: j.activeMonth || ''
      };
      renderSummary();
    })
    .catch(function() {
      /* Endpoint belum ada — abaikan */
    });
}

/* ── LOAD ALL ── */
function hubLoad() {
  loadLduWallbay().catch(function(err) {
    console.error('hub ldu/wallbay error:', err);
    var tsEl = document.getElementById('hub-timestamp');
    if (tsEl) tsEl.textContent = 'Gagal memuat data. Cek koneksi.';
  });
  loadRak().catch(function(err) { console.error('hub rak error:', err); });
  loadWallBranding().catch(function(err) { console.error('hub wall branding error:', err); });
  loadIssues();
}

/* ── INIT ── */
document.addEventListener('DOMContentLoaded', function() {
  /* Render period label from current date immediately while API loads */
  var now = new Date();
  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var periodEl = document.getElementById('hub-period-label');
  if (periodEl) periodEl.textContent = months[now.getMonth()] + ' ' + now.getFullYear();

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

/* ── BACKWARD COMPAT ── */
function renderHub() { /* no-op */ }
