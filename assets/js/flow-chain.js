// assets/js/flow-chain.js — dipakai bersama oleh submit.html, rak-samsung.html,
// rak-erafone.html, wall-branding.html untuk alur "1 Link Input Toko" yang dimulai
// dari input-toko.html. Baca ?code=&flow=&chain= dari URL: auto-isi & auto-verifikasi
// Plant Code di Step 1, lalu setelah submit sukses, tambahkan tombol "Lanjut ke modul
// berikutnya" di success overlay (atau banner "semua selesai" kalau ini langkah terakhir).
//
// Halaman yang diakses langsung (tanpa ?code=) tidak terpengaruh sama sekali.

var FLOW_LABELS = {
  'submit.html':         '📱 LDU',
  'wallbay.html':        '🏬 Wallbay',
  'rak-samsung.html':    '🗄️ Rak Aksesoris',
  'rak-erafone.html':    '🗄️ Rak Aksesoris',
  'wall-branding.html':  '🎨 Wall Branding'
};

function flowParseUrl() {
  var p = new URLSearchParams(location.search);
  var code = (p.get('code') || '').trim().toUpperCase();
  var flow = (p.get('flow') || '').split(',').map(function(s) { return s.trim(); }).filter(Boolean);
  var chain = p.get('chain') === '1';
  return { code: code, flow: flow, chain: chain };
}

// Isi field Plant Code dari ?code= lalu panggil verifyFn begitu halaman siap (isReadyFn()
// true, atau sudah dicoba beberapa kali). Dipanggil dari masing-masing <module>.js setelah
// listener Step 1 dipasang.
function flowAutoStart(verifyFn, isReadyFn) {
  var f = flowParseUrl();
  if (!f.code) return;
  var input = document.getElementById('input-plant-code');
  if (input) input.value = f.code;
  var tries = 0;
  (function attempt() {
    tries++;
    if (isReadyFn && !isReadyFn() && tries <= 12) { setTimeout(attempt, 250); return; }
    if (typeof verifyFn === 'function') verifyFn();
  })();
}

// Dipanggil dari dalam handler sukses tiap modul, sesudah success-overlay ditampilkan.
// containerSelector = selector elemen tombol-tombol di overlay sukses (mis. '.success-actions').
function flowInjectNextButton(containerSelector) {
  var f = flowParseUrl();
  if (!f.code) return; // dibuka langsung, bukan bagian dari rantai input-toko.html
  var container = document.querySelector(containerSelector);
  if (!container) return;
  if (container.querySelector('.flow-next-btn, .flow-done-banner')) return; // jangan dobel

  if (f.flow.length > 0) {
    var next = f.flow[0];
    var remaining = f.flow.slice(1);
    var qs = 'code=' + encodeURIComponent(f.code) + '&chain=1' +
      (remaining.length ? '&flow=' + encodeURIComponent(remaining.join(',')) : '');
    var label = FLOW_LABELS[next] || next;
    container.insertAdjacentHTML('afterbegin',
      '<a href="' + next + '?' + qs + '" class="btn btn-blue flow-next-btn" style="font-weight:700">➡️ Lanjut: ' + label + '</a>');
  } else if (f.chain) {
    container.insertAdjacentHTML('beforebegin',
      '<div class="flow-done-banner" style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;' +
      'padding:12px 14px;margin-bottom:12px;font-size:13px;color:#15803d;font-weight:600">' +
      '🎉 Semua modul untuk toko ini sudah lengkap diisi!</div>');
  }
}
