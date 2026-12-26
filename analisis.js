/* Vista Análisis: inicialización diferida, Worker estadístico y gráficos interactivos estilo ChatGPT */
const anAgrupacion = document.getElementById("an-agrupacion");
const anProceso = document.getElementById("an-proceso");
const anSubproceso = document.getElementById("an-subproceso");
const anRegionNivel = document.getElementById("an-region-nivel");
const anRegionCampo = document.getElementById("an-region-campo");
const anRegionLabel = document.getElementById("an-region-label");
const anRegion = document.getElementById("an-region");
const anInfo = document.getElementById("an-info");
const anEyebrow = document.getElementById("an-eyebrow");
const anDescripcion = document.getElementById("an-descripcion");
const anMetodoToggle = document.getElementById("an-metodo-toggle");
const anContenido = document.getElementById("an-contenido");
const anBaseToggle = document.getElementById("an-base-toggle");
const anUnidadNota = document.getElementById("an-unidad-nota");

const DESCRIPCIONES_TIPO = {
  correlacion: "Correlación entre los votos de cada fuerza política entre unidades territoriales. +1 indica que suben juntas; −1 que una crece donde la otra cae.",
  desviacion: "Desviación típica poblacional (σ) de cada fuerza: valores altos reflejan voto concentrado en bastiones específicos; valores bajos, votación más pareja.",
  distribucion: "Curvas interactivas ordenadas de mayor a menor votación. Deslizá el cursor o el dedo para inspeccionar valores exactos y arrastrá para hacer zoom."
};

const ETIQUETAS_UNIDAD = {
  recinto: { sing: "recinto", plur: "recintos", cap: "Recinto" },
  municipio: { sing: "municipio", plur: "municipios", cap: "Municipio" },
  mesa: { sing: "mesa", plur: "mesas", cap: "Mesa" },
  departamento: { sing: "departamento", plur: "departamentos", cap: "Departamento" }
};
const ORDEN_UNIDADES = ["recinto", "municipio", "mesa", "departamento"];
const NOTAS_UNIDAD = {
  recinto: "Cada recinto entra como % de votos (según la base elegida) porque el tamaño del padrón por recinto varía ampliamente.",
  municipio: "Cada municipio entra como % de votos para hacer comparables municipios rurales pequeños y grandes capitales.",
  mesa: "Cada mesa entra con su voto total sin normalizar, ya que las mesas comparten un padrón similar (~200–400 votantes). Disponible en elecciones con detalle por mesa.",
  departamento: "Cada departamento entra como % de votos — aplica únicamente sobre «Todo el país» para comparar los 9 departamentos entre sí."
};

let analisisIniciado = false;
let eleccionesAn = [];
let tipoAn = "correlacion";
let metodoAn = "pearson";
let baseAn = "validos";
let regionNivelAn = "pais";
let unidadAn = "recinto";
let unidadPreferidaAn = "recinto";

let ultimaRespuestaAn = null;
let seleccionLineaAn = new Set();
let seleccionPoderAn = new Set();
let revisionAn = 0;
let revisionRegion = 0;

function poblarSelectAn(select, valores, actual) {
  const frag = document.createDocumentFragment();
  for (const v of valores) {
    const opt = document.createElement("option");
    opt.value = v.value;
    opt.textContent = v.label;
    frag.appendChild(opt);
  }
  select.replaceChildren(frag);
  if (actual && valores.some((v) => v.value === actual)) select.value = actual;
}

function poblarProcesosAn() {
  const vistos = [...new Set(eleccionesAn.filter((e) => e.agrupacion === anAgrupacion.value).map((e) => e.proceso))];
  poblarSelectAn(anProceso, vistos.map((v) => ({ value: v, label: v })), anProceso.value);
}

function poblarSubprocesosAn() {
  const filtradas = eleccionesAn.filter((e) => e.agrupacion === anAgrupacion.value && e.proceso === anProceso.value);
  poblarSelectAn(anSubproceso, filtradas.map((e) => ({ value: String(e.id_sub_proceso), label: e.nombre })), anSubproceso.value);
}

function eleccionAnActual() {
  return eleccionesAn.find((e) => String(e.id_sub_proceso) === anSubproceso.value);
}

function unidadesPosiblesSegunRegion() {
  if (regionNivelAn === "municipio") return ["mesa"];
  if (regionNivelAn === "departamento") return ["recinto", "municipio", "mesa"];
  return ORDEN_UNIDADES;
}

function seleccionarUnidadAn(unidad) {
  unidadAn = unidad;
  document.querySelectorAll("#an-unidad-toggle .modo-btn").forEach((b) => {
    b.classList.toggle("activo", b.dataset.unidad === unidad);
  });
  anBaseToggle.classList.toggle("oculto", !unidad || unidad === "mesa");
  actualizarNotaAn();
}

function actualizarUnidadesViablesAn() {
  const e = eleccionAnActual();
  if (!e) return;
  const disponiblesEleccion = new Set(e.niveles);
  const disponibles = new Set(unidadesPosiblesSegunRegion().filter((u) => disponiblesEleccion.has(u)));
  document.querySelectorAll("#an-unidad-toggle .modo-btn").forEach((btn) => {
    btn.classList.toggle("oculto", !disponibles.has(btn.dataset.unidad));
  });
  const efectiva = disponibles.has(unidadPreferidaAn)
    ? unidadPreferidaAn
    : ORDEN_UNIDADES.find((u) => disponibles.has(u));
  seleccionarUnidadAn(efectiva || null);
}

function actualizarNotaAn() {
  if (!unidadAn) {
    anUnidadNota.textContent = "No hay ninguna unidad disponible para esta combinación de elección y espacio.";
    return;
  }
  let texto = NOTAS_UNIDAD[unidadAn];
  if (unidadAn !== "mesa" && baseAn === "emitidos") {
    texto += " Con base Emitidos, Blancos y Nulos compiten junto a las fuerzas políticas.";
  }
  anUnidadNota.textContent = texto;
}

function actualizarDescripcionAn() {
  anDescripcion.textContent = DESCRIPCIONES_TIPO[tipoAn];
}

function subtituloMuestraAn(unidades) {
  const meta = ETIQUETAS_UNIDAD[unidadAn] || { sing: unidadAn, plur: unidadAn + "s" };
  const nombreRegion =
    regionNivelAn === "pais"
      ? "todo el país"
      : anRegion.options[anRegion.selectedIndex]?.textContent || "";
  const etiquetaBase = unidadAn === "mesa" ? "votos por mesa" : `% sobre ${baseAn === "emitidos" ? "emitidos" : "válidos"}`;
  return `${unidades.toLocaleString("es")} ${unidades === 1 ? meta.sing : meta.plur} · ${etiquetaBase} · ${nombreRegion}`;
}

async function alCambiarSubprocesoAn() {
  const e = eleccionAnActual();
  if (e && anEyebrow) {
    anEyebrow.textContent = [e.proceso, e.fecha].filter(Boolean).join(" · ");
  }
  actualizarUnidadesViablesAn();
  await cargarRegiones();
}

async function cambiarRegionNivelAn() {
  regionNivelAn = anRegionNivel.value;
  actualizarUnidadesViablesAn();
  await cargarRegiones();
}

async function cargarRegiones() {
  const revision = revisionRegion + 1;
  try {
    await poblarRegionAn();
  } catch (error) {
    if (revision === revisionRegion) {
      anInfo.textContent = "Regiones no disponibles";
      anContenido.innerHTML = '<div class="cgpt-chart-card"><p class="hint">No se pudieron cargar las regiones. Volvé a seleccionar el espacio.</p></div>';
    }
    console.error(error);
  }
}

async function poblarRegionAn() {
  revisionAn++;
  ultimaRespuestaAn = null;
  const revision = ++revisionRegion;
  const regionPrevia = anRegion.value;
  anInfo.textContent = "Actualizando muestra…";
  anContenido.innerHTML = '<div class="cgpt-chart-card"><div class="estado-carga"><span class="spinner"></span><span>Preparando muestra territorial…</span></div></div>';
  anRegion.replaceChildren();

  const e = eleccionAnActual();
  if (!e) return;

  for (const opt of anRegionNivel.options) {
    opt.disabled =
      opt.value === "municipio"
        ? !e.niveles.includes("mesa") || !e.niveles.includes("municipio")
        : opt.value === "departamento" && !e.niveles.includes("municipio");
  }
  if (anRegionNivel.selectedOptions[0]?.disabled) {
    regionNivelAn = anRegionNivel.value = "pais";
    actualizarUnidadesViablesAn();
  }

  if (regionNivelAn === "pais") {
    anRegionCampo.classList.add("oculto");
    anRegion.replaceChildren();
    cargarAnalisis();
    return;
  }

  anRegionCampo.classList.remove("oculto");
  if (regionNivelAn === "departamento") {
    anRegionLabel.textContent = "Departamento";
    const departamentos = padres(await nivelAtlas(e.id_sub_proceso, "municipio"));
    if (revision !== revisionRegion) return;
    poblarSelectAn(anRegion, departamentos.map((d) => ({ value: d.cod, label: d.nombre })), regionPrevia);
  } else {
    anRegionLabel.textContent = "Municipio";
    const municipios = [...(await nivelAtlas(e.id_sub_proceso, "municipio")).values()]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    if (revision !== revisionRegion) return;
    poblarSelectAn(
      anRegion,
      municipios.map((m) => ({
        value: m.cod,
        label: m.parent_nombre ? `${m.nombre} (${m.parent_nombre})` : m.nombre
      })),
      regionPrevia
    );
  }
  cargarAnalisis();
}

function cambiarTipoAn(tipo) {
  tipoAn = tipo;
  document.querySelectorAll(".an-tipo-card").forEach((b) => {
    const activo = b.dataset.tipo === tipo;
    b.classList.toggle("activo", activo);
    b.setAttribute("aria-selected", activo ? "true" : "false");
  });
  anMetodoToggle.classList.toggle("oculto", tipo !== "correlacion");
  actualizarDescripcionAn();
  cargarAnalisis();
}

function cambiarMetodoAn(metodo) {
  metodoAn = metodo;
  document.querySelectorAll("#an-metodo-toggle .modo-btn").forEach((b) => {
    b.classList.toggle("activo", b.dataset.metodo === metodo);
  });
  cargarAnalisis();
}

function cambiarBaseAn(base) {
  baseAn = base;
  document.querySelectorAll("#an-base-toggle .modo-btn").forEach((b) => {
    b.classList.toggle("activo", b.dataset.base === base);
  });
  actualizarNotaAn();
  cargarAnalisis();
}

function cambiarUnidadAn(unidad) {
  unidadPreferidaAn = unidad;
  seleccionarUnidadAn(unidad);
  cargarAnalisis();
}

function colorCorrelacion(v) {
  if (v === null) return "var(--panel-alt)";
  const GRIS = [142, 139, 130];
  const ROJO = [193, 75, 68];
  const VERDE = [61, 122, 90];
  const [r0, g0, b0] = GRIS;
  const [r1, g1, b1] = v >= 0 ? VERDE : ROJO;
  const t = Math.min(1, Math.abs(v));
  const r = Math.round(r0 + t * (r1 - r0));
  const g = Math.round(g0 + t * (g1 - g0));
  const b = Math.round(b0 + t * (b1 - b0));
  return `rgb(${r},${g},${b})`;
}

function interpretarR(v) {
  if (v === null) return "indefinida";
  const a = Math.abs(v);
  const signo = v >= 0 ? "positiva" : "negativa";
  if (a >= 0.7) return `fuerte ${signo}`;
  if (a >= 0.4) return `moderada ${signo}`;
  if (a >= 0.2) return `débil ${signo}`;
  return "casi nula";
}

function actualizarInfoAn(unidades) {
  anInfo.textContent = subtituloMuestraAn(unidades);
}

async function cargarAnalisis() {
  const revision = ++revisionAn;
  ultimaRespuestaAn = null;
  const e = eleccionAnActual();
  if (!e || !unidadAn) {
    anContenido.innerHTML = unidadAn
      ? ""
      : '<div class="cgpt-chart-card"><p class="hint">No hay ninguna unidad disponible para esta combinación de elección y espacio.</p></div>';
    anInfo.textContent = "Sin unidades disponibles";
    return;
  }
  if (regionNivelAn !== "pais" && !anRegion.value) {
    anContenido.innerHTML = '<div class="cgpt-chart-card"><p class="hint">Elegí una región específica para calcular el análisis.</p></div>';
    anInfo.textContent = "Región pendiente";
    return;
  }

  anContenido.innerHTML = '<div class="cgpt-chart-card"><div class="estado-carga"><span class="spinner"></span><span>Calculando estadísticas…</span></div></div>';
  anInfo.textContent = "Actualizando muestra…";
  try {
    const datos = await estadisticas(e, tipoAn, unidadAn, regionNivelAn, anRegion.value, baseAn, metodoAn);
    if (revision !== revisionAn) return;
    ultimaRespuestaAn = { tipo: tipoAn, datos };
    renderizarAnalisisActual();
  } catch (error) {
    if (revision === revisionAn) {
      ultimaRespuestaAn = null;
      anInfo.textContent = "Cálculo no disponible";
      anContenido.innerHTML = '<div class="cgpt-chart-card"><p class="hint">No se pudo completar el cálculo. Volvé a intentar.</p></div>';
    }
    console.error(error);
  }
}

function renderizarAnalisisActual() {
  if (!ultimaRespuestaAn) return;
  const { tipo, datos } = ultimaRespuestaAn;
  if (tipo === "correlacion") renderCorrelacionAn(datos);
  else if (tipo === "desviacion") renderDesviacionAn(datos);
  else renderDistribucionAn(datos);
}

function renderCorrelacionAn(datos) {
  if (!datos) {
    anContenido.innerHTML = '<div class="cgpt-chart-card"><p class="hint">No hay suficientes datos o fuerzas políticas para correlacionar en esta selección.</p></div>';
    anInfo.textContent = "Muestra insuficiente";
    return;
  }
  const { partidos, colores, nombres, matriz, unidades } = datos;
  const metodoTxt = metodoAn === "spearman" ? "Spearman (rangos)" : "Pearson (lineal)";
  montarMapaCalor(anContenido, {
    titulo: `Matriz de correlación — ${metodoTxt}`,
    subtitulo: subtituloMuestraAn(unidades),
    partidos,
    colores,
    nombres,
    matriz,
    colorFn: colorCorrelacion,
    interpretarFn: interpretarR
  });
  actualizarInfoAn(unidades);
}

function renderDesviacionAn(datos) {
  if (!datos) {
    anContenido.innerHTML = '<div class="cgpt-chart-card"><p class="hint">No hay suficientes datos para calcular la desviación.</p></div>';
    anInfo.textContent = "Muestra insuficiente";
    return;
  }
  const { partidos, unidades } = datos;
  const n = unidades ?? partidos[0]?.unidades ?? 0;
  const sufijo = unidadAn === "mesa" ? " v." : "%";
  const items = partidos.map((p) => {
    const cv = p.media > 0 ? ((p.desviacion / p.media) * 100).toFixed(0) + "%" : "—";
    return {
      sigla: p.sigla,
      nombre: p.nombre || p.sigla,
      valor: p.desviacion,
      secundario: p.media,
      color: p.color,
      etiquetaValor: `σ ${p.desviacion.toFixed(1)}${sufijo}`,
      etiquetaSecundaria: `μ ${p.media.toFixed(1)}${sufijo}`,
      tooltipLineas: [
        ["Desviación típica (σ)", `${p.desviacion.toFixed(2)}${sufijo}`],
        ["Media por unidad (μ)", `${p.media.toFixed(2)}${sufijo}`],
        ["Coef. de variación (σ/μ)", cv]
      ]
    };
  });

  montarGraficoBarras(anContenido, {
    titulo: "Dispersión territorial del voto",
    subtitulo: subtituloMuestraAn(n),
    items,
    sufijo: unidadAn === "mesa" ? "" : "%",
    etiquetaOrdenPrimario: "Por σ",
    etiquetaOrdenSecundario: "Por μ"
  });
  actualizarInfoAn(n);
}

function renderDistribucionAn(datos) {
  if (!datos) {
    anContenido.innerHTML = '<div class="cgpt-chart-card"><p class="hint">No hay suficientes datos para trazar curvas de distribución.</p></div>';
    anInfo.textContent = "Muestra insuficiente";
    return;
  }
  const { partidos, colores, nombres, series, series_alineadas: seriesAlineadas, unidades } = datos;
  if (!partidos.some((p) => seleccionLineaAn.has(p))) seleccionLineaAn = new Set(partidos.slice(0, 5));
  if (!partidos.some((p) => seleccionPoderAn.has(p))) seleccionPoderAn = new Set(partidos.slice(0, 2));

  anContenido.innerHTML = "";
  const hostLinea = document.createElement("div");
  anContenido.appendChild(hostLinea);

  const meta = ETIQUETAS_UNIDAD[unidadAn] || { plur: unidadAn + "s" };
  const sufijo = unidadAn === "mesa" ? "" : "%";

  montarGraficoCurvas(hostLinea, {
    idGrafico: "dist-linea",
    titulo: "Distribución del voto por fuerza",
    subtitulo: subtituloMuestraAn(unidades),
    notaPie:
      unidadAn === "mesa"
        ? "Cada curva ordena de mayor a menor las mesas para esa fuerza política por separado."
        : `Cada curva ordena de mayor a menor los ${meta.plur} para esa fuerza política por separado (% sobre ${baseAn === "emitidos" ? "emitidos" : "válidos"}).`,
    partidos,
    colores,
    nombres,
    series,
    seleccion: seleccionLineaAn,
    modo: "linea",
    totalUnidades: unidades,
    etiquetaUnidadPl: meta.plur,
    sufijo
  });

  if (unidadAn !== "mesa" && unidades >= 2 && seriesAlineadas) {
    const hostPoder = document.createElement("div");
    anContenido.appendChild(hostPoder);
    const partidoEje = partidos[0];

    montarGraficoCurvas(hostPoder, {
      idGrafico: "dist-poder",
      titulo: `Configuración de poder — eje ordenado por ${partidoEje}`,
      subtitulo: subtituloMuestraAn(unidades),
      notaPie: `Los ${unidades.toLocaleString("es")} ${meta.plur} se ordenan una sola vez de mayor a menor según ${partidoEje}. Todas las fuerzas activas se proyectan sobre ese mismo orden territorial.`,
      partidos,
      colores,
      nombres,
      series: seriesAlineadas,
      seleccion: seleccionPoderAn,
      modo: "area",
      totalUnidades: unidades,
      etiquetaUnidadPl: meta.plur,
      sufijo: "%",
      maxFijo: 100,
      ejeReferencia: partidoEje
    });
  }

  actualizarInfoAn(unidades);
}

async function iniciarAnalisisSiFalta() {
  if (analisisIniciado) return;
  analisisIniciado = true;
  try {
    eleccionesAn = await catalogo;
    poblarSelectAn(anAgrupacion, [...new Set(eleccionesAn.map((e) => e.agrupacion))].map((v) => ({ value: v, label: v })));

    anAgrupacion.addEventListener("change", () => {
      poblarProcesosAn();
      poblarSubprocesosAn();
      alCambiarSubprocesoAn();
    });
    anProceso.addEventListener("change", () => {
      poblarSubprocesosAn();
      alCambiarSubprocesoAn();
    });
    anSubproceso.addEventListener("change", alCambiarSubprocesoAn);
    anRegionNivel.addEventListener("change", cambiarRegionNivelAn);
    anRegion.addEventListener("change", cargarAnalisis);

    document.querySelectorAll(".an-tipo-card").forEach((btn) =>
      btn.addEventListener("click", () => cambiarTipoAn(btn.dataset.tipo))
    );
    document.querySelectorAll("#an-metodo-toggle .modo-btn").forEach((btn) =>
      btn.addEventListener("click", () => cambiarMetodoAn(btn.dataset.metodo))
    );
    document.querySelectorAll("#an-unidad-toggle .modo-btn").forEach((btn) =>
      btn.addEventListener("click", () => cambiarUnidadAn(btn.dataset.unidad))
    );
    document.querySelectorAll("#an-base-toggle .modo-btn").forEach((btn) =>
      btn.addEventListener("click", () => cambiarBaseAn(btn.dataset.base))
    );

    actualizarDescripcionAn();
    seleccionarUnidadAn(unidadAn);
    poblarProcesosAn();
    poblarSubprocesosAn();
    await alCambiarSubprocesoAn();
  } catch (err) {
    analisisIniciado = false;
    console.error(err);
    anContenido.innerHTML = '<div class="cgpt-chart-card"><p class="hint">No se pudo cargar el catálogo electoral. Recargá la página.</p></div>';
  }
}

window.addEventListener("atlas:tema", () => {
  if (analisisIniciado && ultimaRespuestaAn) {
    renderizarAnalisisActual();
  }
});

registrarVista("analisis", () => {
  iniciarAnalisisSiFalta();
});
