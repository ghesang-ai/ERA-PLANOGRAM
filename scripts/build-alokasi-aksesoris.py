#!/usr/bin/env python3
"""Bangun assets/data/rak-aksesoris-alokasi.json dari file Excel LDU (alokasi aksesoris per toko).

Pakai:  /opt/homebrew/bin/python3 scripts/build-alokasi-aksesoris.py "<path ke LDU ... .xlsx>"

Logika: baris dengan Kolom B (Cat) == "Accessories" → Kolom E (Plant) + Kolom J (Brand Name).
Brand Name dicocokkan ke daftar 96 brand di assets/data/rak-erafone.json (tanpa beda huruf
besar/kecil, spasi, titik, tanda hubung). Brand yang tidak ada di daftar itu dicatat di
"unmapped" supaya bisa ditambahkan ke rak-erafone.json kalau perlu.
"""
import json, os, re, sys, datetime, collections
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MASTER = os.path.join(ROOT, 'assets', 'data', 'rak-erafone.json')
OUT = os.path.join(ROOT, 'assets', 'data', 'rak-aksesoris-alokasi.json')

COL_CAT, COL_PLANT, COL_BRAND = 1, 4, 9   # B, E, J (0-based)

def norm(s):
    return re.sub(r'[^a-z0-9]', '', str(s or '').lower())

def main(xlsx):
    items = json.load(open(MASTER))['items']
    by_norm = {norm(it['name']): it['key'] for it in items}
    order = {it['key']: i for i, it in enumerate(items)}

    wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    rows = ws.iter_rows(values_only=True)
    next(rows)  # header
    plants = collections.defaultdict(set)
    unmapped = collections.defaultdict(set)
    for r in rows:
        if str(r[COL_CAT] or '').strip().lower() != 'accessories':
            continue
        plant = str(r[COL_PLANT] or '').strip().upper()
        brand = str(r[COL_BRAND] or '').strip()
        if not plant or not brand:
            continue
        key = by_norm.get(norm(brand))
        if key:
            plants[plant].add(key)
        else:
            unmapped[brand].add(plant)

    out = {
        '_note': 'Alokasi brand aksesoris per toko (Plant Code -> key brand rak-erafone.json). '
                 'Dibangun oleh scripts/build-alokasi-aksesoris.py dari file LDU; jangan edit manual.',
        'source': os.path.basename(xlsx),
        'generatedAt': datetime.date.today().isoformat(),
        'plants': {p: sorted(ks, key=lambda k: order[k]) for p, ks in sorted(plants.items())},
        'unmapped': {b: sorted(ps) for b, ps in sorted(unmapped.items(), key=lambda x: x[0].lower())},
    }
    with open(OUT, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    print('OK', OUT)
    print(' toko:', len(out['plants']), '| brand tak terdaftar:', ', '.join(out['unmapped']) or '-')

if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
