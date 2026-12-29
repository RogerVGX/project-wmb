# Salida secundaria automática

Este cambio actualiza la [recuperación de LIVE](SPEC-live-recovery.md). El operador puede enviar directamente a LIVE al iniciar o conectar un monitor externo.

## Comportamiento

- El proceso principal consulta las pantallas de Electron. Prepara una sola ventana oculta en la pantalla externa elegida anteriormente o en la primera secundaria disponible. La preparación no emite, no toma el foco y no cambia la actividad.
- Se guarda la última elección explícita de una secundaria en `app_settings`. La pantalla principal requiere selección manual en cada sesión. Una alternativa temporal no borra la preferencia.
- Al retirar la salida en uso, cerrar la ventana, limpiar LIVE y OBS, conservar Preview y preparar una alternativa sin reenviar el texto. Conectar otra pantalla no mueve una presentación en curso. Esc conserva el destino para el próximo LIVE.
- Sin secundaria, el control lo indica y mantiene la salida HTML y la opción manual. La selección, la preparación y la visibilidad de la ventana son estados distintos.

## Implementación y pruebas

1. Cubrir selección, persistencia, Esc y cambios de pantallas con el simulador de Electron y SQLite temporal. Implementar en `src/main/projection.cts` y preferencias.
2. Sincronizar el estado de pantallas con React mediante una suscripción adicional. Preservar las operaciones IPC, preload, historial, marcadores y formato de datos. Validar control, selector y primera emisión con Electron en un perfil temporal.
3. Ejecutar `npm run typecheck`, `npm run build`, `npm test` y `node_modules/.bin/electron.cmd tests/electron-smoke.cjs`.
