(() => {
  const vista = document.getElementById("vista-mapa");
  const [explorar, analizar] = document.querySelectorAll("#modo-geo button");
  const elemento = id => document.getElementById("rg-" + id);
  const eleccion = elemento("eleccion");
  const nivel = elemento("nivel");
  const perfil = elemento("perfil");
  const ayuda = elemento("ayuda");
  const explicacion = elemento("explicacion");
  const ELECCIONES = {
    "2025": { label: "la primera vuelta de 2025", municipio: 132, recinto: 132, social: true },
    "2020": { label: "las presidenciales de 2020", municipio: 107, recinto: 107, social: false },
    "2014": { label: "las presidenciales de 2014", municipio: 17, recinto: 17, social: false },
    "2009": { label: "las presidenciales de 2009", municipio: 82, recinto: 82, social: false },
    "2005": { label: "las presidenciales de 2005", municipio: 19, recinto: 19, social: false },
    "2002": {
      label: "las generales de 2002",
      labelRecinto: "diputados uninominales de 2002",
      municipio: 58,
      recinto: 79,
      social: false
    }
  };
  const SUBPROCESO_A_ANIO = {
    "132": "2025",
    "107": "2020",
    "17": "2014",
    "82": "2009",
    "19": "2005",
    "58": "2002",
    "79": "2002"
  };
  const PARTIDOS_2025 = ["PDC", "LIBRE", "UNIDAD", "AP", "APB SUMATE", "MAS-IPSP", "FP", "LYP ADN"];

  function ubicarAyuda() {
    if (!explicacion.matches(":popover-open")) return;
    const boton = ayuda.getBoundingClientRect();
    const panel = document.getElementById("regiones").getBoundingClientRect();
    const izquierda = panel.left - explicacion.offsetWidth - 12;
    const arriba = izquierda >= 12 ? boton.top - 16 : boton.top - explicacion.offsetHeight - 8;
    explicacion.style.left = Math.max(12, izquierda) + "px";
    explicacion.style.top = Math.max(12, Math.min(arriba, innerHeight - explicacion.offsetHeight - 12)) + "px";
  }
  explicacion.addEventListener("toggle", ubicarAyuda);
  window.addEventListener("resize", ubicarAyuda);
  document.getElementById("regiones").addEventListener("scroll", ubicarAyuda);

  function partidosActivos() {
    return datos?.parties || PARTIDOS_2025;
  }

  function explicarPerfil() {
    if (!datos) {
      elemento("variables").textContent = info.textContent;
      return;
    }
    const puntos = nivel.value === "recinto";
    const unidad = puntos ? "recinto" : "municipio";
    const cfg = ELECCIONES[eleccion.value];
    const nombreEleccion = (puntos && cfg.labelRecinto) ? cfg.labelRecinto : cfg.label;
    elemento("variables").textContent = perfil.value === "social"
      ? "Cada municipio pesa igual. Se comparan 120 indicadores de la selección Propuesta. El Censo 2024 aporta 37 de personas y 41 de vivienda, y el Atlas ODS aporta 42. Incluyen idioma, empleo, saneamiento y salud. Cada indicador se estandariza y recibe el mismo peso, sin aplicar PCA. Los votos solo se usan después para describir cada grupo."
      : `Cada ${unidad} pesa igual. Se comparan los porcentajes de votos válidos de ${nombreEleccion} para ${partidosActivos().join(", ")}. Dos lugares pueden tener el mismo ganador y quedar en grupos distintos porque se compara la distribución completa del voto.`;
  }

  const minimo = elemento("min");
  const cortes = elemento("cortes");
  const lista = elemento("lista");
  const detalle = elemento("detalle");
  const info = elemento("info");
  const colores = ["#22796f", "#e38b25", "#7759b7", "#ce4863", "#357ecc", "#90ab39",
    "#ae6b42", "#28abb4", "#cc71b9", "#e0bd2d", "#454b93", "#6c905d",
    "#8b3740", "#ed806b", "#587c90", "#986290"];
  const formato = valor => valor.toLocaleString("es-BO");
  const red = L.layerGroup();
  const renderer = L.canvas();
  const cache = new Map();
  let turno = 0;
  let datos;
  let unidades;
  let figuras = [];
  let grupos;
  let activo = null;

  function resaltar(indice, nombre = "") {
    activo = indice;
    const puntos = nivel.value === "recinto";
    figuras.forEach((figura, i) => {
      const grupo = grupos[i];
      const visible = activo === null || activo === grupo;
      figura.setStyle({
        fillColor: colores[grupo],
        fillOpacity: visible ? (puntos ? 0.95 : 0.78) : 0.1,
        color: visible ? "#fff" : "#999",
        opacity: visible ? 0.8 : 0.25,
        weight: puntos ? 0.45 : 0.8
      });
    });
    Array.from(lista.children).forEach((boton, i) => boton.setAttribute("aria-pressed", i === activo));
    if (indice === null) {
      detalle.textContent = "Elegí un grupo o una unidad del mapa para ver la votación.";
      return;
    }
    const partidos = partidosActivos();
    let validos = 0;
    let votos;
    if (datos.votes) {
      const sumas = Array(partidos.length).fill(0);
      datos.votes.forEach((fila, i) => {
        if (grupos[i] !== indice) return;
        for (let j = 0; j < fila.length; j++) {
          sumas[j] += fila[j];
          validos += fila[j];
        }
      });
      votos = partidos.map((p, j) => [p, sumas[j]]).sort((a, b) => b[1] - a[1]);
    } else {
      const totales = new Map();
      datos.codes.forEach((codigo, i) => {
        if (grupos[i] !== indice) return;
        for (const [sigla, voto] of unidades.get(codigo).votos) {
          totales.set(sigla, (totales.get(sigla) || 0) + voto.resultado);
        }
      });
      validos = totales.get("VALIDOS") || 0;
      votos = partidos.map(p => [p, totales.get(p) || 0]).sort((a, b) => b[1] - a[1]);
    }
    detalle.innerHTML = `<strong>Grupo ${indice + 1}</strong> · ${formato(validos)} válidos
      ${nombre ? `<p>Selección · ${esc(nombre)}</p>` : ""}
      ${votos.map(([p, v]) => `<div><span>${esc(p)}</span><b>${validos ? (100 * v / validos).toFixed(2).replace(".", ",") : "0,00"} %</b></div>`).join("")}`;
  }

  function actualizar() {
    explicarPerfil();
    if (!datos) {
      elemento("k").value = cortes.value;
      return;
    }
    const secuencia = datos.models[perfil.value][minimo.value];
    cortes.max = secuencia.length;
    if (Number(cortes.value) > secuencia.length) cortes.value = secuencia.length;
    elemento("k").value = cortes.value;
    grupos = secuencia[Number(cortes.value) - 1];
    const conteos = Array(Number(cortes.value)).fill(0);
    for (const grupo of grupos) conteos[grupo]++;
    lista.replaceChildren(...conteos.map((cantidad, i) => {
      const boton = document.createElement("button");
      boton.innerHTML = `<span style="background:${colores[i]}"></span>Grupo ${i + 1}<b>${formato(cantidad)}</b>`;
      boton.onclick = () => resaltar(activo === i ? null : i);
      return boton;
    }));
    resaltar(null);
  }

  function radio() {
    return Math.min(8, Math.max(3, map.getZoom() - 4));
  }

  map.on("zoomend", () => {
    if (datos && nivel.value === "recinto") figuras.forEach(f => f.setRadius(radio()));
  });

  async function cargar() {
    const solicitud = ++turno;
    const tipo = nivel.value;
    const puntos = tipo === "recinto";
    const cfg = ELECCIONES[eleccion.value];
    const id = cfg[tipo];
    const clave = `${id}-${tipo}`;
    datos = null;
    unidades = null;
    red.clearLayers();
    lista.replaceChildren();
    detalle.replaceChildren();
    elemento("metodo").textContent = "";
    info.textContent = "Cargando grupos…";
    const admiteSocial = !puntos && cfg.social;
    perfil.options[1].disabled = !admiteSocial;
    if (!admiteSocial) perfil.value = "voto";
    explicarPerfil();
    const anterior = minimo.value;
    minimo.replaceChildren(...(puntos ? [1, 25, 100] : [1, 5, 10]).map(n => new Option(n, n)));
    minimo.value = [...minimo.options].some(o => o.value === anterior) ? anterior : minimo.options[1].value;
    try {
      if (!cache.has(clave)) {
        cache.set(clave, recurso(`datos/skater-${id}-${tipo}.json`).then(r => r.json()).catch(error => {
          cache.delete(clave);
          throw error;
        }));
      }
      const modelo = await cache.get(clave);
      if (solicitud !== turno) return;
      const embebido = Boolean(modelo.coords && modelo.votes && modelo.names);
      let votos = null;
      let geo = null;
      if (!embebido) {
        [votos, geo] = await Promise.all([
          nivelAtlas(id, tipo),
          geografia(puntos ? "recinto_coords.json" : "municipios.geojson")
        ]);
        if (solicitud !== turno) return;
      }
      unidades = votos;
      const formas = (!puntos && geo) ? new Map(geo.features.map(f => [f.properties.cod_geografia_electoral, f])) : null;
      figuras = modelo.codes.map((codigo, i) => {
        const nombre = embebido ? modelo.names[i] : votos.get(codigo).nombre;
        const coord = embebido ? modelo.coords[i] : (puntos ? geo[codigo] : null);
        const figura = puntos
          ? L.circleMarker(coord, { radius: radio(), renderer })
          : L.geoJSON(formas.get(codigo)).getLayers()[0];
        figura.bindTooltip(() => `${esc(nombre)} · Grupo ${grupos[i] + 1}`, { sticky: true });
        figura.on("click", () => {
          resaltar(grupos[i], nombre);
          document.getElementById("regiones").open = true;
          detalle.scrollIntoView({ block: "nearest" });
        });
        return figura.addTo(red);
      });
      datos = modelo;
      const sinVotos = modelo.no_votes ?? (puntos && id === 132 ? 1 : 0);
      const faltantes = [];
      if (modelo.missing) faltantes.push(`${formato(modelo.missing)} sin ${puntos ? "coordenadas" : "polígono"}`);
      if (sinVotos) faltantes.push(`${formato(sinVotos)} sin votos válidos`);
      info.textContent = `${formato(modelo.codes.length)} de ${formato(modelo.total)} ${puntos ? "recintos" : "municipios"}${faltantes.length ? ` · ${faltantes.join(" y ")}` : ""}`;
      const vecindad = puntos
        ? "Ocho vecinos próximos y conexiones de distancia mínima. La proximidad entre recintos es aproximada."
        : `Vértices compartidos y ${modelo.bridges.length} enlaces por cercanía entre componentes aislados.${admiteSocial ? " El perfil social usa 120 indicadores estandarizados del INE y Atlas ODS." : ""}`;
      const nota = modelo.note ? ` ${modelo.note}` : "";
      elemento("metodo").textContent = `${vecindad} SKATER corta el árbol de mínima distancia para reducir la variación interna. El perfil electoral usa porcentajes sobre válidos. Cada unidad pesa igual. Los porcentajes de grupo se calculan sumando votos.${nota}`;
      actualizar();
    } catch (error) {
      if (solicitud !== turno) return;
      red.clearLayers();
      datos = null;
      info.textContent = "Error al cargar los grupos. Volvé a elegir la unidad.";
      explicarPerfil();
      console.error(error);
    }
  }

  function modo(analitico) {
    if (analitico === vista.classList.contains("regional")) return;
    vista.classList.toggle("regional", analitico);
    explorar.setAttribute("aria-pressed", !analitico);
    analizar.setAttribute("aria-pressed", analitico);
    map.closeTooltip(tooltipCompartido);
    map.closePopup();
    if (analitico) {
      capas.remove();
      red.addTo(map);
      const anioActual = SUBPROCESO_A_ANIO[selSubproceso.value];
      if (anioActual) eleccion.value = anioActual;
      nivel.value = selNivel.value === "recinto" ? "recinto" : "municipio";
      cargar();
    } else {
      turno++;
      datos = null;
      red.clearLayers();
      red.remove();
      capas.addTo(map);
      ajustarEscala(true);
    }
    map.invalidateSize({ animate: false });
  }

  explorar.onclick = () => modo(false);
  analizar.onclick = () => modo(true);
  eleccion.onchange = cargar;
  nivel.onchange = cargar;
  perfil.onchange = minimo.onchange = actualizar;
  cortes.oninput = actualizar;
})();
