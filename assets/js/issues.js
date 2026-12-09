// assets/js/issues.js — Device Issue & Recovery Center v2

(function () {
  'use strict';

  /* ── State ── */
  var _iss = {
    all:        [],
    activeMonth: '',
    group:      'store',    // 'store'|'brand'|'flat'
    page:       1,
    pageSize:   25,
    kpiFilter:  '',         // ''|'tidak'|'rusak'
    sort:       { col:'count', dir:-1 },
    expanded:   {},
    _searchTimer: null,
    _chartTop10: null,
    _chartDist:  null,
  };

  /* ── Helpers ── */
  function esc(s) {
    return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function $id(id) { return document.getElementById(id); }
  function icons()  { if (typeof lucide!=='undefined') lucide.createIcons(); }
  function fmtDate(v) {
    if (!v) return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'});
  }
  function monthLabel(ym) {
    if (!ym) return '';
    var names = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    var p = String(ym).split('-');
    return p.length===2 ? (names[parseInt(p[1],10)-1]+' '+p[0]) : ym;
  }

  /* ── Load ── */
  window.issLoad = function() {
    var sub = $id('iss-header-sub');
    if (sub) sub.textContent = 'Memuat data...';
    issShowLoading();
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action','getIssues');
    fetch(url.toString())
      .then(function(r){return r.json();})
      .then(function(json){
        if (json.status!=='success') throw new Error(json.message||'Gagal memuat');
        _iss.all = json.data||[];
        _iss.activeMonth = json.activeMonth || '';
        issPopulateFilters();
        issRenderKpi();
        issRenderCharts();
        issRender();
        var total = _iss.all.length;
        var stores = new Set(_iss.all.map(function(d){return d.plantCode;})).size;
        var periodeTxt = json.activeMonth ? ' · Periode '+monthLabel(json.activeMonth) : '';
        if (sub) sub.textContent = total.toLocaleString('id-ID')+' issues · '+stores+' toko terdampak'+periodeTxt;
      })
      .catch(function(err){
        issShowError(err.message);
        if (sub) sub.textContent = 'Gagal memuat';
      });
  };

  function issShowLoading() {
    var skels = '<div class="era-empty" style="padding:48px;"><i data-lucide="loader" class="era-spin" width="28" height="28"></i><span>Memuat data...</span></div>';
    var accord = $id('iss-accord-list');  if (accord) accord.innerHTML = skels;
    var cards  = $id('iss-mobile-cards'); if (cards)  cards.innerHTML  = skels;
    var tbody  = $id('iss-flat-tbody');   if (tbody)  tbody.innerHTML  = '';
    var pag    = $id('iss-pagination');   if (pag)    pag.style.display='none';
    icons();
  }

  function issShowError(msg) {
    var html = '<div class="era-error-banner" style="border-radius:12px;"><i data-lucide="alert-triangle" width="16" height="16"></i>'+esc(msg)+'</div>';
    var accord = $id('iss-accord-list');  if (accord) accord.innerHTML = html;
    var cards  = $id('iss-mobile-cards'); if (cards)  cards.innerHTML  = html;
    icons();
  }

  /* ── KPI ── */
  function issRenderKpi() {
    var d = _iss.all;
    var nTidak  = d.filter(function(x){return x.status==='tidak';}).length;
    var nRusak  = d.filter(function(x){return x.status==='rusak';}).length;
    var stores  = new Set(d.map(function(x){return x.plantCode;})).size;
    var el;
    el=$id('kpi-total-val');  if(el) el.textContent = d.length.toLocaleString('id-ID');
    el=$id('kpi-tidak-val');  if(el) el.textContent = nTidak.toLocaleString('id-ID');
    el=$id('kpi-rusak-val');  if(el) el.textContent = nRusak.toLocaleString('id-ID');
    el=$id('kpi-stores-val'); if(el) el.textContent = stores;
    el=$id('kpi-total-sub');  if(el) el.textContent = _iss.activeMonth
      ? 'Periode '+monthLabel(_iss.activeMonth)+' · dari toko yang sudah submit'
      : 'Semua device bermasalah';
    el=$id('kpi-stores-sub'); if(el) el.textContent = 'dari total toko Region 5';
  }

  window.issKpiFilter = function(val) {
    if (_iss.kpiFilter===val) val=''; // toggle off
    _iss.kpiFilter = val;
    // Sync status filter select
    var sel = $id('iss-filter-status');
    if (sel) sel.value = val;
    // Update KPI active state
    ['kpi-total','kpi-tidak','kpi-rusak','kpi-stores'].forEach(function(id) {
      var el = $id(id); if (!el) return;
      var active = (id==='kpi-tidak'&&val==='tidak')||(id==='kpi-rusak'&&val==='rusak')||(id==='kpi-total'&&val==='');
      el.classList.toggle('kpi-active', active);
    });
    _iss.page = 1;
    issRender();
  };

  /* ── Charts ── */
  function issRenderCharts() {
    var row = $id('iss-charts-row');
    if (!row) return;
    row.style.display = 'grid';
    renderTop10Chart();
    renderDistChart();
  }

  function renderTop10Chart() {
    var groups = groupByStore(_iss.all);
    var sorted = Object.values(groups).sort(function(a,b){return b.total-a.total;}).slice(0,10);
    var labels  = sorted.map(function(g){return g.name.length>18?g.name.substring(0,17)+'…':g.name;});
    var dataTidak = sorted.map(function(g){return g.tidak;});
    var dataRusak = sorted.map(function(g){return g.rusak;});

    var ctx = $id('chart-top10');
    if (!ctx) return;
    if (_iss._chartTop10) { _iss._chartTop10.destroy(); _iss._chartTop10=null; }
    _iss._chartTop10 = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          { label:'Tidak Display', data:dataTidak, backgroundColor:'#F59E0B', borderRadius:3 },
          { label:'Rusak',         data:dataRusak, backgroundColor:'#DC2626', borderRadius:3 }
        ]
      },
      options: {
        indexAxis:'y', responsive:true, maintainAspectRatio:false,
        plugins: { legend:{ position:'bottom', labels:{ boxWidth:12, font:{size:11} } } },
        scales: {
          x: { stacked:true, grid:{color:'#f1f5f9'}, ticks:{font:{size:10}} },
          y: { stacked:true, grid:{display:false}, ticks:{font:{size:10}} }
        }
      }
    });
  }

  function renderDistChart() {
    var nTidak = _iss.all.filter(function(d){return d.status==='tidak';}).length;
    var nRusak = _iss.all.filter(function(d){return d.status==='rusak';}).length;
    var ctx = $id('chart-dist');
    if (!ctx) return;
    if (_iss._chartDist) { _iss._chartDist.destroy(); _iss._chartDist=null; }
    _iss._chartDist = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Tidak Display','Rusak'],
        datasets: [{ data:[nTidak, nRusak], backgroundColor:['#F59E0B','#DC2626'], borderWidth:0 }]
      },
      options: {
        responsive:true, maintainAspectRatio:true, cutout:'65%',
        plugins: { legend:{ position:'bottom', labels:{ boxWidth:12, font:{size:11} } } }
      }
    });
  }

  /* ── Grouping helpers ── */
  function groupByStore(data) {
    var map = {};
    data.forEach(function(d) {
      var k = d.plantCode;
      if (!map[k]) map[k] = { key:k, name:d.storeName||k, brandToko:d.brandToko||'', pc:k, total:0, tidak:0, rusak:0, lastSubmit:d.lastSubmit, devices:[] };
      map[k].total++;
      if (d.status==='tidak') map[k].tidak++; else if (d.status==='rusak') map[k].rusak++;
      if (d.lastSubmit && (!map[k].lastSubmit || d.lastSubmit>map[k].lastSubmit)) map[k].lastSubmit = d.lastSubmit;
      map[k].devices.push(d);
    });
    return map;
  }

  function groupByBrand(data) {
    var map = {};
    data.forEach(function(d) {
      var k = d.brand||'—';
      if (!map[k]) map[k] = { key:k, name:k, total:0, tidak:0, rusak:0, devices:[] };
      map[k].total++;
      if (d.status==='tidak') map[k].tidak++; else if (d.status==='rusak') map[k].rusak++;
      map[k].devices.push(d);
    });
    return map;
  }

  /* ── Filter ── */
  function currentFiltered() {
    var q   = ($id('iss-search')   ? $id('iss-search').value   : '').toLowerCase().trim();
    var fs  = $id('iss-filter-status')    ? $id('iss-filter-status').value    : '';
    var fb  = $id('iss-filter-brand-dev') ? $id('iss-filter-brand-dev').value : '';
    var fbt = $id('iss-filter-brand-toko')? $id('iss-filter-brand-toko').value: '';
    var kpi = _iss.kpiFilter;
    return _iss.all.filter(function(d) {
      if (kpi && d.status!==kpi) return false;
      if (fs  && d.status!==fs)  return false;
      if (fb  && d.brand!==fb)   return false;
      if (fbt && d.brandToko!==fbt) return false;
      if (q) {
        var hay = ((d.storeName||'')+' '+(d.plantCode||'')+' '+(d.device||'')+' '+(d.brand||'')+' '+(d.brandToko||'')).toLowerCase();
        if (hay.indexOf(q)===-1) return false;
      }
      return true;
    });
  }

  /* ── Populate filters ── */
  function issPopulateFilters() {
    var brands    = [...new Set(_iss.all.map(function(d){return d.brand||'';}).filter(Boolean))].sort();
    var brandToko = [...new Set(_iss.all.map(function(d){return d.brandToko||'';}).filter(Boolean))].sort();
    var bEl = $id('iss-filter-brand-dev');
    if (bEl) bEl.innerHTML = '<option value="">Semua Brand Device</option>'+brands.map(function(b){return '<option>'+esc(b)+'</option>';}).join('');
    var btEl = $id('iss-filter-brand-toko');
    if (btEl) btEl.innerHTML = '<option value="">Semua Brand Toko</option>'+brandToko.map(function(b){return '<option>'+esc(b)+'</option>';}).join('');
  }

  /* ── Group switch ── */
  window.issSetGroup = function(g) {
    _iss.group = g;
    _iss.page  = 1;
    _iss.expanded = {};
    document.querySelectorAll('#iss-segments .era-segments-btn').forEach(function(btn) {
      var active = btn.getAttribute('data-grp')===g;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    var flatWrap = $id('iss-flat-wrap');
    if (flatWrap) flatWrap.style.display = g==='flat' ? 'block' : 'none';
    var accord = $id('iss-accord-list');
    if (accord) accord.style.display = g!=='flat' ? '' : 'none';
    issRender();
  };

  /* ── Search debounce ── */
  window.issDebounceSearch = function() {
    clearTimeout(_iss._searchTimer);
    _iss._searchTimer = setTimeout(function(){ _iss.page=1; issRender(); }, 220);
  };

  /* ── Main render ── */
  window.issRender = function() {
    var filtered = currentFiltered();
    var cntEl = $id('iss-count');
    if (cntEl) cntEl.textContent = filtered.length.toLocaleString('id-ID')+' issue';

    if (_iss.group==='flat') {
      renderFlat(filtered);
    } else {
      var groups = _iss.group==='store' ? groupByStore(filtered) : groupByBrand(filtered);
      var list   = Object.values(groups).sort(function(a,b){return b.total-a.total;});
      var total  = list.length;
      var start  = (_iss.page-1)*_iss.pageSize;
      var page   = list.slice(start, start+_iss.pageSize);
      if (cntEl) cntEl.textContent = total.toLocaleString('id-ID')+' '+(_iss.group==='store'?'toko':'brand')+' · '+filtered.length.toLocaleString('id-ID')+' issue';
      renderAccordion(page);
      renderMobileCards(page);
      renderPagination(total);
    }
  };

  /* ── Accordion ── */
  function renderAccordion(groups) {
    var accord = $id('iss-accord-list');
    if (!accord) return;
    if (!groups.length) {
      accord.innerHTML = '<div class="era-empty" style="padding:48px;"><i data-lucide="inbox" width="28" height="28"></i><span>Tidak ada data yang cocok filter.</span></div>';
      icons(); return;
    }
    accord.innerHTML = groups.map(function(g) {
      var open = !!_iss.expanded[g.key];
      var devRows = g.devices.map(function(d) {
        var badge = d.status==='rusak'
          ? '<span class="era-badge danger">Rusak</span>'
          : '<span class="era-badge warning">Tidak Display</span>';
        var noteHtml = d.note
          ? '<div class="iss-note-text">💬 '+esc(d.note)+'</div>'
          : '<span class="iss-no-note">—</span>';
        return '<tr>'
          +'<td style="font-weight:600;">'+esc(d.brand||'—')+'</td>'
          +'<td>'+esc(d.device||'—')+'</td>'
          +'<td>'+badge+'</td>'
          +'<td>'+noteHtml+'</td>'
          +'<td style="font-size:12px;color:var(--era-muted);white-space:nowrap;">'+fmtDate(d.lastSubmit)+'</td>'
          +'</tr>';
      }).join('');
      var metaHtml = '<span class="era-badge warning" style="font-size:10px;">'+g.tidak+' Tidak Display</span>'
        +'<span class="era-badge danger" style="font-size:10px;">'+g.rusak+' Rusak</span>'
        +fmtDate(g.lastSubmit);
      var subLabel = _iss.group==='store'
        ? esc(g.pc)+(g.brandToko?' · '+esc(g.brandToko):'')
        : g.devices.length+' device';
      var lduLink = _iss.group==='store'
        ? '<a href="ldu-dashboard.html?store='+encodeURIComponent(g.pc)+'" class="iss-ldu-link" onclick="event.stopPropagation()">'
          +'<i data-lucide="external-link" width="11" height="11"></i>LDU</a>'
        : '';
      return '<div class="iss-accord" id="acc-'+esc(g.key)+'">'
        +'<button class="iss-accord-btn'+(open?' open':'')+'" onclick="issToggleAccord(\''+esc(g.key)+'\')" aria-expanded="'+(open?'true':'false')+'">'
        +'<div>'
        +'<div class="iss-accord-name">'+esc(g.name)+'</div>'
        +'<div class="iss-pc" style="margin-top:2px;">'+subLabel+'</div>'
        +'</div>'
        +'<div class="iss-accord-meta">'+metaHtml+lduLink+'</div>'
        +'<i data-lucide="chevron-down" class="iss-accord-chev" width="16" height="16"></i>'
        +'</button>'
        +'<div class="iss-accord-body'+(open?' open':'')+'">'
        +'<table class="iss-dev-table"><thead><tr>'
        +'<th>Brand</th><th>Device / SN</th><th>Status</th><th>Catatan Store Leader</th><th>Last Submit</th>'
        +'</tr></thead><tbody>'+devRows+'</tbody></table>'
        +'</div></div>';
    }).join('');
    icons();
  }

  window.issToggleAccord = function(key) {
    _iss.expanded[key] = !_iss.expanded[key];
    var btn  = document.querySelector('#acc-'+key+' .iss-accord-btn');
    var body = document.querySelector('#acc-'+key+' .iss-accord-body');
    if (btn)  btn.classList.toggle('open', !!_iss.expanded[key]);
    if (body) body.classList.toggle('open', !!_iss.expanded[key]);
    if (btn)  btn.setAttribute('aria-expanded', String(!!_iss.expanded[key]));
  };

  /* ── Mobile cards ── */
  function renderMobileCards(groups) {
    var el = $id('iss-mobile-cards');
    if (!el) return;
    if (!groups.length) {
      el.innerHTML = '<div class="era-empty" style="padding:48px;"><i data-lucide="inbox" width="28" height="28"></i><span>Tidak ada data.</span></div>';
      icons(); return;
    }
    el.innerHTML = groups.map(function(g) {
      return '<div class="iss-store-card" onclick="issOpenSheet(\''+esc(g.key)+'\')">'
        +'<div class="iss-store-card-body">'
        +'<div class="iss-store-card-name">'+esc(g.name)+'</div>'
        +'<div class="iss-store-card-meta">'+esc(g.pc||'')+(_iss.group==='store'&&g.brandToko?' · '+esc(g.brandToko):'')+'</div>'
        +'<div class="iss-store-card-tags">'
        +'<span class="era-badge muted">'+g.total+' issues</span>'
        +'<span class="era-badge warning">'+g.tidak+' Tidak Display</span>'
        +'<span class="era-badge danger">'+g.rusak+' Rusak</span>'
        +'</div>'
        +'</div>'
        +'<i data-lucide="chevron-right" class="iss-store-card-chev" width="18" height="18"></i>'
        +'</div>';
    }).join('');
    icons();
  }

  /* ── Bottom sheet ── */
  window.issOpenSheet = function(key) {
    var filtered = currentFiltered();
    var groups   = _iss.group==='store' ? groupByStore(filtered) : groupByBrand(filtered);
    var g = groups[key]; if (!g) return;
    var titleEl   = $id('iss-sheet-title');
    var subEl     = $id('iss-sheet-sub');
    var bodyEl    = $id('iss-sheet-body');
    var actionsEl = $id('iss-sheet-actions');
    if (titleEl) titleEl.textContent = g.name;
    if (subEl)   subEl.textContent   = (_iss.group==='store'?g.pc+' · ':'')+g.total+' issues';
    if (bodyEl) {
      var devHtml = g.devices.map(function(d) {
        var badge = d.status==='rusak'
          ? '<span class="era-badge danger">Rusak</span>'
          : '<span class="era-badge warning">Tidak Display</span>';
        return '<div style="padding:12px 0;border-bottom:1px solid var(--era-border);">'
          +'<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">'
          +'<span style="font-size:13px;font-weight:700;flex:1;">'+esc(d.brand||'—')+'</span>'+badge+'</div>'
          +'<div style="font-size:12px;color:var(--era-secondary);">'+esc(d.device||'—')+'</div>'
          +(d.note?'<div style="font-size:12px;color:var(--era-muted);margin-top:4px;font-style:italic;">💬 '+esc(d.note)+'</div>':'')
          +'<div style="font-size:11px;color:var(--era-muted);margin-top:4px;">Last submit: '+fmtDate(d.lastSubmit)+'</div>'
          +'</div>';
      }).join('');
      bodyEl.innerHTML = devHtml||'<div class="era-empty">Tidak ada device.</div>';
    }
    if (actionsEl && _iss.group==='store') {
      actionsEl.innerHTML = '<a href="ldu-dashboard.html?store='+encodeURIComponent(g.pc)+'" class="era-btn era-btn-secondary" style="flex:1;justify-content:center;">'
        +'<i data-lucide="external-link" width="14" height="14"></i> Lihat di LDU</a>';
      icons();
    } else if (actionsEl) actionsEl.innerHTML = '';
    var sheet   = $id('iss-sheet');
    var backdrop= $id('iss-sheet-backdrop');
    if (sheet)   sheet.classList.add('open');
    if (backdrop) backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    icons();
  };

  window.issCloseSheet = function() {
    var sheet   = $id('iss-sheet');
    var backdrop= $id('iss-sheet-backdrop');
    if (sheet)    sheet.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    document.body.style.overflow = '';
  };

  /* ── Flat table ── */
  function renderFlat(data) {
    var col = _iss.sort.col, dir = _iss.sort.dir;
    var sorted = data.slice().sort(function(a,b) {
      var va = a[col]||'', vb = b[col]||'';
      return String(va).localeCompare(String(vb),'id')*dir;
    });
    var total = sorted.length;
    var start = (_iss.page-1)*_iss.pageSize;
    var page  = sorted.slice(start, start+_iss.pageSize);

    var cnt = $id('iss-count');
    if (cnt) cnt.textContent = total.toLocaleString('id-ID')+' issue';

    var cols = [
      {key:'storeName', label:'Toko'},
      {key:'brand',     label:'Brand Device'},
      {key:'device',    label:'Device / SN'},
      {key:'status',    label:'Status'},
      {key:'note',      label:'Catatan Store Leader'},
      {key:'lastSubmit',label:'Last Submit'},
    ];
    var thead = $id('iss-flat-thead');
    if (thead) {
      thead.innerHTML = '<tr>'
        +cols.map(function(c) {
          var cls = c.key===col ? (dir===1?'sort-asc':'sort-desc') : '';
          return '<th class="'+cls+' sortable" onclick="issFlatSort(\''+c.key+'\')" aria-sort="'+(c.key===col?(dir===1?'ascending':'descending'):'none')+'">'+c.label+'</th>';
        }).join('')
        +'</tr>';
    }

    var tbody = $id('iss-flat-tbody');
    if (!tbody) return;
    if (!page.length) {
      tbody.innerHTML = '<tr><td colspan="'+cols.length+'" class="era-empty" style="padding:48px;"><i data-lucide="inbox" width="28" height="28"></i><span>Tidak ada device bermasalah.</span></td></tr>';
      icons(); renderPagination(0); return;
    }
    tbody.innerHTML = page.map(function(d) {
      var badge = d.status==='rusak'
        ? '<span class="era-badge danger">Rusak</span>'
        : '<span class="era-badge warning">Tidak Display</span>';
      var noteHtml = d.note
        ? '<div class="iss-note-text">💬 '+esc(d.note)+'</div>'
        : '<span class="iss-no-note">—</span>';
      return '<tr>'
        +'<td><a href="ldu-dashboard.html?store='+encodeURIComponent(d.plantCode)+'" class="iss-ldu-link">'+esc(d.storeName||d.plantCode)+'</a><div class="iss-pc">'+esc(d.plantCode)+(d.brandToko?' · '+esc(d.brandToko):'')+'</div></td>'
        +'<td style="font-weight:600;">'+esc(d.brand||'—')+'</td>'
        +'<td style="font-size:12px;max-width:240px;">'+esc(d.device||'—')+'</td>'
        +'<td>'+badge+'</td>'
        +'<td>'+noteHtml+'</td>'
        +'<td style="font-size:12px;color:var(--era-muted);white-space:nowrap;">'+fmtDate(d.lastSubmit)+'</td>'
        +'</tr>';
    }).join('');
    icons();
    renderPagination(total);
  }

  window.issFlatSort = function(col) {
    if (_iss.sort.col===col) _iss.sort.dir*=-1;
    else { _iss.sort.col=col; _iss.sort.dir=1; }
    _iss.page=1;
    issRender();
  };

  /* ── Pagination ── */
  function renderPagination(total) {
    var pag = $id('iss-pagination');
    if (!pag) return;
    var pages = Math.ceil(total/_iss.pageSize);
    if (pages<=1) { pag.style.display='none'; return; }
    pag.style.display = 'flex';
    var cur = _iss.page;
    var html = '<button class="iss-pag-btn" onclick="issPagGo('+(cur-1)+')" '+(cur===1?'disabled':'')+'>'
      +'<i data-lucide="chevron-left" width="14" height="14"></i></button>';
    // Window of pages
    var lo = Math.max(1, cur-2), hi = Math.min(pages, cur+2);
    if (lo>1) html += '<button class="iss-pag-btn" onclick="issPagGo(1)">1</button>'+(lo>2?'<span class="iss-pag-info">…</span>':'');
    for (var p=lo; p<=hi; p++) {
      html += '<button class="iss-pag-btn'+(p===cur?' active':'')+'" onclick="issPagGo('+p+')">'+p+'</button>';
    }
    if (hi<pages) html += (hi<pages-1?'<span class="iss-pag-info">…</span>':'')+'<button class="iss-pag-btn" onclick="issPagGo('+pages+')">'+pages+'</button>';
    html += '<button class="iss-pag-btn" onclick="issPagGo('+(cur+1)+')" '+(cur===pages?'disabled':'')+'>'
      +'<i data-lucide="chevron-right" width="14" height="14"></i></button>';
    html += '<span class="iss-pag-info">'+((cur-1)*_iss.pageSize+1)+'–'+Math.min(cur*_iss.pageSize,total)+' / '+total+'</span>';
    pag.innerHTML = html;
    icons();
  }

  window.issPagGo = function(p) {
    _iss.page = p;
    // Scroll to content top
    var el = $id('iss-accord-list')||$id('iss-flat-wrap');
    if (el) el.scrollIntoView({behavior:'smooth', block:'start'});
    issRender();
  };

  /* ── Export ── */
  window.issExportExcel = function() {
    var filtered = currentFiltered();
    if (!filtered.length) {
      if (typeof EraUI!=='undefined') EraUI.toast('Tidak ada data untuk di-export.','warning');
      else alert('Tidak ada data untuk di-export.');
      return;
    }
    var rows = [['No','Plant Code','Nama Toko','Brand Toko','Brand Device','Device / SN','Status','Catatan Store Leader','Last Submit']];
    filtered.forEach(function(d, i) {
      rows.push([i+1, d.plantCode, d.storeName, d.brandToko||'-', d.brand||'-', d.device||'-',
        d.status==='rusak'?'Rusak':'Tidak Display', d.note||'-', fmtDate(d.lastSubmit)]);
    });
    var ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{wch:4},{wch:10},{wch:35},{wch:14},{wch:14},{wch:35},{wch:14},{wch:35},{wch:14}];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Device Issues');
    var now = new Date();
    var dateStr = now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
    XLSX.writeFile(wb, 'ERA-PLANOGRAM_Device-Issues_'+dateStr+'.xlsx');
    if (typeof EraUI!=='undefined') EraUI.toast('Export '+filtered.length+' issue berhasil.','success');
  };

  /* ── Overflow menu ── */
  window.issToggleOverflow = function() {
    var menu = $id('iss-overflow-menu');
    if (menu) menu.classList.toggle('open');
  };

  /* ── Init ── */
  document.addEventListener('DOMContentLoaded', function() {
    // Check URL param for deep link (e.g. from LDU)
    var params = new URLSearchParams(location.search);
    var storeParam = params.get('store');
    if (storeParam) {
      _iss._pendingStore = storeParam;
    }
    issLoad();
  });

  // Post-load: auto-open store from deep link param
  var _origLoad = window.issLoad;
  window.issLoad = function() {
    var sub = $id('iss-header-sub');
    if (sub) sub.textContent = 'Memuat data...';
    issShowLoading();
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action','getIssues');
    fetch(url.toString())
      .then(function(r){return r.json();})
      .then(function(json){
        if (json.status!=='success') throw new Error(json.message||'Gagal memuat');
        _iss.all = json.data||[];
        _iss.activeMonth = json.activeMonth || '';
        issPopulateFilters();
        issRenderKpi();
        issRenderCharts();
        issRender();
        var total = _iss.all.length;
        var stores = new Set(_iss.all.map(function(d){return d.plantCode;})).size;
        var periodeTxt = json.activeMonth ? ' · Periode '+monthLabel(json.activeMonth) : '';
        if (sub) sub.textContent = total.toLocaleString('id-ID')+' issues · '+stores+' toko terdampak'+periodeTxt;
      })
      .catch(function(err){
        issShowError(err.message);
        if (sub) sub.textContent = 'Gagal memuat';
      });
  };

})();
