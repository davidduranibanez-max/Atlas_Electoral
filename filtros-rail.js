/* Controlador del riel de filtros por íconos con botones desplegables al pasar el mouse o hacer clic */
(function () {
  const CHECK_SVG =
    '<svg class="rail-opt-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

  function normalizarTexto(txt) {
    return String(txt || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function cerrarTodos(excepto = null) {
    document.querySelectorAll(".rail-item.abierto").forEach((item) => {
      if (item !== excepto) {
        item.classList.remove("abierto");
        item.querySelector(".rail-trigger")?.setAttribute("aria-expanded", "false");
      }
    });
  }

  function ajustarPosicionFlyout(item) {
    if (window.innerWidth <= 760) return;
    const flyout = item.querySelector(":scope > .rail-flyout");
    if (!flyout || flyout.dataset.ancladoAbajo === "1") return;
    const rectItem = item.getBoundingClientRect();
    const espacioAbajo = window.innerHeight - rectItem.top;
    flyout.classList.toggle("alinear-abajo", espacioAbajo < 280 && rectItem.top > 280);
  }

  function inicializarSelectRail(item) {
    const selectId = item.dataset.railSelect;
    const select = document.getElementById(selectId);
    const flyout = item.querySelector(":scope > .rail-flyout");
    const trigger = item.querySelector(":scope > .rail-trigger");
    if (!select || !flyout) return;

    const tituloEl = item.dataset.railTituloEl ? document.getElementById(item.dataset.railTituloEl) : null;

    const head = document.createElement("div");
    head.className = "rail-flyout-head";
    const hTitulo = document.createElement("p");
    hTitulo.className = "rail-flyout-titulo";
    const hActual = document.createElement("span");
    hActual.className = "rail-flyout-actual";
    head.append(hTitulo, hActual);

    const filtroInput = document.createElement("input");
    filtroInput.type = "search";
    filtroInput.className = "rail-filtro-rapido oculto";
    filtroInput.placeholder = "Filtrar opciones…";
    filtroInput.autocomplete = "off";

    const lista = document.createElement("div");
    lista.className = "rail-options";
    lista.setAttribute("role", "listbox");

    flyout.replaceChildren(head, filtroInput, lista);

    function obtenerTitulo() {
      if (tituloEl && tituloEl.textContent.trim()) return tituloEl.textContent.trim();
      return item.dataset.railTitulo || "Filtro";
    }

    function actualizarEstadoActivo() {
      const actual = select.value;
      const optActual = select.selectedOptions?.[0];
      const etiquetaActual = optActual ? optActual.textContent.trim() : "";
      hTitulo.textContent = obtenerTitulo();
      hActual.textContent = etiquetaActual;
      hActual.title = etiquetaActual;
      if (trigger) {
        trigger.title = etiquetaActual ? `${obtenerTitulo()}: ${etiquetaActual}` : obtenerTitulo();
      }
      lista.querySelectorAll(".rail-opt-btn").forEach((btn) => {
        const esActivo = btn.dataset.value === actual;
        btn.classList.toggle("activo", esActivo);
        btn.setAttribute("aria-selected", esActivo ? "true" : "false");
      });
    }

    function filtrarBotones() {
      const q = normalizarTexto(filtroInput.value);
      lista.querySelectorAll(".rail-opt-btn").forEach((btn) => {
        const match = !q || btn.dataset.norm.includes(q);
        btn.classList.toggle("oculto", !match);
      });
    }

    function reconstruirOpciones() {
      const opts = [...select.options];
      filtroInput.value = "";
      filtroInput.classList.toggle("oculto", opts.length <= 10);

      const frag = document.createDocumentFragment();
      for (const opt of opts) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "rail-opt-btn";
        btn.role = "option";
        btn.dataset.value = opt.value;
        btn.dataset.norm = normalizarTexto(opt.textContent);
        btn.disabled = opt.disabled;

        const span = document.createElement("span");
        span.textContent = opt.textContent;
        btn.appendChild(span);
        btn.insertAdjacentHTML("beforeend", CHECK_SVG);

        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (btn.disabled) return;
          if (select.value !== opt.value) {
            select.value = opt.value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          }
          actualizarEstadoActivo();
          cerrarTodos();
        });

        frag.appendChild(btn);
      }

      lista.replaceChildren(frag);
      actualizarEstadoActivo();
    }

    filtroInput.addEventListener("input", filtrarBotones);
    select.addEventListener("change", actualizarEstadoActivo);

    const obsSelect = new MutationObserver(() => reconstruirOpciones());
    obsSelect.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });

    if (tituloEl) {
      const obsTitulo = new MutationObserver(() => {
        hTitulo.textContent = obtenerTitulo();
      });
      obsTitulo.observe(tituloEl, { childList: true, characterData: true, subtree: true });
    }

    item.addEventListener("mouseenter", () => {
      actualizarEstadoActivo();
      ajustarPosicionFlyout(item);
    });

    reconstruirOpciones();
  }

  function inicializarInteraccionesRail() {
    document.querySelectorAll(".rail-flyout.alinear-abajo").forEach((f) => {
      f.dataset.ancladoAbajo = "1";
    });

    document.querySelectorAll(".rail-item[data-rail-select]").forEach(inicializarSelectRail);

    document.querySelectorAll(".rail-item").forEach((item) => {
      const trigger = item.querySelector(":scope > .rail-trigger");
      if (!trigger) return;

      item.addEventListener("mouseenter", () => ajustarPosicionFlyout(item));

      trigger.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const estabaAbierto = item.classList.contains("abierto");
        cerrarTodos(item);
        const abrir = !estabaAbierto;
        item.classList.toggle("abierto", abrir);
        trigger.setAttribute("aria-expanded", abrir ? "true" : "false");
        if (abrir) {
          ajustarPosicionFlyout(item);
          const input = item.querySelector('.rail-flyout input[type="search"]:not(.oculto)');
          if (input) setTimeout(() => input.focus(), 40);
        }
      });
    });

    document.addEventListener("click", (ev) => {
      if (!ev.target.closest(".rail-item")) cerrarTodos();
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") cerrarTodos();
    });

    // Indicador visual en el ícono de Ficha cuando se selecciona una unidad en el mapa
    const fichaEl = document.getElementById("ficha");
    const railFicha = document.getElementById("rail-item-ficha");
    if (fichaEl && railFicha) {
      const obsFicha = new MutationObserver(() => {
        const tieneDetalle = Boolean(fichaEl.querySelector(".ficha-encabezado"));
        railFicha.classList.toggle("tiene-alerta", tieneDetalle);
      });
      obsFicha.observe(fichaEl, { childList: true, subtree: true });
    }

    // Ventanas flotantes de bienvenida con el nombre de cada botón del riel (2 segundos, con deslizamiento)
    const timersIntro = new WeakMap();

    function nombreBotonRail(item) {
      if (item.dataset.railTituloEl) {
        const el = document.getElementById(item.dataset.railTituloEl);
        if (el?.textContent?.trim()) return el.textContent.trim();
      }
      if (item.dataset.railTitulo) return item.dataset.railTitulo;
      const headTitulo = item.querySelector(".rail-flyout-titulo")?.textContent?.trim();
      if (headTitulo) return headTitulo;
      return item.querySelector(":scope > .rail-trigger")?.getAttribute("aria-label") || "";
    }

    function ocultarIntroRail(rail) {
      const prev = timersIntro.get(rail);
      if (prev) {
        clearTimeout(prev.hide);
        clearTimeout(prev.cleanup);
        timersIntro.delete(rail);
      }
      rail.querySelectorAll(".rail-intro-tag").forEach((tag) => {
        tag.classList.remove("visible");
        tag.classList.add("saliendo");
        setTimeout(() => tag.remove(), 300);
      });
    }

    function mostrarEtiquetasBienvenida(rail) {
      if (!rail || window.innerWidth <= 760) return;
      ocultarIntroRail(rail);

      const items = [...rail.querySelectorAll(".rail-item:not(.oculto)")];
      const tags = [];
      items.forEach((item, idx) => {
        const texto = nombreBotonRail(item);
        if (!texto) return;
        const tag = document.createElement("div");
        tag.className = "rail-intro-tag";
        tag.setAttribute("aria-hidden", "true");
        tag.textContent = texto;
        tag.style.transitionDelay = `${idx * 35}ms`;
        item.appendChild(tag);
        tags.push(tag);
      });

      if (!tags.length) return;

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          tags.forEach((tag) => tag.classList.add("visible"));
        });
      });

      const hide = setTimeout(() => {
        tags.forEach((tag, idx) => {
          tag.style.transitionDelay = `${idx * 25}ms`;
          tag.classList.remove("visible");
          tag.classList.add("saliendo");
        });
        const cleanup = setTimeout(() => {
          tags.forEach((tag) => tag.remove());
        }, 380 + tags.length * 25);
        timersIntro.set(rail, { hide, cleanup });
      }, 2000);

      timersIntro.set(rail, { hide, cleanup: null });
    }

    document.querySelectorAll(".filter-rail").forEach((rail) => {
      rail.addEventListener("mouseenter", () => ocultarIntroRail(rail));
    });

    // Mostrar al entrar a la página en la vista activa
    const railInicial = document.querySelector(".vista:not(.oculto) .filter-rail");
    if (railInicial) {
      setTimeout(() => mostrarEtiquetasBienvenida(railInicial), 180);
    }

    // Mostrar también al cambiar entre Mapa, Análisis y Datos
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        requestAnimationFrame(() => {
          const railActivo = document.querySelector(".vista:not(.oculto) .filter-rail");
          if (railActivo) mostrarEtiquetasBienvenida(railActivo);
        });
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", inicializarInteraccionesRail);
  } else {
    inicializarInteraccionesRail();
  }
})();
