/* ============================================================
   ERA-UI.JS — ERA-PLANOGRAM v2 Shared UI Components
   Vanilla JS · No build step · Requires: era-ui.css
   ============================================================ */

'use strict';

/* ── 1. NAMESPACE ── */
window.EraUI = window.EraUI || {};

/* ── 2. TOAST ── */
(function() {
  var _timer;
  var _el = null;

  function getEl() {
    if (!_el) {
      _el = document.createElement('div');
      _el.id = 'era-toast';
      _el.className = 'era-toast';
      _el.setAttribute('role', 'status');
      _el.setAttribute('aria-live', 'polite');
      _el.hidden = true;
      document.body.appendChild(_el);
    }
    return _el;
  }

  EraUI.toast = function(msg, duration) {
    var el = getEl();
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(_timer);
    _timer = setTimeout(function() { el.hidden = true; }, duration || 4000);
  };
})();

/* ── 3. SKELETON HELPERS ── */
EraUI.skelLine = function(w) {
  return '<div class="era-skeleton era-skel-line"' + (w ? ' style="width:' + w + '"' : '') + '></div>';
};
EraUI.skelValue = function() {
  return '<div class="era-skeleton era-skel-value"></div>';
};
EraUI.skelBlock = function() {
  return '<div class="era-skeleton era-skel-block"></div>';
};
EraUI.skelKpi = function(count) {
  var n = count || 4;
  var html = '<div class="era-kpi-grid" aria-hidden="true">';
  for (var i = 0; i < n; i++) {
    html += '<div class="era-kpi">' +
      '<div class="era-skeleton" style="width:36px;height:36px;border-radius:10px"></div>' +
      EraUI.skelLine('45%') +
      EraUI.skelValue() +
      EraUI.skelLine('60%') +
      '</div>';
  }
  return html + '</div>';
};

/* ── 4. STATUS BADGE ── */
EraUI.badge = function(text, type) {
  var t = type || EraUI.badgeType(text);
  return '<span class="era-badge ' + t + '">' + EraUI.esc(text) + '</span>';
};

EraUI.badgeType = function(text) {
  var s = String(text).toLowerCase();
  if (s === 'rusak')           return 'danger';
  if (s === 'tidak display')   return 'warning';
  if (s === 'submitted' || s === 'selesai') return 'success';
  if (s === 'live')            return 'success';
  if (s === 'pending')         return 'warning';
  if (s === 'escalate')        return 'danger';
  if (s === 'urgent')          return 'warning';
  if (s === 'gentle')          return 'info';
  return 'muted';
};

/* ── 5. PROGRESS BAR ── */
EraUI.progressBar = function(pct, opts) {
  opts = opts || {};
  var clamped = Math.max(0, Math.min(100, pct));
  var type = opts.type || EraUI.semanticType(pct);
  var targetPct = opts.target;
  var markerHtml = '';
  if (targetPct !== undefined) {
    var mp = Math.max(0, Math.min(100, targetPct));
    markerHtml = '<div class="era-target-marker" style="left:' + mp + '%"></div>';
  }
  return '<div class="era-progress-track">' +
    '<div class="era-progress-wrap">' +
      '<div class="era-progress-bar ' + type + '" style="width:' + clamped + '%" role="progressbar" aria-valuenow="' + clamped + '" aria-valuemin="0" aria-valuemax="100"></div>' +
    '</div>' +
    markerHtml +
    '</div>';
};

/* ── 6. SEMANTIC HELPERS ── */
EraUI.semanticType = function(pct) {
  if (pct === null || pct === undefined || isNaN(pct)) return '';
  if (pct >= 90) return 'success';
  if (pct >= 50) return 'warning';
  return 'danger';
};

EraUI.semanticPct = function(actual, target) {
  if (!target) return null;
  return Math.round(actual / target * 100);
};

EraUI.formatPct = function(actual, target) {
  if (!target) return 'N/A';
  return Math.round(actual / target * 100) + '%';
};

/* ── 7. NUMBER/DATE FORMATTERS ── */
EraUI.fmt = function(n) {
  if (n === null || n === undefined) return '—';
  return Number(n).toLocaleString('id-ID');
};

EraUI.fmtDate = function(val) {
  if (!val) return '—';
  var d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

EraUI.esc = function(s) {
  return String(s || '').replace(/[&<>"']/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};

/* ── 8. MODAL HELPERS ── */
EraUI.openDialog = function(id) {
  var d = document.getElementById(id);
  if (d && d.showModal) { d.showModal(); }
};

EraUI.closeDialog = function(id) {
  var d = document.getElementById(id);
  if (d) { d.close(); }
};

/* Close on backdrop click */
document.addEventListener('click', function(e) {
  var d = e.target;
  if (d && d.nodeName === 'DIALOG') {
    var rect = d.getBoundingClientRect();
    var outside = e.clientX < rect.left || e.clientX > rect.right ||
                  e.clientY < rect.top  || e.clientY > rect.bottom;
    if (outside) d.close();
  }
});

/* ── 9. HEADER BUILDER ── */
EraUI.buildHeader = function(opts) {
  /*
    opts: {
      page: string,         // data-era-page value
      back: { href, label }, // optional back link
      title: string,
      subtitle: string,
      actions: [ { id, icon, label, onclick } ],  // right-side buttons
      menuItems: [ { icon, label, onclick } ]      // overflow menu
    }
  */
  opts = opts || {};
  var headerEl = document.querySelector('.era-header');
  if (!headerEl) return;

  var backHtml = '';
  if (opts.back) {
    backHtml = '<a href="' + EraUI.esc(opts.back.href) + '" class="era-header-back era-desktop-only">' +
      '<svg class="lucide" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>' +
      EraUI.esc(opts.back.label || 'Kembali') +
      '</a>';
  }

  var actionsHtml = (opts.actions || []).map(function(a) {
    return '<button id="' + EraUI.esc(a.id) + '" class="era-btn era-btn-icon era-btn-ghost" aria-label="' + EraUI.esc(a.label) + '">' +
      '<i data-lucide="' + EraUI.esc(a.icon) + '"></i>' +
      '</button>';
  }).join('');

  var menuHtml = '';
  if (opts.menuItems && opts.menuItems.length) {
    menuHtml = '<div class="era-menu">' +
      '<button id="era-menu-btn" class="era-btn era-btn-icon era-btn-ghost" aria-expanded="false" aria-label="Menu lainnya">' +
        '<i data-lucide="ellipsis"></i>' +
      '</button>' +
      '<div id="era-menu-panel" class="era-menu-panel" hidden>' +
        opts.menuItems.map(function(m) {
          return '<button class="era-menu-item" data-era-menu-action="' + EraUI.esc(m.id || '') + '">' +
            (m.icon ? '<i data-lucide="' + EraUI.esc(m.icon) + '"></i> ' : '') +
            EraUI.esc(m.label) +
            '</button>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  headerEl.innerHTML =
    backHtml +
    '<div class="era-header-logo" aria-hidden="true">' +
      '<i data-lucide="layout-grid"></i>' +
    '</div>' +
    '<div class="era-header-brand era-grow">' +
      '<span class="era-header-name">ERA-PLANOGRAM</span>' +
      '<span class="era-header-sub">Erajaya Digital · Region 5</span>' +
    '</div>' +
    '<div class="era-header-actions">' +
      actionsHtml +
      menuHtml +
    '</div>';

  /* Wire up menu toggle */
  var menuBtn = document.getElementById('era-menu-btn');
  var menuPanel = document.getElementById('era-menu-panel');
  if (menuBtn && menuPanel) {
    menuBtn.addEventListener('click', function() {
      var hidden = menuPanel.hidden;
      menuPanel.hidden = !hidden;
      menuBtn.setAttribute('aria-expanded', String(hidden));
    });
    document.addEventListener('click', function(e) {
      if (menuPanel && !menuPanel.hidden && !menuPanel.contains(e.target) && e.target !== menuBtn) {
        menuPanel.hidden = true;
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* Wire up action callbacks */
  (opts.actions || []).forEach(function(a) {
    if (a.onclick) {
      var el = document.getElementById(a.id);
      if (el) el.addEventListener('click', a.onclick);
    }
  });

  /* Wire up menu item callbacks */
  if (opts.menuItems) {
    opts.menuItems.forEach(function(m) {
      if (!m.onclick && !m.id) return;
      var items = headerEl.querySelectorAll('[data-era-menu-action="' + (m.id || '') + '"]');
      items.forEach(function(el) {
        if (m.onclick) el.addEventListener('click', m.onclick);
      });
    });
  }

  if (window.lucide) window.lucide.createIcons();
};

/* ── 10. CLOSE BUTTON HANDLER (data-era-close) ── */
document.addEventListener('click', function(e) {
  var btn = e.target.closest('[data-era-close]');
  if (btn) {
    var target = document.getElementById(btn.dataset.eraClose);
    if (target && target.close) target.close();
  }
});

/* ── 11. KPI CARD BUILDER ── */
EraUI.kpiCard = function(opts) {
  /*
    opts: { icon, label, value, sub, type, filterValue }
    type: 'blue' | 'success' | 'warning' | 'danger'
  */
  var t = opts.type || '';
  return '<button class="era-kpi" data-era-kpi="' + EraUI.esc(opts.filterValue || '') + '" aria-label="' + EraUI.esc(opts.label) + ': ' + EraUI.esc(String(opts.value)) + '">' +
    '<div class="era-kpi-icon ' + t + '"><i data-lucide="' + EraUI.esc(opts.icon) + '"></i></div>' +
    '<div class="era-kpi-label">' + EraUI.esc(opts.label) + '</div>' +
    '<strong class="era-kpi-value ' + t + '">' + EraUI.esc(String(opts.value)) + '</strong>' +
    '<div class="era-kpi-sub">' + EraUI.esc(opts.sub || '') + '</div>' +
    '</button>';
};

EraUI.renderKpis = function(containerId, kpis) {
  var el = document.getElementById(containerId);
  if (!el) return;
  el.className = 'era-kpi-grid';
  el.innerHTML = kpis.map(EraUI.kpiCard).join('');
  if (window.lucide) window.lucide.createIcons();
};

/* ── 12. PAGE SECTION HEADER ── */
EraUI.sectionHead = function(opts) {
  return '<div class="era-row era-row-between">' +
    '<div class="era-section-head era-grow">' +
      (opts.eyebrow ? '<div class="era-eyebrow">' + EraUI.esc(opts.eyebrow) + '</div>' : '') +
      '<h1 class="era-h1">' + EraUI.esc(opts.title) + '</h1>' +
      (opts.sub ? '<p class="era-caption">' + EraUI.esc(opts.sub) + '</p>' : '') +
      (opts.updatedId ? '<small id="' + EraUI.esc(opts.updatedId) + '" class="era-caption"></small>' : '') +
    '</div>' +
    (opts.action ? opts.action : '') +
    '</div>';
};

/* ── 13. PAGINATION BUILDER ── */
EraUI.pagination = function(opts) {
  /*
    opts: { page, pages, total, unit, onPrev, onNext }
    Returns HTML string; wire up events separately via renderPager.
  */
  var start = (opts.page - 1) * opts.size + 1;
  var end = Math.min(opts.page * opts.size, opts.total);
  return '<div class="era-pagination">' +
    '<span class="era-pagination-info">' + (opts.total ? start : 0) + '–' + end + ' dari ' + EraUI.fmt(opts.total) + ' ' + (opts.unit || '') + '</span>' +
    '<div class="era-pagination-btns">' +
      '<button class="era-btn era-btn-icon era-btn-secondary era-btn-sm" data-era-page="-1" ' + (opts.page <= 1 ? 'disabled' : '') + ' aria-label="Halaman sebelumnya">‹</button>' +
      '<span class="era-page-num">' + opts.page + ' / ' + opts.pages + '</span>' +
      '<button class="era-btn era-btn-icon era-btn-secondary era-btn-sm" data-era-page="1" ' + (opts.page >= opts.pages ? 'disabled' : '') + ' aria-label="Halaman berikutnya">›</button>' +
    '</div>' +
    '</div>';
};

/* ── 14. LUCIDE ICONS INIT ── */
EraUI.icons = function() {
  if (window.lucide) window.lucide.createIcons();
};

/* ── 15. EXPORT TO EXCEL HELPER ── */
EraUI.exportExcel = function(rows, filename, sheetName) {
  if (!window.XLSX) {
    EraUI.toast('Library Excel belum tersedia. Periksa koneksi internet.');
    return false;
  }
  var wb = XLSX.utils.book_new();
  var ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName || 'Data');
  XLSX.writeFile(wb, filename || 'ERA-PLANOGRAM-Export.xlsx');
  return true;
};

/* ── 16. DEBOUNCE ── */
EraUI.debounce = function(fn, ms) {
  var t;
  return function() {
    var args = arguments;
    var ctx = this;
    clearTimeout(t);
    t = setTimeout(function() { fn.apply(ctx, args); }, ms || 200);
  };
};

/* ── 17. SAFE QUERY HELPERS ── */
EraUI.$ = function(id) { return document.getElementById(id); };
EraUI.$$ = function(sel) { return document.querySelectorAll(sel); };

/* ── 18. INIT ON LOAD ── */
document.addEventListener('DOMContentLoaded', function() {
  EraUI.icons();
});
