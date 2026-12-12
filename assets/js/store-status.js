// assets/js/store-status.js — aturan status modul per toko (belum / part / done).
// Dipakai bersama oleh input-toko.js dan summary-report.js supaya angkanya selalu sama.
// Requires: config.js
//
// LDU & Wallbay satu baris di sheet master, jadi kolom Status saja tidak cukup: submit Wallbay
// juga menandai baris "Submitted" walau LDU kosong. Yang dinilai isi kolomnya.
// Parameter row/rec = data toko di bulan yang dinilai, atau null kalau tidak ada.
var StoreStatus = {
  // LDU lengkap kalau ada unit yang tercatat.
  ldu: function(row) {
    var unit = row ? CONFIG.calcTotalLDU(row) : 0;
    return { s: unit ? 'done' : 'belum', unit: unit };
  },
  // Tidak semua toko punya wallbay semua brand: brand terisi kalau punya minimal 1 foto.
  wallbay: function(row) {
    var brand = 0, foto = 0;
    if (row) CONFIG.BRAND_WALLBAY_COLUMNS.forEach(function(b) {
      var n = (row[b + '_Wallbay_Foto'] ? 1 : 0) + (row[b + '_Wallbay2_Foto'] ? 1 : 0);
      if (n) brand++;
      foto += n;
    });
    return { s: brand ? 'done' : 'belum', brand: brand, foto: foto };
  },
  // Rak Aksesoris & Wall Branding: lengkap hanya kalau qty mencapai target.
  target: function(rec) {
    var actual = rec ? Number(rec.qtyActual) || 0 : 0, target = rec ? Number(rec.qtyTarget) || 0 : 0;
    return { s: actual === 0 ? 'belum' : actual < target ? 'part' : 'done', actual: actual, target: target };
  }
};
