// assets/js/flow-chain.js — dipakai bersama oleh submit.html, rak-samsung.html,
// rak-erafone.html, wall-branding.html untuk alur "1 Link Input Toko" yang dimulai
// dari input-toko.html. Baca ?code=&flow=&chain= dari URL: auto-isi & auto-verifikasi
// Plant Code di Step 1, lalu setelah submit sukses, tambahkan tombol "Lanjut" ke modul
// berikutnya dan "Cek Status Toko" di success overlay.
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
  var flow = (p.get('flow') || '').split(',').map(function(s) { return s.trim(); }).filter(function(s) { return Object.prototype.hasOwnProperty.call(FLOW_LABELS, s); }); // hanya halaman form yang dikenal
  return { code: code, flow: flow };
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
// Menambahkan tombol "Lanjut" ke modul berikutnya (kalau masih ada) dan "Cek Status Toko".
function flowInjectNextButton(containerSelector) {
  var f = flowParseUrl();
  if (!f.code) return; // dibuka langsung, bukan bagian dari rantai input-toko.html
  var container = document.querySelector(containerSelector);
  if (!container) return;
  container.querySelectorAll('.flow-btn').forEach(function(el) { el.remove(); }); // submit ulang: jangan dobel

  // Setelah "Input Toko Lain" kode di form bisa beda dari kode di URL. Sisa modul di URL milik
  // toko lama, jadi jangan dipakai — cukup arahkan ke halaman status toko yang baru disubmit.
  var input = document.getElementById('input-plant-code');
  var code  = ((input && input.value) || f.code).trim().toUpperCase();
  var flow  = code === f.code ? f.flow : [];

  var html = '';
  if (flow.length > 0) {
    var rest = flow.slice(1);
    html += '<a href="' + flow[0] + '?code=' + encodeURIComponent(code) + '&chain=1' +
      (rest.length ? '&flow=' + encodeURIComponent(rest.join(',')) : '') +
      '" class="btn btn-blue flow-btn" style="font-weight:700">➡️ Lanjut: ' + FLOW_LABELS[flow[0]] + '</a>';
  }
  html += '<a href="input-toko.html?code=' + encodeURIComponent(code) + '" class="btn ' +
    (flow.length ? 'btn-ghost' : 'btn-blue') + ' flow-btn">📋 Cek Status Toko</a>';
  container.insertAdjacentHTML('afterbegin', html);
}
