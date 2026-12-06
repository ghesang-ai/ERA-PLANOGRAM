# CLAUDE.md — ERA-PLANOGRAM v2
*Project rules & design system untuk seluruh sesi coding*

---

## IDENTITAS PROYEK

**Aplikasi:** ERA-PLANOGRAM — VMD & Planogram Monitoring  
**Organisasi:** Erajaya Digital, Region 5 (~124 toko)  
**Production:** https://era-planogram.netlify.app  
**Repo:** `era-planogram/` (branch: `redesign/era-planogram-v2`)  
**Backend:** Google Apps Script + Google Sheets  

---

## ATURAN WAJIB (JANGAN DILANGGAR)

1. **Jangan deploy ke production** tanpa persetujuan eksplisit user.
2. **Jangan gunakan destructive git operations** (force push, reset --hard, dll).
3. **Jangan ganti business logic** tanpa persetujuan user.
4. **Jangan ubah kontrak API** (`CONFIG.API_URL`, response schema, `CONFIG.*` interface).
5. **Jangan ubah struktur Google Sheets** secara sepihak.
6. **Jangan hapus fitur existing** — hanya tambah/refactor UI.
7. **Jangan masukkan token/credential** (Fonnte, API key) ke frontend.
8. **Jangan gunakan framework** (React, Vue, Next.js, Tailwind build, dll).
9. **Jangan timpa perubahan lokal** tanpa cek `git status` terlebih dahulu.
10. **Jangan kerjakan redesign halaman** sebelum shared foundation selesai dan divalidasi.

---

## TECHNOLOGY STACK

**Wajib:** HTML5, CSS3, Vanilla JS, Chart.js, Lucide Icons, Google Sheets, Google Apps Script, Fonnte (existing), Netlify  
**Dilarang:** React, Vue, Angular, Next.js, Tailwind build step, framework baru

---

## DESIGN SYSTEM (ERA-UI)

### Source Files
- **`assets/css/era-ui.css`** — Single source of truth untuk seluruh design system
- **`assets/js/era-ui.js`** — Shared JS components (toast, skeleton, badge, dll)

### Color Tokens
```css
--era-blue:        #0078D4   /* Technology Blue */
--era-blue-action: #0068BC   /* Action Blue */
--era-blue-hover:  #0756A3   /* Hover Blue */
--era-cyan:        #00B9F1   /* Electric Cyan */
--era-ice:         #EAF7FF   /* Ice Blue */
--era-bg:          #F4F8FC   /* Background */
--era-surface:     #FFFFFF   /* Card surface */
--era-navy:        #10243E   /* Deep Navy (teks utama) */
--era-secondary:   #475569
--era-muted:       #64748B
--era-border:      #DCE6EF
--era-success:     #15803D
--era-warning:     #B45309
--era-danger:      #DC2626
```

### Semantic Thresholds
| Rate      | Color   | Rule |
|-----------|---------|------|
| ≥ 90%     | success | Hijau |
| 50–89%    | warning | Amber |
| < 50%     | danger  | Merah |
| N/A (0/0) | muted   | Abu-abu · tampilkan "N/A" bukan "0%" |

**Device Issues:**
- Rusak → `danger`
- Tidak Display → `warning`

**Reminder Level:**
- Level 1 Gentle → `info`
- Level 2 Urgent → `warning`
- Level 3 Escalate → `danger`

### Typography
| Element           | Size  | Weight |
|-------------------|-------|--------|
| KPI value desktop | 36px  | 700 |
| KPI value mobile  | 28px  | 700 |
| Page heading desk | 24px  | 700 |
| Page heading mob  | 20px  | 700 |
| Body              | 14px  | 400 |
| Input (mobile)    | ≥16px | — |
| Caption           | 12px  | — |

Angka selalu `font-variant-numeric: tabular-nums`.

### Spacing & Layout
- Grid: 4px / 8px
- Card radius: `var(--era-radius-lg)` = 16px
- Button/input radius: `var(--era-radius)` = 8px
- Desktop page padding: 32px
- Mobile page padding: 16px
- Desktop gap: 24px · Mobile gap: 12–16px
- Touch target minimum: 44px
- Shadow max 2 level

### Breakpoints
| Name    | Min-width |
|---------|-----------|
| Desktop | ≥ 1280px |
| Tablet  | 768–1279px |
| Mobile  | < 768px |

---

## HALAMAN & ROUTING (8 Module Pages)

| `data-era-page`  | File HTML                      | Deskripsi |
|-----------------|-------------------------------|-----------|
| `home`          | `index.html`                  | Hub landing (4 modul cards) |
| `ldu`           | `ldu-dashboard.html`          | LDU checklist per brand |
| `wallbay`       | `wallbay-dashboard.html`      | Wallbay foto compliance |
| `rak-aksesoris` | `rak-dashboard.html`          | Rak Aksesoris Samsung |
| `wall-branding` | `wall-branding-dashboard.html`| Wall Branding |
| `input-data`    | `submit.html` / `input-toko.html` | Form input toko |
| `auto-reminder` | `reminder.html`               | Auto-reminder Fonnte |
| `device-issues` | `issues.html`                 | Monitor device rusak |

---

## API CONTRACT (JANGAN DIUBAH)

```js
CONFIG.API_URL  // Google Apps Script Web App URL
CONFIG.BRAND_LDU_COLUMNS[]       // 32 kolom brand LDU
CONFIG.BRAND_WALLBAY_COLUMNS[]   // 12 brand wallbay
CONFIG.BRAND_TOKO[]              // brand toko
CONFIG.detectBrandToko(name)     // deteksi brand toko
CONFIG.calcTotalLDU(row)         // sum LDU semua brand
CONFIG.formatDate(val)           // format tanggal ID

// API Response shapes:
// GET default: { status, data[], activeMonth }
// GET ?action=getRakSamsung: { status, month, data[] }
// GET ?action=getWallBranding: { status, month, data[] }
```

---

## SHARED UI COMPONENTS

Gunakan class dari `era-ui.css`:

| Component | Class Prefix |
|-----------|-------------|
| Header | `.era-header`, `.era-header-*` |
| KPI Grid | `.era-kpi-grid`, `.era-kpi`, `.era-kpi-*` |
| Badge | `.era-badge .success/.warning/.danger/.info/.muted` |
| Progress | `.era-progress-wrap`, `.era-progress-bar` |
| Button | `.era-btn .era-btn-primary/secondary/ghost/icon` |
| Card | `.era-card`, `.era-card-sm` |
| Table | `.era-table-wrap`, `.era-table` |
| Mobile list | `.era-card-list`, `.era-list-card` |
| Accordion | `.era-group`, `.era-group-btn`, `.era-group-body` |
| Skeleton | `.era-skeleton`, `.era-skel-*` |
| Dialog | `.era-dialog`, `.era-dialog-head` |
| Toast | via `EraUI.toast(msg)` |
| Bottom nav | `.era-bottom-nav`, `.era-nav-btn` |
| Segments | `.era-segments`, `.era-segments-btn` |

Gunakan `EraUI.*` dari `era-ui.js` untuk helper JS.

---

## GLOBAL UI RULES

- Hapus hero banner besar dari halaman operasional
- Gunakan compact shared header (60px desktop, 52px mobile)
- Pertahankan `last updated` di desktop dan mobile
- KPI cards: white background, no gradient
- Ganti emoji dengan Lucide Icons
- Satu primary action per area
- Skeleton loader menyerupai konten akhir
- Saat refresh, pertahankan data terakhir jika tersedia
- 0/0 → tampilkan "N/A", bukan "0% merah"
- Jangan campur submission rate dengan fulfillment rate
- Mobile: tidak boleh ada horizontal overflow di halaman utama
- Desktop table → card list di mobile
- Gunakan native `<dialog>` atau `.era-dialog`
- Hormati `safe-area-inset-bottom` di iPhone
- State konsisten: loading → skeleton, empty → `.era-empty`, error → `.era-error-banner`, success → toast

---

## ACCESSIBILITY (WCAG AA)

- Kontras teks normal ≥ 4.5:1
- Kontras kontrol penting ≥ 3:1
- Touch target ≥ 44px
- Keyboard accessible (Tab, Enter, Space, Escape)
- Visible focus: `outline: 2px solid var(--era-blue); outline-offset: 2px`
- ARIA attributes sesuai (aria-label, aria-expanded, aria-pressed, aria-sort, role, aria-live)
- Status: warna + teks + ikon (tidak hanya warna)
- `prefers-reduced-motion` untuk animasi
- Modal focus management (`.era-dialog` native `<dialog>`)

---

## IMPLEMENTATION PHASES

| Phase | Status | Deskripsi |
|-------|--------|-----------|
| 0 — Audit | ✅ Done | `docs/ERA-PLANOGRAM-AUDIT.md` |
| 1 — Shared UI Foundation | ✅ Done | `era-ui.css`, `era-ui.js`, `CLAUDE.md` |
| 2 — Page Redesign | 🔄 Pending | Prompt 1–8 dari user |
| 3 — Integration | ⏳ | Routing, data flow, API |
| 4 — QA | ⏳ | Desktop, mobile, regression |

**JANGAN kerjakan Phase 2 sebelum user memberikan prompt lanjutan.**

---

## FILE YANG DIBUAT / DIUBAH (Phase 1)

| File | Status | Keterangan |
|------|--------|-----------|
| `assets/css/era-ui.css` | ✅ Baru | Design system lengkap |
| `assets/js/era-ui.js` | ✅ Baru | Shared JS components |
| `docs/ERA-PLANOGRAM-AUDIT.md` | ✅ Baru | Audit report |
| `CLAUDE.md` | ✅ Baru | File ini |
| File existing | ✅ Tidak diubah | Semua halaman & logic existing intact |

---

## DEPENDENCY NOTES

- `vendor/exifr.min.js` — JANGAN sentuh, dipakai foto upload
- `config.js` — JANGAN ubah interface, hanya extend jika perlu
- `rak-common.js` — utility lama, masih dipakai beberapa halaman
- `Chart.js` — existing CDN, pertahankan versi
- `xlsx.js` — existing CDN, pertahankan versi

---

*Last updated: 2026-12-07 · Branch: redesign/era-planogram-v2*
