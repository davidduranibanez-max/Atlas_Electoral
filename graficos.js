/* ==========================================================================
   Motor de gráficos interactivos estilo ChatGPT (SVG + Canvas PNG + Touch)
   - Crosshair fluido (mouse + táctil) con puntos activos y tooltip flotante
   - Zoom interactivo por arrastre horizontal (brush) + doble clic para reset
   - Leyenda interactiva en píldoras (clic alterna, hover destaca serie)
   - Botones de pantalla completa y descarga en PNG Retina (2x)
   ========================================================================== */

const SVG_NS = "http://www.w3.org/2000/svg";

function iconoExpandir() {
  return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
}

function iconoContraer() {
  return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
}

function iconoDescargar() {
  return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
}

function iconoReset() {
  return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
}

/* Convierte un SVG interactivo en imagen PNG 2x con fondo, título y leyenda */
function exportarSvgAPng(svgEl, titulo, subtitulo, nombreArchivo) {
  if (!svgEl) return;
  const estilos = getComputedStyle(document.body);
  const bg = estilos.getPropertyValue("--surface").trim() || "#FFFFFF";
  const ink = estilos.getPropertyValue("--text").trim() || "#141413";
  const muted = estilos.getPropertyValue("--muted").trim() || "#6E6D67";
  const border = estilos.getPropertyValue("--border").trim() || "#E4E1D6";
  const borderStrong = estilos.getPropertyValue("--border-strong").trim() || "#CECAC0";

  const vb = svgEl.viewBox.baseVal;
  const svgW = vb?.width || svgEl.clientWidth || 720;
  const svgH = vb?.height || svgEl.clientHeight || 340;

  const clon = svgEl.cloneNode(true);
  clon.setAttribute("xmlns", SVG_NS);
  clon.setAttribute("width", String(svgW));
  clon.setAttribute("height", String(svgH));
  // Ocultar capas efímeras de interacción
  clon.querySelectorAll(".cgpt-ephemeral").forEach((n) => n.remove());
  // Incrustar variables CSS básicas para que se renderice fiel fuera del DOM
  const styleTag = document.createElementNS(SVG_NS, "style");
  styleTag.textContent = `
    .cgpt-grid { stroke: ${border}; stroke-width: 1; stroke-dasharray: 3 4; }
    .cgpt-axis { stroke: ${borderStrong}; stroke-width: 1; }
    .cgpt-tick { fill: ${muted}; font: 11px "Inter", -apple-system, sans-serif; }
    .cgpt-bar-label { fill: ${ink}; font: 500 12.5px "Inter", -apple-system, sans-serif; }
    .cgpt-bar-val { fill: ${ink}; font: 500 11.5px "JetBrains Mono", monospace; }
    .cgpt-bar-sub { fill: ${muted}; font: 11px "JetBrains Mono", monospace; }
  `;
  clon.insertBefore(styleTag, clon.firstChild);

  const xml = new XMLSerializer().serializeToString(clon);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const img = new Image();
  img.onload = () => {
    const padX = 28, padTop = 64, padBottom = 24;
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = (svgW + padX * 2) * scale;
    canvas.height = (svgH + padTop + padBottom) * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, svgW + padX * 2, svgH + padTop + padBottom);

    ctx.fillStyle = ink;
    ctx.font = '500 18px Georgia, "Times New Roman", serif';
    ctx.fillText(titulo || "Atlas Electoral · Bolivia", padX, 32);

    if (subtitulo) {
      ctx.fillStyle = muted;
      ctx.font = '400 12px -apple-system, "Segoe UI", sans-serif';
      ctx.fillText(subtitulo, padX, 50);
    }

    ctx.drawImage(img, padX, padTop, svgW, svgH);
    URL.revokeObjectURL(url);

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = (nombreArchivo || "grafico-atlas") + ".png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

/* Modal / expansión a pantalla completa estilo ChatGPT */
function alternarExpandirTarjeta(card, btn) {
  const expandida = card.classList.toggle("cgpt-expandida");
  btn.innerHTML = expandida ? iconoContraer() : iconoExpandir();
  btn.title = expandida ? "Salir de pantalla completa (Esc)" : "Ampliar gráfico";
  btn.setAttribute("aria-label", btn.title);
  document.body.classList.toggle("cgpt-modal-abierto", expandida);
}

window.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;
  const abierta = document.querySelector(".cgpt-chart-card.cgpt-expandida");
  if (!abierta) return;
  const btn = abierta.querySelector(".cgpt-btn-expandir");
  if (btn) alternarExpandirTarjeta(abierta, btn);
});

/* Posicionamiento inteligente de tooltip flotante dentro de la tarjeta */
function posicionarTooltip(tooltip, hostRect, px, py) {
  tooltip.classList.add("visible");
  const tw = tooltip.offsetWidth || 180;
  const th = tooltip.offsetHeight || 90;
  const margen = 14;
  let left = px + margen;
  if (left + tw > hostRect.width - 8) left = px - tw - margen;
  if (left < 8) left = 8;
  let top = py - th / 2;
  if (top < 8) top = 8;
  if (top + th > hostRect.height - 8) top = Math.max(8, hostRect.height - th - 8);
  tooltip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
}

/* ==========================================================================
   1. GRÁFICO INTERACTIVO DE CURVAS / ÁREAS (Distribución y Configuración de poder)
   ========================================================================== */
function montarGraficoCurvas(contenedor, config) {
  const {
    idGrafico,
    titulo,
    subtitulo,
    notaPie,
    partidos,
    colores,
    nombres,
    series,
    seleccion,
    onCambioSeleccion,
    modo = "linea", // "linea" | "area"
    totalUnidades = 0,
    etiquetaUnidadPl = "unidades",
    sufijo = "%",
    maxFijo = null,
    ejeReferencia = null
  } = config;

  const estado = {
    zoomInicio: 0,
    zoomFin: 1,
    destacado: null,
    arrastrando: false,
    arrastreX0: 0
  };

  contenedor.innerHTML = "";
  const card = document.createElement("section");
  card.className = "cgpt-chart-card";
  card.innerHTML = `
    <div class="cgpt-chart-head">
      <div class="cgpt-chart-titles">
        <h3 class="cgpt-chart-title">${esc(titulo)}</h3>
        ${subtitulo ? `<p class="cgpt-chart-sub">${esc(subtitulo)}</p>` : ""}
      </div>
      <div class="cgpt-chart-actions">
        <button type="button" class="cgpt-icon-btn cgpt-btn-reset oculto" title="Restablecer zoom">
          ${iconoReset()}<span>Restablecer</span>
        </button>
        <button type="button" class="cgpt-icon-btn cgpt-btn-png" title="Descargar PNG" aria-label="Descargar PNG">
          ${iconoDescargar()}
        </button>
        <button type="button" class="cgpt-icon-btn cgpt-btn-expandir" title="Ampliar gráfico" aria-label="Ampliar gráfico">
          ${iconoExpandir()}
        </button>
      </div>
    </div>
    <div class="cgpt-legend" role="group" aria-label="Fuerzas visibles"></div>
    <div class="cgpt-stage">
      <div class="cgpt-svg-host"></div>
      <div class="cgpt-tooltip" aria-hidden="true"></div>
    </div>
    <div class="cgpt-chart-foot">
      <p class="cgpt-foot-note">${esc(notaPie || "")}</p>
      <span class="cgpt-foot-tip">Arrastrá para hacer zoom · Doble clic para restablecer</span>
    </div>
  `;
  contenedor.appendChild(card);

  const legendEl = card.querySelector(".cgpt-legend");
  const stageEl = card.querySelector(".cgpt-stage");
  const hostEl = card.querySelector(".cgpt-svg-host");
  const tooltipEl = card.querySelector(".cgpt-tooltip");
  const btnReset = card.querySelector(".cgpt-btn-reset");
  const btnPng = card.querySelector(".cgpt-btn-png");
  const btnExpandir = card.querySelector(".cgpt-btn-expandir");

  btnExpandir.addEventListener("click", () => alternarExpandirTarjeta(card, btnExpandir));
  btnPng.addEventListener("click", () => {
    const svg = hostEl.querySelector("svg");
    exportarSvgAPng(svg, titulo, subtitulo, normalizar(titulo).replace(/[^a-z0-9]+/g, "-").slice(0, 48));
  });
  btnReset.addEventListener("click", () => {
    estado.zoomInicio = 0;
    estado.zoomFin = 1;
    dibujarSvg();
  });

  function renderLeyenda() {
    legendEl.innerHTML = "";
    for (const sigla of partidos) {
      const activa = seleccion.has(sigla);
      const col = hexColor(colores[sigla], "6E6D67");
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "cgpt-pill" + (activa ? " activa" : "");
      pill.dataset.sigla = sigla;
      pill.title = `${nombres?.[sigla] || sigla} — Clic para ${activa ? "ocultar" : "mostrar"}`;
      pill.innerHTML = `<span class="cgpt-pill-dot${claseContrasteColor(col)}" style="background:#${col}"></span><span>${esc(sigla)}</span>`;
      pill.addEventListener("click", () => {
        if (seleccion.has(sigla)) seleccion.delete(sigla);
        else seleccion.add(sigla);
        if (onCambioSeleccion) onCambioSeleccion();
        renderLeyenda();
        dibujarSvg();
      });
      pill.addEventListener("mouseenter", () => {
        if (!seleccion.has(sigla)) return;
        estado.destacado = sigla;
        aplicarSpotlight();
      });
      pill.addEventListener("mouseleave", () => {
        estado.destacado = null;
        aplicarSpotlight();
      });
      legendEl.appendChild(pill);
    }
  }

  function aplicarSpotlight() {
    const svg = hostEl.querySelector("svg");
    if (!svg) return;
    svg.querySelectorAll("[data-series]").forEach((el) => {
      const s = el.dataset.series;
      if (!estado.destacado) {
        el.classList.remove("cgpt-dim", "cgpt-hot");
      } else if (s === estado.destacado) {
        el.classList.remove("cgpt-dim");
        el.classList.add("cgpt-hot");
      } else {
        el.classList.remove("cgpt-hot");
        el.classList.add("cgpt-dim");
      }
    });
  }

  function dibujarSvg() {
    const visibles = partidos.filter((p) => seleccion.has(p));
    const zoomActivo = estado.zoomInicio > 0.001 || estado.zoomFin < 0.999;
    btnReset.classList.toggle("oculto", !zoomActivo);
    tooltipEl.classList.remove("visible");

    if (!visibles.length) {
      hostEl.innerHTML = '<div class="cgpt-empty">Activá al menos una fuerza en las píldoras de arriba para ver su curva.</div>';
      return;
    }

    const refKey = visibles[0];
    const serieRef = series[refKey] || [];
    const totalPts = serieRef.length;
    if (totalPts < 2) {
      hostEl.innerHTML = '<div class="cgpt-empty">No hay suficientes unidades para trazar esta curva.</div>';
      return;
    }

    const i0 = Math.max(0, Math.floor(estado.zoomInicio * (totalPts - 1)));
    const i1 = Math.min(totalPts - 1, Math.max(i0 + 1, Math.ceil(estado.zoomFin * (totalPts - 1))));
    const spanPts = i1 - i0;

    let maxVal = maxFijo != null ? maxFijo : 10;
    if (maxFijo == null) {
      maxVal = 5;
      for (const p of visibles) {
        const arr = series[p] || [];
        for (let i = i0; i <= i1; i++) {
          if (arr[i] > maxVal) maxVal = arr[i];
        }
      }
      if (sufijo === "%") {
        maxVal = Math.min(100, Math.max(10, Math.ceil(maxVal / 10) * 10));
      } else {
        const mag = Math.pow(10, Math.floor(Math.log10(maxVal || 10)));
        maxVal = Math.ceil(maxVal / (mag / 2)) * (mag / 2);
      }
    }

    const W = 760, H = 330, PAD_L = 50, PAD_R = 16, PAD_T = 18, PAD_B = 34;
    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;

    const xDe = (idx) => PAD_L + ((idx - i0) / spanPts) * plotW;
    const yDe = (v) => PAD_T + plotH - (Math.min(Math.max(v, 0), maxVal) / maxVal) * plotH;

    const uid = `${idGrafico}-${Math.random().toString(36).slice(2, 7)}`;

    // Gradientes suaves estilo ChatGPT
    const defs = visibles
      .map((sigla, k) => {
        const trazo = colorTrazoGrafico(colores[sigla]);
        const opTop = modo === "area" ? 0.36 : 0.16;
        return `<linearGradient id="${uid}-g-${k}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#${trazo}" stop-opacity="${opTop}" />
          <stop offset="100%" stop-color="#${trazo}" stop-opacity="0.01" />
        </linearGradient>`;
      })
      .join("");

    // Grilla Y minimalista
    const gridY = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const y = PAD_T + plotH * (1 - t);
        const val = Math.round(maxVal * t);
        return `<line class="${t === 0 ? "cgpt-axis" : "cgpt-grid"}" x1="${PAD_L}" y1="${y.toFixed(1)}" x2="${W - PAD_R}" y2="${y.toFixed(1)}" />
                <text class="cgpt-tick" x="${PAD_L - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${val.toLocaleString("es")}${sufijo}</text>`;
      })
      .join("");

    // Ticks eje X (percentiles reales dentro del rango de zoom)
    const ticksX = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const x = PAD_L + plotW * t;
        const fracGlobal = (i0 + t * spanPts) / (totalPts - 1);
        const pctTxt = Math.round(fracGlobal * 100) + "%";
        const anchor = t === 0 ? "start" : t === 1 ? "end" : "middle";
        return `<text class="cgpt-tick" x="${x.toFixed(1)}" y="${H - 10}" text-anchor="${anchor}">${t === 0 && !zoomActivo ? "Mayor" : t === 1 && !zoomActivo ? "Menor" : pctTxt}</text>`;
      })
      .join("");

    // Paths de área y línea
    const capasSeries = visibles
      .map((sigla, k) => {
        const arr = series[sigla] || [];
        const trazo = colorTrazoGrafico(colores[sigla]);
        const coords = [];
        for (let i = i0; i <= i1; i++) {
          coords.push(`${xDe(i).toFixed(1)},${yDe(arr[i] ?? 0).toFixed(1)}`);
        }
        const lineD = "M " + coords.join(" L ");
        const areaD = `${lineD} L ${xDe(i1).toFixed(1)},${yDe(0).toFixed(1)} L ${xDe(i0).toFixed(1)},${yDe(0).toFixed(1)} Z`;
        const mostrarArea = modo === "area" || visibles.length <= 3;
        return `<g class="cgpt-series-group" data-series="${esc(sigla)}">
          ${mostrarArea ? `<path class="cgpt-area" d="${areaD}" fill="url(#${uid}-g-${k})" />` : ""}
          <path class="cgpt-line" d="${lineD}" fill="none" stroke="#${trazo}" stroke-width="${modo === "area" ? 2 : 2.3}" stroke-linejoin="round" stroke-linecap="round" />
        </g>`;
      })
      .join("");

    // Puntos activos efímeros para el crosshair
    const dotsHtml = visibles
      .map((sigla) => {
        const col = hexColor(colores[sigla], "6E6D67");
        return `<circle class="cgpt-active-dot" data-dot="${esc(sigla)}" r="5" cx="-20" cy="-20" fill="#${col}" stroke="var(--surface)" stroke-width="2.2" />`;
      })
      .join("");

    hostEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="cgpt-svg" role="img" aria-label="${esc(titulo)}">
      <defs>${defs}</defs>
      ${gridY}
      ${ticksX}
      <g class="cgpt-series-layer">${capasSeries}</g>
      <g class="cgpt-ephemeral cgpt-overlay" style="display:none">
        <line class="cgpt-crosshair" x1="0" y1="${PAD_T}" x2="0" y2="${PAD_T + plotH}" />
        ${dotsHtml}
      </g>
      <rect class="cgpt-ephemeral cgpt-brush" x="0" y="${PAD_T}" width="0" height="${plotH}" style="display:none" />
      <rect class="cgpt-hit-area" x="${PAD_L}" y="${PAD_T}" width="${plotW}" height="${plotH}" fill="transparent" />
    </svg>`;

    const svg = hostEl.querySelector("svg");
    const overlay = svg.querySelector(".cgpt-overlay");
    const crosshair = svg.querySelector(".cgpt-crosshair");
    const brushRect = svg.querySelector(".cgpt-brush");
    const hitArea = svg.querySelector(".cgpt-hit-area");
    const dots = new Map();
    svg.querySelectorAll(".cgpt-active-dot").forEach((c) => dots.set(c.dataset.dot, c));

    function svgXDesdeEvento(ev) {
      const rect = svg.getBoundingClientRect();
      const clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
      const clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const clampedX = Math.max(PAD_L, Math.min(W - PAD_R, svgX));
      return { svgX: clampedX, relX: clientX - rect.left, relY: clientY - rect.top, rect };
    }

    function actualizarHover(ev) {
      const { svgX, relX, relY, rect } = svgXDesdeEvento(ev);
      if (estado.arrastrando) {
        const xMin = Math.min(estado.arrastreX0, svgX);
        const w = Math.abs(svgX - estado.arrastreX0);
        brushRect.style.display = w > 4 ? "" : "none";
        brushRect.setAttribute("x", xMin.toFixed(1));
        brushRect.setAttribute("width", w.toFixed(1));
        overlay.style.display = "none";
        tooltipEl.classList.remove("visible");
        return;
      }

      const fracLocal = (svgX - PAD_L) / plotW;
      const idx = Math.round(i0 + fracLocal * spanPts);
      const cx = xDe(idx);

      overlay.style.display = "";
      crosshair.setAttribute("x1", cx.toFixed(1));
      crosshair.setAttribute("x2", cx.toFixed(1));

      const filasTip = visibles
        .map((sigla) => {
          const v = series[sigla]?.[idx] ?? 0;
          const dot = dots.get(sigla);
          if (dot) {
            dot.setAttribute("cx", cx.toFixed(1));
            dot.setAttribute("cy", yDe(v).toFixed(1));
          }
          return { sigla, val: v, col: hexColor(colores[sigla], "6E6D67") };
        })
        .sort((a, b) => b.val - a.val);

      const fracGlobal = idx / (totalPts - 1);
      const rangoUnidad = Math.max(1, Math.min(totalUnidades || totalPts, Math.round(fracGlobal * (totalUnidades || totalPts - 1)) + 1));
      const pctPos = (fracGlobal * 100).toFixed(1);
      const cabecera = ejeReferencia
        ? `Posición #${rangoUnidad.toLocaleString("es")} de ${(totalUnidades || totalPts).toLocaleString("es")} · Top ${pctPos}% (${esc(ejeReferencia)})`
        : `Posición #${rangoUnidad.toLocaleString("es")} de ${(totalUnidades || totalPts).toLocaleString("es")} · Percentil ${pctPos}%`;

      tooltipEl.innerHTML = `<div class="cgpt-tip-head">${cabecera}</div>
        <div class="cgpt-tip-rows">
          ${filasTip
            .map(
              (f) => `<div class="cgpt-tip-row">
                <span class="cgpt-tip-name"><span class="cgpt-tip-dot${claseContrasteColor(f.col)}" style="background:#${f.col}"></span>${esc(f.sigla)}</span>
                <span class="cgpt-tip-val">${sufijo === "%" ? f.val.toFixed(1) + "%" : Math.round(f.val).toLocaleString("es") + " v."}</span>
              </div>`
            )
            .join("")}
        </div>`;

      posicionarTooltip(tooltipEl, stageEl.getBoundingClientRect(), relX, relY);
    }

    function ocultarHover() {
      if (estado.arrastrando) return;
      overlay.style.display = "none";
      tooltipEl.classList.remove("visible");
    }

    hitArea.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "touch") {
        actualizarHover(ev);
        return;
      }
      estado.arrastrando = true;
      estado.arrastreX0 = svgXDesdeEvento(ev).svgX;
      hitArea.setPointerCapture?.(ev.pointerId);
    });

    hitArea.addEventListener("pointermove", (ev) => actualizarHover(ev));

    hitArea.addEventListener("pointerup", (ev) => {
      if (!estado.arrastrando) return;
      estado.arrastrando = false;
      brushRect.style.display = "none";
      const xEnd = svgXDesdeEvento(ev).svgX;
      const dist = Math.abs(xEnd - estado.arrastreX0);
      if (dist > 14) {
        const a = Math.min(estado.arrastreX0, xEnd);
        const b = Math.max(estado.arrastreX0, xEnd);
        const f0 = (a - PAD_L) / plotW;
        const f1 = (b - PAD_L) / plotW;
        const nuevoInicio = estado.zoomInicio + f0 * (estado.zoomFin - estado.zoomInicio);
        const nuevoFin = estado.zoomInicio + f1 * (estado.zoomFin - estado.zoomInicio);
        if (nuevoFin - nuevoInicio > 0.015) {
          estado.zoomInicio = Math.max(0, nuevoInicio);
          estado.zoomFin = Math.min(1, nuevoFin);
          dibujarSvg();
        }
      }
    });

    hitArea.addEventListener("pointerleave", ocultarHover);
    hitArea.addEventListener("dblclick", () => {
      if (estado.zoomInicio > 0 || estado.zoomFin < 1) {
        estado.zoomInicio = 0;
        estado.zoomFin = 1;
        dibujarSvg();
      }
    });

    aplicarSpotlight();
  }

  renderLeyenda();
  dibujarSvg();
}

/* ==========================================================================
   2. GRÁFICO INTERACTIVO DE BARRAS HORIZONTALES (Desviación típica y Datos)
   ========================================================================== */
function montarGraficoBarras(contenedor, config) {
  const {
    titulo,
    subtitulo,
    items, // [{ sigla, nombre, valor, secundario, color, etiquetaValor, etiquetaSecundaria, tooltipLineas }]
    sufijo = "%",
    etiquetaOrdenPrimario = null,
    etiquetaOrdenSecundario = null
  } = config;

  let ordenarPor = "primario";
  contenedor.innerHTML = "";

  const card = document.createElement("section");
  card.className = "cgpt-chart-card";
  const tieneOrden = Boolean(etiquetaOrdenPrimario && etiquetaOrdenSecundario);

  card.innerHTML = `
    <div class="cgpt-chart-head">
      <div class="cgpt-chart-titles">
        <h3 class="cgpt-chart-title">${esc(titulo)}</h3>
        ${subtitulo ? `<p class="cgpt-chart-sub">${esc(subtitulo)}</p>` : ""}
      </div>
      <div class="cgpt-chart-actions">
        ${
          tieneOrden
            ? `<div class="cgpt-mini-toggle" role="group" aria-label="Ordenar barras">
                <button type="button" class="cgpt-mini-btn activo" data-orden="primario">${esc(etiquetaOrdenPrimario)}</button>
                <button type="button" class="cgpt-mini-btn" data-orden="secundario">${esc(etiquetaOrdenSecundario)}</button>
              </div>`
            : ""
        }
        <button type="button" class="cgpt-icon-btn cgpt-btn-png" title="Descargar PNG" aria-label="Descargar PNG">
          ${iconoDescargar()}
        </button>
        <button type="button" class="cgpt-icon-btn cgpt-btn-expandir" title="Ampliar gráfico" aria-label="Ampliar gráfico">
          ${iconoExpandir()}
        </button>
      </div>
    </div>
    <div class="cgpt-stage">
      <div class="cgpt-svg-host"></div>
      <div class="cgpt-tooltip" aria-hidden="true"></div>
    </div>
  `;
  contenedor.appendChild(card);

  const stageEl = card.querySelector(".cgpt-stage");
  const hostEl = card.querySelector(".cgpt-svg-host");
  const tooltipEl = card.querySelector(".cgpt-tooltip");
  const btnPng = card.querySelector(".cgpt-btn-png");
  const btnExpandir = card.querySelector(".cgpt-btn-expandir");

  btnExpandir.addEventListener("click", () => alternarExpandirTarjeta(card, btnExpandir));
  btnPng.addEventListener("click", () => {
    const svg = hostEl.querySelector("svg");
    exportarSvgAPng(svg, titulo, subtitulo, normalizar(titulo).replace(/[^a-z0-9]+/g, "-").slice(0, 48));
  });

  if (tieneOrden) {
    card.querySelectorAll(".cgpt-mini-btn").forEach((b) => {
      b.addEventListener("click", () => {
        ordenarPor = b.dataset.orden;
        card.querySelectorAll(".cgpt-mini-btn").forEach((x) => x.classList.toggle("activo", x === b));
        dibujar();
      });
    });
  }

  function dibujar() {
    const ordenados = [...items].sort((a, b) =>
      ordenarPor === "secundario" ? (b.secundario ?? 0) - (a.secundario ?? 0) : b.valor - a.valor
    );
    const valDe = (it) => (ordenarPor === "secundario" ? it.secundario ?? 0 : it.valor);
    const maxVal = Math.max(...ordenados.map(valDe), 1);

    const filaH = 40;
    const PAD_L = 128, PAD_R = 156, PAD_T = 14, PAD_B = 28;
    const W = 780;
    const plotW = W - PAD_L - PAD_R;
    const H = PAD_T + ordenados.length * filaH + PAD_B;

    const uid = "bar-" + Math.random().toString(36).slice(2, 7);

    // Grilla vertical suave (4 marcas)
    const ticks = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const x = PAD_L + plotW * t;
        const v = maxVal * t;
        const txt = sufijo === "%" ? v.toFixed(v < 10 && t > 0 ? 1 : 0) + "%" : Math.round(v).toLocaleString("es");
        return `<line class="${t === 0 ? "cgpt-axis" : "cgpt-grid"}" x1="${x.toFixed(1)}" y1="${PAD_T}" x2="${x.toFixed(1)}" y2="${H - PAD_B}" />
                <text class="cgpt-tick" x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle">${txt}</text>`;
      })
      .join("");

    const defs = ordenados
      .map((it, i) => {
        const col = colorTrazoGrafico(it.color);
        return `<linearGradient id="${uid}-${i}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#${col}" stop-opacity="0.82" />
          <stop offset="100%" stop-color="#${col}" stop-opacity="1" />
        </linearGradient>`;
      })
      .join("");

    const barras = ordenados
      .map((it, i) => {
        const y = PAD_T + i * filaH;
        const v = valDe(it);
        const w = Math.max(4, (v / maxVal) * plotW);
        const barY = y + 9;
        const barH = 20;
        const colRaw = hexColor(it.color, "6E6D67");
        const valTxt =
          ordenarPor === "secundario" && it.etiquetaSecundaria
            ? it.etiquetaSecundaria
            : it.etiquetaValor || `${v.toFixed(1)}${sufijo}`;
        const subTxt =
          ordenarPor === "primario" && it.etiquetaSecundaria
            ? it.etiquetaSecundaria
            : ordenarPor === "secundario" && it.etiquetaValor
              ? it.etiquetaValor
              : "";

        return `<g class="cgpt-bar-row" data-idx="${i}">
          <rect class="cgpt-bar-hit" x="0" y="${y}" width="${W}" height="${filaH}" rx="8" fill="transparent" />
          <circle cx="14" cy="${barY + barH / 2}" r="4.5" fill="#${colRaw}" ${luminanciaHex(colRaw) > 0.88 ? 'stroke="#999" stroke-width="1"' : ""} />
          <text class="cgpt-bar-label" x="26" y="${barY + 14}">${esc(it.sigla.length > 13 ? it.sigla.slice(0, 12) + "…" : it.sigla)}</text>
          <rect class="cgpt-bar-track" x="${PAD_L}" y="${barY}" width="${plotW}" height="${barH}" rx="6" />
          <rect class="cgpt-bar-fill" x="${PAD_L}" y="${barY}" width="${w.toFixed(1)}" height="${barH}" rx="6" fill="url(#${uid}-${i})" />
          <text class="cgpt-bar-val" x="${(PAD_L + plotW + 10).toFixed(1)}" y="${barY + 14}">${esc(valTxt)}</text>
          ${subTxt ? `<text class="cgpt-bar-sub" x="${W - 6}" y="${barY + 14}" text-anchor="end">${esc(subTxt)}</text>` : ""}
        </g>`;
      })
      .join("");

    hostEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="cgpt-svg cgpt-svg-bars" role="img" aria-label="${esc(titulo)}">
      <defs>${defs}</defs>
      ${ticks}
      ${barras}
    </svg>`;

    const svg = hostEl.querySelector("svg");
    const rows = svg.querySelectorAll(".cgpt-bar-row");
    rows.forEach((row) => {
      const idx = Number(row.dataset.idx);
      const it = ordenados[idx];
      const col = hexColor(it.color, "6E6D67");

      const mostrarTip = (ev) => {
        rows.forEach((r) => r.classList.toggle("cgpt-dim", r !== row));
        const rect = stageEl.getBoundingClientRect();
        const cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - rect.left;
        const cy = (ev.touches ? ev.touches[0].clientY : ev.clientY) - rect.top;
        tooltipEl.innerHTML = `
          <div class="cgpt-tip-head">
            <span class="cgpt-tip-name"><span class="cgpt-tip-dot${claseContrasteColor(col)}" style="background:#${col}"></span>${esc(it.sigla)}</span>
          </div>
          ${it.nombre && it.nombre !== it.sigla ? `<div class="cgpt-tip-sub">${esc(it.nombre)}</div>` : ""}
          <div class="cgpt-tip-rows">
            ${(it.tooltipLineas || [])
              .map(([k, val]) => `<div class="cgpt-tip-row"><span class="cgpt-tip-k">${esc(k)}</span><span class="cgpt-tip-val">${esc(val)}</span></div>`)
              .join("")}
          </div>`;
        posicionarTooltip(tooltipEl, rect, cx, cy);
      };

      row.addEventListener("pointerenter", mostrarTip);
      row.addEventListener("pointermove", mostrarTip);
      row.addEventListener("pointerleave", () => {
        rows.forEach((r) => r.classList.remove("cgpt-dim"));
        tooltipEl.classList.remove("visible");
      });
    });
  }

  dibujar();
}

/* ==========================================================================
   3. MAPA DE CALOR INTERACTIVO DE CORRELACIÓN (estilo ChatGPT con crosshair fila/col)
   ========================================================================== */
function montarMapaCalor(contenedor, config) {
  const { titulo, subtitulo, partidos, colores, nombres, matriz, colorFn, interpretarFn } = config;
  contenedor.innerHTML = "";

  const card = document.createElement("section");
  card.className = "cgpt-chart-card";
  card.innerHTML = `
    <div class="cgpt-chart-head">
      <div class="cgpt-chart-titles">
        <h3 class="cgpt-chart-title">${esc(titulo)}</h3>
        ${subtitulo ? `<p class="cgpt-chart-sub">${esc(subtitulo)}</p>` : ""}
      </div>
      <div class="cgpt-chart-actions">
        <div class="matriz-escala">
          <span>−1</span>
          <span class="matriz-gradiente" aria-hidden="true"></span>
          <span>+1</span>
        </div>
        <button type="button" class="cgpt-icon-btn cgpt-btn-expandir" title="Ampliar matriz" aria-label="Ampliar matriz">
          ${iconoExpandir()}
        </button>
      </div>
    </div>
    <div class="cgpt-stage cgpt-stage-matriz">
      <div id="matriz-correlacion"></div>
      <div class="cgpt-tooltip" aria-hidden="true"></div>
    </div>
  `;
  contenedor.appendChild(card);

  const stageEl = card.querySelector(".cgpt-stage");
  const matrizHost = card.querySelector("#matriz-correlacion");
  const tooltipEl = card.querySelector(".cgpt-tooltip");
  const btnExpandir = card.querySelector(".cgpt-btn-expandir");
  btnExpandir.addEventListener("click", () => alternarExpandirTarjeta(card, btnExpandir));

  let html = "<table><thead><tr><th></th>";
  partidos.forEach((p, j) => {
    const col = hexColor(colores?.[p], "6E6D67");
    html += `<th data-col="${j}"><span class="an-partido-chip${claseContrasteColor(col)}" title="${esc(nombres?.[p] || p)}" style="background:#${col};color:${contrasteTexto(col)}">${esc(p)}</span></th>`;
  });
  html += "</tr></thead><tbody>";

  partidos.forEach((p, i) => {
    const col = hexColor(colores?.[p], "6E6D67");
    html += `<tr><th class="fila" data-row="${i}"><span class="an-partido-chip${claseContrasteColor(col)}" title="${esc(nombres?.[p] || p)}" style="background:#${col};color:${contrasteTexto(col)}">${esc(p)}</span></th>`;
    matriz[i].forEach((v, j) => {
      const textoColor = v === null ? "var(--muted)" : "#FAF9F5";
      const valTxt = v === null ? "—" : v.toFixed(2);
      html += `<td data-row="${i}" data-col="${j}" style="background:${colorFn(v)};color:${textoColor}">${valTxt}</td>`;
    });
    html += "</tr>";
  });
  html += "</tbody></table>";
  matrizHost.innerHTML = html;

  const tabla = matrizHost.querySelector("table");
  const tds = tabla.querySelectorAll("td");

  function resaltarCelda(td, ev) {
    const rIdx = Number(td.dataset.row);
    const cIdx = Number(td.dataset.col);
    const pA = partidos[rIdx];
    const pB = partidos[cIdx];
    const v = matriz[rIdx][cIdx];
    const colA = hexColor(colores?.[pA], "6E6D67");
    const colB = hexColor(colores?.[pB], "6E6D67");

    tds.forEach((celda) => {
      const mismaFilaOCol = Number(celda.dataset.row) === rIdx || Number(celda.dataset.col) === cIdx;
      celda.classList.toggle("cgpt-cell-dim", !mismaFilaOCol);
      celda.classList.toggle("cgpt-cell-hot", celda === td);
    });

    const rect = stageEl.getBoundingClientRect();
    const cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - rect.left;
    const cy = (ev.touches ? ev.touches[0].clientY : ev.clientY) - rect.top;
    const r2 = v !== null ? (v * v * 100).toFixed(1) + "%" : "—";

    tooltipEl.innerHTML = `
      <div class="cgpt-tip-head">
        <span class="cgpt-tip-name"><span class="cgpt-tip-dot${claseContrasteColor(colA)}" style="background:#${colA}"></span>${esc(pA)}</span>
        <span style="color:var(--muted);margin:0 4px">×</span>
        <span class="cgpt-tip-name"><span class="cgpt-tip-dot${claseContrasteColor(colB)}" style="background:#${colB}"></span>${esc(pB)}</span>
      </div>
      <div class="cgpt-tip-rows">
        <div class="cgpt-tip-row"><span class="cgpt-tip-k">Coeficiente (r)</span><span class="cgpt-tip-val">${v === null ? "—" : v.toFixed(3)}</span></div>
        ${rIdx !== cIdx ? `<div class="cgpt-tip-row"><span class="cgpt-tip-k">Varianza común (r²)</span><span class="cgpt-tip-val">${r2}</span></div>` : ""}
        <div class="cgpt-tip-row"><span class="cgpt-tip-k">Lectura</span><span class="cgpt-tip-val">${esc(rIdx === cIdx ? "Autocorrelación" : interpretarFn(v))}</span></div>
      </div>`;
    posicionarTooltip(tooltipEl, rect, cx, cy);
  }

  tabla.addEventListener("pointermove", (ev) => {
    const td = ev.target.closest("td[data-row]");
    if (td) resaltarCelda(td, ev);
  });

  tabla.addEventListener("pointerleave", () => {
    tds.forEach((c) => c.classList.remove("cgpt-cell-dim", "cgpt-cell-hot"));
    tooltipEl.classList.remove("visible");
  });
}
