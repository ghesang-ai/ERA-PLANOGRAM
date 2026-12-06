// assets/js/reminder.js — Auto Reminder v5 (Controlled Reminder & Escalation Center)

(function () {
  'use strict';

  /* ── State ── */
  var _rm = {
    mod:        'ldu',          // 'ldu' | 'foto-ldu' | 'rak-samsung'
    rows:       [],             // all rows from API
    rowsMod:    '',             // mod that owns current _rm.rows
    loadSeq:    0,
    templates:  { l1:'', l2:'', l3:'' },
    campaign:   '',
    period:     '',
    hasToken:   false,
    dryRun:     false,
    sending:    false,
    selected:   {},             // plantCode -> true
    activeLevel: 0,             // 0 = no filter
    previewTab:  1,
    kpi:        { belum:0, sentToday:0, l3:0 },
    areas:      {},
    rakCfg:     null,
    // pending send batch (set before confirm dialog opens)
    _pendingPcs: [],
    _pendingLabel: '',
  };

  var SEND_BATCH = 15;
  var MONTHS_ID  = ['Januari','Februari','Maret','April','Mei','Juni','Juli',
                    'Agustus','September','Oktober','November','Desember'];
  var RAK_OLD_MSG = 'Apps Script belum diperbarui. Tempel Code.gs terbaru di Extensions → Apps Script, lalu Deploy → Manage deployments → New version.';

  /* ── Helpers ── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function $id(id) { return document.getElementById(id); }
  function isRak()  { return _rm.mod === 'rak-samsung'; }
  function isFoto() { return _rm.mod === 'foto-ldu'; }
  function usesMonthName() { return isRak() || isFoto(); }
  function monthNameId(m) {
    var p = String(m||'').split('-');
    return p.length===2 ? MONTHS_ID[parseInt(p[1],10)-1]+' '+p[0] : String(m||'');
  }
  function fmtPhone(p) {
    if (!p) return '';
    var local = p.indexOf('62')===0 ? '0'+p.slice(2) : p;
    return local.replace(/(\d{4})(?=\d)/g,'$1-');
  }
  function nowHHMM() {
    var d = new Date();
    return d.getHours().toString().padStart(2,'0')+':'+d.getMinutes().toString().padStart(2,'0');
  }
  function renderTpl(tpl, ctx) {
    return String(tpl||'').replace(/\{(\w+)\}/g, function(m,k) {
      return (ctx[k]!==undefined && ctx[k]!==null && ctx[k]!=='') ? ctx[k] : m;
    });
  }
  function renderTplHighlight(tpl) {
    // Returns HTML with {variable} spans highlighted, HTML-escaped otherwise
    return String(tpl||'').split(/(\{[A-Za-z_]\w*\})/).map(function(part) {
      if (/^\{[A-Za-z_]\w*\}$/.test(part)) {
        return '<span class="rmd-wa-var">'+esc(part)+'</span>';
      }
      return esc(part);
    }).join('');
  }

  /* ── Dry-run toggle ── */
  window.rmToggleDryRun = function() {
    _rm.dryRun = !_rm.dryRun;
    var notice = $id('rmd-dryrun-notice');
    var btn    = $id('btn-dryrun-toggle');
    if (notice) notice.style.display = _rm.dryRun ? 'block' : 'none';
    if (btn) btn.style.background = _rm.dryRun ? 'var(--era-ice)' : '';
    if (typeof EraUI !== 'undefined') {
      EraUI.toast(_rm.dryRun ? 'Dry-run aktif — pengiriman disimulasikan' : 'Dry-run nonaktif — pengiriman nyata', 'info');
    }
  };

  /* ── Module switch ── */
  window.rmSetMod = function(m) {
    if (_rm.sending) return;
    _rm.mod = (m==='rak-samsung'||m==='foto-ldu') ? m : 'ldu';
    ['ldu','foto','rak'].forEach(function(k) {
      var el = $id('camp-'+k);
      if (el) {
        var active = (k==='ldu'&&_rm.mod==='ldu')||(k==='foto'&&_rm.mod==='foto-ldu')||(k==='rak'&&_rm.mod==='rak-samsung');
        el.classList.toggle('active', active);
        el.setAttribute('aria-selected', String(active));
      }
    });
    var brand = $id('rmd-filter-brand');
    if (brand) brand.style.display = isRak() ? 'none' : '';
    var fs = $id('rmd-filter-submit');
    if (fs) {
      fs.options[0].textContent = isFoto() ? '❌ Belum Upload Foto' : '❌ Belum Submit';
      fs.options[1].textContent = isFoto() ? '✅ Sudah Upload Foto' : '✅ Sudah Submit';
      fs.value = 'belum';
    }
    var backLink = $id('rmd-back-link');
    if (backLink) backLink.href = isRak() ? 'rak-dashboard.html' : isFoto() ? 'wallbay-dashboard.html' : 'ldu-dashboard.html';
    _rm.selected = {};
    _rm.activeLevel = 0;
    rmUpdateBulkBar();
    rmUpdateLevelCards();
    if ($id('rmd-result-box')) $id('rmd-result-box').innerHTML = '';
    // Update URL
    var u = new URL(location.href);
    if (_rm.mod!=='ldu') u.searchParams.set('modul',_rm.mod); else u.searchParams.delete('modul');
    history.replaceState(null,'',u.toString());
    rmLoad();
  };

  /* ── Level filter toggle ── */
  window.rmToggleLevel = function(lvl) {
    _rm.activeLevel = (_rm.activeLevel===lvl) ? 0 : lvl;
    rmUpdateLevelCards();
    rmRenderList();
  };
  function rmUpdateLevelCards() {
    [1,2,3].forEach(function(n) {
      var card = $id('lvl-card-'+n);
      if (!card) return;
      card.classList.remove('active-l1','active-l2','active-l3');
      card.setAttribute('aria-pressed','false');
      if (_rm.activeLevel===n) {
        card.classList.add('active-l'+n);
        card.setAttribute('aria-pressed','true');
      }
    });
  }

  /* ── Load data ── */
  window.rmLoad = function() {
    var seq = ++_rm.loadSeq;
    var modAtStart = _rm.mod;
    _rm.rowsMod = '';
    _rm.selected = {};
    rmUpdateBulkBar();
    // Show loading state
    var tbody = $id('rmd-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="10" class="era-empty"><i data-lucide="loader" class="era-spin" width="24" height="24"></i><span>Memuat data...</span></td></tr>';
    if (typeof lucide!=='undefined') lucide.createIcons();
    var cardList = $id('rmd-card-list');
    if (cardList) cardList.innerHTML = '';
    var hdrSub = $id('rmd-header-sub');
    if (hdrSub) hdrSub.textContent = 'Memuat data...';

    var fetchPromise = (modAtStart==='rak-samsung') ? fetchRakData() : fetchLduData(modAtStart==='foto-ldu'?'foto_ldu':'');
    fetchPromise.then(function(json) {
      if (seq !== _rm.loadSeq) return;
      _rm.rows       = json.data || [];
      _rm.rowsMod    = modAtStart;
      _rm.templates  = json.templates || _rm.templates;
      _rm.campaign   = json.campaignName || '';
      _rm.period     = json.activeMonth  || '';
      _rm.hasToken   = !!json.hasToken;
      // KPI
      var belum = json.pendingCount != null ? json.pendingCount : _rm.rows.filter(function(r){return !r.submitted;}).length;
      var sentToday = json.sentTodayCount != null ? json.sentTodayCount : _rm.rows.filter(function(r){return !!r.sentToday;}).length;
      var l3 = _rm.rows.filter(function(r){return r.level===3;}).length;
      _rm.kpi = { belum:belum, sentToday:sentToday, l3:l3 };

      $id('rmd-token-warn').style.display = _rm.hasToken ? 'none' : 'block';
      rmRenderKpi();
      rmPopulateFilters();
      rmUpdateLeaderWarn();
      rmRenderList();
      var sub = (_rm.period?'Periode '+_rm.period+' · ':'')+(_rm.campaign||'');
      if (hdrSub) hdrSub.textContent = sub || 'Siap kirim';
    }).catch(function(err) {
      if (seq!==_rm.loadSeq) return;
      var msg = '<tr><td colspan="10" class="era-empty"><i data-lucide="alert-triangle" width="24" height="24" style="color:var(--era-danger)"></i><span>'+esc(err.message)+'</span></td></tr>';
      if (tbody) { tbody.innerHTML = msg; if (typeof lucide!=='undefined') lucide.createIcons(); }
      if (hdrSub) hdrSub.textContent = 'Gagal memuat';
    });
  };

  async function fetchLduData(campaign) {
    if (!Object.keys(_rm.areas).length) {
      try { _rm.areas = await (await fetch('assets/data/store-areas.json')).json(); } catch(e) { _rm.areas={}; }
    }
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action','getReminderData');
    if (campaign) url.searchParams.set('campaign',campaign);
    var json = await (await fetch(url.toString())).json();
    if (json.status!=='success') throw new Error(json.message||'Gagal memuat data');
    if (campaign && json.campaign!==campaign) throw new Error(RAK_OLD_MSG);
    json.data = (json.data||[]).map(function(r) {
      if (!r.city && _rm.areas[r.plantCode]) r.city = _rm.areas[r.plantCode];
      return r;
    });
    return json;
  }

  async function fetchRakData() {
    if (!_rm.rakCfg) _rm.rakCfg = await (await fetch('assets/data/rak-samsung.json')).json();
    var url = new URL(CONFIG.API_URL);
    url.searchParams.set('action','getReminderData');
    url.searchParams.set('campaign','rak_samsung');
    url.searchParams.set('codes',Object.keys(_rm.rakCfg.stores).join(','));
    var json = await (await fetch(url.toString())).json();
    if (json.status!=='success') throw new Error(json.message||'Gagal memuat data');
    if (json.campaign!=='rak_samsung') throw new Error(RAK_OLD_MSG);
    json.data = (json.data||[]).map(function(r) {
      var st = _rm.rakCfg.stores[r.plantCode]||{};
      r.storeName = st.name||r.storeName||r.plantCode;
      r.city = r.city||st.area||'';
      r.brandToko = 'Samsung Store';
      return r;
    });
    return json;
  }

  /* ── KPI render ── */
  function rmRenderKpi() {
    var k = _rm.kpi;
    var total = _rm.rows.length || 0;
    var el, sub;
    el = $id('kpi-belum'); if (el) el.textContent = k.belum;
    el = $id('kpi-belum-sub'); if (el) el.textContent = 'dari '+total+' toko';
    el = $id('kpi-sent'); if (el) el.textContent = k.sentToday;
    el = $id('kpi-sent-sub'); if (el) el.textContent = 'toko hari ini';
    el = $id('kpi-l3'); if (el) {
      el.textContent = k.l3;
      el.className = 'era-kpi-value'+(k.l3>0?' danger':'');
    }
    // Level card numbers
    [1,2,3].forEach(function(n) {
      var cnt = _rm.rows.filter(function(r){return r.level===n;}).length;
      var el = $id('lvl-num-'+n); if (el) el.textContent = cnt;
    });
  }

  /* ── Leader warning ── */
  function rmUpdateLeaderWarn() {
    var box = $id('rmd-leader-warn');
    if (!box) return;
    var miss = isRak() ? _rm.rows.filter(function(r){return !r.phoneOk;}).length : 0;
    if (!miss) { box.style.display='none'; return; }
    box.style.display = 'block';
    box.innerHTML = '<div class="era-error-banner"><i data-lucide="alert-triangle" width="16" height="16"></i>'+
      '<span><b>'+miss+' dari '+_rm.rows.length+' toko Samsung</b> belum punya nomor HP di database — '+
      'import di <a href="reminder-settings.html" style="font-weight:700;">Settings → Database Store Leader</a>.</span></div>';
    if (typeof lucide!=='undefined') lucide.createIcons();
  }

  /* ── Populate filters ── */
  function rmPopulateFilters() {
    var areas  = _rm.rows.map(function(r){return r.city||'';}).filter(function(v,i,a){return v&&a.indexOf(v)===i;}).sort();
    var brands = _rm.rows.map(function(r){return r.brandToko||'';}).filter(function(v,i,a){return v&&a.indexOf(v)===i;}).sort();
    var aEl = $id('rmd-filter-area');
    if (aEl) {
      var prev = aEl.value;
      aEl.innerHTML = '<option value="">Semua Area</option>'+areas.map(function(c){return '<option>'+esc(c)+'</option>';}).join('');
      aEl.value = prev;
    }
    var bEl = $id('rmd-filter-brand');
    if (bEl) {
      var prev2 = bEl.value;
      bEl.innerHTML = '<option value="">Semua Brand</option>'+brands.map(function(b){return '<option>'+esc(b)+'</option>';}).join('');
      bEl.value = prev2;
    }
  }

  /* ── Filtered list ── */
  function currentFiltered() {
    var q   = ($id('rmd-search')?($id('rmd-search').value||''):'').toLowerCase();
    var fs  = $id('rmd-filter-submit') ? $id('rmd-filter-submit').value : 'belum';
    var fa  = $id('rmd-filter-area') ? $id('rmd-filter-area').value : '';
    var fb  = $id('rmd-filter-brand') ? $id('rmd-filter-brand').value : '';
    var fl  = _rm.activeLevel;
    return _rm.rows.filter(function(r) {
      if (fs==='belum' && r.submitted) return false;
      if (fs==='sudah' && !r.submitted) return false;
      if (fa && r.city!==fa) return false;
      if (fb && r.brandToko!==fb) return false;
      if (fl && r.level!==fl) return false;
      if (q) {
        var hay = (r.plantCode+' '+r.storeName+' '+(r.storeLeader||'')+' '+(r.city||'')).toLowerCase();
        if (hay.indexOf(q)===-1) return false;
      }
      return true;
    });
  }

  /* ── Render: table + card list ── */
  window.rmRenderList = function() {
    var list = currentFiltered();
    var nBelum = list.filter(function(r){return !r.submitted;}).length;
    var nSudah = list.length - nBelum;
    var countEl = $id('rmd-count');
    if (countEl) countEl.textContent = isFoto()
      ? '❌ '+nBelum+' belum upload · ✅ '+nSudah+' sudah'+(list.length!==_rm.rows.length?' ('+_rm.rows.length+' total)':'')
      : '❌ '+nBelum+' belum submit · ✅ '+nSudah+' sudah'+(list.length!==_rm.rows.length?' ('+_rm.rows.length+' total)':'');

    // Alert banner
    var alert = $id('rmd-alert');
    var alertCount = $id('rmd-alert-count');
    var alertMsg   = $id('rmd-alert-msg');
    var pendingCurrent = list.filter(function(r){return !r.submitted && r.phoneOk;}).length;
    if (alert) {
      alert.style.display = pendingCurrent>0 ? 'flex' : 'none';
      if (alertCount) alertCount.textContent = pendingCurrent+' toko';
      if (alertMsg)   alertMsg.textContent   = isFoto()
        ? ' belum upload foto dan bisa dikirimi reminder.'
        : ' belum submit dan bisa dikirimi reminder.';
    }

    renderDesktopTable(list);
    renderMobileCards(list);
    rmUpdateCheckAll(list);
  };

  function renderDesktopTable(list) {
    var tbody = $id('rmd-tbody');
    if (!tbody) return;
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="era-empty"><i data-lucide="inbox" width="24" height="24"></i><span>'+(
        isFoto()&&!_rm.rows.length ? 'Belum ada toko yang submit LDU periode ini.' : 'Tidak ada toko yang cocok filter.'
      )+'</span></td></tr>';
      if (typeof lucide!=='undefined') lucide.createIcons();
      return;
    }
    tbody.innerHTML = list.map(function(r) {
      var lvlColor = r.level===1?'info':r.level===2?'warning':'danger';
      var lvlTxt = r.level===1?'Lv.1 Gentle':r.level===2?'Lv.2 Urgent':'Lv.3 Escalate';
      var stBadge = isFoto()
        ? (r.submitted ? '<span class="era-badge success">📷 '+(r.fotoCount||0)+' foto</span>' : '<span class="era-badge danger">Belum Foto</span>')
        : (r.submitted ? '<span class="era-badge success">Sudah Submit</span>'                   : '<span class="era-badge danger">Belum Submit</span>');
      var phoneCell = r.phoneOk
        ? '<span class="rmd-phone-ok">'+esc(fmtPhone(r.phone))+'</span>'
        : '<span class="rmd-phone-bad">Tidak di DB</span>';
      var canSend = r.phoneOk && !r.submitted && _rm.rowsMod===_rm.mod;
      var checked = _rm.selected[r.plantCode] ? ' checked' : '';
      var cb = canSend
        ? '<input type="checkbox" data-pc="'+esc(r.plantCode)+'" onchange="rmToggleOne(this)"'+checked+' aria-label="Pilih '+esc(r.storeName)+'">'
        : '<input type="checkbox" disabled title="'+(r.submitted?'Sudah submit':'Nomor HP tidak ada')+'">';
      var histBtn = '<button class="rmd-hist-btn" onclick="rmOpenHistory(\''+esc(r.plantCode)+'\')">Riwayat</button>';
      var sendBtn = '<button class="rmd-send-btn" onclick="rmSendOne(\''+esc(r.plantCode)+'\')"'+(canSend?'':' disabled')+'>Kirim</button>';
      return '<tr class="'+(r.submitted?'row-submitted':'')+'">'
        +'<td>'+cb+'</td>'
        +'<td><span class="rmd-pc">'+esc(r.plantCode)+'</span></td>'
        +'<td>'+esc(r.storeName)+'<div class="rmd-pc">'+esc(r.brandToko||'')+'</div></td>'
        +'<td>'+esc(r.city||'—')+'</td>'
        +'<td>'+stBadge+'</td>'
        +'<td>'+esc(r.storeLeader||'—')+'</td>'
        +'<td>'+phoneCell+'</td>'
        +'<td><span class="era-badge '+lvlColor+'">'+lvlTxt+'</span></td>'
        +'<td style="text-align:center;font-variant-numeric:tabular-nums;">'+(r.reminderCount||0)+'×</td>'
        +'<td style="display:flex;gap:6px;">'+histBtn+sendBtn+'</td>'
        +'</tr>';
    }).join('');
    if (typeof lucide!=='undefined') lucide.createIcons();
  }

  function renderMobileCards(list) {
    var cardList = $id('rmd-card-list');
    if (!cardList) return;
    if (!list.length) {
      cardList.innerHTML = '<div class="era-empty" style="padding:40px 0;"><i data-lucide="inbox" width="32" height="32"></i><span>'+(
        isFoto()&&!_rm.rows.length ? 'Belum ada toko yang submit LDU.' : 'Tidak ada toko yang cocok filter.'
      )+'</span></div>';
      if (typeof lucide!=='undefined') lucide.createIcons();
      return;
    }
    cardList.innerHTML = list.map(function(r) {
      var lvlColor = r.level===1?'info':r.level===2?'warning':'danger';
      var lvlTxt   = r.level===1?'Lv.1 Gentle':r.level===2?'Lv.2 Urgent':'Lv.3 Escalate';
      var stBadge  = isFoto()
        ? (r.submitted ? '<span class="era-badge success">📷 '+(r.fotoCount||0)+' foto</span>' : '<span class="era-badge danger">Belum Foto</span>')
        : (r.submitted ? '<span class="era-badge success">Sudah Submit</span>'                   : '<span class="era-badge danger">Belum Submit</span>');
      var canSend = r.phoneOk && !r.submitted && _rm.rowsMod===_rm.mod;
      var isSelected = !!_rm.selected[r.plantCode];
      var cbHtml = canSend
        ? '<input type="checkbox" class="rmd-rec-card-cb" data-pc="'+esc(r.plantCode)+'" onchange="rmToggleOne(this)" '+( isSelected?'checked':'')+' aria-label="Pilih '+esc(r.storeName)+'">'
        : '<input type="checkbox" class="rmd-rec-card-cb" disabled>';
      return '<div class="rmd-rec-card'+(isSelected?' selected':'')+'" id="card-'+esc(r.plantCode)+'">'
        +cbHtml
        +'<div class="rmd-rec-card-body">'
        +'<div class="rmd-rec-name">'+esc(r.storeName)+'</div>'
        +'<div class="rmd-rec-meta">'+esc(r.plantCode)+(r.city?' · '+esc(r.city):'')+(r.brandToko?' · '+esc(r.brandToko):'')+'</div>'
        +'<div class="rmd-rec-tags">'
        +stBadge
        +'<span class="era-badge '+lvlColor+'">'+lvlTxt+'</span>'
        +(r.phoneOk?'<span class="era-badge muted">📱 '+esc(fmtPhone(r.phone))+'</span>':'<span class="era-badge danger">No HP ✗</span>')
        +'<span class="era-badge muted">'+(r.reminderCount||0)+'× terkirim</span>'
        +'</div>'
        +'<div class="rmd-rec-actions">'
        +'<button class="rmd-hist-btn" onclick="rmOpenHistory(\''+esc(r.plantCode)+'\')">Riwayat</button>'
        +(canSend?'<button class="rmd-send-btn" onclick="rmSendOne(\''+esc(r.plantCode)+'\')">Kirim</button>':'')
        +'</div>'
        +'</div>'
        +'</div>';
    }).join('');
    if (typeof lucide!=='undefined') lucide.createIcons();
  }

  /* ── Checkbox ── */
  window.rmToggleOne = function(cb) {
    var pc = cb.getAttribute('data-pc');
    if (cb.checked) _rm.selected[pc] = true; else delete _rm.selected[pc];
    // Sync mobile card selection style
    var card = document.getElementById('card-'+pc);
    if (card) card.classList.toggle('selected', cb.checked);
    rmUpdateBulkBar();
  };

  window.rmToggleAll = function(checked) {
    currentFiltered().forEach(function(r) {
      if (!r.phoneOk||r.submitted) return;
      if (checked) _rm.selected[r.plantCode]=true; else delete _rm.selected[r.plantCode];
    });
    rmRenderList();
    rmUpdateBulkBar();
  };

  function rmUpdateCheckAll(list) {
    var allCb = $id('rmd-check-all');
    if (!allCb) return;
    var sendable = list.filter(function(r){return r.phoneOk&&!r.submitted;});
    var allChecked = sendable.length>0 && sendable.every(function(r){return _rm.selected[r.plantCode];});
    allCb.checked = allChecked;
    allCb.indeterminate = !allChecked && sendable.some(function(r){return _rm.selected[r.plantCode];});
  }

  /* ── Bulk bar ── */
  function rmUpdateBulkBar() {
    var n = Object.keys(_rm.selected).length;
    var bar = $id('rmd-bulk-bar');
    var cnt = $id('rmd-bulk-count');
    if (bar) bar.classList.toggle('visible', n>0);
    if (cnt) cnt.textContent = n+' toko dipilih';
  }

  window.rmClearSelection = function() {
    _rm.selected = {};
    rmRenderList();
    rmUpdateBulkBar();
  };

  /* ── Preview modal ── */
  window.rmOpenPreview = function() {
    rmRenderPreview();
    var dlg = $id('dlg-preview');
    if (dlg && dlg.showModal) dlg.showModal();
  };

  window.rmSetPreviewTab = function(lvl) {
    _rm.previewTab = lvl;
    ['ptab-1','ptab-2','ptab-3'].forEach(function(id,i) {
      var t = $id(id); if (!t) return;
      t.classList.remove('active-l1','active-l2','active-l3');
      t.setAttribute('aria-selected','false');
      if (i+1===lvl) { t.classList.add('active-l'+lvl); t.setAttribute('aria-selected','true'); }
    });
    rmRenderPreview();
  };

  function rmRenderPreview() {
    var lvl = _rm.previewTab;
    var tpl = lvl===1?_rm.templates.l1:lvl===2?_rm.templates.l2:_rm.templates.l3;
    var pending = _rm.rows.filter(function(r){return !r.submitted;});
    var sample = currentFiltered()[0]||pending[0]||_rm.rows[0]||{
      storeName: isRak()?'SES CONTOH':'ERAFONE CONTOH', plantCode: isRak()?'S000':'E000',
      storeLeader:'Budi', city:'JAKARTA', region:'Region 5'
    };
    // Filled preview (for context)
    var filledHtml = renderTplHighlight(renderTpl(tpl,{
      nama_toko:    sample.storeName,
      kode_toko:    sample.plantCode,
      store_leader: sample.storeLeader||'Store Leader',
      city:         sample.city||'-',
      region:       sample.region||'Region 5',
      campaign:     _rm.campaign||(isRak()?'Rak Aksesoris Samsung':isFoto()?'Foto LDU & Wallbay':'Compliance LDU'),
      level:        'Level '+lvl,
      periode:      usesMonthName()?monthNameId(_rm.period):(_rm.period||'')
    }));
    var bubble = $id('dlg-preview-bubble');
    var timeEl = $id('dlg-preview-time');
    if (bubble) bubble.innerHTML = filledHtml||'<em style="color:var(--era-muted)">(template kosong — atur di Settings)</em>';
    if (timeEl) timeEl.textContent = nowHHMM()+'  ✓✓';
  }

  /* ── Send flow ── */
  window.rmSendOne = function(pc) {
    if (_rm.rowsMod!==_rm.mod) { _toast('Data belum selesai dimuat.','warning'); return; }
    rmConfirmAndSend([pc], 'Kirim 1 toko');
  };

  window.rmSendSelected = function() {
    var pcs = Object.keys(_rm.selected);
    if (!pcs.length) { _toast('Belum ada toko yang dicentang.','warning'); return; }
    rmConfirmAndSend(pcs, 'Blast Terpilih');
  };

  window.rmSendAllFiltered = function() {
    if (_rm.rowsMod!==_rm.mod) { _toast('Data tab ini belum selesai dimuat.','warning'); return; }
    var pcs = currentFiltered().filter(function(r){return r.phoneOk&&!r.submitted;}).map(function(r){return r.plantCode;});
    if (!pcs.length) {
      _toast(isFoto()?'Tidak ada toko Belum Foto dengan nomor HP pada filter ini.':'Tidak ada toko Belum Submit dengan nomor HP pada filter ini.','warning');
      return;
    }
    // Warn if a level / area filter is active → scope is filtered, not all toko
    var filterActive = !!($id('rmd-filter-area')?$id('rmd-filter-area').value:'') ||
                       !!($id('rmd-filter-brand')?$id('rmd-filter-brand').value:'') ||
                       _rm.activeLevel>0 ||
                       !!($id('rmd-search')?$id('rmd-search').value:'');
    rmConfirmAndSend(pcs, 'Scan & Kirim Semua'+(filterActive?' (filter aktif)':''));
  };

  function rmConfirmAndSend(pcs, label) {
    if (_rm.sending) return;
    if (_rm.rowsMod!==_rm.mod) { _toast('Data belum selesai dimuat. Tunggu lalu coba lagi.','warning'); return; }
    // Validate pcs against current rows
    var valid = {};
    _rm.rows.forEach(function(r){valid[r.plantCode]=true;});
    pcs = pcs.filter(function(pc){return valid[pc];});
    if (!pcs.length) { _toast('Tidak ada toko valid untuk dikirim.','warning'); return; }

    _rm._pendingPcs   = pcs;
    _rm._pendingLabel = label;

    // Build confirm dialog content
    var isScanAll = label.indexOf('Scan & Kirim Semua')===0;
    var filterDesc = isScanAll ? ('<b>Scope: '+pcs.length+' toko '+
      (isFoto()?'Belum Upload Foto':'Belum Submit')+' yang punya nomor HP</b>'+
      (label.indexOf('filter aktif')>=0?' (sesuai filter aktif saat ini — toko di luar filter TIDAK dikirim)':'')) :
      ('<b>'+pcs.length+' toko dipilih</b> — '+label);
    var html = filterDesc;
    if (!_rm.hasToken && !_rm.dryRun) {
      html += '<br><span style="color:var(--era-danger);font-size:12px;">⚠️ Token Fonnte belum diset — pesan kemungkinan GAGAL.</span>';
    }
    var scopeEl = $id('dlg-confirm-scope');
    if (scopeEl) scopeEl.innerHTML = html;

    // Dry-run notice in confirm
    var dryEl = $id('dlg-confirm-dryrun');
    if (dryEl) dryEl.style.display = _rm.dryRun ? 'block' : 'none';

    // Level 3 AM escalation
    var hasL3 = pcs.some(function(pc){
      var r = _rm.rows.find(function(x){return x.plantCode===pc;});
      return r && r.level===3;
    });
    var amWrap = $id('dlg-confirm-am-wrap');
    var amList = $id('dlg-confirm-am-list');
    if (amWrap) amWrap.style.display = 'none';
    if (hasL3 && amList) {
      var l3rows = pcs.map(function(pc){return _rm.rows.find(function(x){return x.plantCode===pc;});})
        .filter(function(r){return r&&r.level===3;});
      // Collect unique AM recipients
      var amMap = {};
      l3rows.forEach(function(r) {
        var amName = r.areaManager||r.am||'';
        var amPhone = r.amPhone||r.amPhone||'';
        if (amName) amMap[amName] = amPhone;
      });
      var amKeys = Object.keys(amMap);
      if (amKeys.length) {
        amWrap.style.display = 'block';
        amList.innerHTML = amKeys.map(function(name) {
          return '<div class="rmd-am-row">'
            +'<span class="rmd-am-name">'+esc(name)+'</span>'
            +'<span class="rmd-am-phone">'+(amMap[name]?esc(fmtPhone(amMap[name])):'Nomor tidak ada')+'</span>'
            +'</div>';
        }).join('');
      }
    }

    var dlg = $id('dlg-confirm');
    if (dlg && dlg.showModal) {
      if (typeof lucide!=='undefined') lucide.createIcons();
      dlg.showModal();
    }
  }

  window.rmDoConfirmedSend = function() {
    var dlg = $id('dlg-confirm');
    if (dlg) dlg.close();
    doSend(_rm._pendingPcs);
  };

  async function doSend(pcs) {
    _rm.sending = true;
    rmSetButtons(true);
    var box = $id('rmd-result-box');
    if (box) box.innerHTML = '<div class="era-card" style="padding:14px;"><i data-lucide="loader" class="era-spin" width="16" height="16" style="vertical-align:middle;margin-right:6px;"></i> Mengirim ke '+pcs.length+' toko...</div>';
    if (typeof lucide!=='undefined') lucide.createIcons();

    // DRY-RUN: simulate success without real network call
    if (_rm.dryRun) {
      await new Promise(function(r){setTimeout(r,800);});
      var fakeResults = pcs.map(function(pc){
        var row = _rm.rows.find(function(x){return x.plantCode===pc;})||{};
        return { ok:true, plantCode:pc, storeName:row.storeName||pc, detail:'[DRY-RUN] simulasi berhasil' };
      });
      rmRenderResult(fakeResults, true);
      _rm.sending = false;
      rmSetButtons(false);
      return;
    }

    var all = [];
    try {
      for (var i=0; i<pcs.length; i+=SEND_BATCH) {
        var chunk = pcs.slice(i, i+SEND_BATCH);
        var body  = isRak() ? { action:'sendReminder', campaign:'rak_samsung', plantCodes:chunk }
                  : isFoto() ? { action:'sendReminder', campaign:'foto_ldu',   plantCodes:chunk }
                  : { action:'sendReminder', plantCodes:chunk };
        var res  = await fetch(CONFIG.API_URL, { method:'POST', headers:{'Content-Type':'text/plain'}, body:JSON.stringify(body) });
        var json = await res.json();
        if (json.status!=='success') throw new Error(json.message||'Gagal mengirim');
        all = all.concat(json.results||[]);
        if (box) box.innerHTML = '<div class="era-card" style="padding:14px;"><i data-lucide="loader" class="era-spin" width="16" height="16" style="vertical-align:middle;margin-right:6px;"></i> '+Math.min(i+SEND_BATCH,pcs.length)+' / '+pcs.length+' diproses...</div>';
        if (typeof lucide!=='undefined') lucide.createIcons();
      }
      rmRenderResult(all, false);
    } catch(err) {
      if (box) box.innerHTML = '<div class="era-card era-error-banner" style="margin:0;border-radius:12px;">'+esc(err.message)+'</div>';
    } finally {
      _rm.sending = false;
      rmSetButtons(false);
      rmLoad();
    }
  }

  function rmSetButtons(disabled) {
    ['btn-scan'].forEach(function(id){
      var b = $id(id); if (b) b.disabled = disabled;
    });
    var bulkSend = document.querySelector('.rmd-bulk-send');
    if (bulkSend) bulkSend.disabled = disabled;
  }

  function rmRenderResult(results, isDry) {
    var ok  = results.filter(function(r){return r.ok;});
    var bad = results.filter(function(r){return !r.ok;});
    var box = $id('rmd-result-box');
    if (!box) return;
    var html = '<div class="era-card" style="padding:16px;margin-top:0;">'
      +(isDry?'<span class="rmd-dryrun-badge" style="margin-bottom:10px;display:inline-flex;"><i data-lucide="flask-conical" width="13" height="13"></i> DRY-RUN</span><br>':'')
      +'<b>✅ Terkirim '+ok.length+' · ❌ Gagal '+bad.length+'</b>';
    if (bad.length) {
      html += '<ul style="margin:8px 0 0;padding-left:18px;">'
        +bad.map(function(r){return '<li style="color:var(--era-danger);font-size:12px;">'+esc(r.plantCode)+(r.storeName?' — '+esc(r.storeName):'')+': '+esc(r.detail||'gagal')+'</li>';}).join('')
        +'</ul>';
    }
    html += '</div>';
    box.innerHTML = html;
    if (typeof lucide!=='undefined') lucide.createIcons();
    _toast(isDry ? 'Dry-run selesai: '+ok.length+' simulasi berhasil' : ok.length+' terkirim'+(bad.length?' · '+bad.length+' gagal':''), bad.length?'warning':'success');
  }

  /* ── History modal ── */
  window.rmOpenHistory = function(pc) {
    var row = _rm.rows.find(function(r){return r.plantCode===pc;});
    var storeEl = $id('dlg-history-store');
    if (storeEl) storeEl.textContent = row ? row.storeName+' · '+pc : pc;
    var listEl  = $id('dlg-history-list');
    var emptyEl = $id('dlg-history-empty');
    var hist = (row && row.history) ? row.history : [];
    if (!hist.length) {
      if (listEl) listEl.innerHTML = '';
      if (emptyEl) emptyEl.style.display = 'flex';
      if (listEl) listEl.style.display = 'none';
    } else {
      if (emptyEl) emptyEl.style.display = 'none';
      if (listEl) {
        listEl.style.display = 'flex';
        listEl.innerHTML = hist.slice().reverse().map(function(h) {
          var statusColor = h.status==='sent'||h.status==='delivered' ? 'success'
            : h.status==='failed' ? 'danger' : h.status==='accepted' ? 'info' : 'muted';
          var statusTxt = { queued:'Antrian', accepted:'Diterima', sent:'Terkirim', delivered:'Tersampaikan', failed:'Gagal' }[h.status]||h.status||'—';
          return '<div class="rmd-hist-row">'
            +'<span class="rmd-hist-ts">'+esc(h.ts||'—')+'</span>'
            +'<span class="era-badge '+statusColor+' rmd-hist-status">'+esc(statusTxt)+'</span>'
            +'<span class="rmd-hist-detail">'+esc(h.detail||'—')+'</span>'
            +'</div>';
        }).join('');
      }
    }
    var dlg = $id('dlg-history');
    if (dlg && dlg.showModal) dlg.showModal();
  };

  /* ── Toast helper ── */
  function _toast(msg, type) {
    if (typeof EraUI!=='undefined' && EraUI.toast) EraUI.toast(msg, type);
    else console.log('[Reminder]', type, msg);
  }

  /* ── Init ── */
  document.addEventListener('DOMContentLoaded', function() {
    var m = new URLSearchParams(location.search).get('modul');
    rmSetMod(m==='rak-samsung'||m==='foto-ldu' ? m : 'ldu');
    // Keyboard on level cards
    document.querySelectorAll('.rmd-level-card').forEach(function(card) {
      card.addEventListener('keydown', function(e) {
        if (e.key==='Enter'||e.key===' ') { e.preventDefault(); card.click(); }
      });
    });
    // Close dialogs on backdrop click
    ['dlg-preview','dlg-confirm','dlg-history'].forEach(function(id) {
      var dlg = $id(id);
      if (!dlg) return;
      dlg.addEventListener('click', function(e) { if (e.target===dlg) dlg.close(); });
    });
  });

})();
