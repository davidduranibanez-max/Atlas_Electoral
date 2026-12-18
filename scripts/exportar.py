"""Ejecutar desde /app en el contenedor del Explorer con un destino vacío."""
import json
import sys
from pathlib import Path
from app import db

out = Path(sys.argv[1])
out.mkdir(exist_ok=False)
catalogo = db.elecciones()
con = db._con()
particiones = con.execute("SELECT id_sub_proceso, lower(ambito), count(*), sum(resultado) FROM votos GROUP BY ALL").fetchall()
assert {e['id_sub_proceso'] for e in catalogo} == {p[0] for p in particiones}
for e in catalogo:
    e['niveles'] = sorted(n for i,n,_,_ in particiones if i == e['id_sub_proceso'])
for i, nivel, filas, total in particiones:
    archivo = out / f'{i}-{nivel}.parquet'
    con.execute(f"""COPY (SELECT * FROM votos WHERE id_sub_proceso={i}
        AND ambito='{nivel.upper()}' ORDER BY dpa_codigo, id_partido)
        TO '{archivo}' (FORMAT PARQUET, COMPRESSION SNAPPY)""")
    assert con.execute("SELECT count(*), sum(resultado) FROM read_parquet(?)", [str(archivo)]).fetchone() == (filas,total)
(out / 'elecciones.json').write_text(json.dumps(catalogo,ensure_ascii=False,indent=2))
print(len(particiones), sum(p[2] for p in particiones), max(p.stat().st_size for p in out.glob('*.parquet')))
