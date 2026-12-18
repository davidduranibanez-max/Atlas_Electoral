/* Web Worker: decodificación Parquet y cómputo estadístico fuera del hilo principal */
self.window = self;
importScripts("vendor/reader.js");

const TOTALES = new Set(["VALIDOS", "EMITIDOS", "INSCRITOS", "ABSTENCION"]);
const GENERALES = new Set([...TOTALES, "BLANCOS", "NULOS"]);
const COLUMNAS = [
  "dpa_codigo", "dpa_nombre", "parent_cod_geografia", "parent_nombre_geografia",
  "partido_nombre", "sigla", "color", "resultado"
];

const cacheNiveles = new Map();
const MAX_CACHE = 8;

function lruGet(clave) {
  if (!cacheNiveles.has(clave)) return null;
  const val = cacheNiveles.get(clave);
  cacheNiveles.delete(clave);
  cacheNiveles.set(clave, val);
  return val;
}

function lruSet(clave, val) {
  if (cacheNiveles.has(clave)) cacheNiveles.delete(clave);
  else if (cacheNiveles.size >= MAX_CACHE) {
    cacheNiveles.delete(cacheNiveles.keys().next().value);
  }
  cacheNiveles.set(clave, val);
}

function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function limpiarHex(color, fallback = "6E6D68") {
  const limpio = String(color || "").replace(/^#/, "").trim();
  return /^[0-9a-f]{6}$/i.test(limpio) ? limpio.toUpperCase() : fallback;
}

async function cargarNivel(id, nivel) {
  const clave = `${id}/${nivel}`;
  const existente = lruGet(clave);
  if (existente) return existente;

  const promesa = (async () => {
    const resp = await fetch(`datos/${id}-${nivel}.parquet`);
    if (!resp.ok) throw new Error(`No se pudo descargar datos/${id}-${nivel}.parquet (${resp.status})`);
    const archivo = await resp.arrayBuffer();
    const filas = await self.parquetReadObjects({ file: archivo, columns: COLUMNAS });

    const unidadesMap = new Map();
    for (let i = 0; i < filas.length; i++) {
      const f = filas[i];
      const cod = f.dpa_codigo;
      let u = unidadesMap.get(cod);
      if (!u) {
        const nombre = String(f.dpa_nombre || "").trim();
        const parent = f.parent_cod_geografia ? String(f.parent_cod_geografia).trim() : "";
        const parent_nombre = f.parent_nombre_geografia ? String(f.parent_nombre_geografia).trim() : "";
        u = {
          cod,
          nombre,
          parent,
          parent_nombre,
          norm: normalizar(nombre + " " + cod + " " + parent_nombre),
          votos: []
        };
        unidadesMap.set(cod, u);
      }
      u.votos.push({
        sigla: String(f.sigla || "").trim(),
        partido_nombre: String(f.partido_nombre || "").trim(),
        color: f.color ? limpiarHex(f.color, "") : "",
        resultado: Number(f.resultado) || 0
      });
    }
    return [...unidadesMap.values()];
  })().catch((err) => {
    if (cacheNiveles.get(clave) === promesa) cacheNiveles.delete(clave);
    throw err;
  });

  lruSet(clave, promesa);
  return promesa;
}

function rangos(valores) {
  const n = valores.length;
  const indices = new Int32Array(n);
  for (let i = 0; i < n; i++) indices[i] = i;
  indices.sort((a, b) => valores[a] - valores[b]);
  const salida = new Float64Array(n);
  for (let i = 0; i < n; ) {
    let fin = i + 1;
    const vi = valores[indices[i]];
    while (fin < n && valores[indices[fin]] === vi) fin++;
    const rango = (i + fin + 1) / 2;
    while (i < fin) salida[indices[i++]] = rango;
  }
  return salida;
}

function mediaDe(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i];
  return s / v.length;
}

function correlacion(a, b) {
  const n = a.length;
  const x = mediaDe(a);
  const y = mediaDe(b);
  let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < n; i++) {
    const dx = a[i] - x;
    const dy = b[i] - y;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : null;
}

function muestrearOrdenada(vals, maxPuntos = 600) {
  const n = vals.length;
  if (n <= maxPuntos) return Array.from(vals);
  const out = new Array(maxPuntos);
  const step = (n - 1) / (maxPuntos - 1);
  for (let i = 0; i < maxPuntos; i++) {
    out[i] = vals[Math.round(i * step)];
  }
  return out;
}

function muestrearAlineada(vals, orden, maxPuntos = 600) {
  const n = orden.length;
  if (n <= maxPuntos) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = vals[orden[i]];
    return out;
  }
  // Promedio por cubeta para que la silueta de "configuración de poder" sea fiel sin ruido aliasing
  const out = new Array(maxPuntos);
  const bucketSize = n / maxPuntos;
  for (let b = 0; b < maxPuntos; b++) {
    const start = Math.floor(b * bucketSize);
    const end = Math.min(n, Math.max(start + 1, Math.floor((b + 1) * bucketSize)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += vals[orden[j]];
    out[b] = sum / (end - start);
  }
  return out;
}

async function calcularEstadisticas({ id, tipo, unidad, espacio, region, base, metodo }) {
  const lista = await cargarNivel(id, unidad);
  let unidades = lista;

  if (espacio === "municipio") {
    unidades = lista.filter((u) => u.parent === region);
  } else if (espacio === "departamento") {
    if (unidad === "mesa") {
      const munLista = await cargarNivel(id, "municipio");
      const munDeDep = new Set();
      for (let i = 0; i < munLista.length; i++) {
        if (munLista[i].parent === region) munDeDep.add(munLista[i].cod);
      }
      unidades = lista.filter((u) => munDeDep.has(u.parent));
    } else if (unidad === "recinto") {
      unidades = lista.filter((u) => u.parent && u.parent.slice(0, 2) === region);
    } else {
      unidades = lista.filter((u) => u.parent === region);
    }
  }

  const emitidos = base === "emitidos" && unidad !== "mesa";
  const excluir = emitidos ? TOTALES : GENERALES;
  const divisor = emitidos ? "EMITIDOS" : "VALIDOS";

  const filtradas = [];
  const totalesPartido = new Map();
  const coloresMap = new Map();
  const nombresMap = new Map();

  for (let i = 0; i < unidades.length; i++) {
    const u = unidades[i];
    let divVal = 1;
    if (unidad !== "mesa") {
      divVal = 0;
      for (let j = 0; j < u.votos.length; j++) {
        if (u.votos[j].sigla === divisor) {
          divVal = u.votos[j].resultado;
          break;
        }
      }
      if (divVal <= 0) continue;
    }
    filtradas.push({ u, divVal });
    for (let j = 0; j < u.votos.length; j++) {
      const v = u.votos[j];
      if (excluir.has(v.sigla) || v.resultado <= 0) continue;
      totalesPartido.set(v.sigla, (totalesPartido.get(v.sigla) || 0) + v.resultado);
      if (!coloresMap.has(v.sigla) && v.color) coloresMap.set(v.sigla, v.color);
      if (!nombresMap.has(v.sigla) && v.partido_nombre) nombresMap.set(v.sigla, v.partido_nombre);
    }
  }

  const top = [...totalesPartido.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([sigla]) => sigla);

  const n = filtradas.length;
  if (!top.length || (tipo === "correlacion" && (top.length < 2 || n < 2))) return null;

  const idxPartido = new Map(top.map((s, i) => [s, i]));
  const colores = Object.fromEntries(top.map((s) => [s, coloresMap.get(s) || "77766E"]));
  const nombres = Object.fromEntries(top.map((s) => [s, nombresMap.get(s) || s]));

  const vectores = top.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    const { u, divVal } = filtradas[i];
    const escala = unidad === "mesa" ? 1 : 100 / divVal;
    for (let j = 0; j < u.votos.length; j++) {
      const v = u.votos[j];
      const pi = idxPartido.get(v.sigla);
      if (pi !== undefined) {
        vectores[pi][i] = v.resultado * escala;
      }
    }
  }

  if (tipo === "correlacion") {
    const valores = metodo === "spearman" ? vectores.map(rangos) : vectores;
    const m = top.length;
    const matriz = Array.from({ length: m }, () => new Array(m));
    for (let i = 0; i < m; i++) {
      matriz[i][i] = correlacion(valores[i], valores[i]);
      for (let j = i + 1; j < m; j++) {
        const r = correlacion(valores[i], valores[j]);
        matriz[i][j] = r;
        matriz[j][i] = r;
      }
    }
    return { partidos: top, colores, nombres, unidades: n, matriz };
  }

  if (tipo === "desviacion") {
    const res = top.map((sigla, i) => {
      const vec = vectores[i];
      const media = mediaDe(vec);
      let sq = 0;
      for (let k = 0; k < n; k++) {
        const d = vec[k] - media;
        sq += d * d;
      }
      const desviacion = Math.sqrt(sq / n);
      return { sigla, nombre: nombres[sigla], media, desviacion, color: colores[sigla], unidades: n };
    }).sort((a, b) => b.desviacion - a.desviacion);
    return { partidos: res, unidades: n };
  }

  // Distribución: series individuales ordenadas + series alineadas muestreadas para renderizado instantáneo
  const series = {};
  for (let i = 0; i < top.length; i++) {
    const copia = Float64Array.from(vectores[i]);
    copia.sort((a, b) => b - a);
    series[top[i]] = muestrearOrdenada(copia, 600);
  }

  const series_alineadas = {};
  if (unidad !== "mesa" && n >= 2) {
    const ejeVec = vectores[0];
    const orden = new Int32Array(n);
    for (let i = 0; i < n; i++) orden[i] = i;
    orden.sort((a, b) => ejeVec[b] - ejeVec[a]);
    for (let i = 0; i < top.length; i++) {
      series_alineadas[top[i]] = muestrearAlineada(vectores[i], orden, 600);
    }
  }

  return {
    partidos: top,
    colores,
    nombres,
    unidades: n,
    muestreado: n > 600,
    series,
    series_alineadas
  };
}

self.onmessage = async (ev) => {
  const { reqId, action, payload } = ev.data;
  try {
    let result;
    if (action === "nivel") {
      result = await cargarNivel(payload.id, payload.nivel);
    } else if (action === "estadisticas") {
      result = await calcularEstadisticas(payload);
    } else {
      throw new Error("Acción desconocida: " + action);
    }
    self.postMessage({ reqId, ok: true, result });
  } catch (err) {
    self.postMessage({ reqId, ok: false, error: err?.message || String(err) });
  }
};
