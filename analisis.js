document.querySelectorAll(".nav-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("activo"));
    btn.classList.add("activo");
    document.querySelectorAll(".vista").forEach((v) => v.classList.add("oculto"));
    document.getElementById(`vista-${btn.dataset.vista}`).classList.remove("oculto");
    if (btn.dataset.vista==="mapa") map.invalidateSize();
  });
});

const anAgrupacion = document.getElementById("an-agrupacion");
const anProceso = document.getElementById("an-proceso");
const anSubproceso = document.getElementById("an-subproceso");
const anRegionNivel = document.getElementById("an-region-nivel");
const anRegionLabel = document.getElementById("an-region-label");
const anRegion = document.getElementById("an-region");
const anInfo = document.getElementById("an-info");
const anDescripcion = document.getElementById("an-descripcion");
const anMetodoToggle = document.getElementById("an-metodo-toggle");
const anContenido = document.getElementById("an-contenido");
const anBaseToggle = document.getElementById("an-base-toggle");
const anUnidadNota = document.getElementById("an-unidad-nota");

const DESCRIPCIONES_TIPO = {
  correlacion: "Correlación entre los votos de cada partido, calculada en vivo sobre cada unidad. 1 = siempre suben juntos, -1 = uno sube cuando el otro baja.",
  desviacion: "Desviación típica de los votos de cada partido entre unidades: cuanto más alta, más concentrado el voto de ese partido en pocas unidades (más pareja cuanto más baja).",
  distribucion: "Los votos de cada partido en cada unidad, ordenados de mayor a menor. Una curva empinada indica un voto concentrado en pocas unidades; una curva plana indica un voto parejo en todo el territorio.",
};
const ETIQUETAS_UNIDAD = { recinto: "Recinto", municipio: "Municipio", mesa: "Mesa", departamento: "Departamento" };
const ORDEN_UNIDADES = ["recinto", "municipio", "mesa", "departamento"];
const NOTAS_UNIDAD = {
  recinto: "Cada recinto entra como % de votos (según el toggle de la derecha), porque los recintos varían mucho de tamaño (de 50 a más de 2000 votantes) y sin normalizar no son comparables.",
  municipio: "Cada municipio entra como % de votos, por la misma razón que los recintos: el padrón de un municipio a otro puede variar muchísimo.",
  mesa: "Cada mesa entra con su voto total sin normalizar, porque las mesas tienen un padrón parecido entre sí (~200-400 votantes) y ya son comparables sin convertir a %. Solo disponible en las elecciones donde se cargó el detalle por mesa.",
  departamento: "Cada departamento entra como % de votos -- solo tiene sentido con 'Todo el país' como espacio, para comparar los 9 departamentos entre sí.",
};

let eleccionesAn = [];
let tipoAn = "correlacion";
let metodoAn = "pearson";
let baseAn = "validos"; // "validos" o "emitidos": sobre que se calculan los %
let regionNivelAn = "pais"; // "pais" | "departamento" | "municipio"
let unidadAn = "recinto"; // efectiva: la que realmente se usa para pedir datos
let unidadPreferidaAn = "recinto"; // la ultima que el usuario eligio a mano (clic explicito)

// estado de la vista Distribucion: la ultima respuesta traida del server
// (para no volver a pedir datos solo por tildar/destildar un partido en el
// panel) y que partidos eligio ver el usuario en cada uno de los dos
// graficos -- son selecciones independientes, cada grafico tiene su panel
let ultimaDistribucionAn = null;
let seleccionLineaAn = new Set();
let seleccionPoderAn = new Set();

async function initAnalisis() {
  eleccionesAn = await catalogo;
  poblarSelect(anAgrupacion, [...new Set(eleccionesAn.map((e) => e.agrupacion))].map((v) => ({ value: v, label: v })));

  anAgrupacion.addEventListener("change", () => { poblarProcesosAn(); poblarSubprocesosAn(); alCambiarSubprocesoAn(); });
  anProceso.addEventListener("change", () => { poblarSubprocesosAn(); alCambiarSubprocesoAn(); });
  anSubproceso.addEventListener("change", alCambiarSubprocesoAn);
  anRegionNivel.addEventListener("change", cambiarRegionNivelAn);
  anRegion.addEventListener("change", cargarAnalisis);

  document.querySelectorAll(".an-tipo-card").forEach((btn) => btn.addEventListener("click", () => cambiarTipoAn(btn.dataset.tipo)));
  document.querySelectorAll("#an-metodo-toggle .modo-btn").forEach((btn) => btn.addEventListener("click", () => cambiarMetodoAn(btn.dataset.metodo)));
  document.querySelectorAll("#an-unidad-toggle .modo-btn").forEach((btn) => btn.addEventListener("click", () => cambiarUnidadAn(btn.dataset.unidad)));
  document.querySelectorAll("#an-base-toggle .modo-btn").forEach((btn) => btn.addEventListener("click", () => cambiarBaseAn(btn.dataset.base)));

  actualizarDescripcionAn();
  seleccionarUnidadAn(unidadAn);
  poblarProcesosAn();
  poblarSubprocesosAn();
  await alCambiarSubprocesoAn();
}

function poblarSelect(select, valores, actual) {
  select.innerHTML = "";
  for (const v of valores) {
    const opt = document.createElement("option");
    opt.value = v.value;
    opt.textContent = v.label;
    select.appendChild(opt);
  }
  if (actual && valores.some((v) => v.value === actual)) select.value = actual;
}

function poblarProcesosAn() {
  const vistos = [...new Set(eleccionesAn.filter((e) => e.agrupacion === anAgrupacion.value).map((e) => e.proceso))];
  poblarSelect(anProceso, vistos.map((v) => ({ value: v, label: v })), anProceso.value);
}

function poblarSubprocesosAn() {
  const filtradas = eleccionesAn.filter((e) => e.agrupacion === anAgrupacion.value && e.proceso === anProceso.value);
  poblarSelect(anSubproceso, filtradas.map((e) => ({ value: String(e.id_sub_proceso), label: e.nombre })), anSubproceso.value);
}

function eleccionAnActual() {
  return eleccionesAn.find((e) => String(e.id_sub_proceso) === anSubproceso.value);
}

// al cambiar de eleccion: recalcular que orientaciones (recinto/municipio/
// mesa/departamento) tienen datos disponibles, y repoblar la lista de
// regiones especificas (departamentos o municipios de ESA eleccion)
async function alCambiarSubprocesoAn() {
  actualizarUnidadesViablesAn();
  await cargarRegiones();
}

async function cambiarRegionNivelAn() {
  regionNivelAn = anRegionNivel.value;
  actualizarUnidadesViablesAn();
  await cargarRegiones();
}

async function cargarRegiones() {
  const revision=revisionRegion+1;
  try {
    await poblarRegionAn();
  } catch(error) {
    if(revision===revisionRegion) anContenido.textContent="No se pudieron cargar las regiones. Volvé a seleccionar el espacio.";
    console.error(error);
  }
}

let revisionAn=0, revisionRegion=0;
async function poblarRegionAn() {
  revisionAn++;
  const revision=++revisionRegion;
  anInfo.textContent="";
  anContenido.textContent="Cargando…";
  anRegion.replaceChildren();
  const e = eleccionAnActual();
  if (!e) return;
  for (const opt of anRegionNivel.options) {
    opt.disabled = opt.value==="municipio" ? !e.niveles.includes("mesa") || !e.niveles.includes("municipio") :
      opt.value==="departamento" && !e.niveles.includes("municipio");
  }
  if (anRegionNivel.selectedOptions[0]?.disabled) {
    regionNivelAn=anRegionNivel.value="pais";
    actualizarUnidadesViablesAn();
  }
  if (regionNivelAn === "pais") {
    anRegionLabel.classList.add("oculto");
    anRegion.classList.add("oculto");
    anRegion.innerHTML = "";
    cargarAnalisis();
    return;
  }
  anRegionLabel.classList.remove("oculto");
  anRegion.classList.remove("oculto");
  if (regionNivelAn === "departamento") {
    anRegionLabel.textContent = "Cuál departamento";
    const departamentos = padres(await nivelAtlas(e.id_sub_proceso,"municipio"));
    if (revision!==revisionRegion) return;
    poblarSelect(anRegion, departamentos.map((d) => ({ value: d.cod, label: d.nombre })), anRegion.value);
  } else {
    anRegionLabel.textContent = "Cuál municipio";
    const municipios = [...(await nivelAtlas(e.id_sub_proceso,"municipio")).values()];
    if (revision!==revisionRegion) return;
    poblarSelect(anRegion, municipios.map((m) => ({ value: m.cod, label: `${m.nombre} (${(m.parent_nombre || "").trim()})` })), anRegion.value);
  }
  cargarAnalisis();
}

// que orientaciones tienen sentido segun el nivel de la region: dentro de
// un municipio especifico solo Mesa cuelga directo de el (ver
// db._filtro_region); dentro de un departamento, Departamento no aplica
// (seria una sola unidad); a nivel pais, las cuatro son validas
function unidadesPosiblesSegunRegion() {
  if (regionNivelAn === "municipio") return ["mesa"];
  if (regionNivelAn === "departamento") return ["recinto", "municipio", "mesa"];
  return ORDEN_UNIDADES;
}

function actualizarUnidadesViablesAn() {
  const e = eleccionAnActual();
  if (!e) return;
  const disponiblesEleccion = new Set(e.niveles);
  const disponibles = new Set(unidadesPosiblesSegunRegion().filter((u) => disponiblesEleccion.has(u)));
  document.querySelectorAll("#an-unidad-toggle .modo-btn").forEach((btn) => {
    btn.classList.toggle("oculto", !disponibles.has(btn.dataset.unidad));
  });
  // recalcula la unidad EFECTIVA a partir de la preferida (la ultima que el
  // usuario eligio a mano) y lo que esta combinacion de eleccion+region
  // tiene disponible -- si no la tiene, cae a la mejor alternativa, pero
  // sin olvidar la preferencia: apenas vuelva a estar disponible, se
  // restaura sola (en vez de quedarse pegada en la ultima alternativa)
  const efectiva = disponibles.has(unidadPreferidaAn) ? unidadPreferidaAn : ORDEN_UNIDADES.find((u) => disponibles.has(u));
  seleccionarUnidadAn(efectiva || null);
}

function cambiarTipoAn(tipo) {
  tipoAn = tipo;
  document.querySelectorAll(".an-tipo-card").forEach((b) => b.classList.toggle("activo", b.dataset.tipo === tipo));
  anMetodoToggle.classList.toggle("oculto", tipo !== "correlacion");
  actualizarDescripcionAn();
  cargarAnalisis();
}

function cambiarMetodoAn(metodo) {
  metodoAn = metodo;
  document.querySelectorAll("#an-metodo-toggle .modo-btn").forEach((b) => b.classList.toggle("activo", b.dataset.metodo === metodo));
  cargarAnalisis();
}

function cambiarBaseAn(base) {
  baseAn = base;
  document.querySelectorAll("#an-base-toggle .modo-btn").forEach((b) => b.classList.toggle("activo", b.dataset.base === base));
  actualizarNotaAn();
  cargarAnalisis();
}

// separado de cambiarUnidadAn: esto solo actualiza el estado/UI sin
// disparar una carga, para usarlo desde actualizarUnidadesViablesAn (donde
// la carga la dispara despues poblarRegionAn) sin duplicar el fetch
function seleccionarUnidadAn(unidad) {
  unidadAn = unidad;
  document.querySelectorAll("#an-unidad-toggle .modo-btn").forEach((b) => b.classList.toggle("activo", b.dataset.unidad === unidad));
  anBaseToggle.classList.toggle("oculto", !unidad || unidad === "mesa");
  actualizarNotaAn();
}

function cambiarUnidadAn(unidad) {
  unidadPreferidaAn = unidad;
  seleccionarUnidadAn(unidad);
  cargarAnalisis();
}

function actualizarNotaAn() {
  if (!unidadAn) {
    anUnidadNota.textContent = "No hay ninguna unidad disponible para esta combinación de elección y espacio.";
    return;
  }
  let texto = NOTAS_UNIDAD[unidadAn];
  if (unidadAn !== "mesa" && baseAn === "emitidos") {
    texto += " Con base Emitidos, Blancos y Nulos también compiten como actores junto a los partidos (un blanco/nulo sí es parte del voto emitido, aunque no del válido).";
  }
  anUnidadNota.textContent = texto;
}

function actualizarDescripcionAn() {
  anDescripcion.textContent = DESCRIPCIONES_TIPO[tipoAn];
}

function colorCorrelacion(v) {
  if (v === null) return "#2a2e38";
  // -1 rojo -> 0 gris (sin correlacion) -> +1 verde
  const GRIS = [90, 92, 98];
  const ROJO = [199, 59, 59];
  const VERDE = [42, 158, 96];
  const [r0, g0, b0] = GRIS;
  const [r1, g1, b1] = v >= 0 ? VERDE : ROJO;
  const t = Math.abs(v);
  const r = Math.round(r0 + t * (r1 - r0));
  const g = Math.round(g0 + t * (g1 - g0));
  const b = Math.round(b0 + t * (b1 - b0));
  return `rgb(${r},${g},${b})`;
}

// texto blanco o negro segun que tan clara sea la sigla, para que se lea
// bien encima de cualquier color de partido
function contrasteTexto(hex) {
  const r = parseInt((hex || "666666").slice(0, 2), 16) || 0;
  const g = parseInt((hex || "666666").slice(2, 4), 16) || 0;
  const b = parseInt((hex || "666666").slice(4, 6), 16) || 0;
  const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminancia > 0.6 ? "#0a0a0a" : "#fff";
}

function chipPartidoAn(sigla, colores) {
  const color = (colores && colores[sigla]) || "666666";
  return `<span class="an-partido-chip" style="background:#${color}; color:${contrasteTexto(color)}">${sigla}</span>`;
}

async function cargarAnalisis() {
  const revision=++revisionAn;
  anInfo.textContent="";
  const e = eleccionAnActual();
  if (!e || !unidadAn) {
    anContenido.innerHTML = unidadAn ? "" : '<p class="hint">No hay ninguna unidad disponible para esta combinación de elección y espacio.</p>';
    anInfo.textContent = "";
    return;
  }
  if (regionNivelAn !== "pais" && !anRegion.value) {
    anContenido.innerHTML = '<p class="hint">Elegí una región específica.</p>';
    anInfo.textContent = "";
    return;
  }
  anContenido.innerHTML = '<p class="hint">Calculando...</p>';
  try {
    const datos = await estadisticas(e,tipoAn,unidadAn,regionNivelAn,anRegion.value,baseAn,metodoAn);
    if (revision!==revisionAn) return;
    if (tipoAn==="correlacion") cargarCorrelacionAn(datos);
    else if (tipoAn==="desviacion") cargarDesviacionAn(datos);
    else cargarDistribucionAn(datos);
  } catch(error) {
    if (revision===revisionAn) anContenido.textContent="Error de carga. Volvé a intentar.";
    console.error(error);
  }
}

function actualizarInfoAn(unidades) {
  const etiqueta = ETIQUETAS_UNIDAD[unidadAn] || unidadAn;
  const nombreRegion = regionNivelAn === "pais" ? "todo el país" : anRegion.options[anRegion.selectedIndex]?.textContent || "";
  const etiquetaBase = unidadAn === "mesa" ? "" : `, % sobre ${baseAn === "emitidos" ? "emitidos" : "válidos"}`;
  anInfo.textContent = `${unidades} unidades (${etiqueta}${etiquetaBase}) en ${nombreRegion}`;
}

function cargarCorrelacionAn(datos) {
  if (!datos) {
    anContenido.innerHTML = '<p class="hint">No hay suficientes datos para correlacionar aquí.</p>';
    anInfo.textContent = "";
    return;
  }
  const { partidos, colores, matriz, unidades } = datos;
  let html = "<table><thead><tr><th></th>";
  for (const p of partidos) html += `<th>${chipPartidoAn(p, colores)}</th>`;
  html += "</tr></thead><tbody>";
  partidos.forEach((p, i) => {
    html += `<tr><th class="fila">${chipPartidoAn(p, colores)}</th>`;
    matriz[i].forEach((v) => {
      html += `<td style="background:${colorCorrelacion(v)}">${v === null ? "—" : v.toFixed(2)}</td>`;
    });
    html += "</tr>";
  });
  html += "</tbody></table>";
  anContenido.innerHTML = `<div id="matriz-correlacion">${html}</div>`;
  actualizarInfoAn(unidades);
}

function cargarDesviacionAn(datos) {
  if (!datos) {
    anContenido.innerHTML = '<p class="hint">No hay suficientes datos.</p>';
    anInfo.textContent = "";
    return;
  }
  const { partidos } = datos;
  const sufijo = unidadAn === "mesa" ? " votos" : "%";
  const maxDesv = Math.max(...partidos.map((p) => p.desviacion), 1);
  anContenido.innerHTML = `<div id="an-desviacion">${partidos
    .map(
      (p) => `<div class="an-desv-fila">
        <span class="an-desv-sigla"><span class="leyenda-swatch" style="background:#${p.color || "666"}"></span><span>${p.sigla}</span></span>
        <div class="an-desv-barra-fondo">
          <div class="an-desv-barra" style="width:${(100 * p.desviacion / maxDesv).toFixed(1)}%; background:#${p.color || "666"}"></div>
        </div>
        <span class="an-desv-valor">${p.desviacion.toFixed(1)}${sufijo}</span>
      </div>`
    )
    .join("")}</div>`;
  actualizarInfoAn(partidos[0]?.unidades || 0);
}

function cargarDistribucionAn(datos) {
  if (!datos) {
    anContenido.innerHTML = '<p class="hint">No hay suficientes datos.</p>';
    anInfo.textContent = "";
    ultimaDistribucionAn = null;
    return;
  }
  ultimaDistribucionAn = datos;
  const { partidos, series } = ultimaDistribucionAn;
  // si la seleccion que ya tenia el usuario no comparte ningun partido con
  // esta respuesta nueva (cambio de eleccion/region/base), se reinicia a un
  // default razonable; si comparte aunque sea uno, se respeta tal cual
  if (!partidos.some((p) => seleccionLineaAn.has(p))) seleccionLineaAn = new Set(partidos);
  if (!partidos.some((p) => seleccionPoderAn.has(p))) seleccionPoderAn = new Set(partidos.slice(0, 2));
  renderizarDistribucionAn();
  actualizarInfoAn(Math.max(0, ...partidos.map((p) => (series[p] || []).length)));
}

// Vuelve a dibujar los dos graficos de Distribucion a partir de la ultima
// respuesta ya traida del server, filtrando cada uno por su propia
// seleccion de partidos -- se llama tanto despues de un fetch nuevo como
// cada vez que el usuario tilda/destilda un partido en alguno de los dos
// paneles (sin pedir datos de nuevo, ya estan todos en `ultimaDistribucionAn`).
function renderizarDistribucionAn() {
  if (!ultimaDistribucionAn) return;
  const { partidos, colores, series, series_alineadas: seriesAlineadas } = ultimaDistribucionAn;
  const paraLinea = partidos.filter((p) => seleccionLineaAn.has(p));
  const paraPoder = partidos.filter((p) => seleccionPoderAn.has(p));
  const ejePoder = partidos[0]; // partido que fija el orden del eje X: el que mas voto saco en total en esta region

  const bloqueLinea = `
    <div class="an-grafico-con-panel">
      <div class="an-grafico-col">${dibujarDistribucionAn(paraLinea, colores, series)}</div>
      ${dibujarPanelPartidosAn(partidos, colores, seleccionLineaAn, "linea")}
    </div>`;

  const bloquePoder = unidadAn === "mesa" ? "" : `
    <div class="an-grafico-con-panel">
      <div class="an-grafico-col">${dibujarConfiguracionPoderAn(paraPoder, colores, seriesAlineadas, ejePoder)}</div>
      ${dibujarPanelPartidosAn(partidos, colores, seleccionPoderAn, "poder")}
    </div>`;

  anContenido.innerHTML = bloqueLinea + bloquePoder;

  document.querySelectorAll('.an-panel-partidos[data-target="linea"] input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener("change", () => {
      if (cb.checked) seleccionLineaAn.add(cb.dataset.sigla);
      else seleccionLineaAn.delete(cb.dataset.sigla);
      renderizarDistribucionAn();
    });
  });
  document.querySelectorAll('.an-panel-partidos[data-target="poder"] input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener("change", () => {
      if (cb.checked) seleccionPoderAn.add(cb.dataset.sigla);
      else seleccionPoderAn.delete(cb.dataset.sigla);
      renderizarDistribucionAn();
    });
  });
}

function dibujarPanelPartidosAn(partidos, colores, seleccion, target) {
  return `
    <div class="an-panel-partidos" data-target="${target}">
      <p class="an-panel-titulo">Partidos en el gráfico</p>
      ${partidos
        .map(
          (sigla) => `<label class="an-panel-item">
            <input type="checkbox" data-sigla="${sigla}" ${seleccion.has(sigla) ? "checked" : ""} />
            <span class="leyenda-swatch" style="background:#${colores[sigla] || "666"}"></span>
            <span>${sigla}</span>
          </label>`
        )
        .join("")}
    </div>
  `;
}

function dibujarDistribucionAn(partidos, colores, series) {
  if (!partidos.length) return '<p class="hint">Marcá al menos un partido en el panel de la derecha.</p>';
  const W = 640, H = 320, PAD_L = 40, PAD_B = 6, PAD_T = 10, PAD_R = 10;
  const anchoGrafico = W - PAD_L - PAD_R;
  const altoGrafico = H - PAD_T - PAD_B;
  const sufijo = unidadAn === "mesa" ? "" : "%";
  // sin spread: con mesas a nivel pais son ~270.000 numeros (8 partidos x
  // ~34.000 mesas), y Math.max(...array_gigante) revienta la pila
  const maxValor = Math.max(10, partidos.reduce((m, p) => (series[p] || []).reduce((mm, v) => (v > mm ? v : mm), m), 10));

  const escalaX = (i, n) => PAD_L + (n > 1 ? (i / (n - 1)) * anchoGrafico : 0);
  const escalaY = (v) => PAD_T + altoGrafico - (v / maxValor) * altoGrafico;

  const grillas = [0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const y = PAD_T + altoGrafico * (1 - t);
      const valor = Math.round(maxValor * t);
      return `<line class="an-grid-linea" x1="${PAD_L}" y1="${y}" x2="${W - PAD_R}" y2="${y}" />
              <text class="an-grid-texto" x="${PAD_L - 6}" y="${y + 3}" text-anchor="end">${valor}${sufijo}</text>`;
    })
    .join("");

  const lineas = partidos
    .map((sigla) => {
      const vals = series[sigla] || [];
      if (!vals.length) return "";
      const puntos = vals.map((v, i) => `${escalaX(i, vals.length).toFixed(1)},${escalaY(v).toFixed(1)}`).join(" ");
      return `<polyline points="${puntos}" fill="none" stroke="#${colores[sigla] || "666"}" stroke-width="2" />`;
    })
    .join("");

  const leyenda = partidos
    .map((sigla) => `<div class="leyenda-item"><span class="leyenda-swatch" style="background:#${colores[sigla] || "666"}"></span>${sigla}</div>`)
    .join("");

  const ejeTexto = unidadAn === "mesa"
    ? "Eje X: mesas ordenadas de mayor a menor votación para cada partido por separado (no es la misma mesa en cada punto). Eje Y: votos totales de la mesa."
    : `Eje X: unidades ordenadas de mayor a menor votación para cada partido por separado (no es la misma unidad geográfica en cada punto). Eje Y: % sobre ${baseAn === "emitidos" ? "emitidos" : "votos válidos"}.`;

  return `
    <h3 class="an-subtitulo">Distribución del voto por partido</h3>
    <svg viewBox="0 0 ${W} ${H}" class="an-grafico-distribucion">
      ${grillas}
      <line class="an-eje" x1="${PAD_L}" y1="${PAD_T}" x2="${PAD_L}" y2="${H - PAD_B}" />
      ${lineas}
    </svg>
    <div class="an-leyenda-distribucion">${leyenda}</div>
    <p class="hint">${ejeTexto}</p>
  `;
}

// Segundo grafico, "configuracion de poder": UN SOLO eje X, ordenado una
// sola vez de mayor a menor segun el partido de referencia (`partidoEje`,
// el que mas voto saco en total -- fijo, no depende de que este tildado en
// el panel). Todos los partidos marcados en el panel se grafican como AREA
// sobre ESE MISMO orden de unidades -- misma unidad geografica en cada
// punto para todos, a diferencia del grafico de arriba (que ordena cada
// partido por separado). Asi, aunque destildes al propio partido de
// referencia y al segundo, se ve donde "pesan" las montañas del resto:
// del lado donde el partido de referencia es fuerte, del lado donde es
// debil, o repartidas en el medio.
function dibujarConfiguracionPoderAn(partidos, colores, seriesAlineadas, partidoEje) {
  const ejeVals = seriesAlineadas[partidoEje] || [];
  const n = ejeVals.length;
  if (n < 2) return '<p class="hint">No hay suficientes unidades para graficar.</p>';

  // orden fijo de indices (0..n-1), de mayor a menor valor del partido eje
  // -- se calcula una sola vez y se le aplica a TODOS los partidos marcados
  const orden = ejeVals.map((_, i) => i).sort((a, b) => ejeVals[b] - ejeVals[a]);

  const W = 640, H = 280, PAD_L = 40, PAD_B = 6, PAD_T = 10, PAD_R = 10;
  const anchoGrafico = W - PAD_L - PAD_R;
  const altoGrafico = H - PAD_T - PAD_B;
  const escalaX = (i) => PAD_L + (i / (n - 1)) * anchoGrafico;
  const escalaY = (v) => PAD_T + altoGrafico - (Math.min(v, 100) / 100) * altoGrafico;

  const grillas = [0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const y = PAD_T + altoGrafico * (1 - t);
      return `<line class="an-grid-linea" x1="${PAD_L}" y1="${y}" x2="${W - PAD_R}" y2="${y}" />
              <text class="an-grid-texto" x="${PAD_L - 6}" y="${y + 3}" text-anchor="end">${Math.round(100 * t)}%</text>`;
    })
    .join("");

  const areaPath = (valsEnOrden) => {
    const arriba = valsEnOrden.map((v, i) => `${escalaX(i).toFixed(1)},${escalaY(v).toFixed(1)}`).join(" L ");
    return `M ${escalaX(0).toFixed(1)},${escalaY(0).toFixed(1)} L ${arriba} L ${escalaX(n - 1).toFixed(1)},${escalaY(0).toFixed(1)} Z`;
  };

  const areas = partidos
    .map((sigla) => {
      const crudos = seriesAlineadas[sigla] || [];
      const enOrden = orden.map((i) => crudos[i] ?? 0);
      const color = colores[sigla] || "666666";
      return `<path d="${areaPath(enOrden)}" fill="#${color}" fill-opacity="0.5" stroke="#${color}" stroke-width="1.5" />`;
    })
    .join("");

  const leyenda = partidos
    .map((sigla) => `<div class="leyenda-item"><span class="leyenda-swatch" style="background:#${colores[sigla] || "666"}"></span>${sigla}</div>`)
    .join("");

  const etiquetaUnidad = (ETIQUETAS_UNIDAD[unidadAn] || unidadAn).toLowerCase();
  const nota = partidos.length
    ? ""
    : ' Marcá al menos un partido en el panel de la derecha para verlo dibujado (el eje ya queda fijo aunque no marques ninguno).';

  return `
    <h3 class="an-subtitulo">Configuración de poder -- eje ordenado por ${partidoEje}</h3>
    <svg viewBox="0 0 ${W} ${H}" class="an-grafico-distribucion">
      ${grillas}
      ${areas}
      <line class="an-eje" x1="${PAD_L}" y1="${PAD_T}" x2="${PAD_L}" y2="${H - PAD_B}" />
      <line class="an-eje" x1="${PAD_L}" y1="${H - PAD_B}" x2="${W - PAD_R}" y2="${H - PAD_B}" />
    </svg>
    <div class="an-leyenda-distribucion">${leyenda}</div>
    <p class="hint">Los ${n} ${etiquetaUnidad}s se ordenan UNA sola vez, de mayor a menor según ${partidoEje} (izquierda = donde ${partidoEje} es más fuerte, derecha = donde es más débil). Todos los partidos marcados en el panel se grafican sobre ese mismo orden -- misma unidad geográfica en cada punto para todos, incluso si destildás a ${partidoEje}. Así se ve si la montaña de un partido chico pesa del lado donde ${partidoEje} gana, del lado donde pierde, o repartida en el medio.${nota}</p>
  `;
}

initAnalisis().catch(()=>anContenido.textContent="No se pudo cargar el catálogo. Recargá la página.");
