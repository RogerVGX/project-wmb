# Project WMB 0.2.2 · Presentación y ciclo de ventana

Delta de [arranque](SPEC-startup.md) y [espacio de trabajo](SPEC-visual-workspace.md).

| Módulo | Objetivo y criterio de aceptación | Dependencia |
| --- | --- | --- |
| reference | Biblioteca, actividad, lectura, Stage y HTML muestran «Título • Código». Respetar mayúsculas del catálogo, texto original y referencia oculta. Eliminar numeración de interfaz y sufijos. | Catálogo actual |
| control | Mostrar la ventana maximizada al finalizar ambos tramos del splash. X, atajo y salida normal piden confirmación con Cancelar por defecto. Cancelar conserva LIVE y el monitor. Cerrar termina proyección y aplicación. Respetar el cierre forzado del sistema. | Arranque actual |
| windows-icon | Renderizar desde el original, con margen y transparencia correctos. Usar el mismo fotograma en el lanzador y Electron. Revisar 16, 32, 48 y 256 px del portable. | Empaquetado actual |

## Plan de verificación

1. Compartir el formato entre React y el navegador del plugin. Comprobar también fragmentos divididos y temas antiguos.
2. Probar inicio y cierre con un perfil temporal de Electron, incluida la cancelación con proyección activa. La solicitud de cierre de la página usa el nuevo canal aditivo `control:request-close` desde el marco principal de control. La X, Alt+F4 y `window.close()` comparten el mismo diálogo nativo.
3. Revisar los recursos generados y los extraídos de los ejecutables de Windows. Probar el portable en dos aperturas.

Ejecutar `npm run typecheck`, `npm run build`, `npm test`, `node_modules/.bin/electron.cmd tests/electron-smoke.cjs`, `npm run dist:win` y `npm run test:portable`. Mantener IPC, preload, esquema SQLite, marcadores, historial, LIVE/Esc y tiempos del splash.
