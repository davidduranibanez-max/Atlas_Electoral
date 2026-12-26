/* Vista Datos: inicialización diferida, exploración rápida de unidades, agregación regional y exportación CSV */
const dtAgrupacion = document.getElementById("dt-agrupacion");
const dtProceso = document.getElementById("dt-proceso");
const dtSubproceso = document.getElementById("dt-subproceso");
const dtNivel = document.getElementById("dt-nivel");
const dtBuscar = document.getElementById("dt-buscar");
const dtResultados = document.getElementById("dt-resultados");
const dtGeografia = document.getElementById("dt-geografia");
const panelUnidad = document.getElementById("dt-panel-unidad");
const panelRegion = document.getElementById("dt-panel-region");
const dtEyebrow = document.getElementById("dt-eyebrow");
const dtTitulo = document.getElementById("dt-titulo");
const dtSubtitulo = document.getElementById("dt-subtitulo");
const dtResumen = document.getElementById("dt-resumen");
const dtGrafico = document.getElementById("dt-grafico");
const dtTabla = document.getElementById("dt-tabla");
const dtExportar = document.getElementById("dt-exportar");

const NO_PARTIDO_DT = new Set(["VALIDOS", "NULOS", "BLANCOS", "EMITIDOS", "INSCRITOS", "ABSTENCION"]);
const ETIQUETAS_NIVEL_DT = {
  pais: "País",
  departamento: "Departamento",
  provincia: "Provincia",
  municipio: "Municipio",
  circunscripcion: "Circunscripción",
  recinto: "Recinto",
  mesa: "Mesa"
};

let datosIniciado = false;
let eleccionesDt = [];
let modoDt = "unidad";
let turnoDt = 0;
let ultimoExportDt = null;

function debounceDt(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function poblarDt(select, valores, actual) {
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
  document.querySelectorAll("#dt-modo-toggle .modo-btn").forEach((b) => {
    b.classList.toggle("activo", b.dataset.modo === modoDt);
  });
  panelUnidad.classList.toggle("oculto", modoDt !== "unidad");
  panelRegion.classList.toggle("oculto", modoDt !== "region");
  alCambiarFiltroDt();
}

function limpiarResultadoDt() {
  ultimoExportDt = null;
  dtExportar.classList.add("oculto");
  dtResumen.replaceChildren();
  dtGrafico.replaceChildren();
  dtTabla.replaceChildren();
  const e = eleccionDtActual();
  dtEyebrow.textContent = e ? [e.proceso, e.fecha].filter(Boolean).join(" · ") : "Explorador de datos";
  dtTitulo.textContent = "Resultados por unidad o región";
  dtSubtitulo.textContent = "Elegí una unidad específica o cambiá a Región para sumar resultados.";
}

function alCambiarFiltroDt() {
  turnoDt++;
  limpiarResultadoDt();
  if (modoDt === "unidad") {
    dtBuscar.value = "";
    dtResultados.replaceChildren();
    cargarVistaRapidaUnidadesDt();
  } else {
    cargarGeografiasDt();
  }
}

async function consultarDt(accion) {
  const turno = ++turnoDt;
  try {
    const unidades = await nivelAtlas(dtSubproceso.value, dtNivel.value);
    if (turno === turnoDt) accion(unidades);
  } catch (error) {
    if (turno === turnoDt) {
      dtTabla.innerHTML = '<p class="hint">Error al cargar los resultados. Volvé a intentar.</p>';
    }
    console.error(error);
  }
}

/* Si el nivel es compacto (<= 80 unidades, ej. Departamento, País, Circunscripción), ofrece lista directa sin obligar a adivinar */
function cargarVistaRapidaUnidadesDt() {
  const nivel = dtNivel.value;
  const compacto = nivel === "departamento" || nivel === "pais" || nivel === "circunscripcion";
  if (!compacto) return;
  dtTabla.innerHTML = '<div class="estado-carga"><span class="spinner"></span><span>Cargando unidades…</span></div>';
  consultarDt((unidades) => {
    if (modoDt !== "unidad" || dtBuscar.value.trim()) return;
    dtTabla.replaceChildren();
    mostrarListaCompactaDt(unidades);
  });
}

function mostrarListaCompactaDt(unidades) {
  const lista = [...unidades.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  dtResultados.replaceChildren();
  if (!lista.length) return;

  const cab = document.createElement("div");
  cab.className = "resultados-cabecera";
  cab.textContent = `${lista.length} unidades disponibles`;
  dtResultados.appendChild(cab);

  const frag = document.createDocumentFragment();
  for (const u of lista) {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "resultado-item";
    const spanNombre = document.createElement("span");
    spanNombre.className = "nombre";
    spanNombre.textContent = u.nombre;
    boton.appendChild(spanNombre);
    if (u.parent_nombre) {
      const spanCtx = document.createElement("span");
      spanCtx.className = "contexto";
      spanCtx.textContent = u.parent_nombre;
      boton.appendChild(spanCtx);
    }
    boton.onclick = () => {
      dtResultados.querySelectorAll(".resultado-item.activo").forEach((el) => el.classList.remove("activo"));
      boton.classList.add("activo");
      const sub = [ETIQUETAS_NIVEL_DT[dtNivel.value] || dtNivel.value, u.parent_nombre, u.cod ? `Cód. ${u.cod}` : ""]
        .filter(Boolean)
        .join(" · ");
      renderizarDt(u.nombre, desglose(u.votos), sub);
    };
    frag.appendChild(boton);
  }
  dtResultados.appendChild(frag);
  // Abrir la primera unidad automáticamente en niveles compactos para respuesta inmediata
  dtResultados.querySelector(".resultado-item")?.click();
}

function buscarUnidadesDt() {
  if (modoDt !== "unidad") return;
  const q = dtBuscar.value.trim();
  if (!q) {
    cargarVistaRapidaUnidadesDt();
    return;
  }
  if (q.length < 2) return;
  consultarDt((unidades) =>
    buscarEn(unidades, q, dtResultados, (u) => {
      dtBuscar.value = u.nombre;
      const sub = [ETIQUETAS_NIVEL_DT[dtNivel.value] || dtNivel.value, u.parent_nombre, u.cod ? `Cód. ${u.cod}` : ""]
        .filter(Boolean)
        .join(" · ");
      renderizarDt(u.nombre, desglose(u.votos), sub);
    })
  );
}

function cargarGeografiasDt() {
  dtGeografia.replaceChildren();
  dtTabla.innerHTML = '<div class="estado-carga"><span class="spinner"></span><span>Cargando regiones…</span></div>';
  consultarDt((unidades) => {
    const regiones = padres(unidades);
    poblarDt(dtGeografia, [
      { value: "", label: `Todas las unidades (${unidades.size.toLocaleString("es")})` },
      ...regiones.map((g) => ({ value: g.cod, label: g.nombre }))
    ]);
    cargarRegionDt(unidades);
  });
}

function cargarRegionDt(unidadesYaCargadas = null) {
  const etiqueta = dtGeografia.selectedOptions[0]?.textContent || "Todas las unidades";
  const filtro = dtGeografia.value;
  const nivelLabel = ETIQUETAS_NIVEL_DT[dtNivel.value] || dtNivel.value;

  const mostrar = (unidades) => {
    const sub = filtro
      ? `Suma agregada a nivel ${nivelLabel.toLowerCase()} dentro de ${etiqueta}`
      : `Suma total agregada a nivel ${nivelLabel.toLowerCase()} (${unidades.size.toLocaleString("es")} unidades)`;
    renderizarDt(etiqueta, desglose(sumar(unidades, filtro)), sub);
  };

  if (unidadesYaCargadas instanceof Map) {
    mostrar(unidadesYaCargadas);
    return;
  }

  limpiarResultadoDt();
  dtTabla.innerHTML = '<div class="estado-carga"><span class="spinner"></span><span>Agregando resultados…</span></div>';
  consultarDt(mostrar);
}

function renderizarDt(nombre, filas, subtitulo = "") {
  const e = eleccionDtActual();
  dtEyebrow.textContent = e ? [e.proceso, e.fecha].filter(Boolean).join(" · ") : "Explorador de datos";

  if (!filas.length) {
    ultimoExportDt = null;
    dtExportar.classList.add("oculto");
    dtResumen.replaceChildren();
    dtGrafico.replaceChildren();
    dtTabla.innerHTML = '<p class="hint">Sin datos registrados para esta selección.</p>';
    return;
  }

  dtTitulo.textContent = nombre;
  dtSubtitulo.textContent = subtitulo;

  const porSigla = Object.fromEntries(filas.map((f) => [f.sigla, f]));
  const tarjetas = [
    ["INSCRITOS", "Inscritos"],
    ["EMITIDOS", "Participación"],
    ["VALIDOS", "Válidos"],
    ["NULOS", "Nulos"],
    ["BLANCOS", "Blancos"]
  ];
  dtResumen.innerHTML = tarjetas
    .map(([sigla, etiqueta]) => {
      const f = porSigla[sigla];
      if (!f) return "";
      const sub = f.pct != null ? `<span class="subvalor">${f.pct.toFixed(1)}%</span>` : "";
      return `<div class="dt-card">
        <span class="etiqueta">${etiqueta}</span>
        <span class="valor">${f.resultado.toLocaleString("es")}</span>
        ${sub}
      </div>`;
    })
    .join("");

  const partidos = filas.filter((f) => !NO_PARTIDO_DT.has(f.sigla)).sort((a, b) => b.resultado - a.resultado);
  ultimoExportDt = { nombre, subtitulo, eleccion: e, partidos, filas };
  dtExportar.classList.remove("oculto");

  if (!partidos.length) {
    dtGrafico.replaceChildren();
    dtTabla.innerHTML = '<p class="hint">Esta unidad no registra votos por candidatura.</p>';
    return;
  }

  const topGrafico = partidos.filter((p) => p.resultado > 0).slice(0, 10);
  if (topGrafico.length && typeof montarGraficoBarras === "function") {
    const usarPct = topGrafico.some((p) => p.pct != null);
    montarGraficoBarras(dtGrafico, {
      titulo: `Distribución de votos — ${nombre}`,
      subtitulo: subtitulo || (e ? e.nombre : ""),
      sufijo: usarPct ? "%" : "",
      items: topGrafico.map((p, idx) => ({
        sigla: p.sigla,
        nombre: p.partido_nombre || p.sigla,
        valor: usarPct ? p.pct || 0 : p.resultado,
        color: p.color,
        etiquetaValor: usarPct ? `${(p.pct || 0).toFixed(1)}%` : p.resultado.toLocaleString("es"),
        etiquetaSecundaria: usarPct ? p.resultado.toLocaleString("es") : "",
        tooltipLineas: [
          ["Posición", `#${idx + 1}`],
          ["Votos", p.resultado.toLocaleString("es")],
          ...(p.pct != null ? [["Sobre válidos", `${p.pct.toFixed(2)}%`]] : [])
        ]
      }))
    });
  } else {
    dtGrafico.replaceChildren();
  }

  dtTabla.innerHTML = `<table>
    <thead>
      <tr>
        <th>#</th>
        <th>Fuerza política</th>
        <th class="der">Votos</th>
        <th>Participación sobre válidos</th>
      </tr>
    </thead>
    <tbody>
      ${partidos
        .map((p, i) => {
          const col = hexColor(p.color, "6E6D67");
          const colBarra = colorTrazoGrafico(col);
          const pctVal = p.pct != null ? Math.min(100, Math.max(0, p.pct)) : 0;
          const mostrarNombre = p.partido_nombre && p.partido_nombre.toUpperCase() !== p.sigla.toUpperCase();
          return `<tr>
            <td class="dt-rank">${i + 1}</td>
            <td class="dt-partido" title="${esc(p.partido_nombre || p.sigla)}">
              <div class="dt-partido-wrap">
                <span class="dt-dot${claseContrasteColor(col)}" style="background:#${col}"></span>
                <div>
                  <span class="dt-partido-sigla">${esc(p.sigla)}</span>
                  ${mostrarNombre ? `<span class="dt-partido-nombre">${esc(p.partido_nombre)}</span>` : ""}
                </div>
              </div>
            </td>
            <td class="dt-votos">${p.resultado.toLocaleString("es")}</td>
            <td class="dt-pct">
              <div class="dt-barra-fila">
                <div class="dt-barra-fondo">
                  <div class="dt-barra" style="width:${pctVal.toFixed(1)}%; background:#${colBarra}"></div>
                </div>
                <span class="dt-pct-num">${p.pct != null ? p.pct.toFixed(1) + "%" : "—"}</span>
              </div>
            </td>
          </tr>`;
        })
        .join("")}
    </tbody>
  </table>`;
}

function exportarCsvDt() {
  if (!ultimoExportDt) return;
  const { nombre, eleccion, filas } = ultimoExportDt;
  const csvEsc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lineas = ["sigla,nombre,votos,porcentaje"];
  for (const f of filas) {
    lineas.push([csvEsc(f.sigla), csvEsc(f.partido_nombre || f.sigla), f.resultado, f.pct != null ? f.pct.toFixed(2) : ""].join(","));
  }
  const blob = new Blob(["\uFEFF" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const slug = normalizar((eleccion?.proceso || "atlas") + "-" + nombre).replace(/[^a-z0-9]+/g, "-").slice(0, 60);
  a.href = url;
  a.download = `${slug || "datos-electorales"}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

dtExportar.addEventListener("click", exportarCsvDt);

function seleccionarEleccionEnDatos(e) {
  if (!e || !eleccionesDt.length) return;
  dtAgrupacion.value = e.agrupacion;
  poblarProcesosDt();
  dtProceso.value = e.proceso;
  poblarSubprocesosDt();
  dtSubproceso.value = String(e.id_sub_proceso);
  poblarNivelesDt();
}

async function iniciarDatosSiFalta(contexto) {
  if (!datosIniciado) {
    datosIniciado = true;
    try {
      eleccionesDt = await catalogo;
      poblarDt(dtAgrupacion, [...new Set(eleccionesDt.map((e) => e.agrupacion))].map((v) => ({ value: v, label: v })));

      dtAgrupacion.addEventListener("change", () => {
        poblarProcesosDt();
        poblarSubprocesosDt();
        poblarNivelesDt();
      });
      dtProceso.addEventListener("change", () => {
        poblarSubprocesosDt();
        poblarNivelesDt();
      });
      dtSubproceso.addEventListener("change", poblarNivelesDt);
      dtNivel.addEventListener("change", alCambiarFiltroDt);
      dtBuscar.addEventListener("input", () => {
        turnoDt++;
        limpiarResultadoDt();
        dtResultados.replaceChildren();
      });
      dtBuscar.addEventListener("input", debounceDt(buscarUnidadesDt, 220));
      dtGeografia.addEventListener("change", () => cargarRegionDt());
      document.querySelectorAll("#dt-modo-toggle .modo-btn").forEach((btn) =>
        btn.addEventListener("click", () => cambiarModoDt(btn.dataset.modo))
      );

      if (contexto?.eleccion) {
        seleccionarEleccionEnDatos(contexto.eleccion);
      } else {
        poblarProcesosDt();
        poblarSubprocesosDt();
        poblarNivelesDt();
      }
    } catch (err) {
      datosIniciado = false;
      console.error(err);
      dtTabla.innerHTML = '<p class="hint">No se pudo cargar el catálogo electoral. Recargá la página.</p>';
    }
  } else if (contexto?.eleccion) {
    seleccionarEleccionEnDatos(contexto.eleccion);
  }
}

window.addEventListener("atlas:tema", () => {
  if (datosIniciado && ultimoExportDt) {
    renderizarDt(ultimoExportDt.nombre, ultimoExportDt.filas, ultimoExportDt.subtitulo);
  }
});

registrarVista("datos", (contexto) => {
  iniciarDatosSiFalta(contexto);
});
