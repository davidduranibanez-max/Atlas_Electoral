const dtAgrupacion = document.getElementById("dt-agrupacion");
const dtProceso = document.getElementById("dt-proceso");
const dtSubproceso = document.getElementById("dt-subproceso");
const dtNivel = document.getElementById("dt-nivel");
const dtBuscar = document.getElementById("dt-buscar");
const dtResultados = document.getElementById("dt-resultados");
const dtGeografia = document.getElementById("dt-geografia");
const panelUnidad = document.getElementById("dt-panel-unidad");
const panelRegion = document.getElementById("dt-panel-region");
const dtTitulo = document.getElementById("dt-titulo");
const dtSubtitulo = document.getElementById("dt-subtitulo");
const dtResumen = document.getElementById("dt-resumen");
const dtTabla = document.getElementById("dt-tabla");

const NO_PARTIDO_DT = new Set(["VALIDOS", "NULOS", "BLANCOS", "EMITIDOS", "INSCRITOS", "ABSTENCION"]);
const ETIQUETAS_NIVEL_DT = { pais: "País", departamento: "Departamento", provincia: "Provincia", municipio: "Municipio", circunscripcion: "Circunscripción", recinto: "Recinto", mesa: "Mesa" };

let eleccionesDt = [];
let modoDt = "unidad";

function debounceDt(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function poblarDt(select, valores, actual) {
  select.innerHTML = "";
  for (const v of valores) {
    const opt = document.createElement("option");
    opt.value = v.value;
    opt.textContent = v.label;
    select.appendChild(opt);
  }
  if (actual && valores.some((v) => v.value === actual)) select.value = actual;
}

async function initDatos() {
  eleccionesDt = await catalogo;
  poblarDt(dtAgrupacion, [...new Set(eleccionesDt.map((e) => e.agrupacion))].map((v) => ({ value: v, label: v })));

  dtAgrupacion.addEventListener("change", () => { poblarProcesosDt(); poblarSubprocesosDt(); poblarNivelesDt(); });
  dtProceso.addEventListener("change", () => { poblarSubprocesosDt(); poblarNivelesDt(); });
  dtSubproceso.addEventListener("change", poblarNivelesDt);
  dtNivel.addEventListener("change", alCambiarFiltroDt);
  dtBuscar.addEventListener("input", () => {turnoDt++; dtResultados.replaceChildren();});
  dtBuscar.addEventListener("input", debounceDt(buscarUnidadesDt, 250));
  dtGeografia.addEventListener("change", cargarRegionDt);
  document.querySelectorAll("#dt-modo-toggle .modo-btn").forEach((btn) => btn.addEventListener("click", () => cambiarModoDt(btn.dataset.modo)));

  poblarProcesosDt();
  poblarSubprocesosDt();
  poblarNivelesDt();
}

function poblarProcesosDt() {
  const vistos = [...new Set(eleccionesDt.filter((e) => e.agrupacion === dtAgrupacion.value).map((e) => e.proceso))];
  poblarDt(dtProceso, vistos.map((v) => ({ value: v, label: v })), dtProceso.value);
}

function poblarSubprocesosDt() {
  const filtradas = eleccionesDt.filter((e) => e.agrupacion === dtAgrupacion.value && e.proceso === dtProceso.value);
  poblarDt(dtSubproceso, filtradas.map((e) => ({ value: String(e.id_sub_proceso), label: e.nombre })), dtSubproceso.value);
}

function eleccionDtActual() {
  return eleccionesDt.find((e) => String(e.id_sub_proceso) === dtSubproceso.value);
}

function poblarNivelesDt() {
  const e = eleccionDtActual();
  if (!e) return;
  poblarDt(dtNivel, e.niveles.map((n) => ({ value: n, label: ETIQUETAS_NIVEL_DT[n] || n })), dtNivel.value);
  alCambiarFiltroDt();
}

function cambiarModoDt(nuevo) {
  modoDt = nuevo;
  document.querySelectorAll("#dt-modo-toggle .modo-btn").forEach((b) => b.classList.toggle("activo", b.dataset.modo === modoDt));
  panelUnidad.classList.toggle("oculto", modoDt !== "unidad");
  panelRegion.classList.toggle("oculto", modoDt !== "region");
  alCambiarFiltroDt();
}

let turnoDt=0;
function alCambiarFiltroDt() {
  turnoDt++;
  limpiarResultadoDt();
  if (modoDt === "unidad") {
    dtBuscar.value = "";
    dtResultados.innerHTML = "";
  } else {
    cargarGeografiasDt();
  }
}

function limpiarResultadoDt() {
  dtResumen.innerHTML = "";
  dtTabla.innerHTML = "";
  dtTitulo.textContent = "Explorador de Datos";
  dtSubtitulo.textContent = "Elegí una unidad o una región para ver cuánto sacó cada partido.";
}


async function consultarDt(accion) {
  const turno=++turnoDt;
  try {
    const unidades=await nivelAtlas(dtSubproceso.value,dtNivel.value);
    if (turno===turnoDt) accion(unidades);
  } catch(error) {
    if (turno===turnoDt) dtTabla.textContent="Error al cargar los resultados. Volvé a intentar.";
    console.error(error);
  }
}
function buscarUnidadesDt() {
  if (modoDt!=="unidad" || dtBuscar.value.trim().length<2) return;
  consultarDt(unidades=>buscarEn(unidades,dtBuscar.value,dtResultados,u=>{
    dtBuscar.value=u.nombre;
    renderizarDt(u.nombre,desglose(u.votos));
  }));
}
function cargarGeografiasDt() {
  dtGeografia.replaceChildren();
  consultarDt(unidades=>{
    poblarDt(dtGeografia,[{value:"",label:"Todas las unidades"},...padres(unidades).map(g=>({value:g.cod,label:g.nombre}))]);
    cargarRegionDt();
  });
}
function cargarRegionDt() {
  limpiarResultadoDt();
  dtTabla.textContent="Cargando…";
  consultarDt(unidades=>renderizarDt(dtGeografia.selectedOptions[0].textContent,desglose(sumar(unidades,dtGeografia.value))));
}
function renderizarDt(nombre, filas) {
  if (!filas.length) {
    dtResumen.innerHTML = "";
    dtTabla.innerHTML = '<p class="hint">Sin datos para esta selección.</p>';
    return;
  }
  dtTitulo.textContent = nombre;
  dtSubtitulo.textContent = "";

  const porSigla = Object.fromEntries(filas.map((f) => [f.sigla, f]));
  const tarjetas = [
    ["INSCRITOS", "Inscritos"],
    ["EMITIDOS", "Participación"],
    ["VALIDOS", "Válidos"],
    ["NULOS", "Nulos"],
    ["BLANCOS", "Blancos"],
  ];
  dtResumen.innerHTML = tarjetas
    .map(([sigla, etiqueta]) => {
      const f = porSigla[sigla];
      if (!f) return "";
      const pct = f.pct != null ? ` <span style="color:var(--muted)">(${f.pct.toFixed(1)}%)</span>` : "";
      return `<div class="dt-card"><div class="valor">${f.resultado.toLocaleString("es")}${pct}</div><div class="etiqueta">${etiqueta}</div></div>`;
    })
    .join("");

  const partidos = filas.filter((f) => !NO_PARTIDO_DT.has(f.sigla)).sort((a, b) => b.resultado - a.resultado);
  dtTabla.innerHTML = `<table>${partidos
    .map(
      (p, i) => `<tr>
        <td class="dt-rank">${i + 1}</td>
        <td class="dt-partido" title="${p.partido_nombre || ""}"><span class="dt-dot" style="background:#${p.color || "666"}"></span>${p.sigla}</td>
        <td class="dt-votos">${p.resultado.toLocaleString("es")}</td>
        <td class="dt-pct">
          <div class="dt-barra-fondo">
            <div class="dt-barra" style="width:${Math.min(p.pct || 0, 100)}%; background:#${p.color || "666"}"></div>
            <span class="dt-pct-num">${p.pct != null ? p.pct.toFixed(1) + "%" : ""}</span>
          </div>
        </td>
      </tr>`
    )
    .join("")}</table>`;
}

initDatos().catch(()=>dtTabla.textContent="No se pudo cargar el catálogo. Recargá la página.");
