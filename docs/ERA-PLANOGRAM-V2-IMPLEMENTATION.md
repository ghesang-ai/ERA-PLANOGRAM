# ERA-PLANOGRAM v2.0 — Implementation Guide

**Branch:** `redesign/era-planogram-v2`  
**Date:** 2026-12-07  
**Status:** 8/8 halaman selesai redesign, siap staging review

---

## Stack & Dependencies

| Dependency | Versi | Sumber |
|------------|-------|--------|
| Chart.js | 4.4.0 | CDN jsdelivr |
| Lucide Icons | 0.468.0 | CDN unpkg |
| SheetJS (xlsx) | 0.20.3 | CDN sheetjs |
| exifr | vendored | `vendor/exifr.min.js` |

Tidak ada framework build step. Semua vanilla HTML/CSS/JS.

---

## Design System

**Single source:** `assets/css/era-ui.css` — semua token warna, tipografi, komponen.  
**JS helpers:** `assets/js/era-ui.js` — `EraUI.toast()`, `EraUI.skeleton()`, `EraUI.icons()`.

`EraUI.icons()` memanggil `window.lucide.createIcons()` pada `DOMContentLoaded` — semua halaman dapat Lucide SVG tanpa manual call.

### Warna Token Utama
```css
--era-blue: #0078D4   --era-bg: #F4F8FC
--era-success: #15803D  --era-warning: #B45309  --era-danger: #DC2626
```

### Breakpoints
- Mobile: `< 768px`
- Tablet: `768–1279px`
- Desktop: `≥ 1280px`

---

## 8 Halaman & Arsitektur

### 1. `index.html` — Hub Landing
- 4 module cards dengan navigasi ke masing-masing dashboard
- Periode aktif ditampilkan dari `CONFIG.API_URL`
- Era-bottom-nav aktif (`data-era-page="home"`)

### 2. `ldu-dashboard.html` — LDU Monitoring
- KPI: 3 cards (Toko Submit / LDU Filled / Rata-rata LDU)
- Tabel desktop + card list mobile dengan accordion per brand
- Filter: area, periode, brand toko
- Chart.js bar chart submission rate
- Deep link ke `input-toko.html?store=`

### 3. `wallbay-dashboard.html` — Wallbay Compliance
- KPI: Toko Submit / Foto Upload / Compliance Rate
- Photo preview lightbox
- Filter + search debounced 220ms
- Accordion per area

### 4. `rak-dashboard.html` — Rak Aksesoris Samsung
- Menggunakan `?action=getRakSamsung` API endpoint
- Tabel kolom Samsung per SKU
- Mobile card collapse

### 5. `wall-branding-dashboard.html` — Wall Branding
- Menggunakan `?action=getWallBranding` API endpoint
- KPI compliance + foto evidence display

### 6. `input-toko.html` — Form Input (Wizard)
- Multi-step wizard: Pilih Toko → LDU → Wallbay → Rak → Konfirmasi
- IndexedDB untuk foto storage (tidak ke server langsung)
- Canvas API untuk image compression (max 1200px, 0.85 quality)
- Autosave draft per step ke localStorage
- **Tidak ada era-bottom-nav** (desain wizard full-screen)
- `vendor/exifr.min.js` untuk EXIF orientation

### 7. `reminder.html` — Controlled Reminder & Escalation Center
- **Dry-run mode:** toggle via `flask` icon, tidak ada WA aktual dikirim
- 3 campaign segments: LDU & Wallbay / Foto LDU & Wallbay / Rak Samsung
- Level filter cards (1 Gentle / 2 Urgent / 3 Escalate)
- Duplicate send guard: `_rm.sending` flag
- Level 3 escalation: tampilkan penerima AM sebelum konfirmasi
- WA preview dengan variable highlighting `{var}`
- Riwayat modal per toko
- Fonnte token: **tidak di frontend**, harus diisi user saat runtime via settings dialog

### 8. `issues.html` — Device Issue & Recovery Center
- 4 KPI cards (Total / Tidak Display / Rusak / Toko Terdampak)
- Chart.js: bar chart Top 10 + donut distribusi
- 3 grouping: Per Toko (accordion) / Per Brand Device / Semua Device (flat table)
- Mobile: card list + bottom sheet detail
- Pagination: 25 items/halaman, windowed navigator
- Debounced search 220ms
- Export Excel (SheetJS), 9 kolom
- Deep link ke LDU: `ldu-dashboard.html?store=`
- Chart destroy/recreate untuk mencegah memory leak

---

## API Contract (Tidak Diubah)

```js
CONFIG.API_URL               // Google Apps Script endpoint
CONFIG.BRAND_LDU_COLUMNS[]  // 32 brand LDU
CONFIG.BRAND_WALLBAY_COLUMNS[] // 12 brand wallbay
CONFIG.BRAND_TOKO[]          // brand toko
CONFIG.detectBrandToko(name) // deteksi brand dari nama toko
CONFIG.calcTotalLDU(row)     // sum LDU semua brand
CONFIG.formatDate(val)       // format tanggal Indonesia
```

Response shapes tidak diubah:
```js
// GET default: { status, data[], activeMonth }
// GET ?action=getRakSamsung: { status, month, data[] }
// GET ?action=getWallBranding: { status, month, data[] }
```

---

## Deployment Notes

**Jangan deploy ke production tanpa persetujuan eksplisit user.**

Branch `redesign/era-planogram-v2` siap untuk staging review di Netlify preview URL.

Urutan deploy:
1. Push branch ke remote
2. Netlify auto-preview dari branch tersebut
3. User review di preview URL
4. Merge ke `main` setelah disetujui

Google Apps Script tidak perlu redeploy — URL endpoint tidak berubah.
