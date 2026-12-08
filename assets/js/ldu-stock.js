// assets/js/ldu-stock.js — ERA-PLANOGRAM · Analisis Stock LDU (dari file Excel SAP mingguan)
// Berdiri sendiri: tidak menyentuh CONFIG / Google Sheets / Apps Script.
// Sumber data: file Excel diupload user tiap minggu (Sheet1), kolom J = "Brand Name".
// Requires: SheetJS (xlsx), jsPDF, era-ui.js

'use strict';

/* ── MASTER DAFTAR BRAND ──
   Seluruh brand unik dari kolom J "Brand Name" (Sheet1) file stock LDU Region 5,
   ditambah ZTE & ITELL sesuai permintaan — tetap muncul di filter walau 0 unit
   di file minggu berjalan. */
var STOCK_KNOWN_BRANDS = [
  'ACMIC', 'ADAM ELEMENTS', 'ADVAN', 'AmazingThing', 'ANKER', 'APPLE',
  'B & W', 'Belkin', 'BOSE', 'BOYA', 'BUGANI', 'CARE', 'CHANGHONG', 'COROS',
  'DIVOOM', 'DJI', 'DREAME', 'Feeltek', 'Garmin', 'GMC', 'Harman Kardon',
  'HONOR', 'HUAWEI', 'IKARAO', 'IMOO', 'IMOU', 'Infinix', 'INSTA360', 'IQOO',
  'IT', 'ITELL', 'JBL', 'KAJSA', 'KEYCHRON', 'KONKA', 'LAIFEN', 'Lamina',
  'LENOVO', 'LG', 'LIF CORE', 'Logitech', 'Loops', 'Marshall', 'Micropack',
  'MOTOROLA', 'NESCAFE DOLCE GUSTO', 'NILLKIN', 'North Bayou', 'Nothing',
  'OLIKE', 'ONPOINT', 'OONTZ', 'OPPO', 'PHILIPS', 'PIONEER DJ', 'PITAKA',
  'Protection Pro', 'Realme', 'Rokid', 'SAMSUNG', 'Saramonic', 'Satechi',
  'Sealife', 'Segway', 'SHARP', 'Shokz', 'SONY', 'TCL', 'TECNO', 'Tokebi',
  'TORRAS', 'TOSHIBA', 'Vivo', 'VOKAMO', 'XIAOMI', 'ZAGG', 'ZTE'
];

/* ── STATE ── */
var STOCK_ALL_RAW   = [];   // semua baris hasil parse (sebelum filter demo-only)
var STOCK_RAW        = [];  // baris aktif (sudah difilter demo-only bila dicentang)
var STOCK_BRAND_IDX  = {};  // brand -> array baris
var STOCK_META = { fileName: '', parsedAt: null, demoOnly: true, totalRows: 0 };
var STOCK_FILTER = { brand: '', storeType: '', category: '', search: '' };
var _stockToastTimer;

/* ── HELPERS ── */
function stkFmt(n) { return (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('id-ID'); }

function stkToast(msg) {
  var el = document.getElementById('era-toast');
  if (!el) { alert(msg); return; }
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(_stockToastTimer);
  _stockToastTimer = setTimeout(function() { el.hidden = true; }, 4000);
}

// Deteksi tipe toko dari nama toko (field "Name 1" di file stock).
// Dibuat lokal untuk tool ini — tidak mengubah CONFIG.detectBrandToko yang dipakai sistem checklist.
function stkDetectStoreType(name) {
  var n = (name || '').toUpperCase();
  if (n.indexOf('ERAFONE') > -1)  return 'Erafone';
  if (n.indexOf('ERABLUE') > -1)  return 'Erablue';
  if (n.indexOf('MEGASTORE') > -1) return 'Megastore';
  if (n.indexOf('IBOX') > -1 || n.indexOf('I-BOX') > -1) return 'iBox';
  if (n.indexOf('HUAWEI') > -1)   return 'Huawei Store';
  if (n.indexOf('XIAOMI') > -1 || n.indexOf('MI STORE') > -1) return 'Xiaomi Store';
  if (n.indexOf('SAMSUNG') > -1 || n.indexOf('SES ') === 0 || n.indexOf('SPS ') === 0) return 'Samsung Store';
  if (n.indexOf('HONOR') > -1)    return 'Honor Store';
  if (n.indexOf('XLC') > -1 || n.indexOf('ISAT') > -1 || n.indexOf('OOREDOO') > -1) return 'XL/Indosat';
  return 'Lainnya';
}

var STOCK_STORE_TYPES = ['Erafone', 'Megastore', 'iBox', 'Samsung Store', 'Huawei Store', 'Xiaomi Store', 'Honor Store', 'Erablue', 'XL/Indosat', 'Lainnya'];

/* ── PARSE FILE ── */
function stockHandleFile(file) {
  if (!file) return;
  if (!window.XLSX) { stkToast('⚠️ Pustaka Excel belum termuat. Muat ulang halaman.'); return; }

  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var data = new Uint8Array(e.target.result);
      var wb = XLSX.read(data, { type: 'array' });
      var sheetName = wb.SheetNames.indexOf('Sheet1') > -1 ? 'Sheet1' : wb.SheetNames[0];
      var ws = wb.Sheets[sheetName];
      var rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

      if (!rows.length) {
        stkToast('⚠️ Sheet "' + sheetName + '" kosong atau format tidak sesuai.');
        return;
      }

      STOCK_ALL_RAW = rows.map(function(r) {
        var storeName = String(r['Name 1'] || '').trim();
        return {
          plant:       String(r['Plant'] || '').trim(),
          storeName:   storeName,
          brand:       String(r['Brand Name'] || '').trim(),
          category:    String(r['Cat'] || '').trim(),
          qty:         parseFloat(r['Quantity']) || 0,
          article:     String(r['Article Description'] || '').trim(),
          storLoc:     String(r['Stor. Loc.'] || '').trim(),
          description: String(r['Description'] || '').trim(),
          storeType:   stkDetectStoreType(storeName)
        };
      }).filter(function(r) { return r.brand && r.storeName; });

      STOCK_META.fileName = file.name;
      STOCK_META.parsedAt = new Date();
      STOCK_META.totalRows = STOCK_ALL_RAW.length;

      stockApplyDemoFilter();
      stockRenderAll();
      stkToast('✅ File "' + file.name + '" berhasil dibaca (' + stkFmt(STOCK_ALL_RAW.length) + ' baris)');
    } catch (err) {
      console.error(err);
      stkToast('❌ Gagal membaca file: ' + err.message);
    }
  };
  reader.onerror = function() { stkToast('❌ Gagal membaca file.'); };
  reader.readAsArrayBuffer(file);
}

function stockApplyDemoFilter() {
  STOCK_RAW = STOCK_META.demoOnly
    ? STOCK_ALL_RAW.filter(function(r) { return r.storLoc === '1004'; })
    : STOCK_ALL_RAW.slice();
  stockBuildBrandIndex();
}

function stockBuildBrandIndex() {
  STOCK_BRAND_IDX = {};
  STOCK_RAW.forEach(function(r) {
    if (!STOCK_BRAND_IDX[r.brand]) STOCK_BRAND_IDX[r.brand] = [];
    STOCK_BRAND_IDX[r.brand].push(r);
  });
}

function stockBrandList() {
  var found = Object.keys(STOCK_BRAND_IDX);
  var all = found.concat(STOCK_KNOWN_BRANDS.filter(function(b) { return found.indexOf(b) === -1; }));
  return { found: found.sort(function(a, b) { return a.localeCompare(b); }),
           notFound: STOCK_KNOWN_BRANDS.filter(function(b) { return found.indexOf(b) === -1; }).sort(function(a, b) { return a.localeCompare(b); }) };
}

// Kelompokkan baris 1 brand -> per toko (gabung qty & artikel per Plant Code)
function stockStoresForBrand(brand) {
  var rows = STOCK_BRAND_IDX[brand] || [];
  var byStore = {};
  rows.forEach(function(r) {
    var key = r.plant || r.storeName;
    if (!byStore[key]) {
      byStore[key] = { plant: r.plant, storeName: r.storeName, storeType: r.storeType, qty: 0, articles: {}, categories: {} };
    }
    byStore[key].qty += (r.qty || 0);
    byStore[key].articles[r.article] = true;
    byStore[key].categories[r.category] = true;
  });
  return Object.keys(byStore).map(function(k) {
    var s = byStore[k];
    return {
      plant: s.plant, storeName: s.storeName, storeType: s.storeType,
      qty: s.qty, articleCount: Object.keys(s.articles).length,
      categories: Object.keys(s.categories).join(', ')
    };
  });
}

function stockFilterStores(list) {
  var f = STOCK_FILTER;
  var q = (f.search || '').toLowerCase().trim();
  return list.filter(function(s) {
    if (f.storeType && s.storeType !== f.storeType) return false;
    if (f.category && s.categories.indexOf(f.category) === -1) return false;
    if (q && s.storeName.toLowerCase().indexOf(q) === -1 && s.plant.toLowerCase().indexOf(q) === -1) return false;
    return true;
  }).sort(function(a, b) { return b.qty - a.qty; });
}

/* ── RENDER ── */
function stockRenderAll() {
  document.getElementById('stock-empty-state').hidden = STOCK_ALL_RAW.length > 0;
  document.getElementById('stock-content').hidden = STOCK_ALL_RAW.length === 0;
  if (!STOCK_ALL_RAW.length) return;

  stockRenderKPI();
  stockRenderBrandSelect();
  stockRenderResult();

  if (window.lucide) window.lucide.createIcons();
}

function stockRenderKPI() {
  var totalUnit = STOCK_RAW.reduce(function(s, r) { return s + r.qty; }, 0);
  var totalBrand = Object.keys(STOCK_BRAND_IDX).length;
  var totalToko = {};
  STOCK_RAW.forEach(function(r) { totalToko[r.plant || r.storeName] = true; });

  document.getElementById('stock-kpi-unit').textContent = stkFmt(totalUnit);
  document.getElementById('stock-kpi-brand').textContent = stkFmt(totalBrand);
  document.getElementById('stock-kpi-toko').textContent = stkFmt(Object.keys(totalToko).length);

  var meta = STOCK_META.fileName
    ? STOCK_META.fileName + ' · ' + STOCK_META.parsedAt.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
    : '—';
  document.getElementById('stock-kpi-file').textContent = meta;
  document.getElementById('stock-kpi-file').title = meta;
}

function stockRenderBrandSelect() {
  var sel = document.getElementById('stock-filter-brand');
  var lists = stockBrandList();
  var current = STOCK_FILTER.brand;

  function optionsFor(brand) {
    var rows = STOCK_BRAND_IDX[brand] || [];
    var stores = {};
    var qty = 0;
    rows.forEach(function(r) { stores[r.plant || r.storeName] = true; qty += r.qty; });
    var storeCount = Object.keys(stores).length;
    var label = brand + (storeCount ? ' — ' + storeCount + ' toko · ' + stkFmt(qty) + ' unit' : ' — belum ada stock');
    return '<option value="' + brand.replace(/"/g, '&quot;') + '"' + (brand === current ? ' selected' : '') + '>' + label + '</option>';
  }

  var html = '<option value="">— Pilih brand —</option>';
  if (lists.found.length) {
    html += '<optgroup label="Brand ditemukan di file ini">' + lists.found.map(optionsFor).join('') + '</optgroup>';
  }
  if (lists.notFound.length) {
    html += '<optgroup label="Brand terdaftar (belum ada stock minggu ini)">' + lists.notFound.map(optionsFor).join('') + '</optgroup>';
  }
  sel.innerHTML = html;
}

function stockRenderResult() {
  var brand = STOCK_FILTER.brand;
  var overviewSection = document.getElementById('stock-overview-section');
  var detailSection = document.getElementById('stock-detail-section');

  if (!brand) {
    overviewSection.hidden = false;
    detailSection.hidden = true;
    stockRenderOverviewTable();
    return;
  }

  overviewSection.hidden = true;
  detailSection.hidden = false;

  var stores = stockStoresForBrand(brand);
  var filtered = stockFilterStores(stores);

  document.getElementById('stock-detail-brand-title').textContent = 'Toko dengan LDU brand "' + brand + '"';
  document.getElementById('stock-detail-count').textContent =
    stkFmt(filtered.length) + ' dari ' + stkFmt(stores.length) + ' toko · ' +
    stkFmt(filtered.reduce(function(s, r) { return s + r.qty; }, 0)) + ' unit';

  var tbody = document.getElementById('stock-detail-tbody');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="stock-state-cell">Tidak ada toko yang cocok dengan filter saat ini.</td></tr>';
    return;
  }
  tbody.innerHTML = filtered.map(function(s, i) {
    return '<tr>' +
      '<td class="stock-col-num">' + (i + 1) + '</td>' +
      '<td><code>' + (s.plant || '-') + '</code></td>' +
      '<td class="stock-col-store">' + s.storeName + '</td>' +
      '<td><span class="era-badge blue">' + s.storeType + '</span></td>' +
      '<td class="stock-col-num">' + s.articleCount + '</td>' +
      '<td class="stock-col-total">' + stkFmt(s.qty) + '</td>' +
    '</tr>';
  }).join('');
}

function stockRenderOverviewTable() {
  var brands = Object.keys(STOCK_BRAND_IDX);
  var rows = brands.map(function(b) {
    var stores = stockStoresForBrand(b);
    return { brand: b, storeCount: stores.length, qty: stores.reduce(function(s, r) { return s + r.qty; }, 0) };
  }).sort(function(a, b) { return b.storeCount - a.storeCount; });

  var tbody = document.getElementById('stock-overview-tbody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="stock-state-cell">Belum ada data. Upload file stock terlebih dahulu.</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(function(r, i) {
    return '<tr>' +
      '<td class="stock-col-num">' + (i + 1) + '</td>' +
      '<td class="stock-col-store"><button class="stock-brand-link" onclick="stockPickBrand(\'' + r.brand.replace(/'/g, "\\'") + '\')">' + r.brand + '</button></td>' +
      '<td class="stock-col-num">' + stkFmt(r.storeCount) + '</td>' +
      '<td class="stock-col-total">' + stkFmt(r.qty) + '</td>' +
    '</tr>';
  }).join('');
}

function stockPickBrand(brand) {
  STOCK_FILTER.brand = brand;
  document.getElementById('stock-filter-brand').value = brand;
  stockRenderResult();
  document.getElementById('stock-detail-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ── FILTER EVENTS ── */
function stockOnFilterChange() {
  STOCK_FILTER.brand = document.getElementById('stock-filter-brand').value;
  STOCK_FILTER.storeType = document.getElementById('stock-filter-storetype').value;
  STOCK_FILTER.category = document.getElementById('stock-filter-category').value;
  STOCK_FILTER.search = document.getElementById('stock-search').value;
  stockRenderResult();
}

function stockResetFilter() {
  STOCK_FILTER = { brand: '', storeType: '', category: '', search: '' };
  document.getElementById('stock-filter-brand').value = '';
  document.getElementById('stock-filter-storetype').value = '';
  document.getElementById('stock-filter-category').value = '';
  document.getElementById('stock-search').value = '';
  stockRenderResult();
}

function stockOnDemoToggle(checked) {
  STOCK_META.demoOnly = checked;
  stockApplyDemoFilter();
  stockRenderBrandSelect();
  stockRenderResult();
  stockRenderKPI();
}

/* ── EXPORT EXCEL ── */
function stockExportExcel() {
  if (!window.XLSX) { stkToast('⚠️ Pustaka Excel belum termuat.'); return; }
  if (!STOCK_ALL_RAW.length) { stkToast('⚠️ Upload file stock terlebih dahulu.'); return; }

  var brand = STOCK_FILTER.brand;
  var wb = XLSX.utils.book_new();

  if (brand) {
    var filtered = stockFilterStores(stockStoresForBrand(brand));
    var ws1Rows = filtered.map(function(s, i) {
      return {
        'No': i + 1, 'Plant Code': s.plant, 'Nama Toko': s.storeName,
        'Tipe Toko': s.storeType, 'Kategori': s.categories,
        'Jumlah Artikel': s.articleCount, 'Jumlah Unit': s.qty
      };
    });
    var ws1 = XLSX.utils.json_to_sheet(ws1Rows.length ? ws1Rows : [{ 'Info': 'Tidak ada toko sesuai filter' }]);
    ws1['!cols'] = [{ wch: 5 }, { wch: 12 }, { wch: 36 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws1, ('LDU ' + brand).substring(0, 31));
  }

  var brands = Object.keys(STOCK_BRAND_IDX);
  var summaryRows = brands.map(function(b) {
    var stores = stockStoresForBrand(b);
    return { 'Brand': b, 'Jumlah Toko': stores.length, 'Total Unit': stores.reduce(function(s, r) { return s + r.qty; }, 0) };
  }).sort(function(a, b) { return b['Jumlah Toko'] - a['Jumlah Toko']; });
  var ws2 = XLSX.utils.json_to_sheet(summaryRows.length ? summaryRows : [{ 'Info': 'Belum ada data' }]);
  ws2['!cols'] = [{ wch: 24 }, { wch: 14 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Ringkasan Semua Brand');

  var dateStr = new Date().toISOString().slice(0, 10);
  var label = brand ? brand.replace(/[^a-zA-Z0-9]/g, '-') : 'SEMUA-BRAND';
  XLSX.writeFile(wb, 'ERA-PLANOGRAM-STOCK-LDU-' + label + '-' + dateStr + '.xlsx');
  stkToast('✅ Excel berhasil diunduh');
}

/* ── EXPORT PDF (tabel digambar manual, tanpa plugin autotable) ── */
function stockExportPdf() {
  if (!window.jspdf) { stkToast('⚠️ Pustaka PDF belum termuat. Muat ulang halaman.'); return; }
  if (!STOCK_ALL_RAW.length) { stkToast('⚠️ Upload file stock terlebih dahulu.'); return; }

  var brand = STOCK_FILTER.brand;
  var rows, cols;
  if (brand) {
    var filtered = stockFilterStores(stockStoresForBrand(brand));
    rows = filtered.map(function(s, i) { return [String(i + 1), s.plant || '-', s.storeName, s.storeType, String(s.articleCount), stkFmt(s.qty)]; });
    cols = [
      { label: 'No', w: 28 }, { label: 'Plant', w: 55 }, { label: 'Nama Toko', w: 215 },
      { label: 'Tipe Toko', w: 85 }, { label: 'Artikel', w: 50 }, { label: 'Unit', w: 50 }
    ];
  } else {
    var brands = Object.keys(STOCK_BRAND_IDX);
    var summary = brands.map(function(b) {
      var stores = stockStoresForBrand(b);
      return { brand: b, storeCount: stores.length, qty: stores.reduce(function(s, r) { return s + r.qty; }, 0) };
    }).sort(function(a, b) { return b.storeCount - a.storeCount; });
    rows = summary.map(function(r, i) { return [String(i + 1), r.brand, stkFmt(r.storeCount), stkFmt(r.qty)]; });
    cols = [{ label: 'No', w: 32 }, { label: 'Brand', w: 260 }, { label: 'Jumlah Toko', w: 110 }, { label: 'Total Unit', w: 110 }];
  }

  if (!rows.length) { stkToast('⚠️ Tidak ada data untuk diexport pada filter ini.'); return; }

  var doc = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  var pageW = doc.internal.pageSize.getWidth();
  var pageH = doc.internal.pageSize.getHeight();
  var marginX = 36, marginTop = 40, marginBottom = 36;
  var rowH = 20, headH = 24;

  var filterParts = [];
  if (STOCK_FILTER.storeType) filterParts.push('Tipe Toko: ' + STOCK_FILTER.storeType);
  if (STOCK_FILTER.category)  filterParts.push('Kategori: ' + STOCK_FILTER.category);
  if (STOCK_FILTER.search)    filterParts.push('Cari: "' + STOCK_FILTER.search + '"');
  var filterLine = filterParts.length ? filterParts.join(' · ') : 'Tanpa filter tambahan';

  var dateNow = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  var rowsPerPage = Math.floor((pageH - marginTop - 70 - marginBottom - headH) / rowH);
  var totalPages = Math.max(1, Math.ceil(rows.length / rowsPerPage));

  function drawHeader(pageNum) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(16, 36, 62);
    doc.text('ERA-PLANOGRAM — Analisis Stock LDU', marginX, marginTop);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139);
    doc.text(brand ? ('Brand: ' + brand) : 'Ringkasan Semua Brand', marginX, marginTop + 16);
    doc.text(filterLine, marginX, marginTop + 30);
    doc.text('Sumber: ' + (STOCK_META.fileName || '-') + '  ·  Diexport: ' + dateNow, marginX, marginTop + 44);
    doc.setDrawColor(220, 230, 239);
    doc.line(marginX, marginTop + 54, pageW - marginX, marginTop + 54);

    var y = marginTop + 54 + headH;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(100, 116, 139);
    var x = marginX;
    cols.forEach(function(c) { doc.text(c.label, x, y - 7); x += c.w; });
    doc.setDrawColor(220, 230, 239);
    doc.line(marginX, y - 2, pageW - marginX, y - 2);
    return y;
  }

  for (var p = 0; p < totalPages; p++) {
    if (p > 0) doc.addPage();
    var y = drawHeader(p + 1);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(16, 36, 62);
    var pageRows = rows.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    pageRows.forEach(function(r) {
      var x = marginX;
      r.forEach(function(val, ci) {
        var w = cols[ci].w;
        var text = String(val);
        var maxChars = Math.floor(w / 4.6);
        if (text.length > maxChars) text = text.substring(0, maxChars - 1) + '…';
        doc.text(text, x, y);
        x += w;
      });
      y += rowH;
    });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(148, 163, 184);
    doc.text('Halaman ' + (p + 1) + ' dari ' + totalPages + '  ·  ' + rows.length + ' baris', marginX, pageH - marginBottom + 18);
  }

  var dateStr = new Date().toISOString().slice(0, 10);
  var label = brand ? brand.replace(/[^a-zA-Z0-9]/g, '-') : 'SEMUA-BRAND';
  doc.save('ERA-PLANOGRAM-STOCK-LDU-' + label + '-' + dateStr + '.pdf');
  stkToast('✅ PDF berhasil diunduh (' + totalPages + ' hal.)');
}

/* ── DRAG & DROP ── */
document.addEventListener('DOMContentLoaded', function() {
  var dz = document.getElementById('stock-dropzone');
  var input = document.getElementById('stock-file-input');
  if (!dz || !input) return;

  dz.addEventListener('click', function() { input.click(); });
  input.addEventListener('change', function(e) { if (e.target.files[0]) stockHandleFile(e.target.files[0]); });

  ['dragenter', 'dragover'].forEach(function(ev) {
    dz.addEventListener(ev, function(e) { e.preventDefault(); e.stopPropagation(); dz.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach(function(ev) {
    dz.addEventListener(ev, function(e) { e.preventDefault(); e.stopPropagation(); dz.classList.remove('dragover'); });
  });
  dz.addEventListener('drop', function(e) {
    var file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) stockHandleFile(file);
  });

  if (window.lucide) window.lucide.createIcons();
});
