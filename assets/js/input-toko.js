// assets/js/input-toko.js — ERA-PLANOGRAM "1 Link Input Toko"
// Satu pintu masuk untuk Store Leader: verifikasi Plant Code sekali, deteksi brand toko
// (CONFIG.detectBrandToko), lalu susun urutan modul yang perlu diisi toko itu:
//   - LDU & Wallbay (submit.html)      : semua toko
//   - Rak Aksesoris Samsung             : toko ber-brand "Samsung Store"
//   - Rak Aksesoris Erafone             : toko ber-brand "Erafone"
//   - Wall Branding                     : toko ber-brand "Erafone"
// Tombol "Mulai Isi Data" membawa ke modul pertama dengan ?code=&chain=1&flow=sisanya;
// flow-chain.js di tiap halaman modul yang membaca param itu & melanjutkan ke modul
// berikutnya otomatis sesudah submit sukses.

var IT = { store: null, flow: [] };

document.addEventListener('DOMContentLoaded', function() {
  var pc = document.getElementById('input-plant-code');
  pc.addEventListener('keydown', function(ev) {
    if (ev.key === 'Enter') verifyPlantCode();
    this.value = this.value.toUpperCase();
  });
});

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

async function verifyPlantCode() {
  var code = (document.getElementById('input-plant-code').value || '').trim().toUpperCase();
  if (!code) { showVerifyError('Masukkan Plant Code terlebih dahulu.'); return; }

  var btn = document.getElementById('btn-verify');
  btn.disabled = true; btn.textContent = 'Memeriksa...';
  var storeName;
  try {
    var u = new URL(CONFIG.API_URL);
    u.searchParams.set('store', code);
    var res = await fetch(u.toString());
    var json = await res.json();
    if (json.status !== 'success') throw new Error(json.message || 'Gagal memeriksa toko');
    var row = (json.data && json.data[0]) || null;
    storeName = row ? row['Store Name'] : '';
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Verifikasi';
    showVerifyError('Gagal memeriksa Plant Code: ' + err.message);
    return;
  }
  btn.disabled = false; btn.textContent = 'Verifikasi';

  if (!storeName) {
    showVerifyError('Plant Code <strong>' + escHtml(code) + '</strong> tidak ditemukan di data toko ERA-PLANOGRAM.');
    document.getElementById('store-info').style.display = 'none';
    document.getElementById('flow-preview').style.display = 'none';
    return;
  }

  var brand = CONFIG.detectBrandToko(storeName);
  IT.store = { code: code, name: storeName, brand: brand };
  IT.flow = buildFlow(brand);

  document.getElementById('verify-result').style.display = 'none';
  document.getElementById('info-store-name').textContent = storeName;
  document.getElementById('info-plant-code').textContent = code;
  var pill = document.getElementById('info-brand-pill');
  pill.textContent = brand;
  pill.style.background  = (CONFIG.BRAND_TOKO_COLORS[brand] || '#64748b') + '22';
  pill.style.color       = CONFIG.BRAND_TOKO_COLORS[brand] || '#64748b';
  pill.style.borderColor = CONFIG.BRAND_TOKO_COLORS[brand] || '#64748b';
  document.getElementById('store-info').style.display = 'flex';

  renderFlowPreview();
  setTimeout(function() { document.getElementById('flow-preview').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 250);
}

// LDU & Wallbay berlaku untuk semua toko; Rak Aksesoris & Wall Branding tergantung brand.
function buildFlow(brand) {
  var flow = ['submit.html'];
  if (brand === 'Samsung Store') flow.push('rak-samsung.html');
  if (brand === 'Erafone') { flow.push('rak-erafone.html'); flow.push('wall-branding.html'); }
  return flow;
}

// Halaman submit.html memuat LDU & Wallbay dalam satu form, tapi ditampilkan
// sebagai 2 baris terpisah di preview supaya jelas ini 2 modul yang berbeda.
function flowDisplayLabels(flow) {
  var labels = [];
  flow.forEach(function(page) {
    if (page === 'submit.html') {
      labels.push('📱 LDU');
      labels.push('🏬 Foto Wallbay');
    } else {
      labels.push(FLOW_LABELS[page] || page);
    }
  });
  return labels;
}

function renderFlowPreview() {
  var box = document.getElementById('flow-preview');
  box.style.display = 'block';

  document.getElementById('flow-step-list').innerHTML = flowDisplayLabels(IT.flow).map(function(label, i) {
    return '<div class="flow-step-row"><span class="flow-step-no">' + (i + 1) + '</span>' +
      '<span>' + label + '</span></div>';
  }).join('');

  var first = IT.flow[0];
  var remaining = IT.flow.slice(1);
  var qs = 'code=' + encodeURIComponent(IT.store.code) + '&chain=1' +
    (remaining.length ? '&flow=' + encodeURIComponent(remaining.join(',')) : '');
  document.getElementById('btn-start-flow').href = first + '?' + qs;
}

function showVerifyError(msg) {
  var el = document.getElementById('verify-result');
  el.className = 'verify-result verify-error';
  el.innerHTML = '⚠️ ' + msg;
  el.style.display = 'block';
}
