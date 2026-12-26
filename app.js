/* Vista Mapa: cartografía interactiva optimizada, fichas editoriales y tema sincronizado */
const ficha = document.getElementById("ficha");
const leyenda = document.getElementById("leyenda");
const btnTema = document.getElementById("btn-tema");
const btnTemaTexto = document.getElementById("btn-tema-texto");
const mapaProgreso = document.getElementById("mapa-progreso");
const mapaEyebrow = document.getElementById("mapa-eyebrow");

const selAgrupacion = document.getElementById("sel-agrupacion");
const selProceso = document.getElementById("sel-proceso");
const selSubproceso = document.getElementById("sel-subproceso");
const selNivel = document.getElementById("sel-nivel");
const campoBuscarRecinto = document.getElementById("campo-buscar-recinto");
const inputBuscar = document.getElementById("buscar-recinto");
const resultadosBusqueda = document.getElementById("resultados-busqueda");

const NIVEL_A_ARCHIVO = { departamento: "departamentos.geojson", municipio: "municipios.geojson" };
const NIVELES_DIBUJABLES = new Set([...Object.keys(NIVEL_A_ARCHIVO), "recinto"]);
const ETIQUETAS_NIVEL_MAPA = {
  pais: "País",
  departamento: "Departamento",
  provincia: "Provincia",
  municipio: "Municipio",
  circunscripcion: "Circunscripción",
  recinto: "Recinto (puntos)"
};

let elecciones = [];
let ultimoRadio = null;

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function opciones(select, valores, actual) {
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

function poblarAgrupaciones() {
  const vistos = [...new Set(elecciones.map((e) => e.agrupacion))];
  opciones(selAgrupacion, vistos.map((v) => ({ value: v, label: v })));
}

function poblarProcesos() {
  const actual = selAgrupacion.value;
  const vistos = [...new Set(elecciones.filter((e) => e.agrupacion === actual).map((e) => e.proceso))];
  opciones(selProceso, vistos.map((v) => ({ value: v, label: v })), selProceso.value);
}

function poblarSubprocesos() {
  const filtradas = elecciones.filter((e) => e.agrupacion === selAgrupacion.value && e.proceso === selProceso.value);
  opciones(selSubproceso, filtradas.map((e) => ({ value: String(e.id_sub_proceso), label: e.nombre })), selSubproceso.value);
}

function eleccionActual() {
  return elecciones.find((e) => String(e.id_sub_proceso) === selSubproceso.value);
}

function poblarNiveles() {
  const e = eleccionActual();
  if (!e) return;
  const disponibles = e.niveles.filter((n) => NIVELES_DIBUJABLES.has(n));
  const preferido = selNivel.value || (disponibles.includes("municipio") ? "municipio" : disponibles[0]);
  opciones(selNivel, disponibles.map((n) => ({ value: n, label: ETIQUETAS_NIVEL_MAPA[n] || n })), preferido);

  const tieneRecintos = e.niveles.includes("recinto");
  campoBuscarRecinto.classList.toggle("oculto", !tieneRecintos);
  if (!tieneRecintos) limpiarBusqueda();
}

/* Inicialización de tema persistente */
function aplicarTema(tema, actualizarMapa = true) {
  const esNoche = tema === "noche";
  document.body.dataset.tema = esNoche ? "noche" : "dia";
  if (btnTemaTexto) btnTemaTexto.textContent = esNoche ? "Claro" : "Oscuro";
  btnTema.title = esNoche ? "Cambiar a modo claro" : "Cambiar a modo oscuro";
  try {
    localStorage.setItem("atlas-tema", esNoche ? "noche" : "dia");
  } catch {}
  if (actualizarMapa) {
    try {
      fondo?.getMaplibreMap?.()?.setStyle(estiloBase());
    } catch {}
    ajustarEscala(true);
  }
  window.dispatchEvent(new CustomEvent("atlas:tema", { detail: { tema: document.body.dataset.tema } }));
}

try {
  const guardado = localStorage.getItem("atlas-tema");
  if (guardado === "noche" || guardado === "dia") aplicarTema(guardado, false);
} catch {}

/* Mapa Leaflet + fondo vectorial OpenFreeMap con respaldo OSM */
const map = L.map("mapa", { zoomSnap: 0.25, minZoom: 3, maxZoom: 18, attributionControl: false });
const bolivia = [[-22.95, -69.7], [-9.6, -57.4]];
function encuadrar() {
  map.fitBounds(bolivia, { padding: [16, 16], animate: false });
}
encuadrar();

const creditos = L.control.attribution({ prefix: false }).addTo(map);
creditos.addAttribution('<a href="https://atlaselectoral.oep.org.bo/" target="_blank" rel="noopener">OEP</a>');
const osm = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
const vector = '<a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · ' + osm;

let fondo;
function fondoAlternativo() {
  if (fondo instanceof L.TileLayer) return;
  if (fondo && map.hasLayer(fondo)) map.removeLayer(fondo);
  creditos.removeAttribution(vector);
  fondo = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: osm,
    className: "calles-osm",
    maxZoom: 19
  }).addTo(map);
}

function estiloBase() {
  return "https://tiles.openfreemap.org/styles/" + (document.body.dataset.tema === "dia" ? "positron" : "dark");
}

function iniciarFondo() {
  if (!window.maplibregl || !L.maplibreGL || !document.createElement("canvas").getContext("webgl2")) {
    fondoAlternativo();
    return;
  }
  try {
    fondo = L.maplibreGL({ style: estiloBase(), interactive: false, attributionControl: false });
    fondo.addTo(map);
    creditos.addAttribution(vector);
    const gl = fondo.getMaplibreMap();
    let errores = 0;
    gl.on("idle", () => { errores = 0; });
    gl.on("error", (ev) => {
      if (!ev.tile || ++errores >= 3) requestAnimationFrame(fondoAlternativo);
    });
    gl.on("webglcontextlost", () => requestAnimationFrame(fondoAlternativo));
  } catch {
    fondoAlternativo();
  }
}
iniciarFondo();

const capas = L.layerGroup().addTo(map);
const lienzoRecintos = L.canvas({ padding: 0.4 });
const tooltipCompartido = L.tooltip({ sticky: true, direction: "top", offset: [0, -8] });
let limites = null;

function colorBordeMapa(zoom, puntos) {
  const esNoche = document.body.dataset.tema === "noche";
  if (zoom >= 8 || puntos) return esNoche ? "#5E5D57" : "#7B7A72";
  return esNoche ? "#1A1A18" : "#FAF9F5";
}

function ajustarEscala(forzarEstilo = false) {
  const zoom = map.getZoom();
  const puntos = selNivel.value === "recinto";
  const esNoche = document.body.dataset.tema === "noche";
  map.getContainer().classList.toggle("detalle", zoom >= 8);

  if (limites) {
    const colorSinDatos = esNoche ? "#363530" : "#C9C5B9";
    limites.setStyle({
      fillOpacity: puntos ? 0 : Math.max(0.14, Math.min(0.86, 1.56 - zoom * 0.13)),
      color: colorBordeMapa(zoom, puntos),
      weight: puntos ? 0.8 : selNivel.value === "municipio" ? 0.75 : 1.4
    });
    if (forzarEstilo && !puntos) {
      limites.eachLayer((capa) => {
        if (capa._sinDatos) capa.setStyle({ fillColor: colorSinDatos });
      });
    }
  }

  const radio = zoom >= 14 ? 7 : zoom >= 10 ? 5 : 3.5;
  if (puntos && (forzarEstilo || ultimoRadio !== radio)) {
    ultimoRadio = radio;
    const trazo = esNoche ? "#141413" : "#FAF9F5";
    capas.eachLayer((capa) => {
      if (capa instanceof L.CircleMarker) {
        capa.setStyle({ radius: radio, color: trazo });
      }
    });
  }
}
map.on("zoomend", () => ajustarEscala(false));

const archivosGeo = new Map();
function geografia(archivo) {
  if (!archivosGeo.has(archivo)) {
    const p = recurso("geo/" + archivo)
      .then((r) => r.json())
      .catch((err) => {
        archivosGeo.delete(archivo);
        throw err;
      });
    archivosGeo.set(archivo, p);
  }
  return archivosGeo.get(archivo);
}

/* Botón volver a Bolivia completa (SVG limpio y adaptable a tema) */
const inicio = L.control({ position: "topleft" });
inicio.onAdd = () => {
  const cont = L.DomUtil.create("div", "leaflet-bar");
  const boton = L.DomUtil.create("button", "btn-mapa-inicio", cont);
  boton.type = "button";
  boton.title = "Ver Bolivia completa";
  boton.setAttribute("aria-label", "Ver Bolivia completa");
  boton.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>';
  L.DomEvent.disableClickPropagation(cont);
  boton.onclick = encuadrar;
  return cont;
};
inicio.addTo(map);

new ResizeObserver(() => map.invalidateSize()).observe(document.getElementById("mapa"));

btnTema.addEventListener("click", () => {
  aplicarTema(document.body.dataset.tema === "noche" ? "dia" : "noche", true);
});

let turnoMapa = 0;
function limpiarBusqueda() {
  inputBuscar.value = "";
  resultadosBusqueda.replaceChildren();
}

function ganador(u) {
  const opcionesVoto = desglose(u?.votos).filter((f) => !generales.has(f.sigla) && f.resultado > 0);
  if (!opcionesVoto.length) return null;
  const primero = opcionesVoto[0];
  if (opcionesVoto[1]?.resultado === primero.resultado) {
    return { ...primero, sigla: "Empate", color: "9274BD" };
  }
  return { ...primero, color: hexColor(primero.color, "4678B4") };
}

function detalleMapa(u, nombre, aviso = "") {
  const filas = desglose(u?.votos);
  const sub = u?.parent_nombre ? `<p class="ficha-sub">${esc(u.parent_nombre)}</p>` : "";
  const avisoHtml = aviso ? `<p class="ficha-aviso">${esc(aviso)}</p>` : "";

  if (!filas.length) {
    return `${avisoHtml}<div class="ficha-encabezado">${sub}<h3 class="ficha-titulo">${esc(nombre)}</h3></div><p class="hint">Sin datos registrados para esta elección.</p>`;
  }

  const partidos = filas.filter((f) => !generales.has(f.sigla) && f.resultado > 0);
  const g = ganador(u);
  const badge = g
    ? `<span class="ficha-ganador"><span class="dot${claseContrasteColor(g.color)}" style="background:#${g.color}"></span>${esc(g.sigla)}${g.pct != null ? " · " + g.pct.toFixed(1) + "%" : ""}</span>`
    : "";

  const filasPartidos = partidos
    .map((d) => {
      const col = hexColor(d.color, "77766E");
      const ancho = d.pct != null ? Math.min(100, Math.max(0, d.pct)) : 0;
      const colBarra = colorTrazoGrafico(col);
      return `<tr>
        <td>
          <div class="ficha-sigla" title="${esc(d.partido_nombre || d.sigla)}">
            <span class="dot${claseContrasteColor(col)}" style="background:#${col}"></span>
            <span>${esc(d.sigla)}</span>
          </div>
          ${d.pct != null ? `<div class="ficha-barra-wrap"><div class="ficha-barra" style="width:${ancho.toFixed(1)}%;background:#${colBarra}"></div></div>` : ""}
        </td>
        <td class="num">${d.resultado.toLocaleString("es")}</td>
        <td class="pct">${d.pct == null ? "" : d.pct.toFixed(1) + "%"}</td>
      </tr>`;
    })
    .join("");

  const porSigla = Object.fromEntries(filas.map((f) => [f.sigla, f]));
  const resumenItems = [
    ["EMITIDOS", "Participación"],
    ["VALIDOS", "Válidos"],
    ["NULOS", "Nulos"],
    ["BLANCOS", "Blancos"],
    ["INSCRITOS", "Inscritos"],
    ["ABSTENCION", "Abstención"]
  ]
    .map(([sigla, etiqueta]) => {
      const f = porSigla[sigla];
      if (!f) return "";
      const pct = f.pct != null ? `<span class="ficha-kpi-pct">(${f.pct.toFixed(1)}%)</span>` : "";
      return `<div class="ficha-kpi">
        <span class="ficha-kpi-label">${etiqueta}</span>
        <span class="ficha-kpi-val">${f.resultado.toLocaleString("es")}${pct}</span>
      </div>`;
    })
    .filter(Boolean)
    .join("");

  return `${avisoHtml}
    <div class="ficha-encabezado">
      ${sub}
      <h3 class="ficha-titulo">${esc(nombre)}</h3>
      ${badge}
    </div>
    ${filasPartidos ? `<table class="ficha-tabla"><tbody>${filasPartidos}</tbody></table>` : '<p class="hint">Sin votos registrados por candidatura.</p>'}
    ${resumenItems ? `<div class="ficha-totales">${resumenItems}</div>` : ""}`;
}

function dibujarLeyenda(partidos) {
  leyenda.replaceChildren();
  if (!partidos.size) return;
  const titulo = document.createElement("p");
  titulo.className = "leyenda-titulo";
  titulo.textContent = "Fuerza más votada";
  leyenda.appendChild(titulo);

  const contenedor = document.createElement("div");
  contenedor.className = partidos.size > 5 ? "leyenda-grid" : "leyenda-lista";
  for (const [sigla, color] of partidos) {
    const col = hexColor(color, "77766E");
    const item = document.createElement("div");
    item.className = "leyenda-item";
    item.innerHTML = `<span class="leyenda-swatch${claseContrasteColor(col)}" style="background:#${col}"></span><span>${esc(sigla)}</span>`;
    contenedor.appendChild(item);
  }
  leyenda.appendChild(contenedor);
}

function dibujarSinDatos() {
  if (!leyenda.childElementCount) {
    const titulo = document.createElement("p");
    titulo.className = "leyenda-titulo";
    titulo.textContent = "Referencia";
    leyenda.appendChild(titulo);
  }
  leyenda.insertAdjacentHTML(
    "beforeend",
    '<div class="leyenda-item"><span class="leyenda-swatch" style="background:#B8B4A8"></span><span>Sin datos</span></div>'
  );
}

function tooltipHtml(nombre, u, g) {
  const etiqueta = g
    ? `${esc(g.sigla)} · ${g.pct == null ? g.resultado.toLocaleString("es") + " votos" : g.pct.toFixed(1) + "%"}`
    : u
      ? "Sin votos de candidaturas"
      : "Sin datos para esta elección";
  return `<strong>${esc(nombre)}</strong><br><span style="color:var(--muted)">${etiqueta}</span>`;
}

function vincularInteraccionPoligono(layer, u, nombre, g, leyendas) {
  if (g) leyendas.set(g.sigla, g.color);
  const htmlTip = tooltipHtml(nombre, u, g);
  layer.on("mouseover", (ev) => {
    layer.setStyle({ weight: selNivel.value === "municipio" ? 1.5 : 2.3 });
    tooltipCompartido.setContent(htmlTip).setLatLng(ev.latlng).openOn(map);
  });
  layer.on("mousemove", (ev) => {
    tooltipCompartido.setLatLng(ev.latlng);
  });
  layer.on("mouseout", () => {
    map.closeTooltip(tooltipCompartido);
    layer.setStyle({ weight: selNivel.value === "municipio" ? 0.75 : 1.4 });
  });
  layer.on("click", (ev) => {
    const html = detalleMapa(u, nombre);
    ficha.innerHTML = html;
    L.popup({ maxWidth: 340 }).setLatLng(ev.latlng).setContent(html).openOn(map);
  });
}

function vincularInteraccionPunto(layer, u, nombre, g, leyendas) {
  if (g) leyendas.set(g.sigla, g.color);
  const htmlTip = tooltipHtml(nombre, u, g);
  layer.on("mouseover", (ev) => {
    tooltipCompartido.setContent(htmlTip).setLatLng(ev.latlng).openOn(map);
  });
  layer.on("mouseout", () => {
    map.closeTooltip(tooltipCompartido);
  });
  layer.on("click", (ev) => {
    const html = detalleMapa(u, nombre);
    ficha.innerHTML = html;
    L.popup({ maxWidth: 340 }).setLatLng(ev.latlng).setContent(html).openOn(map);
  });
}

function renderizarEstadoFicha(mensaje, mostrarAccesos = false) {
  const e = eleccionActual();
  ficha.innerHTML = `<div class="ficha-estado">
    <p class="hint">${esc(mensaje)}</p>
    ${
      mostrarAccesos && e
        ? `<div class="ficha-acciones">
            <button type="button" class="btn-enlace btn-enlace-terracota" id="btn-ir-datos">Abrir en Datos →</button>
          </div>`
        : ""
    }
  </div>`;
  const btn = document.getElementById("btn-ir-datos");
  if (btn && e) {
    btn.onclick = () => activarVista("datos", { eleccion: e });
  }
}

async function cargarTodo(seleccion = null) {
  const turno = ++turnoMapa;
  const e = eleccionActual();
  const nivel = selNivel.value;

  if (!e) return;
  mapaEyebrow.textContent = [e.agrupacion, e.fecha].filter(Boolean).join(" · ");
  document.getElementById("titulo-mapa").textContent = e.proceso;

  if (!seleccion) limpiarBusqueda();
  map.closePopup();
  map.closeTooltip(tooltipCompartido);
  capas.clearLayers();
  limites = null;
  ultimoRadio = null;
  leyenda.replaceChildren();

  if (!nivel) {
    mapaProgreso.classList.add("oculto");
    renderizarEstadoFicha(
      "Esta elección no tiene geometrías mapeables (solo circunscripción o provincia). Podés consultar sus resultados completos en Datos.",
      true
    );
    return;
  }

  mapaProgreso.classList.remove("oculto");
  ficha.innerHTML = '<div class="estado-carga"><span class="spinner"></span><span>Cargando cartografía y resultados…</span></div>';

  try {
    const puntos = nivel === "recinto";
    const [unidades, geo, coords] = await Promise.all([
      nivelAtlas(e.id_sub_proceso, nivel),
      geografia(puntos ? "departamentos.geojson" : NIVEL_A_ARCHIVO[nivel]),
      puntos ? geografia("recinto_coords.json") : Promise.resolve(null)
    ]);
    if (turno !== turnoMapa) return;

    const leyendas = new Map();
    let vinculadas = 0;
    const esNoche = document.body.dataset.tema === "noche";
    const colorSinDatos = esNoche ? "#363530" : "#C9C5B9";

    limites = L.geoJSON(geo, {
      interactive: !puntos,
      onEachFeature(f, layer) {
        const u = puntos ? null : unidades.get(f.properties.cod_geografia_electoral);
        const g = ganador(u);
        if (u) vinculadas++;
        layer._sinDatos = !g;
        layer.setStyle({
          fill: !puntos,
          fillColor: g ? "#" + g.color : colorSinDatos
        });
        if (!puntos) vincularInteraccionPoligono(layer, u, f.properties.nombre, g, leyendas);
      }
    }).addTo(capas);

    if (nivel === "departamento") dibujarNombres(geo);

    if (puntos) {
      const zoom = map.getZoom();
      const radio = zoom >= 14 ? 7 : zoom >= 10 ? 5 : 3.5;
      ultimoRadio = radio;
      const trazo = esNoche ? "#141413" : "#FAF9F5";
      for (const u of unidades.values()) {
        const pos = coords[u.cod];
        if (!pos) continue;
        vinculadas++;
        const g = ganador(u);
        const layer = L.circleMarker(pos, {
          renderer: lienzoRecintos,
          radius: radio,
          weight: 1.1,
          color: trazo,
          fillColor: g ? "#" + g.color : colorSinDatos,
          fillOpacity: 0.94
        });
        vincularInteraccionPunto(layer, u, u.nombre, g, leyendas);
        capas.addLayer(layer);
      }
    }

    ajustarEscala(false);
    dibujarLeyenda(leyendas);
    if (!puntos && vinculadas < geo.features.length) dibujarSinDatos();

    if (!puntos && vinculadas < unidades.size) {
      const codigos = new Set(geo.features.map((f) => f.properties.cod_geografia_electoral));
      const lista = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `Resultados sin polígono (${unidades.size - vinculadas})`;
      lista.appendChild(summary);
      for (const u of unidades.values()) {
        if (codigos.has(u.cod)) continue;
        const boton = document.createElement("button");
        boton.type = "button";
        boton.className = "resultado-item";
        boton.textContent = u.nombre;
        boton.onclick = () => {
          map.closePopup();
          ficha.innerHTML = detalleMapa(u, u.nombre);
          ficha.scrollIntoView({ block: "nearest" });
        };
        lista.appendChild(boton);
      }
      leyenda.appendChild(lista);
    }

    if (seleccion?.votos) {
      const pos = coords?.[seleccion.cod];
      if (pos) {
        const html = detalleMapa(seleccion, seleccion.nombre);
        ficha.innerHTML = html;
        map.setView(pos, 16, { animate: false });
        L.popup({ maxWidth: 340 }).setLatLng(pos).setContent(html).openOn(map);
      } else {
        ficha.innerHTML = detalleMapa(seleccion, seleccion.nombre, "Este recinto no cuenta con coordenadas geográficas disponibles.");
      }
    } else if (!vinculadas) {
      renderizarEstadoFicha(
        "Sin ubicaciones coincidentes en el mapa para esta elección. Consultá el detalle completo en Datos.",
        true
      );
    } else {
      renderizarEstadoFicha(
        `${vinculadas.toLocaleString("es")} de ${unidades.size.toLocaleString("es")} unidades con ubicación. Hacé clic en el mapa para ver el desglose.`,
        false
      );
    }
  } catch (error) {
    if (turno === turnoMapa) {
      renderizarEstadoFicha("No se pudo cargar el mapa. Volvé a seleccionar la elección.", false);
    }
    console.error(error);
  } finally {
    if (turno === turnoMapa) mapaProgreso.classList.add("oculto");
  }
}

inputBuscar.addEventListener("input", () => resultadosBusqueda.replaceChildren());
async function ejecutarBusqueda() {
  const turno = turnoMapa;
  const texto = inputBuscar.value;
  if (texto.trim().length < 2) return;
  try {
    const recintos = await nivelAtlas(selSubproceso.value, "recinto");
    if (turno !== turnoMapa || texto !== inputBuscar.value) return;
    buscarEn(recintos, texto, resultadosBusqueda, (u) => {
      inputBuscar.value = u.nombre;
      selNivel.value = "recinto";
      cargarTodo(u);
    });
  } catch {
    if (turno === turnoMapa && texto === inputBuscar.value) {
      resultadosBusqueda.innerHTML = '<div class="resultado-vacio">No se pudieron cargar los recintos.</div>';
    }
  }
}

function dibujarNombres(geo) {
  const anclas = {
    "01": [-20.45, -63.85], "02": [-15.3, -68.05], "03": [-17.2, -65.65],
    "04": [-18.75, -67.65], "05": [-20.85, -66.95], "06": [-21.55, -63.95],
    "07": [-17.05, -61.45], "08": [-14.4, -65.32], "09": [-11.38, -67.35]
  };
  for (const f of geo.features) {
    const cod = f.properties.cod_geografia_electoral;
    const nombre = f.properties.nombre.toLocaleLowerCase("es");
    if (!anclas[cod]) continue;
    const marcador = L.marker(anclas[cod], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: "rotulo", iconSize: [104, 20], html: esc(nombre) })
    });
    capas.addLayer(marcador);
  }
}

async function initMapa() {
  elecciones = await catalogo;
  poblarAgrupaciones();

  selAgrupacion.addEventListener("change", () => {
    poblarProcesos();
    poblarSubprocesos();
    poblarNiveles();
    cargarTodo();
  });
  selProceso.addEventListener("change", () => {
    poblarSubprocesos();
    poblarNiveles();
    cargarTodo();
  });
  selSubproceso.addEventListener("change", () => {
    poblarNiveles();
    limpiarBusqueda();
    cargarTodo();
  });
  selNivel.addEventListener("change", () => cargarTodo());
  inputBuscar.addEventListener("input", debounce(ejecutarBusqueda, 220));

  poblarProcesos();
  poblarSubprocesos();
  poblarNiveles();
  await cargarTodo();
}

registrarVista("mapa", () => {
  requestAnimationFrame(() => map.invalidateSize());
});

initMapa().catch((err) => {
  console.error(err);
  renderizarEstadoFicha("No se pudo cargar el catálogo electoral. Recargá la página.", false);
});
