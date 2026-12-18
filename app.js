const ficha = document.getElementById("ficha");
const leyenda = document.getElementById("leyenda");
const btnTema = document.getElementById("btn-tema");

const selAgrupacion = document.getElementById("sel-agrupacion");
const selProceso = document.getElementById("sel-proceso");
const selSubproceso = document.getElementById("sel-subproceso");
const selNivel = document.getElementById("sel-nivel");
const inputBuscar = document.getElementById("buscar-recinto");
const resultadosBusqueda = document.getElementById("resultados-busqueda");

const NIVEL_A_ARCHIVO = { departamento: "departamentos.geojson", municipio: "municipios.geojson" };
const NIVELES_DIBUJABLES = new Set([...Object.keys(NIVEL_A_ARCHIVO), "recinto"]);
let elecciones = [];

async function init() {
  elecciones = await catalogo;
  poblarAgrupaciones();
  selAgrupacion.addEventListener("change", () => { poblarProcesos(); poblarSubprocesos(); poblarNiveles(); cargarTodo(); });
  selProceso.addEventListener("change", () => { poblarSubprocesos(); poblarNiveles(); cargarTodo(); });
  selSubproceso.addEventListener("change", () => { poblarNiveles(); cargarTodo(); limpiarBusqueda(); });
  selNivel.addEventListener("change", cargarTodo);
  inputBuscar.addEventListener("input", debounce(ejecutarBusqueda, 250));
  poblarProcesos();
  poblarSubprocesos();
  poblarNiveles();

  await cargarTodo();
}
function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function opciones(select, valores, actual) {
  select.innerHTML = "";
  for (const v of valores) {
    const opt = document.createElement("option");
    opt.value = v.value;
    opt.textContent = v.label;
    select.appendChild(opt);
  }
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
  const etiquetas = { pais: "País", departamento: "Departamento", provincia: "Provincia", municipio: "Municipio", circunscripcion: "Circunscripción", recinto: "Recinto (puntos)" };
  const disponibles = e.niveles.filter((n) => NIVELES_DIBUJABLES.has(n));
  opciones(selNivel, disponibles.map((n) => ({ value: n, label: etiquetas[n] || n })), selNivel.value);

  const tieneRecintos = e.niveles.includes("recinto");
  const display = tieneRecintos ? "" : "none";
  inputBuscar.style.display = display;
  document.querySelector('label[for="buscar-recinto"]').style.display = display;
  if (!tieneRecintos) limpiarBusqueda();
}

function filasDetalle(detalle) {
  return detalle
    .map(
      (d) => `<tr>
        <td><span class="dot" style="background:#${d.color || "666"}"></span>${d.sigla}</td>
        <td class="num">${d.resultado.toLocaleString("es")}</td>
        <td class="num pct">${d.pct == null ? "" : d.pct.toFixed(1) + "%"}</td>
      </tr>`
    )
    .join("");
}

function dibujarLeyenda(partidos) {
  leyenda.innerHTML = "";
  for (const [sigla, color] of partidos) {
    const item = document.createElement("div");
    item.className = "leyenda-item";
    item.innerHTML = `<span class="leyenda-swatch" style="background:#${color}"></span>${sigla}`;
    leyenda.appendChild(item);
  }
}

const map = L.map("mapa",{zoomSnap:0.25,minZoom:3,maxZoom:18,attributionControl:false});
const bolivia = [[-22.95,-69.7],[-9.6,-57.4]];
function encuadrar() { map.fitBounds(bolivia,{padding:[12,12],animate:false}); }
encuadrar();
const creditos=L.control.attribution({prefix:false}).addTo(map);
creditos.addAttribution('<a href="https://atlaselectoral.oep.org.bo/">OEP</a>');
const osm='<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
const vector='<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a> · '+osm;
let fondo;
function fondoAlternativo() {
  if (fondo instanceof L.TileLayer) return;
  if (fondo && map.hasLayer(fondo)) map.removeLayer(fondo);
  creditos.removeAttribution(vector);
  fondo=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
    attribution:osm, className:"calles-osm",maxZoom:19
  }).addTo(map);
}
function estiloBase() {
  return "https://tiles.openfreemap.org/styles/"+(document.body.dataset.tema==="dia"?"positron":"dark");
}
function iniciarFondo() {
  if (!window.maplibregl || !L.maplibreGL || !document.createElement("canvas").getContext("webgl2")) {
    fondoAlternativo();
    return;
  }
  try {
    fondo=L.maplibreGL({style:estiloBase(),interactive:false,attributionControl:false});
    fondo.addTo(map);
    creditos.addAttribution(vector);
    const gl=fondo.getMaplibreMap();
    let errores=0;
    gl.on("idle",()=>{errores=0;});
    gl.on("error",ev=>{
      if (!ev.tile || ++errores>=3) requestAnimationFrame(fondoAlternativo);
    });
    gl.on("webglcontextlost",()=>requestAnimationFrame(fondoAlternativo));
  } catch {
    fondoAlternativo();
  }
}
iniciarFondo();
const capas=L.layerGroup().addTo(map);
let limites;
function ajustarEscala() {
  const zoom=map.getZoom();
  const puntos=selNivel.value==="recinto";
  map.getContainer().classList.toggle("detalle",zoom>=8);
  limites?.setStyle({
    fillOpacity:puntos?0:Math.max(0.13,Math.min(0.87,1.58-zoom*0.13)),
    color:zoom>=8 || puntos?"#77766e":"#faf9f5",
    weight:puntos?0.8:selNivel.value==="municipio"?0.75:1.4
  });
  const radio=zoom>=14?7:zoom>=10?5:3.5;
  capas.eachLayer(capa=>{
    if (capa instanceof L.CircleMarker && capa.getRadius()!==radio) capa.setRadius(radio);
  });
}
map.on("zoomend",ajustarEscala);
const archivos=new Map();
function geografia(archivo) {
  if (!archivos.has(archivo)) archivos.set(archivo,recurso("geo/"+archivo).then(r=>r.json()).catch(err=>{
    archivos.delete(archivo);
    throw err;
  }));
  return archivos.get(archivo);
}
const inicio=L.control({position:"topleft"});
inicio.onAdd=()=>{
  const boton=L.DomUtil.create("button","leaflet-bar");
  boton.type="button";
  boton.title="Ver Bolivia completa";
  boton.textContent="⌂";
  boton.style.cssText="width:34px;height:34px;font-size:21px;cursor:pointer;background:white;color:#222";
  L.DomEvent.disableClickPropagation(boton);
  boton.onclick=encuadrar;
  return boton;
};
inicio.addTo(map);
new ResizeObserver(()=>map.invalidateSize()).observe(document.getElementById("mapa"));
btnTema.onclick=()=>{
  const dia=document.body.dataset.tema==="noche";
  document.body.dataset.tema=dia?"dia":"noche";
  btnTema.textContent=dia?"Modo oscuro":"Modo claro";
  btnTema.title=dia?"Cambiar a modo noche":"Cambiar a modo día";
  fondo.getMaplibreMap?.().setStyle(estiloBase());
};

let turnoMapa=0;
function limpiarBusqueda() {
  inputBuscar.value="";
  resultadosBusqueda.replaceChildren();
}

function detalleMapa(u,nombre) {
  const filas=desglose(u?.votos);
  const titulo="<h3>"+nombre+"</h3>";
  return titulo+(filas.length ? "<table>"+filasDetalle(filas)+"</table>" : "<p>Sin datos para esta elección.</p>");
}

function ganador(u) {
  const opciones=desglose(u?.votos).filter(f=>!generales.has(f.sigla) && f.resultado>0);
  if (!opciones.length) return null;
  const primero=opciones[0];
  if (opciones[1]?.resultado===primero.resultado) return {...primero,sigla:"Empate",color:"9274BD"};
  return {...primero,color:/^[a-f0-9]{6}$/i.test(primero.color)?primero.color:"4678B4"};
}

function interactivo(layer,u,nombre,g,leyendas) {
  const etiqueta=g ? g.sigla+" · "+(g.pct==null ? g.resultado+" votos" : g.pct.toFixed(2)+"%") :
    u ? "Sin votos de candidaturas u opciones" : "Sin datos para esta elección";
  if(g) leyendas.set(g.sigla,g.color);
  layer.bindTooltip("<b>"+nombre+"</b><br>"+etiqueta,{sticky:true});
  layer.on("click",ev=>{
    const html=detalleMapa(u,nombre);
    ficha.innerHTML=html;
    L.popup({maxWidth:320}).setLatLng(ev.latlng).setContent(html).openOn(map);
  });
}

async function cargarTodo(seleccion) {
  const turno=++turnoMapa;
  const e=eleccionActual();
  const nivel=selNivel.value;
  document.getElementById("titulo-mapa").textContent=e.proceso;
  limpiarBusqueda();
  map.closePopup();
  capas.clearLayers();
  limites=null;
  leyenda.replaceChildren();
  ficha.textContent="Cargando…";
  if(!nivel) {
    ficha.textContent="Esta elección solo tiene resultados en niveles disponibles en Datos.";
    return;
  }
  try {
    const puntos=nivel==="recinto";
    const [unidades,geo,coords]=await Promise.all([
      nivelAtlas(e.id_sub_proceso,nivel),
      geografia(puntos?"departamentos.geojson":NIVEL_A_ARCHIVO[nivel]),
      puntos?geografia("recinto_coords.json"):null
    ]);
    if(turno!==turnoMapa) return;
    const leyendas=new Map();
    let vinculadas=0;
    limites=L.geoJSON(geo,{interactive:!puntos,onEachFeature(f,layer){
      const u=puntos?null:unidades.get(f.properties.cod_geografia_electoral);
      const g=ganador(u);
      if(u) vinculadas++;
      layer.setStyle({fill:!puntos,fillColor:g?"#"+g.color:"#aab4c1"});
      if(!puntos) interactivo(layer,u,f.properties.nombre,g,leyendas);
    }}).addTo(capas);
    if(nivel==="departamento") dibujarNombres(geo,unidades);
    if(puntos) {
      const lienzo=L.canvas({padding:0.3});
      capas.addLayer(lienzo);
      for(const u of unidades.values()) {
        const pos=coords[u.cod];
        if(!pos) continue;
        vinculadas++;
        const g=ganador(u);
        const layer=L.circleMarker(pos,{renderer:lienzo,radius:4,weight:1.2,color:"#fff",fillColor:g?"#"+g.color:"#afb6c1",fillOpacity:0.95});
        interactivo(layer,u,u.nombre,g,leyendas);
        capas.addLayer(layer);
      }
    }
    ajustarEscala();
    dibujarLeyenda(leyendas);
    if(!puntos && vinculadas<geo.features.length) dibujarSinDatos();
    if(!puntos && vinculadas<unidades.size) {
      const codigos=new Set(geo.features.map(f=>f.properties.cod_geografia_electoral));
      const lista=document.createElement("details");
      lista.innerHTML="<summary>Resultados sin polígono ("+(unidades.size-vinculadas)+")</summary>";
      for(const u of unidades.values()) {
        if(codigos.has(u.cod)) continue;
        const boton=document.createElement("button");
        boton.className="resultado-item";
        boton.textContent=u.nombre;
        boton.onclick=()=>{
          map.closePopup();
          ficha.innerHTML=detalleMapa(u,u.nombre);
          ficha.scrollIntoView({block:"nearest"});
        };
        lista.append(boton);
      }
      leyenda.append(lista);
    }
    ficha.textContent=vinculadas+" de "+unidades.size+" unidades con ubicación. Seleccioná una para ver el detalle.";
    if(!vinculadas) ficha.textContent="Sin ubicaciones coincidentes para esta elección. Consultá los resultados en Datos.";
    if(seleccion?.votos) {
      const pos=coords[seleccion.cod];
      ficha.innerHTML=detalleMapa(seleccion,seleccion.nombre);
      if(pos) {
        map.setView(pos,16,{animate:false});
        L.popup().setLatLng(pos).setContent(ficha.innerHTML).openOn(map);
      } else ficha.insertAdjacentHTML("afterbegin","<p>Recinto sin coordenadas disponibles.</p>");
    }
  } catch(error) {
    if(turno===turnoMapa) ficha.textContent="Error al cargar el mapa. Volvé a seleccionar la elección.";
    console.error(error);
  }
}

function dibujarSinDatos(){
  leyenda.insertAdjacentHTML("beforeend",'<div class="leyenda-item"><span class="leyenda-swatch" style="background:#aab4c1"></span>Sin datos</div>');
}
inputBuscar.addEventListener("input",()=>resultadosBusqueda.replaceChildren());
async function ejecutarBusqueda() {
  const turno=turnoMapa;
  const texto=inputBuscar.value;
  if(texto.trim().length<2) return;
  try {
    const recintos=await nivelAtlas(selSubproceso.value,"recinto");
    if(turno!==turnoMapa || texto!==inputBuscar.value) return;
    buscarEn(recintos,texto,resultadosBusqueda,u=>{
      selNivel.value="recinto";
      cargarTodo(u);
    });
  } catch(error) {
    if(turno===turnoMapa) resultadosBusqueda.textContent="No se pudieron cargar los recintos.";
  }
}
init().catch(()=>ficha.textContent="Error al cargar el catálogo. Recargá la página.");

// Anclas interiores para no colocar nombres en el centro de polígonos cóncavos.
function dibujarNombres(geo,unidades) {
  const anclas={"01":[-20.45,-63.85],"02":[-15.3,-68.05],"03":[-17.2,-65.65],
    "04":[-18.75,-67.65],"05":[-20.85,-66.95],"06":[-21.55,-63.95],
    "07":[-17.05,-61.45],"08":[-14.4,-65.32],"09":[-11.38,-67.35]};
  for(const f of geo.features) {
    const cod=f.properties.cod_geografia_electoral;
    const nombre=f.properties.nombre.toLocaleLowerCase("es");
    if(!anclas[cod]) continue;
    const marcador=L.marker(anclas[cod],{interactive:false,keyboard:false,
      icon:L.divIcon({className:"rotulo",iconSize:[100,20],html:nombre})});
    capas.addLayer(marcador);
  }
}
