// assets/js/hub.js — landing page 4 modul ERA-PLANOGRAM
// Requires: config.js, rak-common.js (helper format/escape)

var HUB_ACCENT = {
  blue:   { bg: '#eff6ff', fg: '#2563eb' },
  teal:   { bg: '#f0fdfa', fg: '#0d9488' },
  violet: { bg: '#f5f3ff', fg: '#7c3aed' },
  amber:  { bg: '#fffbeb', fg: '#d97706' },
  gray:   { bg: '#f1f5f9', fg: '#94a3b8' }
};

var HUB_CARDS = [
  { key: 'ldu',     accent: 'blue',   icon: '📱', eyebrow: 'MODUL VMD', title: 'LDU',
    sub: 'Checklist unit Live Demo per brand (Apple, Samsung, Oppo, Xiaomi, Huawei, dll) di tiap toko.',
    href: 'ldu-dashboard.html' },
  { key: 'wallbay', accent: 'teal',   icon: '🗂️', eyebrow: 'MODUL VMD', title: 'Wallbay',
    sub: 'Compliance foto Wallbay per brand utama — 2 foto wajib per brand tiap toko.',
    href: 'wallbay-dashboard.html' },
  { key: 'rak',     accent: 'violet', icon: '🗄️', eyebrow: 'MODUL VMD', title: 'Rak Aksesoris',
    sub: 'Qty display aksesoris Samsung per toko, lengkap dengan foto bukti pemasangan.',
    href: 'rak-dashboard.html' },
  { key: 'wallbranding', accent: 'amber', icon: '🎨', eyebrow: 'MODUL VMD', title: 'Wall Branding',
    sub: 'Qty/ukuran dan foto titik Wall Branding toko Erafone (Depan Toko, Kaca, Pilar, Kasir, Ceiling).',
    href: 'wall-branding-dashboard.html' }
];

document.addEventListener('DOMContentLoaded', function() {
  renderHub({});
  loadLduWallbayStats();
  loadRakStats();
  loadWallBrandingStats();
});

function hubGoto(href) { if (href) window.location.href = href; }

function renderHub(stats) {
  document.getElementById('hub-grid').innerHTML = HUB_CARDS.map(function(c) {
    var a = HUB_ACCENT[c.accent];
    var soon = !c.href;
    var statsHtml = soon
      ? '<div class="hub-soon-box">🚧 Sedang disiapkan — belum ada data</div>'
      : '<div class="hub-stats">' + (stats[c.key] || hubLoadingStats()).map(function(s) {
          return '<div class="hub-stat"><div class="hub-stat-val">' + s.val + '</div><div class="hub-stat-label">' + s.label + '</div></div>';
        }).join('') + '</div>';
    var badge = soon
      ? '<span class="hub-badge" style="background:' + a.bg + ';color:' + a.fg + '"><span class="hub-badge-dot" style="background:' + a.fg + '"></span>Segera Hadir</span>'
      : '<span class="hub-badge" style="background:#f0fdf4;color:#16a34a"><span class="hub-badge-dot" style="background:#16a34a"></span>Live</span>';
    return '<div class="hub-card' + (soon ? ' hub-card--soon' : '') + '" ' + (soon ? '' : 'onclick="hubGoto(\'' + c.href + '\')"') + '>' +
      '<div class="hub-card-top">' +
        '<div class="hub-card-icon" style="background:' + a.bg + '">' + c.icon + '</div>' +
        (soon ? '' : '<div class="hub-card-ext">↗</div>') +
      '</div>' +
      '<div class="hub-eyebrow" style="color:' + a.fg + '">' + c.eyebrow + '</div>' +
      '<div class="hub-title">' + c.title + '</div>' +
      '<div class="hub-sub">' + c.sub + '</div>' +
      '<div class="hub-badges">' + badge + '</div>' +
      '<div class="hub-divider"></div>' +
      statsHtml +
      '<div class="hub-hint">' + (soon ? 'Belum tersedia' : 'Klik card untuk buka ' + c.title) + '</div>' +
    '</div>';
  }).join('');
}

function hubLoadingStats() {
  return [{ val: '—', label: 'Memuat' }, { val: '—', label: 'Memuat' }, { val: '—', label: 'Memuat' }];
}

var _hubStats = {};

function rowSubmitMonthHub(row, activeMonth) {
  var v = row['Submit_Month'];
  if (!v) return false;
  var d = new Date(v);
  var m = isNaN(d.getTime()) ? String(v).trim() : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  return row['Status'] === 'Submitted' && m === activeMonth;
}

function loadLduWallbayStats() {
  fetch(CONFIG.API_URL).then(function(r) { return r.json(); }).then(function(j) {
    if (j.status !== 'success' || !Array.isArray(j.data)) throw new Error(j.message || 'API error');
    var rows = j.data, activeMonth = j.activeMonth || '';
    var total = rows.length;
    var submitted = rows.filter(function(r) { return rowSubmitMonthHub(r, activeMonth); }).length;
    var totalLdu = rows.reduce(function(s, r) { return s + CONFIG.calcTotalLDU(r); }, 0);
    _hubStats.ldu = [
      { val: total, label: 'Total Toko' },
      { val: submitted, label: 'Sudah Submit' },
      { val: totalLdu.toLocaleString('id-ID'), label: 'Unit LDU' }
    ];

    var subs = rows.filter(function(r) { return rowSubmitMonthHub(r, activeMonth); });
    var filled = 0, slots = subs.length * CONFIG.BRAND_WALLBAY_COLUMNS.length * 2;
    subs.forEach(function(r) {
      CONFIG.BRAND_WALLBAY_COLUMNS.forEach(function(b) {
        if (r[b + '_Wallbay_Foto']) filled++;
        if (r[b + '_Wallbay2_Foto']) filled++;
      });
    });
    var pct = slots ? Math.round(filled / slots * 100) : 0;
    _hubStats.wallbay = [
      { val: subs.length, label: 'Toko Submit' },
      { val: filled, label: 'Slot Foto Terisi' },
      { val: pct + '%', label: 'Pemenuhan' }
    ];
    renderHub(_hubStats);
  }).catch(function(err) { console.error('hub ldu/wallbay stats error:', err); });
}

function loadRakStats() {
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getRakSamsung');
  fetch(u.toString()).then(function(r) { return r.json(); }).then(function(j) {
    if (j.status !== 'success' || typeof j.month !== 'string') throw new Error(j.message || 'API lama');
    var rows = j.data || [];
    var actual = rows.reduce(function(s, r) { return s + (Number(r.qtyActual) || 0); }, 0);
    var target = rows.reduce(function(s, r) { return s + (Number(r.qtyTarget) || 0); }, 0);
    var pct = target ? Math.round(actual / target * 100) : 0;
    _hubStats.rak = [
      { val: rows.length, label: 'Toko Submit' },
      { val: actual, label: 'Model Terpajang' },
      { val: pct + '%', label: 'Pemenuhan' }
    ];
    renderHub(_hubStats);
  }).catch(function(err) { console.error('hub rak stats error:', err); });
}

function loadWallBrandingStats() {
  var u = new URL(CONFIG.API_URL);
  u.searchParams.set('action', 'getWallBranding');
  fetch(u.toString()).then(function(r) { return r.json(); }).then(function(j) {
    if (j.status !== 'success' || typeof j.month !== 'string') throw new Error(j.message || 'API lama');
    var rows = j.data || [];
    var actual = rows.reduce(function(s, r) { return s + (Number(r.qtyActual) || 0); }, 0);
    var target = rows.reduce(function(s, r) { return s + (Number(r.qtyTarget) || 0); }, 0);
    var pct = target ? Math.round(actual / target * 100) : 0;
    _hubStats.wallbranding = [
      { val: rows.length, label: 'Toko Submit' },
      { val: actual, label: 'Titik Terpasang' },
      { val: pct + '%', label: 'Pemenuhan' }
    ];
    renderHub(_hubStats);
  }).catch(function(err) { console.error('hub wall branding stats error:', err); });
}
