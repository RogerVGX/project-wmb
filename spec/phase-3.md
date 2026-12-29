# Fase 3: operación y salida OBS

La configuración local persiste en SQLite y se valida en el proceso principal. El tema se comparte por IPC con proyección; negro conserva fondo negro en cualquier tema. El panel lateral guarda ancho y estado. La división es una representación derivada: el texto almacenado y FTS no cambian. Las flechas recorren fragmentos y después párrafos; historial y marcadores identifican el párrafo original y al abrirlos seleccionan su primer fragmento.

El doble clic prepara y transmite el primer fragmento de un resultado o el fragmento seleccionado en lectura. Cambiar de monitor abre o mueve la proyección. El botón permite reabrirla.

Herramientas > Plugin abre la configuración del servidor HTTP, detenido por defecto y enlazado a 127.0.0.1:8765 inicialmente. Las vistas OBS consumen eventos SSE de Live y tema, y CSS persistente por vista. La ruta `text-aux-control` es una vista de texto auxiliar de solo lectura. La escucha en otra dirección se activa expresamente desde la configuración; el servidor no ofrece control remoto ni modifica la biblioteca. Al detenerlo se cierran conexiones. Reiniciar la app no inicia el servidor automáticamente.

Verificación: `npm run typecheck`, `npm run build`, `npm test`; pruebas de fragmentación, persistencia y servidor HTTP/SSE. Verificación manual pendiente para doble clic y monitores físicos.
