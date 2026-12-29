# Distribución portable opcional de Windows x64

Desde la versión 0.2.5, `npm run dist:win` genera el [instalador de Windows](SPEC-windows-installer.md). El portable comparte el perfil del usuario con la aplicación instalada.

El operador lleva un único ejecutable portable al PC de la iglesia. Electron incluye Chromium, Node y SQLite FTS5. El programa funciona sin conexión y se distribuye sin firma. Se conserva el perfil project-wmb de cada usuario de Windows.

La [secuencia de arranque](SPEC-startup.md) usa un directorio temporal privado por ejecución. El lanzador registra el primer dibujo en `.wmb-logo` y conserva la imagen hasta recibir `.wmb-ready` después del primer fotograma de Electron. Los dos archivos pertenecen al directorio de extracción temporal.

## Criterios de aceptación

- El lanzador y Electron usan el mismo fondo y la imagen de 226 px de `assets/splash-logo.png`. Para inspeccionar las cuatro escalas del ícono en Windows, ejecutar `powershell.exe -NoProfile -File tests/windows-icons.ps1 -Executable release/Project-WMB-0.2.4-x64-portable.exe -Output release/icon-0.2.4.png`.

- El monograma oficial WMB en crema sobre carbón se usa en el encabezado, las ventanas, la barra de tareas y los dos ejecutables (portable y aplicación interna). La compilación genera el ICO de 16 a 256 px a partir de `assets/wmb.jpeg`.

- `npm run dist:portable` compila, construye una biblioteca limpia desde los JSON locales y prepara la aplicación x64 con electron-builder. El script `scripts/portable.mjs` reutiliza el compilador NSIS de electron-builder con `scripts/portable.nsi` para mostrar el logo durante la extracción. El archivo principal de Electron se almacena sin compresión para acelerar esa etapa. La semilla y los demás recursos se comprimen con zlib. La distribución admite solo la aplicación compilada, los módulos necesarios y la base semilla. Los recursos de la aplicación incluyen el PNG, el ICO y la pantalla de carga local. Quedan fuera los PDF, originales JSON, respaldos, herramientas de descarga e informes.
- La semilla contiene 495 sermones en español y 116.274 párrafos con FTS5 verificado. Historial, marcadores y preferencias están vacíos. El empaquetado falla si no se cumplen estas condiciones.
- El arranque empaquetado publica una copia completa de la semilla en userData solo cuando falta wmb.sqlite. Un fallo de copia se informa sin crear una biblioteca vacía. Nunca se sustituye un archivo existente. La caché se genera en el perfil.
- Validar con `npm run typecheck`, `npm run build`, `npm test` y ejecutar dos veces el portable en un perfil temporal. Verificar catálogo, consulta FTS5, Preview, Live y persistencia de la actividad al reabrir. No cambiar los contratos IPC ni la biblioteca de trabajo.
