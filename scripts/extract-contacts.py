"""Overture places contact layer (websites, socials, phones) for the demo bbox -> artifact/contacts.json keyed by 'name|lon5|lat5'."""
import duckdb, json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
con = duckdb.connect(); con.execute("INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
rows = con.execute("""SELECT names.primary, ST_X(geometry), ST_Y(geometry), websites, socials, phones, brand.names.primary
  FROM read_parquet('s3://overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/*', hive_partitioning=1)
  WHERE bbox.xmin <= -80.12 AND bbox.xmax >= -80.32 AND bbox.ymin <= 25.87 AND bbox.ymax >= 25.7 AND names.primary IS NOT NULL
    AND (websites IS NOT NULL OR socials IS NOT NULL OR phones IS NOT NULL)""").fetchall()
out = {}
for name, x, y, w, s, ph, brand in rows:
    out[f"{name}|{round(x,5)}|{round(y,5)}"] = {k: v for k, v in {'web': (w or [])[:1], 'social': (s or [])[:3], 'phone': (ph or [])[:1], 'brand': brand}.items() if v}
json.dump(out, open(os.path.join(ROOT, 'artifact/contacts.json'), 'w'), separators=(',', ':'))
print('contacts', len(out), os.path.getsize(os.path.join(ROOT, 'artifact/contacts.json')))
