# Identificar pantallas

Extensión de la [selección automática de pantalla](SPEC-auto-display.md).

- En Configuración de visualización → Public, el operador puede identificar todos los monitores sin guardar el formulario ni iniciar una emisión.
- WMB numera la principal como 1 y las demás según el orden de detección. El selector y los indicadores usan el mismo orden. El panel LIVE muestra el número y el nombre del destino seleccionado, incluso antes de emitir y tras Esc.
- Cada indicador se superpone tres segundos, sin tomar el foco ni bloquear clics. Repetir la acción reinicia el plazo. Un cambio de monitores o el cierre de la aplicación retiran los indicadores.
- Se mantiene el estado de la proyección, las preferencias, el historial y las vistas del plugin. Solo el control puede solicitar la identificación.

Validar el ciclo de las ventanas, la numeración, el nombre visible y la desconexión con Electron y pantallas simuladas. Ejecutar `npm run typecheck`, `npm run build`, `npm test` y `node_modules/.bin/electron.cmd tests/electron-smoke.cjs`.
