// assets/js/config.js

const CONFIG = {
  // Ganti dengan URL Apps Script Web App Anda setelah deploy
  API_URL: 'https://script.google.com/macros/s/AKfycbzdthnNSMJXw2aU1qCgFZ9xKD71DGkr5yRFXS1RrRGzieBfWKqVcEKn3LOlX6GyvoBC/exec',

  // Tanggal mulai periode submit bulan ini (format: 'YYYY-MM-DD')
  // Ganti setiap awal periode kampanye baru
  SUBMIT_WINDOW_START: '2026-08-01',

  // Daftar semua kolom brand LDU (urutan sesuai Google Form)
  // ZTE & ITELL ditambahkan Des 2026 — brand smartphone yang muncul di data stock SAP
  // tapi belum ada di form; backend (Code.gs) auto-buat kolom sheet baru dari nama field ini.
  BRAND_LDU_COLUMNS: [
    'Apple', 'Samsung', 'Oppo', 'Vivo', 'Xiaomi', 'Infinix', 'Honor',
    'Realme', 'Tecno', 'Sharp', 'IQOO', 'Huawei', 'Motorola', 'Advan',
    'ZTE', 'ITELL',
    'Apple Macbook', 'Acer Laptop', 'Asus Laptop', 'HP Laptop',
    'Huawei Laptop', 'Lenovo Laptop', 'Others Laptop',
    'Samsung CE', 'Xiaomi CE', 'Infinix CE', 'Toshiba CE', 'LG CE',
    'Polytron CE', 'Sharp CE', 'TCL CE', 'Sony CE', 'Changhong CE',
    'Accesories C-Brand'
  ],

  // Brand smartphone utama untuk kolom tabel
  BRAND_LDU_DISPLAY: ['Apple', 'Samsung', 'Oppo', 'Xiaomi', 'Huawei'],

  // Brand yang di-compliance-kan di modul Wallbay (2 foto wajib per brand per toko)
  BRAND_WALLBAY_COLUMNS: [
    'Apple', 'Samsung', 'Oppo', 'Vivo', 'Xiaomi', 'Infinix',
    'Realme', 'Tecno', 'Honor', 'Huawei', 'ZTE/Nubia', 'Motorola'
  ],

  // Brand toko (untuk filter & summary compliance)
  BRAND_TOKO: ['Erafone', 'iBox', 'Samsung Store', 'Xiaomi Store', 'Huawei Store', 'Honor Store', 'Megastore', 'Lainnya'],

  // Warna per brand toko
  BRAND_TOKO_COLORS: {
    'Erafone':       '#2563eb',
    'iBox':          '#6d28d9',
    'Samsung Store': '#1428A0',
    'Xiaomi Store':  '#FF6900',
    'Huawei Store':  '#cf0a2c',
    'Honor Store':   '#0066cc',
    'Megastore':     '#0f766e',
    'Lainnya':       '#64748b'
  },

  // Deteksi brand toko dari nama toko
  detectBrandToko: function(storeName) {
    const n = (storeName || '').toUpperCase();
    if (n.includes('ERAFONE'))  return 'Erafone';
    if (n.includes('IBOX') || n.includes('I-BOX')) return 'iBox';
    if (n.includes('SAMSUNG') || n.startsWith('SES') || n.startsWith('SPS')) return 'Samsung Store';
    if (n.includes('XIAOMI'))   return 'Xiaomi Store';
    if (n.includes('HUAWEI'))   return 'Huawei Store';
    if (n.includes('HONOR'))    return 'Honor Store';
    if (n.includes('MEGASTORE')) return 'Megastore';
    return 'Lainnya';
  },

  // Hitung total LDU semua brand dari 1 row data
  calcTotalLDU: function(row) {
    return CONFIG.BRAND_LDU_COLUMNS.reduce(function(sum, col) {
      return sum + (parseInt(row[col]) || 0);
    }, 0);
  },

  // Format tanggal ke Indonesia
  formatDate: function(val) {
    if (!val) return '-';
    const d = new Date(val);
    if (isNaN(d.getTime())) return val.toString();
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }
};
