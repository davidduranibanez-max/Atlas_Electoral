(() => {
  const vista = document.getElementById("vista-mapa");
  const [explorar, analizar] = document.querySelectorAll("#modo-geo button");
  const elemento = id => document.getElementById("rg-" + id);
  const nivel = elemento("nivel");
  const perfil = elemento("perfil");
  const ayuda = elemento("ayuda");
  const explicacion = elemento("explicacion");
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

  function explicarPerfil() {
    const unidad = nivel.value === "recinto" ? "recinto" : "municipio";
    elemento("variables").textContent = perfil.value === "social"
      ? "Cada municipio pesa igual. Se comparan 120 indicadores de la selección Propuesta. El Censo 2024 aporta 37 de personas y 41 de vivienda, y el Atlas ODS aporta 42. Incluyen idioma, empleo, saneamiento y salud. Cada indicador se estandariza y recibe el mismo peso, sin aplicar PCA. Los votos solo se usan después para describir cada grupo."
      : `Cada ${unidad} pesa igual. Se comparan los porcentajes de votos válidos de la primera vuelta de 2025 para ${partidos.join(", ")}. Dos lugares pueden tener el mismo ganador y quedar en grupos distintos porque se compara la distribución completa del voto.`;
  }
  const minimo = elemento("min");
  const cortes = elemento("cortes");
  const lista = elemento("lista");
  const detalle = elemento("detalle");
  const info = elemento("info");
  const colores = ["#22796f", "#e38b25", "#7759b7", "#ce4863", "#357ecc", "#90ab39",
    "#ae6b42", "#28abb4", "#cc71b9", "#e0bd2d", "#454b93", "#6c905d",
    "#8b3740", "#ed806b", "#587c90", "#986290"];
  const partidos = ["PDC", "LIBRE", "UNIDAD", "AP", "APB SUMATE", "MAS-IPSP", "FP", "LYP ADN"];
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
    const totales = new Map();
    datos.codes.forEach((codigo, i) => {
      if (grupos[i] !== indice) return;
      for (const [sigla, voto] of unidades.get(codigo).votos) {
        totales.set(sigla, (totales.get(sigla) || 0) + voto.resultado);
      }
    });
    const validos = totales.get("VALIDOS");
    const votos = partidos.map(p => [p, totales.get(p) || 0]).sort((a, b) => b[1] - a[1]);
    detalle.innerHTML = `<strong>Grupo ${indice + 1}</strong> · ${formato(validos)} válidos
      ${nombre ? `<p>Selección · ${esc(nombre)}</p>` : ""}
      ${votos.map(([p, v]) => `<div><span>${p}</span><b>${(100 * v / validos).toFixed(2).replace(".", ",")} %</b></div>`).join("")}`;
  }

  function actualizar() {
    explicarPerfil();
    elemento("k").value = cortes.value;
    if (!datos) return;
    grupos = datos.models[perfil.value][minimo.value][Number(cortes.value) - 1];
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
    datos = null;
    red.clearLayers();
    lista.replaceChildren();
    detalle.replaceChildren();
    elemento("metodo").textContent = "";
    info.textContent = "Cargando grupos…";
    perfil.options[1].disabled = puntos;
    if (puntos) perfil.value = "voto";
    explicarPerfil();
    const anterior = minimo.value;
    minimo.replaceChildren(...(puntos ? [1, 25, 100] : [1, 5, 10]).map(n => new Option(n, n)));
    minimo.value = [...minimo.options].some(o => o.value === anterior) ? anterior : minimo.options[1].value;
    try {
      if (!cache.has(tipo)) {
        cache.set(tipo, recurso(`datos/skater-132-${tipo}.json`).then(r => r.json()).catch(error => {
          cache.delete(tipo);
          throw error;
        }));
      }
      const [modelo, votos, geo] = await Promise.all([
        cache.get(tipo), nivelAtlas(132, tipo), geografia(puntos ? "recinto_coords.json" : "municipios.geojson")
      ]);
      if (solicitud !== turno) return;
      unidades = votos;
      const formas = puntos ? null : new Map(geo.features.map(f => [f.properties.cod_geografia_electoral, f]));
      figuras = modelo.codes.map((codigo, i) => {
        const nombre = votos.get(codigo).nombre;
        const figura = puntos
          ? L.circleMarker(geo[codigo], { radius: radio(), renderer })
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
      info.textContent = `${formato(modelo.codes.length)} de ${formato(modelo.total)} ${puntos ? "recintos" : "municipios"} · ${modelo.missing} sin ${puntos ? "coordenadas y 1 sin votos válidos" : "polígono"}`;
      const vecindad = puntos
        ? "Ocho vecinos próximos y conexiones de distancia mínima. La proximidad entre recintos es aproximada."
        : `Vértices compartidos y ${modelo.bridges.length} enlaces por cercanía entre componentes aislados. El perfil social usa 120 indicadores estandarizados del INE y Atlas ODS.`;
      elemento("metodo").textContent = `${vecindad} SKATER corta el árbol de mínima distancia para reducir la variación interna. El perfil electoral usa porcentajes sobre válidos. Cada unidad pesa igual. Los porcentajes de grupo se calculan sumando votos.`;
      actualizar();
    } catch (error) {
      if (solicitud !== turno) return;
      red.clearLayers();
      datos = null;
      info.textContent = "Error al cargar los grupos. Volvé a elegir la unidad.";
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
  nivel.onchange = cargar;
  perfil.onchange = minimo.onchange = actualizar;
  cortes.oninput = actualizar;
})();
