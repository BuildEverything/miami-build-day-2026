"""Extract Overture transportation road segments for the demo core and write a compact walking graph.
Usage: python scripts/extract-roads.py  -> data/overture-miami/raw/segments.parquet, artifact/roads.json"""
import duckdb, json, math, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = '2026-11-18.0'
W, S, E, N = -80.25, 25.735, -80.12, 25.83
raw = os.path.join(ROOT, 'data/overture-miami/raw/segments.parquet').replace(chr(92), '/')
con = duckdb.connect()
con.execute("INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
if not os.path.exists(raw) or '--fresh' in sys.argv:
    con.execute(f"""COPY (SELECT id, class, subclass, names.primary AS name, geometry
      FROM read_parquet('s3://overturemaps-us-west-2/release/{REL}/theme=transportation/type=segment/*', hive_partitioning=1)
      WHERE subtype = 'road' AND bbox.xmin <= {E} AND bbox.xmax >= {W} AND bbox.ymin <= {N} AND bbox.ymax >= {S})
      TO '{raw}' (FORMAT PARQUET, COMPRESSION ZSTD)""")
rows = con.execute(f"SELECT coalesce(class,'unknown') || CASE WHEN subclass IS NOT NULL THEN '/' || subclass ELSE '' END, name, ST_AsText(geometry) FROM read_parquet('{raw}')").fetchall()
print('segments', len(rows))
# Walking graph: every vertex is a node (rounded to ~1 m), consecutive vertices are edges.
OX, OY, Q = W, S, 1e5
idx, nodes, adj = {}, [], {}
def node(lon, lat):
    k = (round((lon - OX)*Q), round((lat - OY)*Q))
    if k not in idx: idx[k] = len(nodes); nodes.append(k)
    return idx[k]
CLS = {}
for cls, name, wkt in rows:
    cid = CLS.setdefault(cls or 'unknown', len(CLS))
    pts = [tuple(map(float, p.split())) for p in wkt[wkt.index('(')+1:-1].split(',')]
    ids = [node(*p) for p in pts]
    for a, b in zip(ids, ids[1:]):
        if a != b: adj.setdefault(a, {})[b] = cid; adj.setdefault(b, {})[a] = cid
# Contract degree-2 chains would save space; keep it simple and emit edge list once.
edges = []
for a, nb in adj.items():
    for b, c in nb.items():
        if a < b: edges.extend([a, b, c])
out = {'source': f'Overture Maps transportation segments, release {REL} (ODbL)', 'origin': [OX, OY], 'q': Q,
       'classes': list(CLS), 'nodes': [v for k in nodes for v in k], 'edges': edges}
p = os.path.join(ROOT, 'artifact/roads.json')
json.dump(out, open(p, 'w'), separators=(',', ':'))
print('nodes', len(nodes), 'edges', len(edges)//3, 'bytes', os.path.getsize(p))
