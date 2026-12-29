# Presentación y espacio de trabajo · 0.2.0

Cambio sobre [lectura y salida](output-and-reading.md), [recuperación de Live](SPEC-live-recovery.md) y [Windows](windows-portable.md). El operador debe poder preparar, guardar y transportar diseños sin interrumpir la emisión.

| Orden y módulo | Alcance | Criterio verificable |
| --- | --- | --- |
| 1 · startup | Identidad y arranque local | El JPEG original genera diez tamaños ICO. Ventanas, barra de tareas, encabezado y portable usan el monograma. Antes del control se ve una ventana centrada sin bordes, primero cuadrada, después rectangular con motivos vectoriales, versión, crédito y estado. Se retira al completar la carga. |
| 2 · control | Preferencias y disposición | El aspecto oscuro o claro persiste en el perfil, incluidos diálogos y menús. Tres separadores operables con puntero o teclado ajustan las cuatro columnas con límites seguros. Biblioteca sigue siendo plegable. |
| 3 · themes | Catálogo y archivos locales | Miniaturas, selección destacada, búsqueda por nombre y etiquetas. El menú Theme y las opciones del panel permiten abrir, guardar, importar, exportar y eliminar con confirmación. Formato JSON versionado con imágenes integradas. Rechazar entradas inválidas y evitar sobreescrituras accidentales. |
| 4 · projection | Editor y salida | Doble clic abre un borrador con fondo, nombre y etiquetas y seis pestañas. Tipografía, efectos, cajas y contornos, referencia, texto adicional y presentación se prueban antes de guardar. Preview, Live y Public usan el mismo diseño. Cancelar descarta las ediciones. |

La interfaz y el diseño de proyección son independientes. El proceso principal valida archivos y preferencias. Los canales IPC son aditivos. No se envían temas al servidor OBS, que conserva su tipografía y CSS propios. No se tocan los datos de sermones, la actividad ni el comportamiento de Esc.

El [ajuste de arranque de 0.2.1](SPEC-startup.md) añade dos tramos de 7 segundos separados por la transición original. El primero incluye el tiempo de extracción del portable. El subtítulo pasa a ser «Only Believe».

## Contratos y persistencia

- `control:ready` confirma que la ventana de control ya ha dibujado la biblioteca y cargado las preferencias. La pantalla de arranque se ejecuta sin acceso a Node ni al puente de la aplicación.
- `themes:manage` recibe las operaciones del control. El proceso principal abre los diálogos nativos y valida los campos del formato `project-wmb-theme`, versión 1. El renderer no elige rutas arbitrarias. `themes:command` dirige las acciones del menú al mismo flujo.
- `themes:current` devuelve el tema activo. `themes:changed` actualiza Public sin volver a emitir el párrafo ni escribir en el historial. Al elegir una miniatura solo se devuelve su identificador al control.
- SQLite usa las claves `public-themes` y `public-active` en `app_settings`. La clave `settings` conserva su estructura anterior y añade `uiMode`, `previewWidth` y `themesWidth`. Los perfiles anteriores conservan el tema de partida y el ancho de Biblioteca. El menú permite borrar temas con confirmación y exige conservar al menos uno.

## Verificación reproducible en perfiles temporales

| Prueba | Cobertura |
| --- | --- |
| `npm run typecheck`, `npm run build`, `npm test` | Compilación, compatibilidad de preferencias, límites de columnas, validez de los archivos, duplicados y recuperación del catálogo |
| `node_modules/.bin/electron.cmd tests/electron-smoke.cjs` | Arranque, arrastre, modos, seis pestañas, carga de imagen, edición privada, menú y operaciones por lote, LIVE → Esc → LIVE y fuentes HTML |
| `npm run dist:win` y `npm run test:portable` | Iconos incrustados, arranque limpio, FTS5 y segundo arranque con un marcador, historial, tema con imagen, modo claro y anchos guardados |
| `node_modules/.bin/electron.cmd tests/library-smoke.cjs build-seed/wmb.sqlite` | Copia de los 495 sermones, búsqueda, navegación y visibilidad del párrafo a 900 × 600 |
