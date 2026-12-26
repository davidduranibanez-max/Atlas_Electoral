# Atlas Electoral de Bolivia

[Explorar el mapa, los análisis y las tablas](https://davidduranibanez-max.github.io/Atlas_Electoral/)

Visualización independiente de los resultados del [Atlas Electoral del Órgano Electoral Plurinacional de Bolivia](https://atlaselectoral.oep.org.bo/). La aplicación lee los archivos Parquet en el navegador con Hyparquet 1.35.2 y dibuja las geometrías locales con Leaflet 1.9.4. Las licencias de las bibliotecas están en `vendor/`.

## Datos y cobertura

Las calles y los topónimos se cargan por internet desde [OpenFreeMap](https://openfreemap.org/quick_start/) con los estilos Positron y Dark, MapLibre GL JS 5.24.2 y su integración con Leaflet 0.1.4. Las fuentes cartográficas son OpenMapTiles y [OpenStreetMap](https://www.openstreetmap.org/copyright). Si el navegador carece de WebGL 2 o falla el fondo vectorial, se intenta cargar la cartografía estándar de OpenStreetMap. Las calles requieren conexión. Los resultados electorales y sus geometrías se sirven desde el propio sitio.

El catálogo `datos/elecciones.json` identifica 137 subprocesos. Los 470 archivos `datos/{id_sub_proceso}-{nivel}.parquet` contienen 7.906.122 filas de resultados y totales electorales. Cada archivo conserva las doce columnas de la tabla de origen. Los códigos territoriales son cadenas con ceros iniciales. Sumar niveles o mezclar partidos y totales produce doble conteo.

Los polígonos del Atlas del OEP cubren nueve departamentos y 339 municipios. Se reutiliza una cartografía de referencia para los distintos años. En las generales de 2025, San Pedro de Macha, Raqaypampa, TIM y Jatun Ayllu Yura se consultan en «Resultados sin polígono» y en Datos. Las coordenadas de recintos proceden del cruce con GeoElectoral de 2020 y 2025. La cobertura es parcial y la ubicación histórica por código es aproximada.

## Lectura

El mapa identifica la opción con más votos y distingue empates. Las fichas muestran participación sobre inscritos, votos válidos, blancos y nulos sobre emitidos y opciones sobre válidos. La vista Datos permite buscar por nombre o código y sumar las unidades de una región.

Análisis compara hasta ocho opciones por votación. Calcula correlación de Pearson o Spearman con rangos medios en empates, desviación típica poblacional y distribución. Las mesas se comparan por votos y los otros niveles por porcentajes. Las unidades con denominador cero quedan fuera del cálculo porcentual. Un guion indica correlación indefinida.

## Ejecución y actualización

Sirve la raíz con un servidor HTTP local, por ejemplo `python -m http.server 8080 --bind 127.0.0.1`. GitHub Pages sirve la raíz de la rama main.

Para regenerar los datos en el entorno de origen, ejecuta desde el directorio del Explorer que contiene Docker Compose, con el repositorio estático como directorio hermano y un destino nuevo en el contenedor.

```bash
docker compose exec -T explorador python - /tmp/exportacion < ../Atlas_Electoral/scripts/exportar.py
docker compose cp explorador:/tmp/exportacion/. ../Atlas_Electoral/datos/
```

El exportador verifica recuentos y sumas por partición contra DuckDB antes de escribir el catálogo. Revisa el catálogo y retira de la publicación las particiones obsoletas si cambia la cobertura.

## Registro del 25 de diciembre de 2026 · 21:30, Bolivia

Al cambiar los filtros, Análisis descarta la muestra anterior para que un cambio de tema durante el cálculo o después de un error no la muestre con etiquetas nuevas. En Datos, iniciar una búsqueda limpia la tabla, el indicador de carga y la descarga anterior. El mapa descarta los errores de búsquedas que ya cambiaron. La ayuda de SKATER espera las candidaturas de la elección seleccionada y comunica los fallos de carga.

En Chrome local se probaron cambios de tema, búsqueda de Potosí, descarga CSV, errores simulados, reintento y ayuda del perfil social. Los totales de votos válidos con un solo grupo se mantuvieron en las seis elecciones por municipio y por recinto.

## Registro del 20 de diciembre de 2026 · 01:45, Bolivia

Se amplió la regionalización SKATER en Mapa → Análisis con un selector de elección para 2025 (1ª vuelta), 2020, 2014, 2009, 2005 y 2002, tanto por recintos electorales como por municipios (`datos/skater-{id}-{nivel}.json`).

- **2020 (`107`)**: 5.321 de 5.322 recintos (100 % de coordenadas) y 339 de 341 municipios.
- **2014 (`17`)**: 4.271 de 4.440 recintos (96,2 % de recintos; 97,1 % de votos válidos) y 339 de 339 municipios.
- **2009 (`82`)**: 3.673 de 4.021 recintos agregados desde mesas OEP y georreferenciados dentro de su provincia (92,2 % de votos válidos) y 335 de 335 municipios.
- **2005 (`19`)**: 2.888 de 3.724 recintos agregados desde mesas OEP (83,1 % de votos válidos) y 327 de 327 municipios.
- **2002 (`79` / `58`)**: 1.738 de 2.831 recintos de Diputados Uninominales (`79`, única capa 2002 con recintos en el OEP, georreferenciados por nombre único) y 314 de 314 municipios presidenciales (`58`).

## Registro del 20 de diciembre de 2026 · 00:57, Bolivia

En Mapa, el selector Exploración / Análisis abre la regionalización SKATER de la primera vuelta presidencial de 2025. El botón «?» junto a «Formar grupos por» explica el criterio activo, las variables y su ponderación. El perfil electoral usa los porcentajes de ocho candidaturas. El social usa 120 indicadores municipales estandarizados sin PCA y reserva los votos para describir los grupos.

Los dos archivos `datos/skater-132-*.json` contienen 144 escenarios locales precalculados de 1 a 16 grupos. Se incluyen 339 de 343 municipios con polígonos y 5.726 de 5.727 recintos con coordenadas y votos válidos. La red municipal combina vértices comunes y cuatro enlaces aproximados por proximidad. Los recintos se conectan por ocho vecinos próximos y un árbol geográfico mínimo. La ficha suma votos antes de calcular porcentajes.

## Registro del 18 de diciembre de 2026

Se incorporó un fondo de calles de OpenFreeMap para localizar recintos, con OpenStreetMap como respaldo. Al acercarse, los polígonos se vuelven translúcidos y los puntos aumentan de tamaño. Los filtros conservan la zona visible. El botón de inicio recupera la vista nacional. En Chrome se comprobó la búsqueda de Don Bosco en Pampahasi, el detalle urbano, el cambio a municipios y la carga alternativa al bloquear OpenFreeMap.

## Registro del 17 de diciembre de 2026

La interfaz abre las Elecciones Generales de 2025 en modo claro. El mapa incluye nombres departamentales y controles para cambiar la escala y volver al encuadre nacional. La navegación, las fichas, las tablas y los gráficos comparten una presentación editorial en modo claro y oscuro.

Se sustituyó el fondo remoto que mostraba avisos de clave por cartografía local. Se corrigieron las fichas sin datos, los cambios rápidos de filtros, la búsqueda con tildes y la adaptación a pantallas angostas. Se probaron en Chrome el mapa, la selección de recintos, las tres vistas estadísticas, la consulta por unidad y la agregación regional.

## Agradecimientos

Este proyecto se inspiró en el trabajo de Mauricio Foronda, especialista en programación.
