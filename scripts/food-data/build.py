#!/usr/bin/env python3
"""
Baut die mitgelieferte Lebensmittel-Datenbank unter public/fooddb/ aus zwei offenen Quellen.

1. Grundnahrungsmittel & Gerichte: Bundeslebensmittelschlüssel (BLS) 4.0, Max Rubner-Institut, CC BY 4.0
   (https://www.blsdb.de, DOI 10.25826/Data20251217-134202-0), als Auszug aus dem npm-Paket
   @thereforejs/foods (dist/index.mjs; wird nur als Text gelesen, nicht ausgeführt).
2. Markenprodukte: Open Food Facts, ODbL 1.0 (https://world.openfoodfacts.org/data), offizieller CSV-Export
   https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz

Aufruf:
  python3 scripts/food-data/build.py <pfad/zu/index.mjs> <pfad/zu/products.csv.gz | vorgefiltert.tsv>

Ausgabe:
  basics.json        ca. 7.100 Lebensmittel, immer offline verfügbar
  popular.json       die meistgescannten Produkte aus AT/DE/CH für die Sofort-Suche
  b/<n>.json         alle Produkte aus AT/DE/CH, aufgeteilt nach Barcode modulo SHARDS
  meta.json          Anzahl, Stand, Shards
"""
import csv, gzip, json, re, shutil, sys, time
from pathlib import Path

SHARDS = 512
POPULAR = 50_000
HERE = Path(__file__).parent
OUT = HERE.parent.parent / 'public' / 'fooddb'
csv.field_size_limit(10**9)


def r(x, digits=1):
    if x is None:
        return None
    v = round(x, digits)
    return int(v) if v == int(v) else v


def trim(row):
    while row and row[-1] in (None, '', []):
        row.pop()
    return row


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf8')


# ---------- BLS ----------
def read_staples():
    out = {}
    for i, line in enumerate((HERE / 'staples.tsv').read_text(encoding='utf8').splitlines()):
        if line.startswith('#') or not line.strip():
            continue
        code, name, servings, alias = line.split('\t')
        sv = [[a, float(b) if '.' in b else int(b)] for a, b in (s.rsplit('=', 1) for s in servings.split(';') if s)]
        assert code not in out, f'doppelt: {code}'
        out[code] = (i, name, sv, alias)
    return out


def is_liquid(code, name):
    if code[0] in 'NP' and 'pulver' not in name.lower():
        return True
    return bool(re.match(r'(Voll)?[Mm]ilch\b|Buttermilch$|(Hafer|Soja|Mandel|Reis|Kokos|Dinkel)drink|.*saft( |$)', name))


def build_basics(mjs):
    text = Path(mjs).read_text(encoding='utf8')
    staples = read_staples()
    rows = []
    for m in re.finditer(r'^const (\w+) = (\{\n.*?^\});', text, re.M | re.S):
        try:
            d = json.loads(re.sub(r',(\s*[}\]])', r'\1', m.group(2)))
        except json.JSONDecodeError:
            continue
        if 'per100g' not in d:
            continue
        # „Spuren“ bzw. „unter der Nachweis-/Bestimmungsgrenze“ zählt als 0, wirklich Fehlendes bleibt leer
        trace = {k for k, v in d.get('marks', {}).items() if re.match(r'TR|<LO', v)}
        g = {k: float(v) if v is not None else (0.0 if k in trace else None) for k, v in d['per100g'].items()}
        p, c, f = g.get('protein'), g.get('carbohydrate'), g.get('fat')
        if None in (p, c, f):
            continue
        z = lambda k: g.get(k) or 0
        # Brennwert nach EU-Verordnung 1169/2011, Anhang XIV (Kohlenhydrate enthalten Polyole)
        kcal = 4 * p + 4 * (c - z('polyols')) + 2.4 * z('polyols') + 9 * f + 2 * z('fibre') + 7 * z('alcohol') + 3 * z('organicAcids')
        code, name = d['code'], d['name']['de']
        st = staples.pop(code, None)
        salt = g['sodium'] * 2.5 if g.get('sodium') is not None else None
        rows.append((st[0] if st else 10**6, code, trim([
            code, st[1] if st else name, code[0], int(is_liquid(code, name)), r(kcal, 0), r(p), r(c), r(f),
            r(g.get('sugars')), r(g.get('saturates')), r(g.get('fibre')), r(salt, 2), r(g.get('alcohol')) or None,
            st[2] if st else None, f'{st[3]} {name}'.strip() if st else None])))
    assert not staples, f'nicht in der Quelle: {list(staples)}'
    rows.sort()
    n_staples = sum(1 for x in rows if x[0] < 10**6)
    write(OUT / 'basics.json', {'staples': n_staples, 'foods': [x[2] for x in rows]})
    return len(rows), n_staples


# ---------- Open Food Facts ----------
DACH = ('en:germany', 'en:austria', 'en:switzerland', 'en:liechtenstein')


def num(s):
    try:
        v = float(s)
        return v if 0 <= v < 1e5 else None
    except ValueError:
        return None


def gtin(code):
    code = code.strip()
    if not code.isdigit():
        return None
    code = code.lstrip('0')
    if len(code) <= 8:
        code = code.zfill(8)
    elif len(code) <= 13:
        code = code.zfill(13)
    elif len(code) != 14:
        return None
    s = sum(int(ch) * (3 if i % 2 == 0 else 1) for i, ch in enumerate(reversed(code[:-1])))
    return code if (10 - s % 10) % 10 == int(code[-1]) else None


def clean(s, n):
    s = re.sub(r'\s+', ' ', s.replace('&quot;', '"').replace('&amp;', '&')).strip(' ,-')
    return s[:n].rstrip()


def product(g):
    code = gtin(g['code'])
    name = clean(g['product_name'] or g['generic_name'], 80)
    if not code or len(name) < 2:
        return None
    kcal = num(g['energy-kcal_100g'])
    if kcal is None:
        kj = num(g['energy-kj_100g']) if g['energy-kj_100g'] else num(g['energy_100g'])
        kcal = kj / 4.184 if kj is not None else None
    if kcal is None or kcal > 905:
        return None
    p, c, f = num(g['proteins_100g']), num(g['carbohydrates_100g']), num(g['fat_100g'])
    if any(v is not None and v > 100.5 for v in (p, c, f)) or sum(v or 0 for v in (p, c, f)) > 106:
        return None
    complete = None not in (p, c, f)
    fib, alc = num(g['fiber_100g']) or 0, num(g['alcohol_100g']) or 0
    if complete:
        est = 4 * p + 4 * c + 9 * f + 2 * min(fib, 100)
        # Vertauschte Einheiten/Tippfehler (kJ statt kcal, Werte pro Packung …) nicht ausliefern.
        # Mehr Energie als aus den Makros ist nur bei Alkohol plausibel, weniger bei Süßstoffen.
        if kcal > est * 1.3 + 25 and alc == 0 and est > 0 or est > kcal * 1.6 + 40:
            return None
    small = lambda k, hi=100: (lambda v: v if v is not None and v <= hi else None)(num(g[k]))
    qty = g['quantity'].lower()
    liquid = int(bool(re.search(r'\d\s*(ml|cl|dl|l|liter)\b', qty)))
    sq, pq = num(g['serving_quantity']), num(g['product_quantity'])
    sq = sq if sq and 1 <= sq <= 2000 else None
    pq = pq if pq and 1 <= pq <= 20000 and pq != sq else None
    sl = clean(g['serving_size'], 24) if sq else None
    ns = g['nutriscore_grade'] if g['nutriscore_grade'] in tuple('abcde') else None
    row = trim([code, name, clean(g['brands'].split(',')[0], 32) or None, liquid, r(kcal, 0), r(p), r(c), r(f),
                r(small('sugars_100g')), r(small('saturated-fat_100g')), r(small('fiber_100g')), r(small('salt_100g'), 2),
                r(sq), sl, r(pq), ns])
    return row, complete


def build_off(src):
    op = gzip.open if str(src).endswith('.gz') else open
    seen, shards, ranked = {}, [[] for _ in range(SHARDS)], []
    with op(src, 'rt', encoding='utf8', errors='replace') as fh:
        head = fh.readline().rstrip('\n').split('\t')
        for line in fh:
            f = line.rstrip('\n').split('\t')
            f += [''] * (len(head) - len(f))
            g = dict(zip(head, f))
            scans = int(g['unique_scans_n'] or 0)
            local = any(c in g['countries_tags'] for c in DACH) or re.match(r'(4[0-3]|9[01])\d{11}$', g['code'])
            if not local and scans < 15:
                continue
            res = product(g)
            if not res or res[0][0] in seen:
                continue
            row, complete = res
            seen[row[0]] = 1
            shards[int(row[0]) % SHARDS].append(row)
            if complete and local:
                # Scan-Zahlen sind weltweit und von Frankreich geprägt: heimische Hersteller-Präfixe bevorzugen
                home = 10 if re.match(r'(4[0-3]|9[01]|76)\d{11}$', row[0]) or len(row[0]) == 8 else 1
                ranked.append((-scans * home, -int(g['last_modified_t'] or 0), row))
    for i, s in enumerate(shards):
        write(OUT / 'b' / f'{i}.json', sorted(s))
    ranked.sort(key=lambda x: x[:2])
    # Für die Suche: keine Dubletten, keine reinen Markennamen, nur lateinische Schrift
    names, best = set(), []
    for _, _, row in ranked:
        name, brand = row[1].lower(), (row[2] or '').lower()
        key = (re.sub(r'\W', '', name), re.sub(r'\W', '', brand))
        if key in names or key[0] == key[1] or re.search(r'[^\W\d_a-zß-ÿŒœŠšŽž]', name):
            continue
        names.add(key)
        best.append(row)
        if len(best) == POPULAR:
            break
    write(OUT / 'popular.json', best)
    return len(seen), len(best)


if __name__ == '__main__':
    shutil.rmtree(OUT, ignore_errors=True)
    basics, staples = build_basics(sys.argv[1])
    products, popular = build_off(sys.argv[2])
    meta = {'built': time.strftime('%Y-%m-%d'), 'shards': SHARDS, 'basics': basics, 'staples': staples,
            'products': products, 'popular': popular}
    write(OUT / 'meta.json', meta)
    print(meta)
