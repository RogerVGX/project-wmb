# Recuperación de LIVE y controles de salida · Fase 3

Implementado en la versión 0.1.2.

La [salida secundaria automática](SPEC-auto-display.md) sustituye la selección manual inicial y el tratamiento de desconexiones que se describen aquí.

Cambio sobre [Lectura y visualización](output-and-reading.md) y [Operación de lectura](plugin-presets.md).

## Objetivo

Al terminar con Esc, el operador debe poder volver a emitir desde Preview sin abrir otra vez la configuración. Antes, el proceso principal descartaba la ventana y después enviaba el texto únicamente a las ventanas existentes y al plugin.

## Alcance y criterios de aceptación

| Módulo | Comportamiento verificable |
| --- | --- |
| projection | Al iniciar no se proyecta en un monitor. Elegir cualquiera en Public lo abre a pantalla completa, incluso con un único monitor. Cambiarlo mueve la misma ventana. Esc desde control o salida y el cierre externo retiran LIVE de control y OBS sin perder Preview. |
| projection | Durante la sesión se recuerda la pantalla elegida. Enter o doble clic después de Esc crea o recupera una única ventana visible en ese monitor con el mismo texto que LIVE. Un cierre atrasado nunca limpia una emisión nueva. Si el monitor falta, se informa y se evita emitir en otra pantalla. |
| control | Configuración de visualización queda al pie de Biblioteca. Se retiran los botones de apertura y envío. Tools conserva la elección del idioma de importación, JSON individual y carpeta con progreso, errores y actualización de la biblioteca. El selector de traducción de Lectura sigue en su lugar. |
| plugin | Settings muestra los cuatro nombres y accesos a Custom CSS sin descripciones ni selector de peso. Las pestañas HTML de visualización controlan el peso del plugin por separado de Public, con vista previa y persistencia. Se conserva el peso anterior al migrar, la negrita por vista y el CSS. |

## Orden y comprobación

1. Cubrir la regresión con ventanas Electron reales, corregir la salida y comprobar el selector.
2. Reubicar los controles con el menú nativo, actualizar los recorridos de importación y envío.
3. Separar pesos y verificar SQLite, las cuatro fuentes de navegador y el control.
4. Ejecutar `npm run typecheck`, `npm run build`, `npm test` y `node_modules/.bin/electron.cmd tests/electron-smoke.cjs` en un perfil temporal.

Se mantienen la emisión solo por HTML antes de elegir monitor, el esquema de sermones, el historial, las rutas OBS y los atajos. No se cambia el perfil real ni se elige una segunda pantalla al arrancar.

La prueba de Electron compara el texto de la ventana visible a pantalla completa con LIVE después de Esc, ocultar, minimizar y cerrar. También reinicia una emisión antes de que la ventana anterior termine de cargar. La prueba de dos monitores en `tests/projection.test.mjs` simula la selección, el cierre tardío y la desconexión del proyector.
