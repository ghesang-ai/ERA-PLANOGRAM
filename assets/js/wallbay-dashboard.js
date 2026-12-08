// assets/js/wallbay-dashboard.js — Wallbay Visual Compliance Center (v2)
// Requires: config.js, rak-common.js, era-ui.js

var DISPLAY_BRANDS = CONFIG.BRAND_WALLBAY_COLUMNS; // 12 brand

var _wb = {
  month: '', months: [], stores: [], filtered: [],
  qf: '', activeBrand: '', activeArea: '',
  page: 1, pageSize: 25
};
var _storeAreas = {};

// ── Bootstrap ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', function() {
  fetch('assets/data/store-areas.json')
    .then(function(r) { return r.json(); })
    .then(function(d) { _storeAreas = d; })
    .catch(function() {})
    .finally(function() { wbLoad(''); });
});

// ── Helpers ──────────────────────────────────────────────────────────
function wbRowSubmitMonth(row) {
  var v = row['Submit_Month'];
  if (!v) return '';
  var d = new Date(v);
  if (isNaN(d.getTime())) return String(v).trim();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function wbSubmittedThisMonth(row) {
  if (_wb.month) return row['Status'] === 'Submitted' && wbRowSubmitMonth(row) === _wb.month;
  return row['Status'] === 'Submitted';
}

function wbThresholdClass(p) {
  if (p == null || isNaN(p)) return 'muted';
  if (p >= 90) return 'success';
  if (p >= 50) return 'warning';
  return 'danger';
}
function wbThresholdColor(p) {
  if (p == null || isNaN(p)) return 'var(--era-muted)';
  if (p >= 90) return 'var(--era-success)';
  if (p >= 50) return 'var(--era-warning)';
  return 'var(--era-danger)';
}

function wbPhotoFileId(url) {
  if (!url) return '';
  var m = String(url).match(/\/d\/([^\/?]+)/);
  if (m) return m[1];
  m = String(url).match(/id=([^&]+)/);
  return m ? m[1] : '';
}

function wbThumbUrl(url) {
  var id = wbPhotoFileId(url);
  if (!id) return '';
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w400';
}

function wbViewUrl(url) {
  var id = wbPhotoFileId(url);
  if (!id) return url || '#';
  return 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
}

// ── Load ─────────────────────────────────────────────────────────────
function wbLoad(month) {
  wbShowSkeleton();
  var url = new URL(CONFIG.API_URL);
  if (month) url.searchParams.set('month', month);
  fetch(url.toString())
    .then(function(r) { return r.json(); })
    .then(function(j) {
      if (j.status !== 'success') throw new Error(j.message || 'API error');
      _wb.month  = j.activeMonth || month;
      _wb.months = j.availableMonths && j.availableMonths.length ? j.availableMonths : [_wb.month];
      wbBuildStores(j.data || []);
      wbUpdateHeader();
      wbRenderAll();
    })
    .catch(function(err) {
      document.getElementById('wb-tbody').innerHTML =
        '<tr><td colspan="7" class="era-state-cell"><i data-lucide="wifi-off"></i> Gagal memuat data. ' + rakEsc(err.message) + '</td></tr>';
      lucide.createIcons();
      EraUI && EraUI.toast && EraUI.toast('Gagal memuat data Wallbay');
      console.error('wallbay load error:', err);
    });
}

function wbShowSkeleton() {
  document.getElementById('wb-kpi-grid').innerHTML =
    '<div class="era-card wb-skel-kpi era-skeleton"></div>'.repeat(4);
  document.getElementById('wb-tbody').innerHTML =
    '<tr><td colspan="7" class="era-state-cell"><span class="era-spinner"></span> Memuat data...</td></tr>';
  document.getElementById('wb-card-list').innerHTML = '';
}

// ── Build stores ─────────────────────────────────────────────────────
function wbBuildStores(rows) {
  _wb.stores = rows.map(function(row) {
    var code = (row['Plant Code'] || '').toString().trim().toUpperCase();
    var name = (row['Store Name'] || code).toString();
    var area = _storeAreas[code] || '-';
    var sub  = wbSubmittedThisMonth(row);

    var filledSlots = 0, completeBrands = 0;
    var perBrand = DISPLAY_BRANDS.map(function(b) {
      var url1 = row[b + '_Wallbay_Foto']  || '';
      var url2 = row[b + '_Wallbay2_Foto'] || '';
      var lebar  = row[b + '_Wallbay_Lebar']  || '';
      var tinggi = row[b + '_Wallbay_Tinggi'] || '';
      var f1 = !!url1, f2 = !!url2;
      var filled = (f1 ? 1 : 0) + (f2 ? 1 : 0);
      filledSlots += filled;
      if (filled === 2) completeBrands++;
      return { brand: b, filled: filled, url1: url1, url2: url2, lebar: lebar, tinggi: tinggi };
    });

    var pct = rakPct(filledSlots, DISPLAY_BRANDS.length * 2);
    return {
      code: code, name: name, area: area, sub: sub,
      last: row['Last Submit'] || '',
      filledSlots: filledSlots, totalSlots: DISPLAY_BRANDS.length * 2,
      completeBrands: completeBrands, perBrand: perBrand,
      pct: pct
    };
  }).sort(function(a, b) { return a.code < b.code ? -1 : a.code > b.code ? 1 : 0; });
}

// ── Update header ────────────────────────────────────────────────────
function wbUpdateHeader() {
  document.getElementById('wb-period-label').textContent = rakMonthLabel(_wb.month);
  var now = new Date();
  document.getElementById('wb-updated').textContent =
    'Diperbarui ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  // Period list in popover
  var list = document.getElementById('wb-period-list');
  list.innerHTML = _wb.months.map(function(m) {
    return '<button onclick="wbLoad(\'' + m + '\');document.getElementById(\'wb-period-popover\').style.display=\'none\'" style="display:block;width:100%;text-align:left;padding:8px 12px;border-radius:8px;border:none;cursor:pointer;font-size:14px;background:' + (m === _wb.month ? 'var(--era-ice)' : 'transparent') + ';color:' + (m === _wb.month ? 'var(--era-blue)' : 'var(--era-navy)') + ';font-weight:' + (m === _wb.month ? '600' : '400') + '">' + rakMonthLabel(m) + '</button>';
  }).join('');
}

// ── Render all ───────────────────────────────────────────────────────
function wbRenderAll() {
  var S   = _wb.stores;
  var tot = S.length;
  var subs   = S.filter(function(d) { return d.sub; });
  var nSub   = subs.length;
  var nPend  = tot - nSub;
  var subPct = rakPct(nSub, tot);

  // Photo fulfillment: only among submitted stores
  var slotsTotal  = rakSum(subs.map(function(d) { return d.totalSlots; }));
  var slotsFilled = rakSum(subs.map(function(d) { return d.filledSlots; }));
  var fotoPct     = slotsTotal ? rakPct(slotsFilled, slotsTotal) : null;

  // Stores with incomplete photos (submitted but not all 12 brands × 2 photos)
  var gapStores = subs.filter(function(d) { return d.completeBrands < DISPLAY_BRANDS.length; });
  var nGap = gapStores.length;

  wbRenderKpi(nSub, tot, subPct, fotoPct, slotsFilled, slotsTotal, nPend, nGap);
  wbRenderBrandChips(subs);
  wbRenderAreas(S);
  wbRenderBrandChart(subs);
  wbRenderDonut(nSub, nPend, tot, subPct);
  wbRenderBelum(S);
  wbPopulateFilters(S);
  wbApplyFilters();
  wbPopulateDeviceBrandSelect();
  wbRenderDeviceBrand();
  lucide.createIcons();
}

// ── KPI cards ────────────────────────────────────────────────────────
function wbRenderKpi(nSub, tot, subPct, fotoPct, slotsFilled, slotsTotal, nPend, nGap) {
  var gapPp   = fotoPct != null ? (90 - fotoPct).toFixed(1) : null; // gap to target
  var gapSlot = slotsTotal ? Math.ceil((0.9 * slotsTotal) - slotsFilled) : null;
  var fotoCls = fotoPct == null ? 'muted' : wbThresholdClass(fotoPct);
  var subCls  = wbThresholdClass(subPct);
  var pendCls = nPend === 0 ? 'success' : nPend <= 10 ? 'warning' : 'danger';

  document.getElementById('wb-kpi-grid').innerHTML =
    // Card 1: Submit
    kpiCard(
      'Toko Submit Bulan Ini', nSub + '<span class="era-kpi-denom">/' + tot + '</span>',
      subPct, subCls,
      subPct + '% submission rate',
      'calendar-check'
    ) +
    // Card 2: Foto fulfillment (METRIK TERPISAH dari submit)
    kpiCard(
      'Pemenuhan Foto Wallbay',
      fotoPct != null ? fotoPct + '<span class="era-kpi-denom">%</span>' : '<span style="font-size:22px">N/A</span>',
      fotoPct != null ? fotoPct : null, fotoCls,
      fotoPct != null
        ? (fotoPct >= 90 ? slotsFilled + '/' + slotsTotal + ' slot · target tercapai ✓'
            : 'Kurang ' + (gapPp > 0 ? gapPp + 'pp' : '—') + ' · ' + (gapSlot > 0 ? gapSlot + ' foto lagi' : '—') + ' dari target 90%')
        : 'Belum ada toko submit · tidak dapat dihitung',
      'image'
    ) +
    // Card 3: Belum submit
    kpiCard(
      'Toko Belum Submit', nPend,
      nPend === 0 ? 100 : rakPct(nPend, tot), pendCls,
      nPend === 0 ? 'Semua toko sudah submit ✓' : 'Bisa dikirim Auto Reminder WA',
      'clock'
    ) +
    // Card 4: Foto belum lengkap
    kpiCard(
      'Foto Belum Lengkap', nGap,
      nGap === 0 ? 100 : rakPct(nGap, nSub || 1), nGap === 0 ? 'success' : 'warning',
      nGap === 0 ? 'Semua toko submit foto lengkap ✓' : nGap + ' toko ada brand belum 2 foto Wallbay',
      'image-off'
    );

  // Update segment counts
  document.getElementById('qc-all').textContent  = _wb.stores.length;
  document.getElementById('qc-sub').textContent  = nSub;
  document.getElementById('qc-pend').textContent = nPend;
}

function kpiCard(title, valueHtml, pct, cls, foot, icon) {
  var barPct = pct != null && !isNaN(pct) ? Math.min(100, pct) : 0;
  var targetLeft = 90; // 90% target marker
  return '<div class="era-kpi era-kpi-' + cls + '">' +
    '<div class="era-kpi-head">' +
      '<span class="era-kpi-icon"><i data-lucide="' + icon + '"></i></span>' +
      '<span class="era-kpi-label">' + title + '</span>' +
    '</div>' +
    '<div class="era-kpi-value">' + valueHtml + '</div>' +
    (pct != null ? '<div class="era-progress-wrap">' +
      '<div class="era-progress-bar ' + cls + '" style="width:' + barPct + '%"></div>' +
      '<div class="era-progress-target" style="left:' + targetLeft + '%" data-label="90%"></div>' +
    '</div>' : '') +
    '<div class="era-kpi-foot">' + rakEsc(foot) + '</div>' +
  '</div>';
}

// ── Brand chips (desktop) ────────────────────────────────────────────
function wbRenderBrandChips(subs) {
  var html = '<button class="wb-brand-chip' + (_wb.activeBrand === '' ? ' active' : '') +
    '" onclick="wbSetBrandFilter(\'\')"><span class="chip-dot"></span>Semua Brand</button>';
  DISPLAY_BRANDS.forEach(function(b, i) {
    var t = subs.length, a = 0;
    subs.forEach(function(d) { if (d.perBrand[i] && d.perBrand[i].filled === 2) a++; });
    var p = rakPct(a, t);
    var cls = t === 0 ? '' : wbThresholdClass(p);
    html += '<button class="wb-brand-chip ' + cls + (_wb.activeBrand === b ? ' active' : '') +
      '" onclick="wbSetBrandFilter(\'' + b + '\')">' +
      '<span class="chip-dot"></span>' + rakEsc(b) + ' <small>' + (t === 0 ? '—' : p + '%') + '</small>' +
      '</button>';
  });
  document.getElementById('wb-brand-chips').innerHTML = html;
}

// ── Area compliance ──────────────────────────────────────────────────
function wbRenderAreas(S) {
  var areaMap = {};
  S.forEach(function(d) {
    if (!areaMap[d.area]) areaMap[d.area] = { tot: 0, sub: 0, foto: 0, fotoTot: 0 };
    areaMap[d.area].tot++;
    if (d.sub) {
      areaMap[d.area].sub++;
      areaMap[d.area].foto    += d.filledSlots;
      areaMap[d.area].fotoTot += d.totalSlots;
    }
  });

  var areas = Object.keys(areaMap).map(function(a) {
    var r = areaMap[a];
    var subPct  = rakPct(r.sub, r.tot);
    var fotoPct = r.fotoTot ? rakPct(r.foto, r.fotoTot) : null;
    return { name: a, tot: r.tot, sub: r.sub, subPct: subPct, fotoPct: fotoPct };
  }).sort(function(a, b) { return a.fotoPct - b.fotoPct; }); // low-to-high

  document.getElementById('wb-area-grid').innerHTML = areas.map(function(a) {
    var cls = a.fotoPct != null ? wbThresholdClass(a.fotoPct) : 'muted';
    var color = a.fotoPct != null ? wbThresholdColor(a.fotoPct) : 'var(--era-muted)';
    var active = _wb.activeArea === a.name;
    return '<div class="wb-area-card' + (active ? ' active' : '') + '" onclick="wbSetAreaFilter(\'' + a.name + '\')" role="button" aria-pressed="' + active + '">' +
      '<div class="wb-area-card-row">' +
        '<span class="wb-area-card-name">' + rakEsc(a.name) + '</span>' +
        '<span class="wb-area-pct" style="color:' + color + '">' + (a.fotoPct != null ? a.fotoPct + '%' : 'N/A') + '</span>' +
      '</div>' +
      '<div style="height:6px;border-radius:3px;background:var(--era-ice);position:relative;overflow:visible">' +
        '<div style="width:' + (a.fotoPct != null ? Math.min(100, a.fotoPct) : 0) + '%;height:100%;border-radius:3px;background:' + color + ';transition:width .4s"></div>' +
        '<div style="position:absolute;top:-2px;bottom:-2px;left:90%;width:2px;background:var(--era-navy);opacity:.3;border-radius:1px"></div>' +
      '</div>' +
      '<div class="wb-area-sub">' + a.sub + '/' + a.tot + ' submit · foto ' + (a.fotoPct != null ? a.fotoPct + '%' : 'N/A') + '</div>' +
    '</div>';
  }).join('');
  lucide.createIcons();
}

// ── Brand chart ──────────────────────────────────────────────────────
function wbRenderBrandChart(subs) {
  var rows = DISPLAY_BRANDS.map(function(b, i) {
    var t = subs.length, a = 0;
    subs.forEach(function(d) { if (d.perBrand[i] && d.perBrand[i].filled === 2) a++; });
    var p = rakPct(a, t);
    return { b: b, t: t, a: a, p: p };
  }).sort(function(x, y) { return x.p - y.p }); // low-to-high

  document.getElementById('wb-brand-chart').innerHTML = rows.map(function(r) {
    var color = r.t === 0 ? 'var(--era-muted)' : wbThresholdColor(r.p);
    return '<div class="wb-brand-row" title="' + rakEsc(r.b) + ': ' + r.a + ' dari ' + r.t + ' toko lengkap">' +
      '<span class="wb-brand-name">' + rakEsc(r.b) + '</span>' +
      '<div class="wb-brand-bar">' +
        '<div class="wb-brand-fill" style="width:' + (r.t === 0 ? 0 : Math.min(100, r.p)) + '%;background:' + color + '"></div>' +
        '<div class="wb-brand-target" style="left:90%"></div>' +
      '</div>' +
      '<span class="wb-brand-val" style="color:' + color + '">' + (r.t === 0 ? '—' : r.p + '%') + '</span>' +
    '</div>';
  }).join('');
}

// ── Donut ────────────────────────────────────────────────────────────
function wbRenderDonut(nSub, nPend, tot, subPct) {
  var C = 2 * Math.PI * 56;
  var dash = tot ? C * nSub / tot : 0;
  document.getElementById('wb-donut').innerHTML =
    '<div style="position:relative;width:140px;height:140px">' +
      '<svg width="140" height="140" viewBox="0 0 140 140">' +
        '<circle cx="70" cy="70" r="56" fill="none" stroke="var(--era-danger)" stroke-width="16"/>' +
        '<circle cx="70" cy="70" r="56" fill="none" stroke="var(--era-blue)" stroke-width="16"' +
          ' stroke-dasharray="' + dash.toFixed(2) + ' ' + C.toFixed(2) + '" transform="rotate(-90 70 70)"/>' +
      '</svg>' +
      '<div class="wb-donut-center">' +
        '<div class="wb-donut-total">' + tot + '</div>' +
        '<div class="wb-donut-label">Toko</div>' +
      '</div>' +
    '</div>' +
    '<div class="wb-donut-legend">' +
      '<div class="wb-donut-legend-item"><span class="wb-donut-dot" style="background:var(--era-blue)"></span>Sudah Submit (' + nSub + ')<b style="margin-left:auto;color:var(--era-blue)">' + subPct + '%</b></div>' +
      '<div class="wb-donut-legend-item"><span class="wb-donut-dot" style="background:var(--era-danger)"></span>Belum Submit (' + nPend + ')<b style="margin-left:auto;color:var(--era-danger)">' + (100 - subPct) + '%</b></div>' +
    '</div>';
}

// ── Belum submit list ────────────────────────────────────────────────
function wbRenderBelum(S) {
  var belum = S.filter(function(d) { return !d.sub; });
  var sec = document.getElementById('wb-belum-section');
  document.getElementById('wb-belum-count').textContent = belum.length;
  sec.style.display = belum.length > 0 ? 'block' : 'none';

  document.getElementById('wb-belum-list').innerHTML = belum.map(function(d) {
    var phone = CONFIG.getStorePhone ? CONFIG.getStorePhone(d.code) : '';
    var msg = 'Halo, mohon segera submit foto Wallbay bulan ' + rakMonthLabel(_wb.month) + ' untuk toko ' + d.name + '. Terima kasih.';
    var waUrl = phone ? 'https://wa.me/' + phone + '?text=' + encodeURIComponent(msg) : '#';
    return '<div class="wb-belum-item">' +
      '<div class="wb-belum-item-info">' +
        '<div class="wb-belum-item-name">' + rakEsc(d.name) + '</div>' +
        '<div class="wb-belum-item-meta"><code>' + rakEsc(d.code) + '</code> · ' + rakEsc(d.area) + (d.last ? ' · Last: ' + rakFmtDate(d.last) : '') + '</div>' +
      '</div>' +
      (phone ? '<a href="' + waUrl + '" class="wb-wa-btn" target="_blank" rel="noopener"><i data-lucide="message-circle" style="width:14px;height:14px"></i> WA</a>' : '') +
    '</div>';
  }).join('');

  // Bulk reminder link to reminder.html
  var bulkHref = 'reminder.html?modul=foto-wallbay&month=' + encodeURIComponent(_wb.month);
  document.getElementById('wb-wa-bulk').href = bulkHref;
  document.getElementById('wb-wa-bulk').onclick = null;
  lucide.createIcons();
}

// ── Populate filters ─────────────────────────────────────────────────
function wbPopulateFilters(S) {
  var areas = [], sel = document.getElementById('wb-f-area'), cur = sel.value;
  S.forEach(function(d) { if (areas.indexOf(d.area) === -1) areas.push(d.area); });
  areas.sort();
  sel.innerHTML = '<option value="">Semua Area</option>' +
    areas.map(function(a) { return '<option' + (a === cur ? ' selected' : '') + '>' + rakEsc(a) + '</option>'; }).join('');

  var bsel = document.getElementById('wb-f-brand'), bcur = bsel.value;
  bsel.innerHTML = '<option value="">Semua Brand</option>' +
    DISPLAY_BRANDS.map(function(b) { return '<option' + (b === bcur ? ' selected' : '') + '>' + rakEsc(b) + '</option>'; }).join('');
}

// ── Filter & QF ──────────────────────────────────────────────────────
function wbSetQf(el, val) {
  _wb.qf = val;
  _wb.page = 1;
  // Desktop segments
  document.querySelectorAll('.era-segments-btn').forEach(function(b) {
    b.classList.toggle('active', b.dataset.qf === val);
  });
  // Mobile chips
  document.querySelectorAll('.wb-mobile-chip').forEach(function(b) {
    b.classList.toggle('active', b.dataset.qf === val);
  });
  wbApplyFilters();
}

function wbSetBrandFilter(brand) {
  _wb.activeBrand = brand;
  _wb.page = 1;
  document.querySelectorAll('.wb-brand-chip').forEach(function(c) {
    var active = (c.textContent.trim().startsWith(brand) && brand) || (brand === '' && c.textContent.trim().startsWith('Semua'));
    c.classList.toggle('active', active);
  });
  document.getElementById('wb-f-brand').value = brand;
  wbApplyFilters();
}

function wbSetAreaFilter(area) {
  if (_wb.activeArea === area) {
    _wb.activeArea = '';
  } else {
    _wb.activeArea = area;
  }
  _wb.page = 1;
  document.getElementById('wb-f-area').value = _wb.activeArea;
  var indicator = document.getElementById('wb-area-filter-active');
  indicator.style.display = _wb.activeArea ? 'inline-flex' : 'none';
  wbRenderAreas(_wb.stores); // re-render to update active card
  wbApplyFilters();
}

function wbClearAreaFilter() {
  wbSetAreaFilter('');
}

function wbApplyFilters() {
  var q      = (document.getElementById('wb-q').value || '').toLowerCase().trim();
  var area   = document.getElementById('wb-f-area').value;
  var brand  = document.getElementById('wb-f-brand').value;
  var status = document.getElementById('wb-f-status').value;

  _wb.filtered = _wb.stores.filter(function(d) {
    if (_wb.qf === 'sub'  && !d.sub) return false;
    if (_wb.qf === 'pend' &&  d.sub) return false;
    if (_wb.qf === 'gap'  && !(d.sub && d.completeBrands < DISPLAY_BRANDS.length)) return false;
    if (area  && d.area !== area)  return false;
    if (q && d.name.toLowerCase().indexOf(q) === -1 && d.code.toLowerCase().indexOf(q) === -1) return false;
    if (status === 'sub'  && !d.sub)  return false;
    if (status === 'pend' &&  d.sub)  return false;
    if (status === 'full' && !(d.sub && d.completeBrands === DISPLAY_BRANDS.length)) return false;
    if (status === 'gap'  && !(d.sub && d.completeBrands < DISPLAY_BRANDS.length))   return false;
    if (brand) {
      var bi = DISPLAY_BRANDS.indexOf(brand);
      if (bi === -1) return true;
      if (!d.sub) return false;
      if (d.perBrand[bi].filled !== 2) return false;
    }
    return true;
  });

  _wb.page = 1;
  document.getElementById('wb-fc').textContent = _wb.filtered.length + ' toko';
  wbRenderTable();
  wbRenderCards();
  wbRenderPagination();
}

// ── Table (desktop) ──────────────────────────────────────────────────
function wbRenderTable() {
  var D    = _wb.filtered;
  var from = (_wb.page - 1) * _wb.pageSize;
  var page = D.slice(from, from + _wb.pageSize);
  var bulan = rakMonthLabel(_wb.month);

  document.getElementById('wb-tbody').innerHTML = page.length === 0
    ? '<tr><td colspan="7" class="era-state-cell"><i data-lucide="inbox"></i> Tidak ada data sesuai filter</td></tr>'
    : page.map(function(d) {
        var statusHtml = d.sub
          ? '<span class="era-badge success"><i data-lucide="check-circle-2" style="width:12px;height:12px"></i> Submit ' + bulan + '</span>'
          : (d.last
              ? '<span class="era-badge warning"><i data-lucide="clock" style="width:12px;height:12px"></i> Belum ' + bulan + '</span>'
              : '<span class="era-badge danger"><i data-lucide="x-circle" style="width:12px;height:12px"></i> Belum Submit</span>');

        var fotoHtml = d.sub
          ? '<div style="display:flex;align-items:center;gap:8px">' +
              '<div style="flex:1;height:6px;border-radius:3px;background:var(--era-ice);position:relative">' +
                '<div style="width:' + Math.min(100, d.pct) + '%;height:100%;border-radius:3px;background:' + wbThresholdColor(d.pct) + '"></div>' +
              '</div>' +
              '<b style="color:' + wbThresholdColor(d.pct) + ';font-size:12px;white-space:nowrap;font-variant-numeric:tabular-nums">' + d.filledSlots + '/' + d.totalSlots + '</b>' +
            '</div>'
          : '<span style="color:var(--era-muted)">—</span>';

        var lengkap = !d.sub
          ? '<span style="color:var(--era-muted)">—</span>'
          : d.completeBrands === DISPLAY_BRANDS.length
            ? '<span class="era-badge success">Lengkap</span>'
            : '<span class="era-badge ' + (d.completeBrands === 0 ? 'danger' : 'warning') + '">' + d.completeBrands + '/' + DISPLAY_BRANDS.length + '</span>';

        return '<tr class="' + (d.sub ? '' : 'row-pending') + '" id="wbrow-' + d.code + '">' +
          '<td class="col-code">' + rakEsc(d.code) + '</td>' +
          '<td><div class="col-store">' + rakEsc(d.name) + '</div><div class="col-area"><i data-lucide="map-pin" style="width:10px;height:10px"></i> ' + rakEsc(d.area) + '</div></td>' +
          '<td>' + statusHtml + '</td>' +
          '<td>' + fotoHtml + '</td>' +
          '<td style="text-align:center">' + lengkap + '</td>' +
          '<td style="color:var(--era-muted);font-size:12px">' + (d.last ? rakFmtDate(d.last) : '—') + '</td>' +
          '<td>' +
            (d.sub
              ? '<button class="era-btn era-btn-ghost era-btn-icon" onclick="wbToggleInspector(\'' + d.code + '\')" title="Lihat foto Wallbay" aria-label="Foto ' + rakEsc(d.name) + '"><i data-lucide="image"></i></button>'
              : '') +
          '</td>' +
        '</tr>';
      }).join('');
  lucide.createIcons();
}

// ── Photo inspector row ──────────────────────────────────────────────
var _wbOpenInspector = null;
function wbToggleInspector(code) {
  var existingRow = document.getElementById('wbinsp-' + code);
  if (existingRow) {
    existingRow.remove();
    _wbOpenInspector = null;
    return;
  }
  // Close previous
  if (_wbOpenInspector) {
    var prev = document.getElementById('wbinsp-' + _wbOpenInspector);
    if (prev) prev.remove();
  }
  _wbOpenInspector = code;

  var store = _wb.stores.filter(function(d) { return d.code === code; })[0];
  if (!store || !store.sub) return;

  var html = '<tr class="wb-photo-row" id="wbinsp-' + code + '"><td colspan="7">' +
    '<div class="wb-photo-inspector">';

  store.perBrand.forEach(function(pb) {
    var thumb1 = pb.url1 ? wbThumbUrl(pb.url1) : '';
    var thumb2 = pb.url2 ? wbThumbUrl(pb.url2) : '';
    var statusCls = pb.filled === 2 ? 'success' : pb.filled === 1 ? 'warning' : 'danger';
    var statusText = pb.filled === 2 ? '✓' : pb.filled + '/2';
    var hasDim = pb.lebar && pb.tinggi;
    var dimText = wbDimText(pb);
    html += '<div class="wb-photo-brand">' +
      '<div class="wb-photo-brand-label">' + rakEsc(pb.brand.substring(0,7)) + '</div>' +
      '<div class="wb-photo-thumbs">';

    // Photo 1
    if (thumb1) {
      html += '<img class="wb-thumb" src="' + thumb1 + '" alt="' + rakEsc(pb.brand) + ' Wallbay 1"' +
        ' onclick="wbOpenPhoto(\'' + encodeURIComponent(pb.url1) + '\',\'' + rakEsc(pb.brand) + ' - Wallbay 1\',\'' + rakEsc(dimText) + '\')"' +
        ' onerror="this.src=\'\';this.className=\'wb-thumb-empty\';this.innerHTML=\'?\';">';
    } else {
      html += '<div class="wb-thumb-empty" title="Foto 1 belum ada"><i data-lucide="image-off" style="width:16px;height:16px"></i></div>';
    }

    // Photo 2
    if (thumb2) {
      html += '<img class="wb-thumb" src="' + thumb2 + '" alt="' + rakEsc(pb.brand) + ' Wallbay 2"' +
        ' onclick="wbOpenPhoto(\'' + encodeURIComponent(pb.url2) + '\',\'' + rakEsc(pb.brand) + ' - Wallbay 2\',\'' + rakEsc(dimText) + '\')"' +
        ' onerror="this.src=\'\';this.className=\'wb-thumb-empty\';">';
    } else {
      html += '<div class="wb-thumb-empty" title="Foto 2 belum ada"><i data-lucide="image-off" style="width:16px;height:16px"></i></div>';
    }

    html += '</div><span class="wb-photo-status ' + statusCls + '">' + statusText + '</span>' +
      (hasDim ? '<span class="wb-photo-dim">' + rakEsc(pb.lebar + '×' + pb.tinggi) + '</span>' : '') +
      '</div>';
  });

  html += '</div></td></tr>';

  var storeRow = document.getElementById('wbrow-' + code);
  if (storeRow) storeRow.insertAdjacentHTML('afterend', html);
  lucide.createIcons();
}

// ── Open photo (lightbox / bottom sheet) ────────────────────────────
function wbOpenPhoto(encodedUrl, label, dimText) {
  var url = decodeURIComponent(encodedUrl);
  var thumb = wbThumbUrl(url) || url;
  if (window.innerWidth < 768) {
    document.getElementById('wb-sheet-label').textContent = label;
    document.getElementById('wb-sheet-img').src = thumb;
    document.getElementById('wb-sheet-dim').textContent = dimText || '';
    document.getElementById('wb-sheet').classList.add('open');
    document.body.style.overflow = 'hidden';
  } else {
    document.getElementById('wb-lightbox-img').src = thumb;
    document.getElementById('wb-lightbox-info').innerHTML =
      label + (dimText ? ' · <b>' + rakEsc(dimText) + '</b>' : '') +
      ' · <a href="' + wbViewUrl(url) + '" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline">Buka di Drive ↗</a>';
    document.getElementById('wb-lightbox').classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function wbLightboxClose(e) {
  if (e && e.target !== document.getElementById('wb-lightbox') && e.target !== document.getElementById('wb-lightbox-close') && !document.getElementById('wb-lightbox-close').contains(e.target)) return;
  document.getElementById('wb-lightbox').classList.remove('open');
  document.body.style.overflow = '';
}

function wbSheetClose() {
  document.getElementById('wb-sheet').classList.remove('open');
  document.body.style.overflow = '';
}

// ESC to close
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') {
    wbSheetClose();
    document.getElementById('wb-lightbox').classList.remove('open');
    document.body.style.overflow = '';
  }
});

// ── Mobile cards ─────────────────────────────────────────────────────
function wbRenderCards() {
  var D    = _wb.filtered;
  var from = (_wb.page - 1) * _wb.pageSize;
  var page = D.slice(from, from + _wb.pageSize);
  var bulan = rakMonthLabel(_wb.month);

  document.getElementById('wb-card-list').innerHTML = page.length === 0
    ? '<div class="era-empty" style="padding:40px 16px;text-align:center;color:var(--era-muted)"><i data-lucide="inbox"></i><br>Tidak ada data</div>'
    : page.map(function(d) {
        var statusHtml = d.sub
          ? '<span class="era-badge success" style="font-size:11px">Submit ' + bulan + '</span>'
          : '<span class="era-badge ' + (d.last ? 'warning' : 'danger') + '" style="font-size:11px">Belum Submit</span>';

        var pctColor = d.sub ? wbThresholdColor(d.pct) : 'var(--era-muted)';
        var pctText  = d.sub ? d.pct + '%' : '—';

        // Photo thumbnails (mobile: compact)
        var thumbsHtml = '';
        if (d.sub) {
          thumbsHtml = '<div class="wb-store-photo-grid">' +
            d.perBrand.map(function(pb) {
              var thumb1 = pb.url1 ? wbThumbUrl(pb.url1) : '';
              var thumb2 = pb.url2 ? wbThumbUrl(pb.url2) : '';
              var hasDim = pb.lebar && pb.tinggi;
              var dimText = wbDimText(pb);
              return '<div>' +
                '<div class="wb-store-photo-brand-label">' + rakEsc(pb.brand.substring(0,6)) + '</div>' +
                '<div class="wb-store-photo-thumbs">' +
                  (thumb1 ? '<img class="wb-thumb" src="' + thumb1 + '" alt="' + rakEsc(pb.brand) + ' 1" style="width:40px;height:40px" onclick="wbOpenPhoto(\'' + encodeURIComponent(pb.url1) + '\',\'' + rakEsc(pb.brand) + ' - Wallbay 1\',\'' + rakEsc(dimText) + '\')">'
                           : '<div class="wb-thumb-empty" style="width:40px;height:40px"><i data-lucide="image-off" style="width:12px;height:12px"></i></div>') +
                  (thumb2 ? '<img class="wb-thumb" src="' + thumb2 + '" alt="' + rakEsc(pb.brand) + ' 2" style="width:40px;height:40px" onclick="wbOpenPhoto(\'' + encodeURIComponent(pb.url2) + '\',\'' + rakEsc(pb.brand) + ' - Wallbay 2\',\'' + rakEsc(dimText) + '\')">'
                           : '<div class="wb-thumb-empty" style="width:40px;height:40px"><i data-lucide="image-off" style="width:12px;height:12px"></i></div>') +
                '</div>' +
                (hasDim ? '<div class="wb-store-photo-dim">' + rakEsc(pb.lebar + '×' + pb.tinggi) + '</div>' : '') +
              '</div>';
            }).join('') +
          '</div>';
        }

        return '<div class="wb-store-card" id="wbcard-' + d.code + '">' +
          '<div class="wb-store-card-head" onclick="wbToggleCard(\'' + d.code + '\')" role="button" aria-expanded="false">' +
            '<div class="wb-store-card-info">' +
              '<div class="wb-store-card-name">' + rakEsc(d.name) + '</div>' +
              '<div class="wb-store-card-meta"><code>' + rakEsc(d.code) + '</code> · ' + rakEsc(d.area) + '</div>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">' +
              statusHtml +
              '<span class="wb-store-card-pct" style="color:' + pctColor + '">' + pctText + '</span>' +
            '</div>' +
            '<i data-lucide="chevron-down" style="width:16px;height:16px;color:var(--era-muted);flex-shrink:0;margin-left:4px"></i>' +
          '</div>' +
          '<div class="wb-store-card-body">' +
            (d.last ? '<div style="font-size:11px;color:var(--era-muted);margin-bottom:8px">Last submit: ' + rakFmtDate(d.last) + '</div>' : '') +
            (d.sub
              ? '<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span>Pemenuhan foto</span><b style="color:' + pctColor + '">' + d.filledSlots + '/' + d.totalSlots + ' (' + d.pct + '%)</b></div>' +
                '<div style="height:6px;border-radius:3px;background:var(--era-ice)">' +
                  '<div style="width:' + Math.min(100, d.pct) + '%;height:100%;border-radius:3px;background:' + pctColor + '"></div>' +
                '</div></div>'
              : '') +
            thumbsHtml +
          '</div>' +
        '</div>';
      }).join('');
  lucide.createIcons();
}

function wbToggleCard(code) {
  var card = document.getElementById('wbcard-' + code);
  if (!card) return;
  card.classList.toggle('expanded');
  var expanded = card.classList.contains('expanded');
  card.querySelector('[role="button"]').setAttribute('aria-expanded', expanded);
  lucide.createIcons();
}

// ── Pagination ───────────────────────────────────────────────────────
function wbRenderPagination() {
  var total = _wb.filtered.length;
  var pages = Math.ceil(total / _wb.pageSize);
  if (pages <= 1) {
    document.getElementById('wb-pagination').innerHTML = '';
    document.getElementById('wb-pagination-mobile').innerHTML = '';
    return;
  }
  var html = '';
  var cur = _wb.page;
  for (var i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || (i >= cur - 1 && i <= cur + 1)) {
      html += '<button class="wb-page-btn' + (i === cur ? ' active' : '') + '" onclick="wbGoPage(' + i + ')">' + i + '</button>';
    } else if (i === cur - 2 || i === cur + 2) {
      html += '<span class="wb-page-btn" style="cursor:default;border:none">…</span>';
    }
  }
  document.getElementById('wb-pagination').innerHTML = html;
  document.getElementById('wb-pagination-mobile').innerHTML = html.replace(/wb-page-btn/g, 'wb-page-btn');
}

function wbGoPage(p) {
  _wb.page = p;
  wbRenderTable();
  wbRenderCards();
  wbRenderPagination();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Belum toggle ─────────────────────────────────────────────────────
function wbToggleBelum() {
  var body = document.getElementById('wb-belum-body');
  var toggle = document.getElementById('wb-belum-toggle');
  var icon = document.getElementById('wb-belum-icon');
  var open = body.classList.toggle('open');
  toggle.setAttribute('aria-expanded', open);
  icon.setAttribute('data-lucide', open ? 'chevron-up' : 'chevron-down');
  lucide.createIcons();
}

// ── Export Excel ─────────────────────────────────────────────────────
function wbExportExcel() {
  var D = _wb.filtered;
  if (!D.length) { EraUI && EraUI.toast && EraUI.toast('Tidak ada data untuk diexport.'); return; }
  var bulan = rakMonthLabel(_wb.month);

  var rows = D.map(function(d) {
    var o = {
      'Plant Code': d.code, 'Store Name': d.name, 'Area': d.area,
      'Status': (d.sub ? 'Sudah Submit ' : 'Belum Submit ') + bulan,
      'Last Submit': d.last ? rakFmtDate(d.last) : '',
      'Slot Foto Terisi': d.sub ? d.filledSlots : '',
      'Total Slot': d.sub ? d.totalSlots : '',
      'Pemenuhan (%)': d.sub ? d.pct : '',
      'Brand Lengkap': d.sub ? d.completeBrands + '/' + DISPLAY_BRANDS.length : ''
    };
    d.perBrand.forEach(function(pb) {
      o[pb.brand + ' Wallbay'] = d.sub ? pb.filled + '/2' : '';
    });
    return o;
  });

  var wb = typeof XLSX !== 'undefined' ? XLSX.utils.book_new() : null;
  if (!wb) { alert('XLSX library tidak tersedia.'); return; }
  var ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = Object.keys(rows[0]).map(function(k) { return { wch: Math.max(k.length + 2, 12) }; });
  XLSX.utils.book_append_sheet(wb, ws, 'Wallbay');
  var now = new Date(), ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  XLSX.writeFile(wb, 'ERA-PLANOGRAM-WALLBAY_' + bulan.toUpperCase().replace(/\s+/g, '-') + '_' + ymd + '.xlsx');
}

// ── Cari Toko per Brand ───────────────────────────────────────────────
function wbPopulateDeviceBrandSelect() {
  var sel = document.getElementById('wb-devicebrand-select');
  if (!sel || sel.options.length > 1) return; // populate once
  sel.innerHTML = '<option value="">Pilih brand…</option>' +
    DISPLAY_BRANDS.map(function(b) { return '<option value="' + rakEsc(b) + '">' + rakEsc(b) + '</option>'; }).join('');
  sel.addEventListener('change', wbRenderDeviceBrand);
}

function wbDimText(pb) {
  if (pb.lebar && pb.tinggi) return pb.lebar + ' × ' + pb.tinggi + ' cm';
  if (pb.lebar) return 'L: ' + pb.lebar + ' cm';
  if (pb.tinggi) return 'T: ' + pb.tinggi + ' cm';
  return 'Ukuran belum diisi';
}

function wbRenderDeviceBrand() {
  var sel = document.getElementById('wb-devicebrand-select');
  var brand = sel ? sel.value : '';
  var listEl = document.getElementById('wb-devicebrand-list');
  var countEl = document.getElementById('wb-devicebrand-count');

  if (!brand) {
    listEl.innerHTML = '<div class="era-state-cell" id="wb-devicebrand-empty">Pilih brand di atas untuk melihat daftar toko yang sudah submit foto Wallbay brand tersebut, lengkap dengan ukuran (lebar × tinggi).</div>';
    countEl.textContent = '';
    return;
  }

  var matches = _wb.stores
    .map(function(d) { return { store: d, pb: d.perBrand.filter(function(x) { return x.brand === brand; })[0] }; })
    .filter(function(x) { return x.pb && x.pb.filled > 0; })
    .sort(function(a, b) { return b.pb.filled - a.pb.filled || a.store.name.localeCompare(b.store.name); });

  countEl.textContent = matches.length + ' toko';

  if (!matches.length) {
    listEl.innerHTML = '<div class="era-state-cell">Belum ada toko yang submit foto Wallbay brand ' + rakEsc(brand) + '.</div>';
    return;
  }

  listEl.innerHTML = matches.map(function(x) {
    var d = x.store, pb = x.pb;
    var cls = pb.filled === 2 ? 'success' : 'warning';
    return '<div class="wb-belum-item">' +
      '<div class="wb-belum-item-info">' +
        '<div class="wb-belum-item-name">' + rakEsc(d.name) + '</div>' +
        '<div class="wb-belum-item-meta"><code>' + rakEsc(d.code) + '</code> · ' + rakEsc(d.area) + ' · ' + rakEsc(wbDimText(pb)) + '</div>' +
      '</div>' +
      '<span class="era-badge ' + cls + '">' + pb.filled + '/2 foto</span>' +
    '</div>';
  }).join('');
}

function wbExportBrandExcel() {
  var sel = document.getElementById('wb-devicebrand-select');
  var brand = sel ? sel.value : '';
  if (!brand) { EraUI && EraUI.toast && EraUI.toast('Pilih brand terlebih dahulu.'); return; }

  var matches = _wb.stores
    .map(function(d) { return { store: d, pb: d.perBrand.filter(function(x) { return x.brand === brand; })[0] }; })
    .filter(function(x) { return x.pb && x.pb.filled > 0; })
    .sort(function(a, b) { return b.pb.filled - a.pb.filled || a.store.name.localeCompare(b.store.name); });

  if (!matches.length) { EraUI && EraUI.toast && EraUI.toast('Belum ada toko yang submit foto Wallbay brand ' + brand + '.'); return; }

  var rows = matches.map(function(x) {
    var d = x.store, pb = x.pb;
    return {
      'Plant Code': d.code, 'Store Name': d.name, 'Area': d.area,
      'Lebar (cm)': pb.lebar || '', 'Tinggi (cm)': pb.tinggi || '',
      'Foto Terisi': pb.filled + '/2', 'Last Submit': d.last ? rakFmtDate(d.last) : ''
    };
  });

  var wbk = typeof XLSX !== 'undefined' ? XLSX.utils.book_new() : null;
  if (!wbk) { alert('XLSX library tidak tersedia.'); return; }
  var ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = Object.keys(rows[0]).map(function(k) { return { wch: Math.max(k.length + 2, 12) }; });
  XLSX.utils.book_append_sheet(wbk, ws, brand.replace(/[^a-zA-Z0-9]/g, '-').slice(0, 28));
  var now = new Date(), ymd = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  XLSX.writeFile(wbk, 'ERA-WALLBAY-BRAND-' + brand.replace(/[^a-zA-Z0-9]/g, '-') + '_' + ymd + '.xlsx');
}

/* ── Export PDF: foto + ukuran per brand (lintas toko) ───────────────── */
var _WB_PDF_W = 1920, _WB_PDF_H = 1080, _WB_PDF_BLUE = '#0a4fb0';

function _wbPdfRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function _wbPdfLoadImg(url) {
  return new Promise(function(resolve) {
    var BACKOFFS = [1500, 3000];
    function tryLoad(attempt) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var tid = setTimeout(function() { resolve(null); }, 25000);
      img.onload  = function() { clearTimeout(tid); resolve(img); };
      img.onerror = function() {
        clearTimeout(tid);
        if (attempt < BACKOFFS.length) setTimeout(function() { tryLoad(attempt + 1); }, BACKOFFS[attempt]);
        else resolve(null);
      };
      img.src = url;
    }
    tryLoad(0);
  });
}

function _wbPdfLoadImagesThrottled(tasks, concurrency, onProgress) {
  var queue = tasks.slice();
  var done = 0;
  function worker() {
    var t = queue.shift();
    if (!t) return Promise.resolve();
    return _wbPdfLoadImg(t.url).then(function(img) {
      t.item[t.slot] = img;
      done++;
      if (onProgress) onProgress(done, tasks.length);
      return new Promise(function(r) { setTimeout(r, 150); }).then(worker);
    });
  }
  var workers = [];
  for (var i = 0; i < concurrency; i++) workers.push(worker());
  return Promise.all(workers);
}

function _wbPdfCover(ctx, img, x, y, w, h) {
  var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  var scale = Math.max(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * scale) / 2, y + (h - ih * scale) / 2, iw * scale, ih * scale);
}

function _wbPdfBuildPage(items, brand, pageNum, totalPages) {
  var FONT = 'Inter, -apple-system, "Segoe UI", Arial, sans-serif';
  var COLS = 3, GAP = 12, PAD = 24, titleH = 64, HEAD = 64;

  var canvas = document.createElement('canvas');
  canvas.width = _WB_PDF_W; canvas.height = _WB_PDF_H;
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = '#eef2f7'; ctx.fillRect(0, 0, _WB_PDF_W, _WB_PDF_H);

  var months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var now = new Date();
  var monthLabel = months[now.getMonth()] + ' ' + now.getFullYear();
  var pgSuffix = totalPages > 1 ? '  (' + pageNum + '/' + totalPages + ')' : '';
  var title = 'Foto Wallbay — ' + brand + pgSuffix;

  ctx.font = '800 30px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  var tw = Math.min(_WB_PDF_W - 60, Math.round(ctx.measureText(title).width) + 100);
  _wbPdfRoundRect(ctx, (_WB_PDF_W - tw) / 2, PAD, tw, titleH, 12);
  ctx.fillStyle = _WB_PDF_BLUE; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(title, _WB_PDF_W / 2, PAD + titleH / 2 + 1, tw - 40);
  ctx.font = '600 20px ' + FONT; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.fillText(monthLabel, _WB_PDF_W - PAD - 10, PAD + titleH / 2 + 1);

  var rows = Math.ceil(items.length / COLS);
  var gridTop = PAD + titleH + 12, gridBot = _WB_PDF_H - PAD - 10;
  var fh = Math.floor((gridBot - gridTop - (rows - 1) * GAP) / rows);
  var fw = Math.floor((_WB_PDF_W - 2 * PAD - (COLS - 1) * GAP) / COLS);
  var photoAreaH = fh - HEAD, vertPad = 8;
  var photoH = photoAreaH - vertPad * 2;
  var photoW = Math.floor(photoH * 3 / 4);
  var horizGap = 10, totalPhotoW = photoW * 2 + horizGap;
  if (totalPhotoW > fw - 8) { photoW = Math.floor((fw - 8 - horizGap) / 2); photoH = Math.floor(photoW * 4 / 3); totalPhotoW = photoW * 2 + horizGap; }

  items.forEach(function(item, i) {
    var rowIdx = Math.floor(i / COLS), col = i % COLS;
    var inRow = Math.min(COLS, items.length - rowIdx * COLS);
    var rowW = inRow * fw + (inRow - 1) * GAP;
    var x = Math.round((_WB_PDF_W - rowW) / 2 + col * (fw + GAP));
    var y = gridTop + rowIdx * (fh + GAP);

    _wbPdfRoundRect(ctx, x, y, fw, fh, 10); ctx.fillStyle = _WB_PDF_BLUE; ctx.fill();

    ctx.font = '700 17px ' + FONT; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(item.storeName.toUpperCase(), x + fw / 2, y + 18, fw - 20);
    ctx.font = '600 13px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.fillText(item.plantCode, x + fw / 2, y + 36, fw - 20);
    ctx.font = '600 14px ' + FONT; ctx.fillStyle = item.ukuran ? '#7dd3fc' : 'rgba(255,255,255,.4)';
    ctx.fillText(item.ukuran || 'Ukuran belum diisi', x + fw / 2, y + 54, fw - 20);

    var photoY = y + HEAD + vertPad;
    var photo1X = x + Math.floor((fw - totalPhotoW) / 2);
    var photo2X = photo1X + photoW + horizGap;

    [[photo1X, item.img1, 'Foto 1'], [photo2X, item.img2, 'Foto 2']].forEach(function(slot) {
      var px = slot[0], pimg = slot[1], plabel = slot[2];
      ctx.save();
      _wbPdfRoundRect(ctx, px, photoY, photoW, photoH, 6); ctx.clip();
      if (pimg) {
        _wbPdfCover(ctx, pimg, px, photoY, photoW, photoH);
      } else {
        ctx.fillStyle = '#1e3a8a'; ctx.fillRect(px, photoY, photoW, photoH);
        ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.font = '500 12px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(plabel, px + photoW / 2, photoY + photoH / 2);
      }
      ctx.restore();
    });
  });

  return canvas;
}

async function wbExportBrandPdf() {
  if (!window.jspdf) { EraUI && EraUI.toast && EraUI.toast('⚠️ Pustaka PDF belum termuat. Muat ulang halaman.'); return; }
  var sel = document.getElementById('wb-devicebrand-select');
  var brand = sel ? sel.value : '';
  if (!brand) { EraUI && EraUI.toast && EraUI.toast('Pilih brand terlebih dahulu.'); return; }

  var matches = _wb.stores
    .map(function(d) { return { store: d, pb: d.perBrand.filter(function(x) { return x.brand === brand; })[0] }; })
    .filter(function(x) { return x.pb && (x.pb.url1 || x.pb.url2); })
    .sort(function(a, b) { return b.pb.filled - a.pb.filled || a.store.name.localeCompare(b.store.name); });

  if (!matches.length) { EraUI && EraUI.toast && EraUI.toast('Belum ada foto Wallbay untuk brand ' + brand + '.'); return; }

  var btn = document.getElementById('wb-devicebrand-pdf');
  var origHtml = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Memproses…'; }

  try {
    var items = matches.map(function(x) {
      var d = x.store, pb = x.pb;
      var ukuran = (pb.lebar && pb.tinggi) ? (pb.lebar + ' × ' + pb.tinggi + ' cm') : '';
      return {
        storeName: d.name, plantCode: d.code, ukuran: ukuran,
        url1: pb.url1 || '', url2: pb.url2 || '', img1: null, img2: null
      };
    });

    var tasks = [];
    items.forEach(function(item) {
      if (item.url1) { var f1 = wbPhotoFileId(item.url1); if (f1) tasks.push({ item: item, slot: 'img1', url: 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(f1) + '=w800' }); }
      if (item.url2) { var f2 = wbPhotoFileId(item.url2); if (f2) tasks.push({ item: item, slot: 'img2', url: 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(f2) + '=w800' }); }
    });

    await _wbPdfLoadImagesThrottled(tasks, 4, function(done, total) {
      if (btn) btn.innerHTML = '⏳ Memuat foto ' + done + '/' + total + '…';
    });

    var PER_PAGE = 6;
    var pages = [];
    for (var i = 0; i < items.length; i += PER_PAGE) pages.push(items.slice(i, i + PER_PAGE));
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'px', format: [_WB_PDF_W, _WB_PDF_H], compress: true });
    for (var p = 0; p < pages.length; p++) {
      var c = _wbPdfBuildPage(pages[p], brand, p + 1, pages.length);
      if (p > 0) doc.addPage();
      doc.addImage(c.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, _WB_PDF_W, _WB_PDF_H);
    }
    var d = new Date();
    var ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    doc.save('ERA-WALLBAY-FOTO-' + brand.replace(/[^a-zA-Z0-9]/g, '-') + '-' + ymd + '.pdf');

    var gagal = tasks.filter(function(t) { return !t.item[t.slot]; }).length;
    EraUI && EraUI.toast && EraUI.toast('✅ PDF berhasil diunduh (' + pages.length + ' hal.)' + (gagal ? ' · ' + gagal + ' foto gagal dimuat' : ''));
  } catch (err) {
    EraUI && EraUI.toast && EraUI.toast('⚠️ Export PDF gagal: ' + err.message);
    console.error(err);
  }

  if (btn) { btn.disabled = false; btn.innerHTML = origHtml; if (window.lucide) window.lucide.createIcons(); }
}
