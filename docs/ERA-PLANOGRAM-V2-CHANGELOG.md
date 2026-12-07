# ERA-PLANOGRAM v2.0 — Changelog

**Branch:** `redesign/era-planogram-v2`  
Semua perubahan di branch ini; `main` tidak disentuh.

---

## [2.0.0] — 2026-12-07

### Foundation (Phase 1)

**Ditambahkan**
- `assets/css/era-ui.css` — Design system lengkap: color tokens, typography, spacing, komponen (header, KPI grid, badge, progress, button, card, table, mobile list, accordion, skeleton, dialog, toast, bottom nav, segments)
- `assets/js/era-ui.js` — Shared JS: `EraUI.toast()`, `EraUI.skeleton()`, `EraUI.icons()` (auto-calls `lucide.createIcons()` on DOMContentLoaded)
- `CLAUDE.md` — Project rules, design system spec, API contract, global constraints
- `docs/ERA-PLANOGRAM-AUDIT.md` — Pre-redesign audit
- `docs/ERA-PLANOGRAM-V2-IMPLEMENTATION.md` — Implementation guide
- `docs/ERA-PLANOGRAM-V2-QA-REPORT.md` — QA report
- `docs/ERA-PLANOGRAM-V2-CHANGELOG.md` — File ini

---

### Halaman yang Diredesign (Phase 2)

#### `index.html` — Hub Landing
**Diubah**
- Compact era-header menggantikan hero banner besar
- 4 module cards dengan Lucide icons
- era-bottom-nav dengan active state `home`
- Dihapus gradient hero section

#### `ldu-dashboard.html` — LDU Monitoring
**Diubah**
- Compact era-header
- 3 KPI cards (era-kpi-grid)
- Tabel desktop → card list mobile
- Filter area/periode/brand dengan era-segments
- Chart.js submission rate bar chart
- era-bottom-nav active `ldu`

#### `wallbay-dashboard.html` — Wallbay Compliance
**Diubah**
- Compact era-header
- KPI cards compliance
- Photo preview lightbox
- Accordion per area
- Debounced search 220ms
- era-bottom-nav active `wallbay`

#### `rak-dashboard.html` — Rak Aksesoris Samsung
**Diubah**
- Compact era-header
- Tabel Samsung SKU kolom
- Mobile card collapse
- era-bottom-nav active `rak-aksesoris`

#### `wall-branding-dashboard.html` — Wall Branding
**Diubah**
- Compact era-header
- KPI compliance + foto evidence
- era-bottom-nav active `wall-branding`

#### `input-toko.html` — Form Input Wizard
**Diubah**
- Multi-step wizard dengan step indicator
- Overflow-x fix: `width:100%; box-sizing:border-box` pada `.wz-card`, `.wz-ldu-brand`
- Autosave draft per step ke localStorage
- Tidak ada era-bottom-nav (desain wizard)

#### `reminder.html` — Controlled Reminder & Escalation Center
**Ditulis ulang sepenuhnya** (commit `a172d9a`)

**Ditambahkan**
- Dry-run/mock mode: toggle flask icon, `_rm.dryRun` flag, tidak ada WA aktual dikirim
- Dry-run notice banner dengan badge menonjol
- Duplicate send guard: `_rm.sending` flag mencegah double-blast
- 3 campaign segments: LDU & Wallbay / Foto LDU & Wallbay / Rak Samsung
- Level filter cards interaktif (1 Gentle/info, 2 Urgent/warning, 3 Escalate/danger)
- KPI: Toko Belum Submit / Terkirim Hari Ini / Toko Level 3
- Desktop table + mobile card list (responsive)
- Sticky bulk action bar (`.rmd-bulk-bar`)
- WA preview modal dengan variable highlighting `{var}` → `.rmd-wa-var`
- Confirm modal: tampilkan penerima AM Level 3 sebelum kirim
- Riwayat modal per toko
- `scope` warning eksplisit saat Scan & Kirim Semua dengan filter aktif
- ARIA: `role="tablist"`, `role="group"`, `aria-pressed`, `tabindex`
- Fonnte domain dan token TIDAK ada di frontend

#### `issues.html` — Device Issue & Recovery Center
**Ditulis ulang sepenuhnya** (commit `4241aba`)

**Ditambahkan** (`assets/js/issues.js` — file baru)
- 4 KPI cards dengan onclick filter: Total Issues / Tidak Display / Rusak / Toko Terdampak
- Chart.js Top 10 bar chart (horizontal, stacked, Tidak+Rusak)
- Chart.js distribusi donut (Tidak Display vs Rusak)
- Chart destroy/recreate untuk mencegah memory leak
- 3 grouping segments: Per Toko (accordion) / Per Brand Device / Semua Device (flat table)
- Desktop accordion dengan expand/collapse
- Mobile card list → bottom sheet detail
- Flat table dengan sticky thead dan sort kolom
- Pagination 25 items/halaman, windowed navigator
- Debounced search 220ms
- Store leader notes expandable
- Last submit timestamp per store
- Export Excel via SheetJS, 9 kolom
- Mobile overflow menu (⋮) untuk Export
- Deep link ke LDU: `ldu-dashboard.html?store=`
- Loading skeleton, empty state, error banner
- era-bottom-nav active `device-issues`

---

### Bug Fixes

| Bug | File | Fix |
|-----|------|-----|
| Lucide icons tidak render otomatis | `era-ui.js` | `EraUI.icons()` di DOMContentLoaded |
| Mobile horizontal overflow di input wizard | `input-toko.html` | `overflow-x:hidden` + `box-sizing` fix |

---

### Breaking Changes

**Tidak ada.** Semua perubahan additive atau UI-only. API contract, response schema, dan business logic tidak diubah.

---

### Yang Tidak Diubah

- `config.js` — API contract intact
- `vendor/exifr.min.js` — tidak disentuh
- `rak-common.js` — tidak disentuh
- Semua CDN versions (Chart.js 4.4.0, Lucide 0.468.0, xlsx 0.20.3)
- Google Apps Script endpoint
- `main` branch
