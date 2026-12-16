// assets/js/ldu.js v2 — ERA-PLANOGRAM LDU Monitoring
// Requires: config.js, era-ui.js, Chart.js, xlsx.js

'use strict';

/* ── STATE ── */
var _lduAllData      = [];
var _lduFilteredData = [];
var _lduViewMode     = 'summary';
var _lduActiveMonth  = '';
var _lduAvailMonths  = [];
var _lduStoreAreas   = {};
var _lduActiveQF     = '';      // quick filter
var _lduPage         = 1;
var _lduPageSize     = 25;
var _lduTrendChart   = null;
var _lduDonutChart   = null;
var _lduToastTimer;
var _lduShowNA       = false;   // show 0/0 brands

/* ── HELPERS ── */
function lduFmt(n)  { return n == null ? '—' : Number(n).toLocaleString('id-ID'); }
function lduEsc(s)  { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function lduSemType(pct) {
  if (pct == null || isNaN(pct)) return 'muted';
  if (pct >= 90) return 'success';
  if (pct >= 50) return 'warning';
  return 'danger';
}
function lduMonthLabel(ym) {
  if (!ym) return '';
  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var p = String(ym).split('-');
  return p.length === 2 ? (months[parseInt(p[1],10)-1] + ' ' + p[0]) : ym;
}
function lduRowSubmitMonth(row) {
  var v = row['Submit_Month'];
  if (!v) return '';
  var d = new Date(v);
  if (isNaN(d.getTime())) return String(v).trim();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
}
function lduSubmittedThisMonth(row) {
  if (_lduActiveMonth) return row['Status'] === 'Submitted' && lduRowSubmitMonth(row) === _lduActiveMonth;
  var last = row['Last Submit'];
  if (!last || last === '-') return false;
  var d = new Date(last);
  if (isNaN(d.getTime())) d = new Date(String(last).replace(/(\d{2}) (\w{3}) (\d{4})/, '$2 $1 $3'));
  if (isNaN(d.getTime())) return false;
  var windowStart = new Date(CONFIG.SUBMIT_WINDOW_START);
  return d >= windowStart;
}
function lduNoFotoThisMonth(row) {
  if (!lduSubmittedThisMonth(row)) return false;
  var FOTO_RE = /_(LDU2?|Wallbay2?)_Foto$/;
  for (var k in row) { if (FOTO_RE.test(k) && row[k]) return false; }
  return true;
}
function lduGetSubmitPeriod(lastSubmitVal) {
  if (!lastSubmitVal || lastSubmitVal === '-') return 'never';
  var d = new Date(lastSubmitVal);
  if (isNaN(d.getTime())) d = new Date(String(lastSubmitVal).replace(/(\d{2}) (\w{3}) (\d{4})/, '$2 $1 $3'));
  if (isNaN(d.getTime())) return 'never';
  var now = new Date();
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return 'this_month';
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()-1) return 'last_month';
  return 'older';
}
function lduToast(msg) {
  var el = document.getElementById('era-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(_lduToastTimer);
  _lduToastTimer = setTimeout(function() { el.hidden = true; }, 4000);
}
function lduFotoCount(row) {
  if (!lduSubmittedThisMonth(row)) return 0;
  var FOTO_RE = /_(LDU2?|Wallbay2?)_Foto$/;
  var n = 0;
  for (var k in row) { if (FOTO_RE.test(k) && row[k]) n++; }
  return n;
}

/* ── FETCH ── */
function lduFetch() {
  /* Daftar toko tutup (sheet CLOSED_STORE, dikelola di Reminder Settings).
     Kalau gagal dimuat, dashboard tetap tampil tanpa filter. */
  var closedReq = fetch(CONFIG.API_URL + '?action=getReminderSettings')
    .then(function(r) { return r.json(); })
    .then(function(j) {
      var set = {};
      (j.closedList || []).forEach(function(o) {
        var pc = String(o.plant_code || '').trim().toUpperCase();
        if (pc) set[pc] = true;
      });
      return set;
    })
    .catch(function() { return {}; });

  Promise.all([fetch(CONFIG.API_URL).then(function(r) { return r.json(); }), closedReq])
    .then(function(res) {
      var j = res[0], closed = res[1];
      if (j.status !== 'success' || !Array.isArray(j.data)) throw new Error(j.message || 'API error');

      /* Sembunyikan toko yang sudah tutup */
      j.data = j.data.filter(function(d) {
        return !closed[String(d['Plant Code'] || '').trim().toUpperCase()];
      });
      _lduActiveMonth = j.activeMonth || _lduActiveMonth;
      _lduAvailMonths = j.availableMonths || [];

      /* Inject area */
      j.data.forEach(function(d) { d['Area'] = _lduStoreAreas[d['Plant Code']] || ''; });

      _lduAllData = j.data;

      /* Update period label */
      var pl = document.getElementById('ldu-period-label');
      if (pl && _lduActiveMonth) pl.textContent = lduMonthLabel(_lduActiveMonth);
      var ps = document.getElementById('ldu-period-sub');
      if (ps && _lduActiveMonth) ps.textContent = 'Periode ' + lduMonthLabel(_lduActiveMonth);

      /* Timestamp */
      var ts = document.getElementById('ldu-timestamp');
      if (ts) {
        var d = j.lastUpdated ? new Date(j.lastUpdated) : new Date();
        ts.textContent = d.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}) +
          (_lduActiveMonth ? ' · ' + lduMonthLabel(_lduActiveMonth) : '');
      }

      /* Populate area filter */
      lduPopulateArea(j.data);
      lduPopulateDeviceBrandSelect();

      /* Render all sections */
      lduRenderKPI(j.data);
      lduRenderBrands(j.data);
      lduRenderTrend(j.data, j.availableMonths || []);
      lduRenderTopStores(j.data);
      lduRenderDonut(j.data);
      lduRenderBelum(j.data);
      lduRenderDeviceBrand();
      lduApplyFilters();
    })
    .catch(function(err) {
      console.error('ldu fetch error:', err);
      var ts = document.getElementById('ldu-timestamp');
      if (ts) ts.textContent = 'Gagal memuat data';
      lduToast('Gagal memuat data: ' + err.message);
    });
}

/* ── KPI CARDS ── */
function lduRenderKPI(data) {
  var el = document.getElementById('ldu-kpi-grid');
  if (!el) return;

  var total      = data.length;
  var submitKum  = data.filter(function(d) { return d['Status'] === 'Submitted'; }).length;
  var submitBulan= data.filter(lduSubmittedThisMonth).length;
  var pctKum     = total > 0 ? Math.round(submitKum/total*100) : null;
  var pctBulan   = total > 0 ? Math.round(submitBulan/total*100) : null;
  var totalLDU   = data.reduce(function(s,d) { return s + CONFIG.calcTotalLDU(d); }, 0);

  var totalRusak = 0;
  var tokoRusak  = 0;
  data.forEach(function(d) {
    var r = 0;
    Object.keys(d).forEach(function(k) { if (k.endsWith('_Rusak')) { var v = parseInt(d[k])||0; totalRusak+=v; r+=v; } });
    if (r > 0) tokoRusak++;
  });

  var typeKum   = lduSemType(pctKum);
  var typeBulan = lduSemType(pctBulan);

  var bulanLabel = _lduActiveMonth ? lduMonthLabel(_lduActiveMonth) :
    new Date().toLocaleDateString('id-ID',{month:'long',year:'numeric'});

  el.innerHTML =
    /* Kumulatif */
    '<div class="ldu-kpi">' +
      '<div class="ldu-kpi-label"><i data-lucide="layers"></i>Submission Kumulatif</div>' +
      '<div class="ldu-kpi-value">' + lduFmt(submitKum) + '<span class="ldu-kpi-denom">/' + lduFmt(total) + '</span></div>' +
      '<div class="ldu-kpi-sub">' + (pctKum!=null?pctKum:'N/A') + '% · ' + (total-submitKum) + ' toko belum pernah submit</div>' +
      '<div class="ldu-kpi-bar"><div class="ldu-kpi-bar-fill ' + typeKum + '" style="width:' + (pctKum||0) + '%"></div></div>' +
    '</div>' +

    /* Bulan ini */
    '<div class="ldu-kpi">' +
      '<div class="ldu-kpi-label"><i data-lucide="calendar-check"></i>Submit ' + lduEsc(bulanLabel) + '</div>' +
      '<div class="ldu-kpi-value">' + lduFmt(submitBulan) + '<span class="ldu-kpi-denom">/' + lduFmt(total) + '</span></div>' +
      '<div class="ldu-kpi-sub">' + (pctBulan!=null?pctBulan:'N/A') + '% · ' + (total-submitBulan) + ' belum submit bulan ini</div>' +
      '<div class="ldu-kpi-bar"><div class="ldu-kpi-bar-fill ' + typeBulan + '" style="width:' + (pctBulan||0) + '%"></div></div>' +
    '</div>' +

    /* Total LDU */
    '<div class="ldu-kpi">' +
      '<div class="ldu-kpi-label"><i data-lucide="smartphone"></i>Total Unit LDU</div>' +
      '<div class="ldu-kpi-value">' + lduFmt(totalLDU) + '</div>' +
      '<div class="ldu-kpi-sub">Dari ' + submitKum + ' toko yang sudah submit</div>' +
    '</div>' +

    /* Unit Rusak — clickable */
    '<a href="issues.html" class="ldu-kpi danger-card" style="display:block;text-decoration:none">' +
      '<div class="ldu-kpi-label"><i data-lucide="triangle-alert"></i>Unit Rusak</div>' +
      '<div class="ldu-kpi-value">' + lduFmt(totalRusak) + '</div>' +
      '<div class="ldu-kpi-sub">' + tokoRusak + ' toko ada device rusak → lihat Issues</div>' +
    '</a>';

  if (window.lucide) window.lucide.createIcons();
}

/* ── BRAND COMPLIANCE ── */
var _lduBrandData = [];
function lduRenderBrands(data) {
  /* Calculate per brand */
  _lduBrandData = CONFIG.BRAND_TOKO.map(function(brand) {
    var rows  = data.filter(function(d) { return CONFIG.detectBrandToko(d['Store Name']) === brand; });
    var total = rows.length;
    var subm  = rows.filter(lduSubmittedThisMonth).length;
    var pct   = total > 0 ? Math.round(subm/total*100) : null;
    return { brand: brand, total: total, subm: subm, pct: pct,
             color: CONFIG.BRAND_TOKO_COLORS[brand] || '#64748b',
             hasEligible: total > 0 };
  });

  var withEligible    = _lduBrandData.filter(function(b) { return b.hasEligible; });
  var withoutEligible = _lduBrandData.filter(function(b) { return !b.hasEligible; });

  var naBtn = document.getElementById('ldu-na-btn');
  if (naBtn) {
    naBtn.hidden = withoutEligible.length === 0;
    var txt = document.getElementById('ldu-na-btn-text');
    if (txt) txt.textContent = (_lduShowNA ? 'Sembunyikan' : 'Tampilkan') +
      ' ' + withoutEligible.length + ' brand tanpa toko eligible';
  }

  var toRender = _lduShowNA ? _lduBrandData : withEligible;
  lduPaintBrands(toRender);
}

function lduPaintBrands(list) {
  var el = document.getElementById('ldu-brand-list');
  if (!el) return;

  if (list.length === 0) {
    el.innerHTML = '<div class="ldu-state-cell">Semua brand memiliki toko eligible.</div>';
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  el.innerHTML = list.map(function(b) {
    var pct   = b.pct;
    var type  = pct == null ? 'muted' : lduSemType(pct);
    var fillW = pct == null ? 0 : pct;
    var pctTxt = pct == null ? 'N/A' : (pct + '%');
    var countTxt = pct == null ? '—' : (b.subm + ' / ' + b.total + ' toko');

    return '<div class="ldu-brand-row">' +
      '<div class="ldu-brand-name">' +
        '<div class="ldu-brand-dot" style="background:' + b.color + '"></div>' +
        lduEsc(b.brand) +
        (pct == null ? ' <span class="ldu-period-badge muted" style="font-size:11px;padding:1px 7px">Tidak ada toko</span>' : '') +
      '</div>' +
      '<div class="ldu-brand-track"><div class="ldu-brand-fill" style="width:' + fillW + '%;background:' + b.color + '"></div></div>' +
      '<div class="ldu-brand-pct ' + type + '">' + pctTxt + '</div>' +
      '<div class="ldu-brand-count">' + countTxt + '</div>' +
    '</div>';
  }).join('');

  if (window.lucide) window.lucide.createIcons();
}

function lduToggleNA() {
  _lduShowNA = !_lduShowNA;
  lduRenderBrands(_lduAllData);
}

/* ── TREND CHART ── */
function lduRenderTrend(data, availMonths) {
  var trendWrap  = document.getElementById('ldu-trend-wrap');
  var trendEmpty = document.getElementById('ldu-trend-empty');
  var trendSub   = document.getElementById('ldu-trend-sub');
  var canvas     = document.getElementById('ldu-trend-canvas');

  /* Need ≥2 months to draw a meaningful trend from real data */
  if (!availMonths || availMonths.length < 2) {
    if (trendWrap)  trendWrap.style.display  = 'none';
    if (trendEmpty) trendEmpty.hidden = false;
    if (trendSub)   trendSub.textContent = 'Data historis tidak tersedia';
    return;
  }

  if (trendWrap)  trendWrap.style.display  = '';
  if (trendEmpty) trendEmpty.hidden = true;

  /* Use availableMonths as x-axis labels; for each month, we know
     how many rows are submitted (data contains current month only —
     so we can only plot the current period point exactly; earlier
     months we approximate from Submit_Month column where present). */
  var months = availMonths.slice().reverse(); /* oldest first */
  var labels  = months.map(lduMonthLabel);
  var vals = months.map(function(m) {
    var total = data.length;
    if (total === 0) return null;
    var subm = data.filter(function(d) {
      return d['Status'] === 'Submitted' && lduRowSubmitMonth(d) === m;
    }).length;
    /* For months where row still shows current-month submit, the count
       for that month's data may undercount old periods — we mark null for
       all months except activeMonth to avoid misleading data. */
    if (m !== _lduActiveMonth) return null;
    return Math.round(subm/total*100);
  });

  /* If only the active month has a value, we cannot draw a line.
     Show a single dot version or hide — we hide to stay honest. */
  var nonNull = vals.filter(function(v) { return v != null; });
  if (nonNull.length < 2) {
    if (trendWrap)  trendWrap.style.display  = 'none';
    if (trendEmpty) trendEmpty.hidden = false;
    if (trendSub)   trendSub.textContent = 'Data historis tidak tersedia';
    return;
  }

  if (trendSub) trendSub.textContent = months.length + ' periode terakhir · data aktual';

  if (_lduTrendChart) { _lduTrendChart.destroy(); _lduTrendChart = null; }
  _lduTrendChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Compliance %',
        data: vals,
        borderColor: '#0078D4',
        backgroundColor: 'rgba(0,120,212,.08)',
        borderWidth: 2.5,
        pointBackgroundColor: '#0078D4',
        pointRadius: 4,
        pointHoverRadius: 6,
        tension: .4,
        fill: true,
        spanGaps: false
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: function(c) { return ' ' + (c.parsed.y ?? 'N/A') + '% Compliance'; } } }
      },
      scales: {
        y: { min:0, max:100, ticks:{ callback:function(v){return v+'%';}, font:{size:11} }, grid:{color:'#f1f5f9'} },
        x: { ticks:{ font:{size:11} }, grid:{display:false} }
      }
    }
  });
}

/* ── TOP 5 STORES ── */
function lduRenderTopStores(data) {
  var el = document.getElementById('ldu-top-list');
  if (!el) return;

  var sorted = data
    .map(function(d) { return { name: d['Store Name'], code: d['Plant Code'], ldu: CONFIG.calcTotalLDU(d) }; })
    .filter(function(d) { return d.ldu > 0; })
    .sort(function(a, b) { return b.ldu - a.ldu; })
    .slice(0, 5);

  if (sorted.length === 0) {
    el.innerHTML = '<div class="ldu-state-cell">Belum ada data LDU</div>';
    return;
  }
  var max = sorted[0].ldu;
  el.innerHTML = sorted.map(function(d, i) {
    var pct = max > 0 ? Math.round(d.ldu/max*100) : 0;
    return '<div class="ldu-top-row">' +
      '<div class="ldu-top-rank">' + (i+1) + '</div>' +
      '<div class="ldu-top-name">' + lduEsc(d.name) + '</div>' +
      '<div class="ldu-top-bar-wrap"><div class="ldu-top-bar"><div class="ldu-top-fill" style="width:' + pct + '%"></div></div></div>' +
      '<div class="ldu-top-val">' + lduFmt(d.ldu) + '</div>' +
    '</div>';
  }).join('');
}

/* ── DONUT ── */
function lduRenderDonut(data) {
  var canvas = document.getElementById('ldu-donut-canvas');
  if (!canvas) return;
  if (_lduDonutChart) { _lduDonutChart.destroy(); _lduDonutChart = null; }

  var total   = data.length;
  var subm    = data.filter(lduSubmittedThisMonth).length;
  var pending = total - subm;

  var numEl = document.getElementById('ldu-donut-num');
  if (numEl) numEl.textContent = lduFmt(total);

  var legend = document.getElementById('ldu-donut-legend');
  if (legend) {
    var pctS = total > 0 ? Math.round(subm/total*100) : 0;
    var pctP = total > 0 ? Math.round(pending/total*100) : 0;
    legend.innerHTML =
      '<div class="ldu-legend-row"><div class="ldu-legend-dot" style="background:#0078D4"></div>' +
        '<span class="ldu-legend-label">Sudah Submit (' + subm + ')</span>' +
        '<span class="ldu-legend-pct" style="color:#0078D4">' + pctS + '%</span></div>' +
      '<div class="ldu-legend-row"><div class="ldu-legend-dot" style="background:#DC2626"></div>' +
        '<span class="ldu-legend-label">Belum Submit (' + pending + ')</span>' +
        '<span class="ldu-legend-pct" style="color:#DC2626">' + pctP + '%</span></div>';
  }

  _lduDonutChart = new Chart(canvas, {
    type: 'doughnut',
    data: {
      datasets: [{
        data: total > 0 ? [subm, pending] : [1, 0],
        backgroundColor: total > 0 ? ['#0078D4','#DC2626'] : ['#DCE6EF','#DCE6EF'],
        borderWidth: 0, hoverOffset: 4
      }]
    },
    options: { cutout: '72%', responsive: false,
      plugins: { legend: { display: false }, tooltip: { enabled: total > 0 } }
    }
  });
}

/* ── BELUM SUBMIT LIST ── */
function lduRenderBelum(data) {
  var el = document.getElementById('ldu-belum-list');
  if (!el) return;

  var belum = data.filter(function(d) { return !lduSubmittedThisMonth(d); });

  var countEl = document.getElementById('ldu-belum-count');
  if (countEl) {
    if (belum.length > 0) {
      countEl.textContent = belum.length + ' toko';
      countEl.className = 'era-badge warning';
      countEl.style.display = '';
    } else {
      countEl.textContent = 'Semua sudah submit';
      countEl.className = 'era-badge success';
      countEl.style.display = '';
    }
  }

  if (belum.length === 0) {
    el.innerHTML = '<div class="ldu-state-cell" style="padding:20px">🎉 Semua toko sudah submit bulan ini!</div>';
    return;
  }

  el.innerHTML = belum.map(function(d) {
    var brand   = CONFIG.detectBrandToko(d['Store Name']);
    var phone   = d['No WA'] || d['WA'] || '';
    var msg     = 'Halo, ' + (d['Store Name']||'Toko') + '! Mohon segera submit data LDU bulan ini di ERA-PLANOGRAM. Terima kasih.';
    var waUrl   = phone ? 'https://wa.me/' + phone.replace(/\D/g,'') + '?text=' + encodeURIComponent(msg) : '';

    return '<div class="ldu-belum-row">' +
      '<div style="display:flex;flex-direction:column;flex:1;min-width:0">' +
        '<div class="ldu-belum-name">' + lduEsc(d['Store Name'] || '—') + '</div>' +
        '<div style="display:flex;gap:8px;margin-top:2px">' +
          '<span class="ldu-belum-code">' + lduEsc(d['Plant Code']||'') + '</span>' +
          '<span class="ldu-belum-brand">' + lduEsc(brand) + '</span>' +
        '</div>' +
      '</div>' +
      (waUrl
        ? '<button class="era-btn era-btn-secondary" style="font-size:12px;padding:6px 10px;white-space:nowrap" ' +
            'onclick="lduRemindSingle(' + "'" + lduEsc(d['Store Name']||'') + "','" + waUrl + "'" + ')">' +
            '<i data-lucide="send" style="width:14px;height:14px"></i> WA</button>'
        : '') +
    '</div>';
  }).join('');

  if (window.lucide) window.lucide.createIcons();
}

/* ── REMINDER SINGLE ── */
function lduRemindSingle(storeName, waUrl) {
  var dlg = document.getElementById('ldu-dialog');
  if (!dlg) return;
  document.getElementById('ldu-dialog-title').textContent = 'Preview Reminder WA';
  document.getElementById('ldu-dialog-sub').textContent   = storeName;
  /* Reconstruct message text from URL */
  var urlObj = new URL(waUrl);
  var txt = urlObj.searchParams.get('text') || '';
  document.getElementById('ldu-dialog-preview').textContent = txt;
  document.getElementById('ldu-dialog-send').href = waUrl;
  dlg.hidden = false;
  document.getElementById('ldu-dialog-send').focus();
}
function lduCloseDialog() {
  var dlg = document.getElementById('ldu-dialog');
  if (dlg) dlg.hidden = true;
}

/* ── POPULATE AREA FILTER ── */
function lduPopulateArea(data) {
  var sel = document.getElementById('ldu-filter-area');
  if (!sel) return;
  var areas = [], current = sel.value;
  data.forEach(function(d) { if (d['Area'] && areas.indexOf(d['Area'])===-1) areas.push(d['Area']); });
  areas.sort();
  sel.innerHTML = '<option value="">Semua Area</option>' +
    areas.map(function(a) { return '<option value="' + lduEsc(a) + '"' + (a===current?' selected':'') + '>' + lduEsc(a) + '</option>'; }).join('');
}

/* ── CARI TOKO PER BRAND DEVICE ── */
function lduPopulateDeviceBrandSelect() {
  var sel = document.getElementById('ldu-devicebrand-select');
  if (!sel || sel.options.length > 1) return; // isi sekali saja, daftar brand statis dari CONFIG
  sel.innerHTML = '<option value="">Pilih brand device…</option>' +
    CONFIG.BRAND_LDU_COLUMNS.map(function(b) { return '<option value="' + lduEsc(b) + '">' + lduEsc(b) + '</option>'; }).join('');
}

function lduRenderDeviceBrand() {
  var sel     = document.getElementById('ldu-devicebrand-select');
  var list    = document.getElementById('ldu-devicebrand-list');
  var countEl = document.getElementById('ldu-devicebrand-count');
  if (!sel || !list) return;
  var brand = sel.value;

  if (!brand) {
    list.innerHTML = '<div class="ldu-state-cell">Pilih brand device di atas untuk melihat daftar toko yang memiliki unit LDU brand tersebut, diurutkan dari jumlah unit terbanyak.</div>';
    if (countEl) countEl.textContent = '';
    return;
  }

  var stores = _lduAllData
    .map(function(d) { return { row: d, qty: parseInt(d[brand]) || 0 }; })
    .filter(function(x) { return x.qty > 0; })
    .sort(function(a, b) { return b.qty - a.qty; });

  if (countEl) {
    var totalUnit = stores.reduce(function(s, x) { return s + x.qty; }, 0);
    countEl.textContent = stores.length + ' toko · ' + lduFmt(totalUnit) + ' unit';
  }

  if (stores.length === 0) {
    list.innerHTML = '<div class="ldu-state-cell">Belum ada toko dengan unit LDU brand ' + lduEsc(brand) + '.</div>';
    return;
  }

  list.innerHTML = stores.map(function(x) {
    var d = x.row;
    var tipeToko = CONFIG.detectBrandToko(d['Store Name']);
    return '<div class="ldu-belum-row">' +
      '<div style="display:flex;flex-direction:column;flex:1;min-width:0">' +
        '<div class="ldu-belum-name">' + lduEsc(d['Store Name'] || '—') + '</div>' +
        '<div style="display:flex;gap:8px;margin-top:2px">' +
          '<span class="ldu-belum-code">' + lduEsc(d['Plant Code']||'') + '</span>' +
          '<span class="ldu-belum-brand">' + lduEsc(tipeToko) + '</span>' +
        '</div>' +
      '</div>' +
      '<span class="ldu-devicebrand-badge">' + lduFmt(x.qty) + ' unit</span>' +
    '</div>';
  }).join('');
}

/* ── EXPORT EXCEL: DAFTAR TOKO PER BRAND DEVICE ── */
function lduExportDeviceBrandExcel() {
  var sel = document.getElementById('ldu-devicebrand-select');
  var brand = sel ? sel.value : '';
  if (!brand) { lduToast('Pilih brand device terlebih dahulu.'); return; }

  var stores = _lduAllData
    .map(function(d) { return { row: d, qty: parseInt(d[brand]) || 0 }; })
    .filter(function(x) { return x.qty > 0; })
    .sort(function(a, b) { return b.qty - a.qty; });

  if (!stores.length) { lduToast('Tidak ada toko dengan unit LDU brand ' + brand + '.'); return; }

  var rows = stores.map(function(x) {
    var d = x.row;
    var rec = { 'Plant Code': d['Plant Code'] || '', 'Nama Toko': d['Store Name'] || '', 'Tipe Toko': CONFIG.detectBrandToko(d['Store Name']) };
    rec['Unit ' + brand] = x.qty;
    rec['Total LDU'] = CONFIG.calcTotalLDU(d);
    rec['Last Submit'] = d['Last Submit'] || '';
    return rec;
  });

  var ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 36 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 }];
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, brand.substring(0, 28));

  var dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, 'ERA-LDU-' + brand.replace(/[^a-zA-Z0-9]/g, '-') + '-' + dateStr + '.xlsx');
  lduToast('✅ Excel berhasil diunduh');
}

/* ── EXPORT PDF: FOTO LDU PER BRAND DEVICE (lintas toko) ── */
var _LDU_PDF_W = 1920, _LDU_PDF_H = 1080, _LDU_PDF_BLUE = '#0a4fb0';

function _lduPdfRoundRect(ctx, x, y, w, h, r) {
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
function _lduPdfFileId(url) {
  var m = String(url || '').match(/\/d\/([^\/?]+)/);
  return m ? m[1] : '';
}
function _lduPdfLoadImg(url) {
  return new Promise(function(resolve) {
    var BACKOFFS = [1500, 3000]; // ms — Google CDN rate-limit (429) perlu jeda lebih lama antar percobaan
    function tryLoad(attempt) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var tid = setTimeout(function() { img.src = ''; resolve(null); }, 25000);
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
/* Loader dengan batas concurrency global + jeda antar-request — tanpa ini,
   memuat 100+ foto sekaligus dari lh3.googleusercontent.com kena rate-limit (429)
   dan semua foto gagal (fallback ke placeholder kosong). */
function _lduPdfLoadImagesThrottled(tasks, concurrency, onProgress) {
  var queue = tasks.slice();
  var done = 0;
  function worker() {
    var t = queue.shift();
    if (!t) return Promise.resolve();
    return _lduPdfLoadImg(t.url).then(function(img) {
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
function _lduPdfCover(ctx, img, x, y, w, h) {
  var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  var scale = Math.max(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * scale) / 2, y + (h - ih * scale) / 2, iw * scale, ih * scale);
}

function _lduPdfBuildPage(items, brand, pageNum, totalPages) {
  var FONT = 'Inter, -apple-system, "Segoe UI", Arial, sans-serif';
  var COLS = 3, GAP = 12, PAD = 24, titleH = 64, HEAD = 46;

  var canvas = document.createElement('canvas');
  canvas.width = _LDU_PDF_W; canvas.height = _LDU_PDF_H;
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = '#eef2f7'; ctx.fillRect(0, 0, _LDU_PDF_W, _LDU_PDF_H);

  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var now = new Date();
  var monthLabel = months[now.getMonth()] + ' ' + now.getFullYear();
  var pgSuffix = totalPages > 1 ? '  (' + pageNum + '/' + totalPages + ')' : '';
  var title = 'Foto LDU — ' + brand + pgSuffix;

  ctx.font = '800 30px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  var tw = Math.min(_LDU_PDF_W - 60, Math.round(ctx.measureText(title).width) + 100);
  _lduPdfRoundRect(ctx, (_LDU_PDF_W - tw) / 2, PAD, tw, titleH, 12);
  ctx.fillStyle = _LDU_PDF_BLUE; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(title, _LDU_PDF_W / 2, PAD + titleH / 2 + 1, tw - 40);
  ctx.font = '600 20px ' + FONT; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.fillText(monthLabel, _LDU_PDF_W - PAD - 10, PAD + titleH / 2 + 1);

  var rows = Math.ceil(items.length / COLS);
  var gridTop = PAD + titleH + 12, gridBot = _LDU_PDF_H - PAD - 10;
  var fh = Math.floor((gridBot - gridTop - (rows - 1) * GAP) / rows);
  var fw = Math.floor((_LDU_PDF_W - 2 * PAD - (COLS - 1) * GAP) / COLS);
  var photoAreaH = fh - HEAD, vertPad = 8;
  var photoH = photoAreaH - vertPad * 2;
  var photoW = Math.floor(photoH * 3 / 4);
  var horizGap = 10, totalPhotoW = photoW * 2 + horizGap;
  if (totalPhotoW > fw - 8) { photoW = Math.floor((fw - 8 - horizGap) / 2); photoH = Math.floor(photoW * 4 / 3); totalPhotoW = photoW * 2 + horizGap; }

  items.forEach(function(item, i) {
    var row2 = Math.floor(i / COLS), col = i % COLS;
    var inRow = Math.min(COLS, items.length - row2 * COLS);
    var rowW = inRow * fw + (inRow - 1) * GAP;
    var x = Math.round((_LDU_PDF_W - rowW) / 2 + col * (fw + GAP));
    var y = gridTop + row2 * (fh + GAP);

    _lduPdfRoundRect(ctx, x, y, fw, fh, 10); ctx.fillStyle = _LDU_PDF_BLUE; ctx.fill();

    ctx.font = '700 17px ' + FONT; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(item.storeName.toUpperCase(), x + fw / 2, y + 18, fw - 20);
    ctx.font = '600 14px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.fillText(item.plantCode, x + fw / 2, y + 38, fw - 20);

    var photoY = y + HEAD + vertPad;
    var photo1X = x + Math.floor((fw - totalPhotoW) / 2);
    var photo2X = photo1X + photoW + horizGap;

    [[photo1X, item.img1, 'Foto 1'], [photo2X, item.img2, 'Foto 2']].forEach(function(slot) {
      var px = slot[0], pimg = slot[1], plabel = slot[2];
      ctx.save();
      _lduPdfRoundRect(ctx, px, photoY, photoW, photoH, 6); ctx.clip();
      if (pimg) { _lduPdfCover(ctx, pimg, px, photoY, photoW, photoH); }
      else {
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

async function lduExportDeviceBrandPdf() {
  if (!window.jspdf) { lduToast('⚠️ Pustaka PDF belum termuat. Muat ulang halaman.'); return; }
  var sel = document.getElementById('ldu-devicebrand-select');
  var brand = sel ? sel.value : '';
  if (!brand) { lduToast('Pilih brand device terlebih dahulu.'); return; }

  var stores = _lduAllData
    .map(function(d) { return { row: d, qty: parseInt(d[brand]) || 0 }; })
    .filter(function(x) { return x.row[brand + '_LDU_Foto'] || x.row[brand + '_LDU2_Foto']; })
    .sort(function(a, b) { return b.qty - a.qty; });

  if (!stores.length) { lduToast('Belum ada foto LDU untuk brand ' + brand + '.'); return; }

  var btn = document.getElementById('ldu-devicebrand-pdf');
  var origHtml = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Memproses…'; }

  try {
    var items = stores.map(function(x) {
      var d = x.row;
      return {
        storeName: d['Store Name'] || '—',
        plantCode: d['Plant Code'] || '',
        url1: d[brand + '_LDU_Foto']  || '',
        url2: d[brand + '_LDU2_Foto'] || '',
        img1: null, img2: null
      };
    });

    var tasks = [];
    items.forEach(function(item) {
      if (item.url1) { var f1 = _lduPdfFileId(item.url1); if (f1) tasks.push({ item: item, slot: 'img1', url: 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(f1) + '=w800' }); }
      if (item.url2) { var f2 = _lduPdfFileId(item.url2); if (f2) tasks.push({ item: item, slot: 'img2', url: 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(f2) + '=w800' }); }
    });

    await _lduPdfLoadImagesThrottled(tasks, 4, function(done, total) {
      if (btn) btn.innerHTML = '⏳ Memuat foto ' + done + '/' + total + '…';
    });

    var PER_PAGE = 6;
    var pages = [];
    for (var i = 0; i < items.length; i += PER_PAGE) pages.push(items.slice(i, i + PER_PAGE));
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'px', format: [_LDU_PDF_W, _LDU_PDF_H], compress: true });
    for (var p = 0; p < pages.length; p++) {
      var c = _lduPdfBuildPage(pages[p], brand, p + 1, pages.length);
      if (p > 0) doc.addPage();
      doc.addImage(c.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, _LDU_PDF_W, _LDU_PDF_H);
    }
    var d = new Date();
    var ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    doc.save('ERA-LDU-FOTO-' + brand.replace(/[^a-zA-Z0-9]/g, '-') + '-' + ymd + '.pdf');
    var gagal = tasks.filter(function(t) { return !t.item[t.slot]; }).length;
    lduToast('✅ PDF berhasil diunduh (' + pages.length + ' hal.)' + (gagal ? ' · ' + gagal + ' foto gagal dimuat' : ''));
  } catch (err) {
    lduToast('⚠️ Export PDF gagal: ' + err.message);
    console.error(err);
  }

  if (btn) { btn.disabled = false; btn.innerHTML = origHtml; if (window.lucide) window.lucide.createIcons(); }
}

/* ── FILTERS ── */
function lduComputeBase() {
  var search = ((document.getElementById('ldu-search')||{}).value||'').toLowerCase();
  var brand  = ((document.getElementById('ldu-filter-brand')||{}).value||'');
  var area   = ((document.getElementById('ldu-filter-area')||{}).value||'');
  var period = ((document.getElementById('ldu-filter-period')||{}).value||'');

  return _lduAllData.filter(function(d) {
    var mBrand  = !brand  || CONFIG.detectBrandToko(d['Store Name']) === brand;
    var mArea   = !area   || (d['Area']||'') === area;
    var mSearch = !search ||
      (d['Store Name']||'').toLowerCase().includes(search) ||
      (d['Plant Code']||'').toLowerCase().includes(search);
    var mPeriod = true;
    if (period) {
      var p = lduGetSubmitPeriod(d['Last Submit']);
      if (period === 'never') mPeriod = p === 'never' || d['Status'] !== 'Submitted';
      else mPeriod = p === period;
    }
    return mBrand && mArea && mSearch && mPeriod;
  });
}

function lduApplyFilters() {
  var base = lduComputeBase();

  /* Update chip counts */
  var c = document.getElementById('qf-all');       if (c) c.textContent = base.length;
  var cs = document.getElementById('qf-submitted'); if (cs) cs.textContent = base.filter(lduSubmittedThisMonth).length;
  var cp = document.getElementById('qf-pending');   if (cp) cp.textContent = base.filter(function(d){return !lduSubmittedThisMonth(d);}).length;
  var cf = document.getElementById('qf-nofoto');    if (cf) cf.textContent = base.filter(lduNoFotoThisMonth).length;

  _lduFilteredData = base.filter(function(d) {
    if (_lduActiveQF === 'submitted') return lduSubmittedThisMonth(d);
    if (_lduActiveQF === 'pending')   return !lduSubmittedThisMonth(d);
    if (_lduActiveQF === 'nofoto')    return lduNoFotoThisMonth(d);
    return true;
  });

  _lduPage = 1;
  lduRenderTable();
}

function lduSetQF(btn, val) {
  _lduActiveQF = val;
  /* Reset period dropdown when switching to a quick filter */
  if (val === 'submitted' || val === 'pending') {
    var pd = document.getElementById('ldu-filter-period');
    if (pd) pd.value = '';
  }
  document.querySelectorAll('.ldu-chip[data-qf]').forEach(function(b) { b.classList.remove('active'); });
  if (btn) btn.classList.add('active');
  lduApplyFilters();
}

/* ── VIEW TOGGLE ── */
function lduSetView(mode) {
  _lduViewMode = mode;
  document.getElementById('ldu-btn-summary').classList.toggle('active', mode==='summary');
  document.getElementById('ldu-btn-full').classList.toggle('active', mode==='full');
  lduRenderTableHead();
  lduRenderTable();
}

/* ── TABLE ── */
var MONTH_SHORT = {'01':'Jan','02':'Feb','03':'Mar','04':'Apr','05':'Mei','06':'Jun','07':'Jul','08':'Agu','09':'Sep','10':'Okt','11':'Nov','12':'Des'};
function lduFmtDate(val) {
  if (!val) return '—';
  var d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'});
}

function lduRenderTableHead() {
  var thead = document.getElementById('ldu-thead');
  if (!thead) return;
  var fixed = '<th>Plant Code</th><th>Nama Toko</th><th>Brand</th><th>Status</th>';
  var cols  = _lduViewMode === 'full' ? CONFIG.BRAND_LDU_COLUMNS : CONFIG.BRAND_LDU_DISPLAY;
  var brand = cols.map(function(c) { return '<th>' + lduEsc(c) + '</th>'; }).join('');
  thead.innerHTML = '<tr>' + fixed + brand + '<th>Total LDU</th><th>Foto</th><th>Last Submit</th><th>Aksi</th></tr>';
}

function lduRenderTable() {
  var tbody  = document.getElementById('ldu-tbody');
  if (!tbody) return;

  var cols     = _lduViewMode === 'full' ? CONFIG.BRAND_LDU_COLUMNS : CONFIG.BRAND_LDU_DISPLAY;
  var colspan  = 4 + cols.length + 4;
  var fc       = document.getElementById('ldu-filter-count');
  if (fc) fc.textContent = _lduFilteredData.length + ' toko';

  if (_lduFilteredData.length === 0) {
    tbody.innerHTML = '<tr><td colspan="' + colspan + '" class="ldu-state-cell">Tidak ada data sesuai filter.</td></tr>';
    document.getElementById('ldu-pagination').style.display = 'none';
    return;
  }

  /* Pagination */
  var total  = _lduFilteredData.length;
  var pages  = Math.ceil(total / _lduPageSize);
  _lduPage   = Math.min(Math.max(_lduPage, 1), pages);
  var start  = (_lduPage-1) * _lduPageSize;
  var pageData = _lduFilteredData.slice(start, start + _lduPageSize);

  tbody.innerHTML = pageData.map(function(row) {
    var status    = row['Status'] || 'Pending';
    var subThisM  = lduSubmittedThisMonth(row);
    var rowMonth  = lduRowSubmitMonth(row);
    var totalLDU  = CONFIG.calcTotalLDU(row);
    var fotoN     = lduFotoCount(row);
    var isPending = !subThisM;

    /* Period badge */
    var badge;
    if (!subThisM) {
      badge = '<span class="ldu-period-badge warning"><i data-lucide="clock" style="width:11px;height:11px"></i> Belum Submit</span>';
    } else if (_lduActiveMonth && rowMonth === _lduActiveMonth) {
      badge = '<span class="ldu-period-badge success"><i data-lucide="circle-check" style="width:11px;height:11px"></i> Submit ' +
        (MONTH_SHORT[_lduActiveMonth.split('-')[1]] || '') + '</span>';
    } else {
      badge = '<span class="ldu-period-badge warning"><i data-lucide="clock" style="width:11px;height:11px"></i> Belum Periode Ini</span>';
    }

    /* Brand cols */
    var brandCols = cols.map(function(col) {
      var val = parseInt(row[col]) || 0;
      return '<td class="col-num' + (val===0?' col-num-zero':'') + '">' + (val>0?val:'<span style="color:var(--era-border)">0</span>') + '</td>';
    }).join('');

    /* Foto */
    var fotoHtml = !subThisM
      ? '<span style="color:var(--era-border)">—</span>'
      : fotoN > 0
        ? '<span class="ldu-foto-pill ok"><i data-lucide="image" style="width:12px;height:12px"></i>' + fotoN + '</span>'
        : '<span class="ldu-foto-pill none">Belum ada</span>';

    return '<tr class="' + (isPending?'row-pending':'') + '">' +
      '<td><code>' + lduEsc(row['Plant Code']||'') + '</code></td>' +
      '<td class="col-store">' + lduEsc(row['Store Name']||'') +
        (row['Area'] ? '<div style="font-size:11px;color:var(--era-muted);margin-top:2px">📍 ' + lduEsc(row['Area']) + '</div>' : '') +
      '</td>' +
      '<td style="font-size:12px;color:var(--era-secondary)">' + lduEsc(CONFIG.detectBrandToko(row['Store Name'])) + '</td>' +
      '<td>' + badge + '</td>' +
      brandCols +
      '<td class="col-total">' + (totalLDU>0?lduFmt(totalLDU):'—') + '</td>' +
      '<td>' + fotoHtml + '</td>' +
      '<td style="color:var(--era-muted);font-size:12px">' + lduFmtDate(row['Last Submit']) + '</td>' +
      '<td><a href="store-detail.html?code=' + encodeURIComponent(row['Plant Code']||'') +
        (_lduActiveMonth?'&month='+encodeURIComponent(_lduActiveMonth):'') + '" ' +
        'class="era-btn era-btn-secondary" style="font-size:12px;padding:4px 10px">Detail</a></td>' +
    '</tr>';
  }).join('');

  /* Pagination */
  lduRenderPagination(pages);
  if (window.lucide) window.lucide.createIcons();
}

function lduRenderPagination(pages) {
  var el = document.getElementById('ldu-pagination');
  if (!el) return;
  if (pages <= 1) { el.style.display = 'none'; return; }
  el.style.display = 'flex';

  var html = '';
  /* Prev */
  html += '<button class="ldu-page-btn" onclick="lduGoPage(' + (_lduPage-1) + ')" ' + (_lduPage<=1?'disabled':'') + '>‹</button>';
  /* Pages */
  var start = Math.max(1, _lduPage-2);
  var end   = Math.min(pages, _lduPage+2);
  if (start > 1) html += '<button class="ldu-page-btn" onclick="lduGoPage(1)">1</button>' + (start>2?'<span class="ldu-page-info">…</span>':'');
  for (var i = start; i <= end; i++) {
    html += '<button class="ldu-page-btn' + (i===_lduPage?' active':'') + '" onclick="lduGoPage(' + i + ')">' + i + '</button>';
  }
  if (end < pages) html += (end<pages-1?'<span class="ldu-page-info">…</span>':'') + '<button class="ldu-page-btn" onclick="lduGoPage(' + pages + ')">' + pages + '</button>';
  /* Next */
  html += '<button class="ldu-page-btn" onclick="lduGoPage(' + (_lduPage+1) + ')" ' + (_lduPage>=pages?'disabled':'') + '>›</button>';
  html += '<span class="ldu-page-info">' + _lduPage + ' / ' + pages + '</span>';
  el.innerHTML = html;
}

function lduGoPage(p) {
  _lduPage = p;
  lduRenderTable();
  document.getElementById('ldu-table').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/* ── EXPORT EXCEL ── */
function lduExportExcel() {
  if (typeof XLSX === 'undefined') { lduToast('Pustaka Excel belum dimuat.'); return; }
  var cols = _lduViewMode === 'full' ? CONFIG.BRAND_LDU_COLUMNS : CONFIG.BRAND_LDU_DISPLAY;
  var rows = [['Plant Code','Nama Toko','Brand','Status','Submit Bulan Ini'].concat(cols).concat(['Total LDU','Last Submit'])];
  _lduFilteredData.forEach(function(d) {
    var r = [
      d['Plant Code']||'', d['Store Name']||'',
      CONFIG.detectBrandToko(d['Store Name']),
      d['Status']||'Pending',
      lduSubmittedThisMonth(d) ? 'Ya' : 'Tidak'
    ].concat(cols.map(function(c){return parseInt(d[c])||0;}))
     .concat([CONFIG.calcTotalLDU(d), d['Last Submit']||'']);
    rows.push(r);
  });
  var ws = XLSX.utils.aoa_to_sheet(rows);
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'LDU');
  XLSX.writeFile(wb, 'ERA-LDU-' + (_lduActiveMonth||'export') + '.xlsx');
}

/* ── INIT ── */
document.addEventListener('DOMContentLoaded', function() {
  /* Period label from current date immediately */
  var now = new Date();
  var months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  var pl = document.getElementById('ldu-period-label');
  if (pl) pl.textContent = months[now.getMonth()] + ' ' + now.getFullYear();

  /* plantCode query param: pre-fill search with store code from Device Issues link */
  var params = new URLSearchParams(window.location.search);
  var plantCode = params.get('plantCode');
  if (plantCode) {
    var searchEl = document.getElementById('ldu-search');
    if (searchEl) searchEl.value = plantCode;
  }

  /* Init table head */
  lduRenderTableHead();

  /* Load store areas then fetch data */
  fetch('assets/data/store-areas.json')
    .then(function(r) { return r.json(); })
    .then(function(d) { _lduStoreAreas = d; })
    .catch(function() {})
    .finally(lduFetch);

  /* Refresh button */
  var refreshBtn = document.getElementById('ldu-refresh');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', function() {
      lduToast('Memperbarui data…');
      lduFetch();
    });
  }

  /* Search & filter events */
  var search = document.getElementById('ldu-search');
  if (search) search.addEventListener('input', function() { _lduActiveQF=''; lduApplyFilters(); });

  ['ldu-filter-brand','ldu-filter-area','ldu-filter-period'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('change', function() { _lduActiveQF=''; lduApplyFilters(); });
  });

  /* Cari toko per brand device */
  var devBrandSel = document.getElementById('ldu-devicebrand-select');
  if (devBrandSel) devBrandSel.addEventListener('change', lduRenderDeviceBrand);

  /* Dialog close on overlay click */
  var dlg = document.getElementById('ldu-dialog');
  if (dlg) dlg.addEventListener('click', function(e) { if (e.target===dlg) lduCloseDialog(); });

  /* Dialog close on Escape */
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') lduCloseDialog();
  });

  if (window.lucide) window.lucide.createIcons();

  /* Auto-refresh every 5 min */
  setInterval(lduFetch, 5 * 60 * 1000);
});
