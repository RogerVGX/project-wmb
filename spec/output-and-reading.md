# Lectura y visualización · cambios de Fase 3

El operador busca, prepara y transmite sin perder de vista la lectura. La biblioteca usa el contrato de búsqueda. Control consume biblioteca y preferencias. Proyección y plugin consumen Live y preferencias de forma independiente. Se mantienen las rutas, los datos y el funcionamiento local de la Fase 3.

| Módulo | Cambio observable | Criterio de aceptación |
| --- | --- | --- |
| library | Catálogo local y `sermons:search(query, options?)` | Biblioteca busca primero por título y código/fecha. El contenido es opcional. En párrafos, frase exacta exige una subcadena contigua con las mismas tildes, espacios internos y puntuación, sin distinguir mayúsculas. Filtrar antes del límite de 100 párrafos. |
| control | Lectura central y columna derecha con Preview y Live | Cada lista se desplaza por separado. Se mantienen clic, doble clic, flechas, idiomas y biblioteca ajustable. Tools incluye idioma de importación, archivo JSON, carpeta y Plugin. La configuración de visualización está al pie de Biblioteca. |
| projection | Public en Configuración de visualización | Elegir un monitor abre o mueve la salida. Esc en cualquier ventana cierra la proyección, limpia Live y OBS y conserva Preview. El próximo envío reabre el monitor elegido durante esa sesión. Ver [teclado y emisión](plugin-presets.md). |
| html | Una pestaña por URL actual | El peso HTML es independiente del de Public. General permite guardar o cancelar los cambios por vista. Colores, tipografía, interlineado, negrita, alineaciones, transparencia, ajuste de línea, atributos data e imagen local. Sin contador. |
| plugin | Texto ajustado a las dimensiones reales | /view/text es un rótulo inferior transparente. Se mide el extracto con su título, incluso sin salto de línea. Recalcular al cambiar contenido, fuente, tamaño o CSS. El CSS guardado por vista se carga al final. |

Se verifican contratos y preferencias con TypeScript estricto y node:test, y la presentación con ventanas Electron de prueba. Ejecutar `npm run typecheck`, `npm run build` y `npm test`. No se añaden servicios externos ni se reescriben párrafos.

## Búsqueda y navegación en Biblioteca

Los títulos ignoran mayúsculas y diacríticos. Un código admite prefijos y fechas con o sin separadores. Por ejemplo, `63-1229E`, `631229e` y `1963-12-29E` llevan al mismo sermón. Las coincidencias de código preceden a los títulos y luego a los párrafos. Cada fila identifica su origen, código e idioma. Elegir un sermón prepara su primer párrafo. Elegir un extracto prepara esa posición.

Cada fuente se activa por separado. Si ambas están apagadas, la interfaz invita a activar una. Una frase se compara como unidad y conserva la elección Todas/Cualquiera para consultas de varias palabras. Cambiar de sermón, pestaña o colapsar la biblioteca conserva los filtros durante la sesión. Guardados e Historial muestran sus listas aunque haya una búsqueda pendiente.

El canal de búsqueda y el preload conservan sus firmas y devuelven párrafos. Las palabras enteras usan FTS5. El hilo de lectura conserva el índice de coincidencias parciales y literales entre sesiones. La búsqueda de catálogo usa la lista de sermones ya cargada y no requiere consultas de texto.

### Caché de búsqueda parcial

- El único archivo de caché se guarda junto a `wmb.sqlite` en el perfil local de Electron. Su versión, esquema de origen, cantidades de sermones y párrafos, firma de cambios y suma de integridad se comprueban antes de reutilizarlo.
- SQLite actualiza una marca por traducción al cambiar sus párrafos. Las importaciones individuales y por carpeta refrescan el índice, incluso al reemplazar el mismo código sin cambiar la cantidad de texto. Marcadores, historial y preferencias no invalidan el texto.
- Si falta el archivo o está dañado, la búsqueda usa los datos de SQLite mientras el hilo reconstruye el índice. La publicación reemplaza el archivo completo. Los fallos de escritura no impiden buscar.
- Verificar en un perfil temporal una primera ejecución, otra con caché, una edición, una importación y archivos dañados. Medir la primera búsqueda parcial tras reiniciar con 495 sermones. Mantener los contratos IPC, el preload y el estado de los filtros.

Tras el build, ejecutar en PowerShell `node_modules/.bin/electron.cmd tests/library-smoke.cjs "$env:APPDATA/project-wmb/wmb.sqlite"` para medir el lote de 495 sermones en un perfil temporal. La prueba abre el origen en solo lectura. Comprueba los filtros, la selección, las pestañas, el cambio de tamaño y 30 avances por teclado en un sermón de 642 párrafos.
