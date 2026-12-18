/* Capa de datos, caché LRU, Web Worker con respaldo y utilidades compartidas */
const totales = new Set(["VALIDOS", "EMITIDOS", "INSCRITOS", "ABSTENCION"]);
const generales = new Set([...totales, "BLANCOS", "NULOS"]);

const MAX_CACHE_ATLAS = 8;
const MAX_CACHE_STATS = 24;
const cacheAtlas = new Map();
const cacheStats = new Map();

function esc(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hexColor(color, fallback = "6E6D68") {
  const limpio = String(color || "").replace(/^#/, "").trim();
  return /^[0-9a-f]{6}$/i.test(limpio) ? limpio.toUpperCase() : fallback;
}

function luminanciaHex(hex) {
  const h = hexColor(hex);
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function contrasteTexto(hex) {
  return luminanciaHex(hex) > 0.62 ? "#141413" : "#FAF9F5";
}

function claseContrasteColor(hex) {
  const lum = luminanciaHex(hex);
  if (lum > 0.88) return " swatch-claro";
  if (lum < 0.12) return " swatch-oscuro";
  return "";
}

function colorTrazoGrafico(hex) {
  const h = hexColor(hex, "6E6D68");
  const lum = luminanciaHex(h);
  const esNoche = document.body.dataset.tema === "noche";
  if (!esNoche && lum > 0.88) return "A8A59B";
  if (esNoche && lum < 0.12) return "A6A49B";
  return h;
}

async function recurso(ruta) {
  const respuesta = await fetch(ruta);
  if (!respuesta.ok) throw new Error("No se pudo descargar " + ruta);
  return respuesta;
}

function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function lruGet(map, clave) {
  if (!map.has(clave)) return undefined;
  const val = map.get(clave);
  map.delete(clave);
  map.set(clave, val);
  return val;
}

function lruSet(map, clave, val, max) {
  if (map.has(clave)) map.delete(clave);
  else if (map.size >= max) map.delete(map.keys().next().value);
  map.set(clave, val);
}

/* Puente opcional con Web Worker (con respaldo automático en hilo principal) */
let workerAtlas = null;
let workerRoto = false;
let seqReq = 0;
const pendientesWorker = new Map();

function obtenerWorker() {
  if (workerRoto || typeof Worker === "undefined" || location.protocol === "file:") return null;
  if (workerAtlas) return workerAtlas;
  try {
    workerAtlas = new Worker("worker.js?v=5");
    workerAtlas.onmessage = (ev) => {
      const { reqId, ok, result, error } = ev.data;
      const p = pendientesWorker.get(reqId);
      if (!p) return;
      pendientesWorker.delete(reqId);
      if (ok) p.resolve(result);
      else p.reject(new Error(error));
    };
    workerAtlas.onerror = () => {
      workerRoto = true;
      workerAtlas = null;
      for (const p of pendientesWorker.values()) p.reject(new Error("worker_fallback"));
      pendientesWorker.clear();
    };
    return workerAtlas;
  } catch {
    workerRoto = true;
    return null;
  }
}

function llamarWorker(action, payload) {
  const w = obtenerWorker();
  if (!w) return Promise.reject(new Error("worker_fallback"));
  return new Promise((resolve, reject) => {
    const reqId = ++seqReq;
    pendientesWorker.set(reqId, { resolve, reject });
    w.postMessage({ reqId, action, payload });
  });
}

function hidratarUnidades(lista) {
  const unidades = new Map();
  for (let i = 0; i < lista.length; i++) {
    const u = lista[i];
    const votosMap = new Map();
    for (let j = 0; j < u.votos.length; j++) {
      const v = u.votos[j];
      votosMap.set(v.sigla, v);
    }
    unidades.set(u.cod, {
      cod: u.cod,
      nombre: u.nombre,
      parent: u.parent,
      parent_nombre: u.parent_nombre,
      norm: u.norm,
      votos: votosMap
    });
  }
  return unidades;
}

async function leerNivelHiloPrincipal(id, nivel) {
  const archivo = await (await recurso(`datos/${id}-${nivel}.parquet`)).arrayBuffer();
  const filas = await parquetReadObjects({
    file: archivo,
    columns: [
      "dpa_codigo", "dpa_nombre", "parent_cod_geografia", "parent_nombre_geografia",
      "partido_nombre", "sigla", "color", "resultado"
    ]
  });
  const unidades = new Map();
  for (let i = 0; i < filas.length; i++) {
    const fila = filas[i];
    const cod = fila.dpa_codigo;
    let u = unidades.get(cod);
    if (!u) {
      const nombre = String(fila.dpa_nombre || "").trim();
      const parent = fila.parent_cod_geografia ? String(fila.parent_cod_geografia).trim() : "";
      const parent_nombre = fila.parent_nombre_geografia ? String(fila.parent_nombre_geografia).trim() : "";
      u = {
        cod,
        nombre,
        parent,
        parent_nombre,
        norm: normalizar(nombre + " " + cod + " " + parent_nombre),
        votos: new Map()
      };
      unidades.set(cod, u);
    }
    const sigla = String(fila.sigla || "").trim();
    u.votos.set(sigla, {
      sigla,
      partido_nombre: String(fila.partido_nombre || "").trim(),
      color: fila.color ? hexColor(fila.color, "") : "",
      resultado: Number(fila.resultado) || 0
    });
  }
  return unidades;
}

async function leerNivel(id, nivel) {
  try {
    const lista = await llamarWorker("nivel", { id, nivel });
    return hidratarUnidades(lista);
  } catch (err) {
    if (err.message !== "worker_fallback") {
      // Si el worker falló por error de red real, no reintentar ciegamente salvo que sea fallback
      if (!workerRoto) throw err;
    }
    return leerNivelHiloPrincipal(id, nivel);
  }
}

function nivelAtlas(id, nivel) {
  const clave = `${id}/${nivel}`;
  const existente = lruGet(cacheAtlas, clave);
  if (existente) return existente;
  const carga = leerNivel(id, nivel).catch((error) => {
    if (cacheAtlas.get(clave) === carga) cacheAtlas.delete(clave);
    throw error;
  });
  lruSet(cacheAtlas, clave, carga, MAX_CACHE_ATLAS);
  return carga;
}

function fechaNumerica(e) {
  if (e.fecha) {
    const m = String(e.fecha).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]);
  }
  const anio = String((e.proceso || "") + " " + (e.nombre || "")).match(/(19|20)\d{2}/);
  return anio ? Number(anio[0]) * 10000 : 0;
}

function prioridadSubproceso(e) {
  const n = normalizar(e.nombre);
  const esExterior = n.includes("exterior");
  const esSegundaVuelta = n.includes("segunda vuelta");

  if (e.agrupacion === "Elección General") {
    if (e.id_sub_proceso === 132) return 0;
    if (!esExterior && !esSegundaVuelta && (n.includes("elecciones generales") || n.includes("presidencia"))) return 1;
    if (!esExterior && esSegundaVuelta) return 2;
    if (n.includes("uninomin")) return 3;
    if (n.includes("especiales")) return 4;
    if (esExterior && !esSegundaVuelta) return 5;
    if (esExterior && esSegundaVuelta) return 6;
    return 7;
  }
  if (e.agrupacion === "Elección Departamental") {
    if (!esSegundaVuelta && (n.includes("gobernador") || n.includes("prefecto")) && !n.includes("subgobernador")) return 1;
    if (esSegundaVuelta && n.includes("gobernador")) return 2;
    if (!esSegundaVuelta && n.includes("asambleistas") && n.includes("poblacion") && !n.includes("regional")) return 3;
    if (!esSegundaVuelta && n.includes("asambleistas") && n.includes("territorio") && !n.includes("regional")) return 4;
    if (esSegundaVuelta && n.includes("asambleistas")) return 5;
    if (n.includes("asambleistas regionales") && n.includes("poblacion")) return 6;
    if (n.includes("asambleistas regionales") && n.includes("territorio")) return 7;
    if (n.includes("subgobernador")) return 8;
    if (n.includes("ejecutivo")) return 9;
    if (n.includes("corregidor")) return 10;
    return 11;
  }
  if (e.agrupacion === "Elección Municipal") {
    if (n.includes("alcalde")) return 1;
    if (n.includes("concejal")) return 2;
    return 3;
  }
  if (e.agrupacion === "Elección Judicial") {
    if (n.includes("supremo de justicia")) return 1;
    if (n.includes("constitucional")) return 2;
    if (n.includes("agroambiental")) return 3;
    if (n.includes("magistratura")) return 4;
    return 5;
  }
  if (e.agrupacion === "Referendo") {
    if (n.includes("presidente")) return 1;
    if (n.includes("prefecto")) return 2;
    if (esExterior) return 8;
    return 4;
  }
  return 5;
}

const ORDEN_AGRUPACION = [
  "Elección General",
  "Elección Departamental",
  "Elección Municipal",
  "Referendo",
  "Elección Judicial",
  "Elección Constituyente",
  "Elecciones primarias"
];

const ORDEN_NIVELES = [
  "pais",
  "departamento",
  "provincia",
  "circunscripcion",
  "municipio",
  "recinto",
  "mesa"
];

const catalogo = recurso("datos/elecciones.json")
  .then((r) => r.json())
  .then((lista) => {
    const maxFechaPorProceso = new Map();
    for (const e of lista) {
      e.agrupacion = String(e.agrupacion || "")
        .trim()
        .replace("Eleccion ", "Elección ")
        .replace("Consituyent", "Constituyente")
        .replace("Elección Primarias", "Elecciones primarias");
      e.proceso = String(e.proceso || "").trim();
      e.nombre = String(e.nombre || "").trim();
      if (e.id_sub_proceso === 132) e.nombre = "Presidencia y Vicepresidencia";
      if (Array.isArray(e.niveles)) {
        e.niveles.sort((a, b) => {
          const ia = ORDEN_NIVELES.indexOf(a);
          const ib = ORDEN_NIVELES.indexOf(b);
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        });
      }
      e._fechaNum = fechaNumerica(e);
      const claveProc = e.agrupacion + "|" + e.proceso;
      const prev = maxFechaPorProceso.get(claveProc) || 0;
      if (e._fechaNum > prev) maxFechaPorProceso.set(claveProc, e._fechaNum);
    }
    return lista.sort((a, b) => {
      const ga = ORDEN_AGRUPACION.indexOf(a.agrupacion);
      const gb = ORDEN_AGRUPACION.indexOf(b.agrupacion);
      if (ga !== gb) return (ga < 0 ? 99 : ga) - (gb < 0 ? 99 : gb);

      const pa = maxFechaPorProceso.get(a.agrupacion + "|" + a.proceso) || 0;
      const pb = maxFechaPorProceso.get(b.agrupacion + "|" + b.proceso) || 0;
      if (pb !== pa) return pb - pa;
      if (a.proceso !== b.proceso) return a.proceso.localeCompare(b.proceso, "es");

      // Dentro del mismo proceso: primero por jerarquía institucional, luego fecha más reciente
      const pra = prioridadSubproceso(a);
      const prb = prioridadSubproceso(b);
      if (pra !== prb) return pra - prb;
      if (b._fechaNum !== a._fechaNum) return b._fechaNum - a._fechaNum;
      return a.nombre.localeCompare(b.nombre, "es");
    });
  });

function desglose(votos) {
  if (!votos) return [];
  return [...votos.values()]
    .sort((a, b) => b.resultado - a.resultado)
    .map((f) => {
      let base = "VALIDOS";
      if (f.sigla === "EMITIDOS" || f.sigla === "ABSTENCION") base = "INSCRITOS";
      else if (f.sigla === "VALIDOS" || f.sigla === "BLANCOS" || f.sigla === "NULOS") base = "EMITIDOS";
      const total = votos.get(base)?.resultado;
      return { ...f, pct: total && f.sigla !== "INSCRITOS" ? (100 * f.resultado) / total : null };
    });
}

function sumar(unidades, padre) {
  const suma = new Map();
  const iter = unidades instanceof Map ? unidades.values() : unidades;
  for (const u of iter) {
    if (padre && padre !== u.parent) continue;
    for (const f of u.votos.values()) {
      let acum = suma.get(f.sigla);
      if (!acum) {
        acum = { ...f, resultado: 0 };
        suma.set(f.sigla, acum);
      }
      acum.resultado += f.resultado;
    }
  }
  return suma;
}

function buscarEn(unidades, texto, destino, elegir, limite = 30) {
  destino.replaceChildren();
  const q = normalizar(texto);
  if (q.length < 2) return;
  const tokens = q.split(" ").filter(Boolean);
  const frag = document.createDocumentFragment();
  let count = 0;

  for (const u of unidades.values()) {
    const clave = u.norm || normalizar(u.nombre + " " + u.cod + " " + (u.parent_nombre || ""));
    let coincide = true;
    for (let i = 0; i < tokens.length; i++) {
      if (!clave.includes(tokens[i])) {
        coincide = false;
        break;
      }
    }
    if (!coincide) continue;

    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "resultado-item";
    const spanNombre = document.createElement("span");
    spanNombre.className = "nombre";
    spanNombre.textContent = u.nombre;
    boton.appendChild(spanNombre);
    const ctx = [u.parent_nombre, u.cod].filter(Boolean).join(" · ");
    if (ctx) {
      const spanCtx = document.createElement("span");
      spanCtx.className = "contexto";
      spanCtx.textContent = ctx;
      boton.appendChild(spanCtx);
    }
    boton.onclick = () => {
      destino.replaceChildren();
      elegir(u);
    };
    frag.appendChild(boton);
    if (++count >= limite) break;
  }

  if (!count) {
    const vacio = document.createElement("div");
    vacio.className = "resultado-vacio";
    vacio.textContent = "Sin coincidencias.";
    destino.appendChild(vacio);
  } else {
    destino.appendChild(frag);
  }
}

function padres(unidades) {
  const regiones = new Map();
  for (const u of unidades.values()) {
    if (u.parent) regiones.set(u.parent, u.parent_nombre || u.parent);
  }
  return [...regiones]
    .map(([cod, nombre]) => ({ cod, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/* Respaldo en hilo principal para estadísticas si el Worker no está disponible */
function rangos(valores) {
  const n = valores.length;
  const indices = new Int32Array(n);
  for (let i = 0; i < n; i++) indices[i] = i;
  indices.sort((a, b) => valores[a] - valores[b]);
  const salida = new Float64Array(n);
  for (let i = 0; i < n; ) {
    let fin = i + 1;
    while (fin < n && valores[indices[fin]] === valores[indices[i]]) fin++;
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
  const x = mediaDe(a), y = mediaDe(b);
  let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < a.length; i++) {
    const dx = a[i] - x, dy = b[i] - y;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : null;
}

function muestrearOrdenadaMain(vals, maxPuntos = 600) {
  const n = vals.length;
  if (n <= maxPuntos) return Array.from(vals);
  const out = new Array(maxPuntos);
  const step = (n - 1) / (maxPuntos - 1);
  for (let i = 0; i < maxPuntos; i++) out[i] = vals[Math.round(i * step)];
  return out;
}

function muestrearAlineadaMain(vals, orden, maxPuntos = 600) {
  const n = orden.length;
  if (n <= maxPuntos) return Array.from(orden, (idx) => vals[idx]);
  const out = new Array(maxPuntos);
  const bucket = n / maxPuntos;
  for (let b = 0; b < maxPuntos; b++) {
    const start = Math.floor(b * bucket);
    const end = Math.min(n, Math.max(start + 1, Math.floor((b + 1) * bucket)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += vals[orden[j]];
    out[b] = sum / (end - start);
  }
  return out;
}

async function estadisticasHiloPrincipal(e, tipo, unidad, espacio, region, base, metodo) {
  const tabla = await nivelAtlas(e.id_sub_proceso, unidad);
  let unidades = [...tabla.values()];
  if (espacio === "municipio") unidades = unidades.filter((u) => u.parent === region);
  if (espacio === "departamento") {
    if (unidad === "mesa") {
      const municipios = await nivelAtlas(e.id_sub_proceso, "municipio");
      unidades = unidades.filter((u) => municipios.get(u.parent)?.parent === region);
    } else if (unidad === "recinto") {
      unidades = unidades.filter((u) => u.parent?.slice(0, 2) === region);
    } else {
      unidades = unidades.filter((u) => u.parent === region);
    }
  }
  const emitidos = base === "emitidos" && unidad !== "mesa";
  const excluir = emitidos ? totales : generales;
  const divisor = emitidos ? "EMITIDOS" : "VALIDOS";
  if (unidad !== "mesa") unidades = unidades.filter((u) => u.votos.get(divisor)?.resultado > 0);
  const top = [...sumar(unidades).values()]
    .filter((f) => !excluir.has(f.sigla) && f.resultado > 0)
    .sort((a, b) => b.resultado - a.resultado)
    .slice(0, 8);
  const n = unidades.length;
  if (!top.length || (tipo === "correlacion" && (top.length < 2 || n < 2))) return null;

  const partidos = top.map((f) => f.sigla);
  const colores = Object.fromEntries(top.map((f) => [f.sigla, hexColor(f.color, "77766E")]));
  const nombres = Object.fromEntries(top.map((f) => [f.sigla, f.partido_nombre || f.sigla]));
  const vectores = partidos.map((s) => {
    const arr = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const u = unidades[i];
      const votos = u.votos.get(s)?.resultado || 0;
      arr[i] = unidad === "mesa" ? votos : (100 * votos) / u.votos.get(divisor).resultado;
    }
    return arr;
  });

  if (tipo === "correlacion") {
    const valores = metodo === "spearman" ? vectores.map(rangos) : vectores;
    return {
      partidos,
      colores,
      nombres,
      unidades: n,
      matriz: valores.map((a) => valores.map((b) => correlacion(a, b)))
    };
  }
  if (tipo === "desviacion") {
    return {
      unidades: n,
      partidos: partidos
        .map((sigla, i) => {
          const media = mediaDe(vectores[i]);
          let sq = 0;
          for (let k = 0; k < n; k++) sq += (vectores[i][k] - media) ** 2;
          return { sigla, nombre: nombres[sigla], media, desviacion: Math.sqrt(sq / n), color: colores[sigla], unidades: n };
        })
        .sort((a, b) => b.desviacion - a.desviacion)
    };
  }

  const series = {};
  for (let i = 0; i < partidos.length; i++) {
    const copia = Float64Array.from(vectores[i]).sort((a, b) => b - a);
    series[partidos[i]] = muestrearOrdenadaMain(copia, 600);
  }
  const series_alineadas = {};
  if (unidad !== "mesa" && n >= 2) {
    const orden = new Int32Array(n);
    for (let i = 0; i < n; i++) orden[i] = i;
    orden.sort((a, b) => vectores[0][b] - vectores[0][a]);
    for (let i = 0; i < partidos.length; i++) {
      series_alineadas[partidos[i]] = muestrearAlineadaMain(vectores[i], orden, 600);
    }
  }
  return { partidos, colores, nombres, unidades: n, muestreado: n > 600, series, series_alineadas };
}

async function estadisticas(e, tipo, unidad, espacio, region, base, metodo) {
  const clave = [e.id_sub_proceso, tipo, unidad, espacio, region || "", base, metodo].join("|");
  const enCache = lruGet(cacheStats, clave);
  if (enCache) return enCache;

  const promesa = (async () => {
    try {
      return await llamarWorker("estadisticas", {
        id: e.id_sub_proceso,
        tipo,
        unidad,
        espacio,
        region,
        base,
        metodo
      });
    } catch (err) {
      if (err.message !== "worker_fallback" && !workerRoto) throw err;
      return estadisticasHiloPrincipal(e, tipo, unidad, espacio, region, base, metodo);
    }
  })().catch((err) => {
    if (cacheStats.get(clave) === promesa) cacheStats.delete(clave);
    throw err;
  });

  lruSet(cacheStats, clave, promesa, MAX_CACHE_STATS);
  return promesa;
}

/* Navegación centralizada entre vistas con inicialización diferida */
const ganchosVista = new Map();
function registrarVista(nombre, callback) {
  ganchosVista.set(nombre, callback);
}

function activarVista(nombre, contexto) {
  document.querySelectorAll(".nav-tab").forEach((b) => {
    const esActiva = b.dataset.vista === nombre;
    b.classList.toggle("activo", esActiva);
    b.setAttribute("aria-selected", esActiva ? "true" : "false");
  });
  document.querySelectorAll(".vista").forEach((v) => {
    v.classList.toggle("oculto", v.id !== `vista-${nombre}`);
  });
  const hook = ganchosVista.get(nombre);
  if (hook) hook(contexto);
}

document.querySelectorAll(".nav-tab").forEach((btn) => {
  btn.addEventListener("click", () => activarVista(btn.dataset.vista));
});
