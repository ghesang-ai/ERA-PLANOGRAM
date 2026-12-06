# ERA-PLANOGRAM — Audit Report
*Branch: redesign/era-planogram-v2 · Tanggal: 2026-12-07*

---

## 1. File Structure

```
era-planogram/
├── index.html                   ← Home / Hub (modul picker)
├── ldu-dashboard.html           ← LDU Dashboard (tabel per toko)
├── wallbay-dashboard.html       ← Wallbay Compliance
├── rak-dashboard.html           ← Rak Aksesoris Samsung
├── rak-erafone-dashboard.html   ← Rak Aksesoris Erafone
├── rak-erafone.html             ← Detail toko Rak Erafone
├── rak-erafone-detail.html      ← Detail brand Rak Erafone
├── rak-samsung.html             ← Detail toko Rak Samsung
├── rak-detail.html              ← Detail brand Rak Samsung
├── wall-branding-dashboard.html ← Wall Branding Dashboard
├── wall-branding.html           ← Wall Branding per toko
├── wall-branding-detail.html    ← Wall Branding detail brand
├── wallbay.html                 ← Wallbay per toko (store-level)
├── store-detail.html            ← Detail toko (crossmatch LDU+Wallbay)
├── brand-detail.html            ← Detail brand aggregate
├── issues.html                  ← Device Issues monitor
├── reminder.html                ← Auto-reminder dashboard
├── reminder-settings.html       ← Reminder settings
├── submit.html                  ← Input data toko (Form submit)
├── input-toko.html              ← Input data alternatif
├── inventory.html               ← Inventory / device log wrapper
├── device-log.html              ← Log device
├── assets/
│   ├── css/
│   │   ├── style.css            ← GLOBAL — font, topbar, hero, layout
│   │   ├── hub.css              ← Hub page specific
│   │   ├── rak.css              ← Shared rak/table/kpi styles
│   │   ├── rak-samsung.css      ← Samsung-specific overrides
│   │   ├── inventory.css        ← Inventory page
│   │   └── submit.css           ← Submit/form page
│   ├── js/
│   │   ├── config.js            ← API_URL, brand lists, helper fns
│   │   ├── hub.js               ← Hub page logic + stats fetch
│   │   ├── main.js              ← (legacy, may be unused on some pages)
│   │   ├── rak-common.js        ← Shared helpers (format, escape, etc.)
│   │   ├── rak-dashboard.js     ← Rak Samsung dashboard
│   │   ├── rak-detail.js        ← Rak Samsung detail
│   │   ├── rak-erafone.js       ← Rak Erafone page
│   │   ├── rak-erafone-dashboard.js
│   │   ├── rak-erafone-detail.js
│   │   ├── rak-samsung.js
│   │   ├── wallbay.js           ← Wallbay per-store
│   │   ├── wallbay-dashboard.js
│   │   ├── wall-branding.js
│   │   ├── wall-branding-dashboard.js
│   │   ├── wall-branding-detail.js
│   │   ├── brand-detail.js
│   │   ├── store-detail.js
│   │   ├── reminder.js
│   │   ├── reminder-settings.js
│   │   ├── submit.js
│   │   ├── input-toko.js
│   │   ├── inventory.js
│   │   ├── device-log.js
│   │   ├── flow-chain.js
│   │   ├── export.js
│   │   ├── foto-upload.js
│   │   └── vendor/exifr.min.js  ← EXIF reader (foto timestamp)
│   ├── data/
│   │   ├── ldu-devices.json     ← Device list data
│   │   ├── rak-erafone.json     ← Rak Erafone slot data
│   │   ├── rak-samsung.json     ← Rak Samsung slot data
│   │   ├── store-areas.json     ← Store → area mapping
│   │   └── wall-branding.json   ← Wall branding titik data
│   └── img/
│       ├── banner-default.jpg
│       └── brands/*.svg
├── apps-script/Code.gs          ← Google Apps Script backend
└── netlify.toml                 ← Netlify config
```

---

## 2. Page Mapping (8 Module Pages)

| # | data-era-page  | HTML File                      | Description |
|---|---------------|-------------------------------|-------------|
| 1 | home           | index.html                    | Hub landing — 4 modul cards + stats |
| 2 | ldu            | ldu-dashboard.html            | LDU checklist per brand per toko |
| 3 | wallbay        | wallbay-dashboard.html        | Wallbay foto compliance |
| 4 | rak-aksesoris  | rak-dashboard.html            | Rak Aksesoris Samsung |
| 5 | wall-branding  | wall-branding-dashboard.html  | Wall Branding titik + foto |
| 6 | input-data     | submit.html / input-toko.html | Form input data toko |
| 7 | auto-reminder  | reminder.html                 | Auto-reminder via Fonnte |
| 8 | device-issues  | issues.html                   | Monitor device rusak/tidak display |

---

## 3. API Endpoints (Google Apps Script)

**Base URL:** `CONFIG.API_URL` (apps-script web app)

| Action / Method         | Description |
|------------------------|-------------|
| GET (default)           | Fetch semua data LDU+Wallbay toko. Returns `{status, data[], activeMonth}` |
| GET ?action=getRakSamsung | Fetch data Rak Samsung. Returns `{status, month, data[]}` |
| GET ?action=getWallBranding | Fetch data Wall Branding. Returns `{status, month, data[]}` |
| POST (submit)           | Submit data toko (LDU + Wallbay foto). Via `submit.js` |
| GET ?action=getReminders | Fetch reminder queue untuk Fonnte |
| GET ?action=getDeviceIssues | Fetch device issues (rusak / tidak display) |

**Google Sheets Schema (dari `config.js`):**
- Kolom brand LDU: `Apple, Samsung, Oppo, Vivo, Xiaomi, Infinix, Honor, Realme, Tecno, Sharp, IQOO, Huawei, Motorola, Advan, Apple Macbook, ...` (32 kolom)
- Kolom Wallbay: `{Brand}_Wallbay_Foto`, `{Brand}_Wallbay2_Foto` (12 brand × 2)
- Kolom meta: `Status`, `Submit_Month`, `Plant_Code`, `Nama_Toko`, dll

---

## 4. Business Logic Critical Points

1. **Submission filtering:** `rowSubmitMonthHub(row, activeMonth)` — cek `Status === 'Submitted'` + bulan match
2. **LDU total calc:** `CONFIG.calcTotalLDU(row)` — sum 32 kolom brand
3. **Wallbay compliance:** slot = `toko_submit × brand × 2`, filled = count foto terisi
4. **Semantic thresholds:** ≥90% success, ≥50% warning, <50% danger, N/A untuk 0/0
5. **Brand toko detection:** `CONFIG.detectBrandToko(storeName)` — deteksi dari nama toko
6. **Fonnte integration:** Auto-reminder dikirim via Fonnte API (token hanya di Apps Script backend)
7. **Foto submission:** Base64 encode foto + exifr untuk timestamp EXIF

---

## 5. Dependencies

| Library        | Version   | Usage |
|---------------|----------|-------|
| Inter (Google Fonts) | —    | Typography |
| Chart.js       | 4.4.x    | Bar, doughnut charts |
| xlsx.js        | 0.18.5   | Export ke Excel |
| exifr          | local    | EXIF timestamp dari foto |
| Lucide Icons   | (hanya di v2 prototype) | Icons |

**Existing CSS tidak menggunakan:** Lucide, hanya emoji + inline SVG

---

## 6. Existing Issues (UI/UX)

| Issue | Location |
|-------|---------|
| Hero banner besar | index.html, semua halaman |
| Emoji sebagai icon UI | index.html, header |
| Topbar dengan emoji button | ldu-dashboard.html, dll |
| Color tokens tidak terpusat | style.css memakai `--blue: #2563eb` (berbeda dari design system baru) |
| Tidak ada shared design system file | CSS tersebar di 6 file |
| KPI card tanpa unit yang konsisten | rak.css, hub.css |
| Mobile overflow risk | beberapa halaman |
| Tidak ada skeleton loader konsisten | setiap halaman berbeda |
| Inline SVG icons panjang di HTML | ldu-dashboard.html |

---

## 7. Shared UI Opportunities

- **Header/topbar** — identik di semua halaman, bisa jadi 1 HTML pattern + JS inject
- **KPI cards** — pola sama: icon + label + value + sub
- **Status badge** — Rusak/Tidak Display/Success/Warning/Danger
- **Progress bar + target marker** — compliance percentage
- **Skeleton loader** — pola sama, bisa generalisasi
- **Toast notification** — existing di issues page, perlu shared
- **Filter chips / segmented control** — ada di issues + rak pages
- **Data table → mobile card** — responsive swap pattern berulang

---

## 8. Compatibility Requirements

- Vanilla JS only (no build step)
- Harus backward-compatible dengan existing `CONFIG.*` interface
- API contract di `config.js` tidak boleh berubah
- File path `assets/css/` dan `assets/js/` dipertahankan
- Semua halaman harus tetap bekerja standalone
- `netlify.toml` tidak perlu diubah untuk fase ini

---

## 9. Risks

| Risk | Severity | Mitigation |
|------|---------|-----------|
| CSS specificity conflict saat refactor | Medium | Gunakan `data-era-page` scope |
| Existing JS mengandalkan class CSS tertentu | Medium | Audit sebelum menghapus class |
| `exifr.min.js` vendor dependency | Low | Jangan sentuh vendor/ |
| API URL exposed di frontend | Low | Sudah ada di production, bukan credential sensitif |
| Mobile bottom nav overlap dengan konten | Medium | Tambah `padding-bottom` safe area |

---

*Dibuat oleh Claude Code — fase PHASE 0 AUDIT*
