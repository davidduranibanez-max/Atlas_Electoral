const totales = new Set(["VALIDOS","EMITIDOS","INSCRITOS","ABSTENCION"]);
const generales = new Set([...totales, "BLANCOS", "NULOS"]);
const cacheAtlas = new Map();

async function recurso(ruta) {
  const respuesta = await fetch(ruta);
  if (!respuesta.ok) throw new Error("No se pudo descargar " + ruta);
  return respuesta;
}

async function leerNivel(id, nivel) {
  const archivo = await (await recurso("datos/" + id + "-" + nivel + ".parquet")).arrayBuffer();
  const filas = await parquetReadObjects({file: archivo, columns: [
    "dpa_codigo","dpa_nombre","parent_cod_geografia","parent_nombre_geografia",
    "partido_nombre","sigla","color","resultado"
  ]});
  const unidades = new Map();
  for (const fila of filas) {
    const {dpa_codigo: cod, dpa_nombre: nombre, parent_cod_geografia: parent, parent_nombre_geografia: parent_nombre} = fila;
    if (!unidades.has(cod)) unidades.set(cod,{cod,nombre,parent,parent_nombre,votos:new Map()});
    const {sigla, partido_nombre, color, resultado} = fila;
    unidades.get(cod).votos.set(sigla,{sigla,partido_nombre,color,resultado:Number(resultado)});
  }
  return unidades;
}

function nivelAtlas(id,nivel) {
  const clave = id + "/" + nivel;
  if (!cacheAtlas.has(clave)) {
    if (cacheAtlas.size >= 3) cacheAtlas.delete(cacheAtlas.keys().next().value);
    const carga = leerNivel(id,nivel).catch(error => {
      if (cacheAtlas.get(clave) === carga) cacheAtlas.delete(clave);
      throw error;
    });
    cacheAtlas.set(clave,carga);
  }
  return cacheAtlas.get(clave);
}

const catalogo = recurso("datos/elecciones.json").then(r => r.json()).then(lista => {
  // Abrir una elección con cobertura nacional en las tres vistas.
  const orden = e => e.id_sub_proceso === 132 ? 0 : 1;
  for (const e of lista) {
    e.agrupacion=e.agrupacion.replace("Eleccion ","Elección ").replace("Consituyent","Constituyente").replace("Elección Primarias","Elecciones primarias");
    if(e.id_sub_proceso===132) e.nombre="Presidencia y Vicepresidencia";
  }
  return lista.sort((a,b) => orden(a)-orden(b));
});

function desglose(votos) {
  if (!votos) return [];
  return [...votos.values()].sort((a,b)=>b.resultado-a.resultado).map(f => {
    let base = "VALIDOS";
    if (["EMITIDOS","ABSTENCION"].includes(f.sigla)) base = "INSCRITOS";
    if (["VALIDOS","BLANCOS","NULOS"].includes(f.sigla)) base = "EMITIDOS";
    const total = votos.get(base)?.resultado;
    return {...f,pct:total && f.sigla !== "INSCRITOS" ? 100*f.resultado/total : null};
  });
}

function sumar(unidades, padre) {
  const suma = new Map();
  for (const u of unidades.values()) {
    if (padre && padre !== u.parent) continue;
    for (const f of u.votos.values()) {
      if (!suma.has(f.sigla)) suma.set(f.sigla,{...f,resultado:0});
      suma.get(f.sigla).resultado += f.resultado;
    }
  }
  return suma;
}

function normalizar(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
}

function buscarEn(unidades,texto,destino,elegir) {
  destino.replaceChildren();
  const q = normalizar(texto);
  if (q.length < 2) return;
  for (const u of unidades.values()) {
    if (!normalizar(u.nombre).includes(q) && !normalizar(u.cod).includes(q)) continue;
    const boton = document.createElement("button");
    boton.className = "resultado-item";
    boton.textContent = [u.nombre,u.parent_nombre?.trim()].filter(Boolean).join(" · ");
    boton.onclick = () => { destino.replaceChildren(); elegir(u); };
    destino.append(boton);
    if (destino.childElementCount === 30) break;
  }
  if (!destino.childElementCount) destino.textContent = "Sin coincidencias.";
}

function padres(unidades) {
  const regiones = new Map();
  for (const u of unidades.values()) if (u.parent) regiones.set(u.parent, u.parent_nombre?.trim() || u.parent);
  return [...regiones].map(([cod,nombre])=>({cod,nombre})).sort((a,b)=>a.nombre.localeCompare(b.nombre,"es"));
}

function rangos(valores) {
  const indices = valores.map((_,i)=>i).sort((a,b)=>valores[a]-valores[b]);
  const salida = [];
  for (let i=0;i<indices.length;) {
    let fin=i+1;
    while (fin<indices.length && valores[indices[fin]]===valores[indices[i]]) fin++;
    const rango=(i+fin+1)/2;
    while (i<fin) salida[indices[i++]]=rango;
  }
  return salida;
}

function mediaDe(v) { return v.reduce((a,b)=>a+b,0)/v.length; }

function correlacion(a,b) {
  const x=mediaDe(a), y=mediaDe(b);
  let xx=0, yy=0, xy=0;
  for (let i=0;i<a.length;i++) {
    xx+=(a[i]-x)**2;
    yy+=(b[i]-y)**2;
    xy+=(a[i]-x)*(b[i]-y);
  }
  return xx && yy ? xy/Math.sqrt(xx*yy) : null;
}

async function estadisticas(e, tipo, unidad, espacio, region, base, metodo) {
  const tabla = await nivelAtlas(e.id_sub_proceso,unidad);
  let unidades = [...tabla.values()];
  if (espacio === "municipio") unidades = unidades.filter(u=>u.parent===region);
  if (espacio === "departamento") {
    if (unidad === "mesa") {
      const municipios = await nivelAtlas(e.id_sub_proceso,"municipio");
      unidades = unidades.filter(u=>municipios.get(u.parent)?.parent===region);
    } else if (unidad === "recinto") {
      unidades = unidades.filter(u=>u.parent?.slice(0,2)===region);
    } else unidades = unidades.filter(u=>u.parent===region);
  }
  const emitidos = base === "emitidos" && unidad !== "mesa";
  const excluir = emitidos ? totales : generales;
  const divisor = emitidos ? "EMITIDOS" : "VALIDOS";
  if (unidad !== "mesa") unidades=unidades.filter(u=>u.votos.get(divisor)?.resultado>0);
  const top=[...sumar(unidades).values()].filter(f=>!excluir.has(f.sigla) && f.resultado>0)
    .sort((a,b)=>b.resultado-a.resultado).slice(0,8);
  if (!top.length || (tipo==="correlacion" && (top.length<2 || unidades.length<2))) return null;
  const partidos=top.map(f=>f.sigla);
  const colores=Object.fromEntries(top.map(f=>[f.sigla,f.color || "777777"]));
  const vectores=partidos.map(s=>unidades.map(u=>{
    const votos=u.votos.get(s)?.resultado || 0;
    return unidad==="mesa" ? votos : 100*votos/u.votos.get(divisor).resultado;
  }));
  if (tipo==="correlacion") {
    const valores=metodo==="spearman" ? vectores.map(rangos) : vectores;
    return {partidos,colores,unidades:unidades.length,matriz:valores.map(a=>valores.map(b=>correlacion(a,b)))};
  }
  if (tipo==="desviacion") {
    return {partidos:partidos.map((sigla,i)=>{
      const media=mediaDe(vectores[i]);
      const desviacion=Math.sqrt(mediaDe(vectores[i].map(v=>(v-media)**2)));
      return {sigla,media,desviacion,color:colores[sigla],unidades:unidades.length};
    }).sort((a,b)=>b.desviacion-a.desviacion)};
  }
  return {partidos,colores,
    series:Object.fromEntries(partidos.map((s,i)=>[s,[...vectores[i]].sort((a,b)=>b-a)])),
    series_alineadas:Object.fromEntries(partidos.map((s,i)=>[s,vectores[i]]))};
}
