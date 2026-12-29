# Project WMB

Aplicación local de Electron y React para importar, leer, buscar y proyectar sermones. Véanse las especificaciones de [Fase 1](spec/phase-1.md) y [Fase 2](spec/phase-2.md).

```powershell
npm install
npm run build
npm test
npm run dev
```

## Windows x64 · Instalador

Descarga [Project-WMB-0.2.7-x64-Setup.exe](https://github.com/RogerVGX/project-wmb/releases/download/v0.2.7/Project-WMB-0.2.7-x64-Setup.exe), cierra Project WMB y ejecuta el instalador. La instalación es por usuario, funciona sin conexión e incluye Electron, SQLite y la biblioteca en español. Crea accesos en el escritorio y en el menú Inicio. Para actualizar, ejecuta el nuevo Setup con la misma cuenta de Windows.

Los binarios se instalan normalmente en `%LOCALAPPDATA%\Programs\project-wmb`. En las propiedades del ejecutable y en **Aplicaciones instaladas** figura Roger Ramirez. La distribución carece de firma digital, por lo que los avisos de seguridad de Windows pueden indicar que el editor es desconocido.

El perfil sigue en `%APPDATA%\project-wmb`, fuera de la instalación. Si falta `wmb.sqlite`, el primer inicio copia la base inicial de 495 sermones y 116.274 párrafos. Si usabas el portable en esa cuenta, se reutiliza la biblioteca. Actualizar o desinstalar y reinstalar de forma normal conserva la base, los marcadores, el historial, los temas y las preferencias. Para respaldar el perfil, cierra la aplicación y copia la carpeta completa. El instalador no transfiere tus datos a otro PC.

### Actualizar desde Project WMB

La biblioteca consulta [GitHub Releases](https://github.com/RogerVGX/project-wmb/releases/latest) una vez al iniciar. Si hay una versión más reciente, el aviso ofrece **Descargar** para Windows x64. La **×** oculta solo esa versión. Si la consulta inicial falla o tarda más de 5 segundos, puedes seguir trabajando y usar **Help → Open releases on GitHub** cuando recuperes la conexión.

1. Puedes seguir proyectando durante la descarga. El porcentaje indica los bytes recibidos. **Cancelar** elimina la copia parcial. Puedes **Reintentar** o **Abrir en GitHub**.
2. El instalador se guarda en una carpeta temporal de Windows. La aplicación comprueba el tamaño, el formato y el SHA-256 publicado en GitHub, las notas o un archivo de sumas. Si hay discrepancias, descarta el archivo. Si falta el SHA-256, lo indica antes de pedir confirmación.
3. Pulsa **Instalar** al terminar la presentación. **Cancelar** conserva LIVE. **Cerrar e instalar** vuelve a comprobar el archivo, cierra la proyección, el plugin y la biblioteca, y deja que Windows inicie el instalador. Si estás importando sermones, espera a que finalice la importación.

Si usas la versión 0.2.6 o una anterior, descarga e instala la 0.2.7 manualmente. A partir de la 0.2.7 podrás descargar e instalar las siguientes versiones desde Project WMB.

### Compilar y comprobar la distribución

El logotipo oficial crema sobre carbón se conserva en `assets/wmb.jpeg`. El comando `npm run build:icon` regenera el PNG y el ICO de Windows. El empaquetado lo ejecuta automáticamente.

En Windows x64 con Node.js 24, npm y los 495 JSON del lote verificado en `data/sermons/`, ejecuta desde la raíz del proyecto

```powershell
npm ci
npm run dist:win
npm test
node_modules\.bin\electron.cmd tests/update-smoke.cjs
npm run test:installer
```

La compilación puede descargar herramientas de empaquetado. Valida la semilla antes de empaquetar y excluye PDF, JSON originales, respaldos e informes. El nombre del instalador refleja la versión de `package.json` y el campo `author` determina la compañía y el editor registrado.

Para publicar una actualización, conserva el nombre `Project-WMB-<versión>-x64-Setup.exe` y la misma versión en el tag, con o sin prefijo `v`. Puedes adjuntar `<nombre completo del instalador>.sha256` o `checksums.txt` con una línea `<SHA-256>  <nombre del archivo>`. La prueba `update-smoke.cjs` simula GitHub y la entrega al instalador en un perfil temporal.

Ejecuta la prueba de instalación en una sesión de Windows sin Project WMB instalado ni en ejecución. Crea temporalmente accesos y una entrada en Aplicaciones instaladas, inicia la aplicación con un perfil de prueba y retira la instalación al terminar. Sin argumentos prueba la reinstalación de la misma versión. Para verificar una actualización entre versiones, indica un instalador anterior de confianza, por ejemplo `npm run test:installer -- release/Project-WMB-0.2.5-x64-Setup.exe`. Véase [instalador para Windows](spec/SPEC-windows-installer.md).

La [versión portable](spec/windows-portable.md) se puede generar por separado con `npm run dist:portable` y comprobar con `npm run test:portable`.

## Interfaz y temas de proyección

La ventana principal abre maximizada. Al pulsar la X o Alt+F4 en el control, **Cancelar** mantiene la proyección activa y **Cerrar** finaliza la salida y la aplicación. Esc sigue disponible para terminar solo la presentación.

La referencia del sermón muestra **Título • Código** en Biblioteca, Lectura, Preview, Live, la salida pública y el plugin. Los números incluidos en el texto original se conservan. Los temas permiten ocultar o colocar la referencia encima o debajo del texto.

Al abrir la aplicación instalada aparece el monograma durante 7 segundos. Después de la transición, el panel con la versión y el estado de carga permanece otros 7 segundos completos. El control se abre al terminar el ciclo y estar lista la biblioteca. El subtítulo del encabezado es **Only Believe**. Véase [arranque](spec/SPEC-startup.md).

El botón **Modo oscuro / Modo claro** del encabezado cambia la interfaz del operador. Cada perfil conserva su modo, los anchos de las columnas y el tema de proyección activo.

Arrastra los tres separadores para ajustar las cuatro columnas. También puedes enfocarlos con Tab y usar ← / →, Mayús con las flechas para ajustar de píxel en píxel, o Inicio y Fin. Lectura usa el espacio restante. La pestaña del borde de Biblioteca permite plegarla.

En **Temas**, busca por nombre o etiqueta. Un clic aplica el tema y resalta su miniatura. Un doble clic o F2 abre el editor. Desde **⋮** puedes crear o duplicar un tema. Los cambios del editor se prueban en privado con **Font test** o con el párrafo seleccionado. **Guardar** actualiza el catálogo local y activa el diseño en Preview, LIVE y Public. **Cancelar** descarta el borrador. El plugin OBS conserva sus vistas HTML y su CSS.

El editor admite fondos JPG, PNG y WebP. Las imágenes se guardan como WebP de hasta 1920 px en su lado mayor. Puedes configurar tipografía, márgenes, efectos, fondos y contornos por línea o por caja, referencia, información adicional, ajuste de texto, proporción y transición. Las fuentes se toman de las instaladas en el equipo.

| Menú Theme | Acción |
| --- | --- |
| Open | Abrir y activar un archivo de tema |
| Batch import... | Incorporar varios archivos sin cambiar el tema activo |
| Save current theme | Guardar un archivo del tema activo con su fondo |
| Batch export... | Seleccionar varios temas y exportarlos en una carpeta, conservando los archivos anteriores |
| Batch delete... | Revisar y confirmar la eliminación de los seleccionados. Debe quedar al menos un tema |

Para llevar temas a otro PC, exporta los archivos `.wmb-theme.json` y ábrelos o impórtalos allí. Se omiten los duplicados. Si un identificador coincide con una versión local diferente, se conserva la edición local y se añade una copia. La colección admite 500 temas y 96 MB de datos de imagen codificados, con un máximo de 6 MB por imagen. Véase la [especificación de la interfaz](spec/SPEC-visual-workspace.md).

## Importar PDF de sermones

Con Node 24 y las dependencias instaladas, coloca PDF con texto seleccionable en `data/pdfs/`. Desde la raíz del proyecto ejecuta

```powershell
npm run pdf-to-json
```

Para probar un solo archivo o cambiar las rutas y el idioma predeterminado usa

```powershell
npm run pdf-to-json -- --input "data/pdfs/SPN49-1225 The Deity Of Jesus Christ VGR.pdf" --output data/sermons --report data/import-report.json --language es
```

El comando recorre el primer nivel de la carpeta en orden. Lee el título y el código de los metadatos o del nombre del archivo. El prefijo conocido (por ejemplo SPN o ENG) tiene prioridad sobre el idioma del PDF y el valor de `--language`. Se conserva el código completo, incluidos sufijos como M o E. Un PDF sin código reconocible o sin texto extraíble se informa como fallido. Los escaneos requieren OCR previo.

Cada archivo, por ejemplo `49-1225.es.json`, conserva las claves `id`, `titulo` y `parrafos` del fixture. Cada texto comienza con su número. El informe `data/import-report.json` se renueva en cada ejecución y se actualiza tras cada PDF con su idioma, salida, avisos y correspondencias entre posición, `paragraph_number` y página inicial. Revisa los avisos antes de importar. En las ediciones VGR se interpreta el símbolo inicial seguido de un párrafo 2 como un primer párrafo implícito.

Los archivos correctos se reemplazan al reconvertir. Un error deja intacta una versión anterior, permite continuar con el resto y produce código de salida 1 al finalizar. Si reutilizas la carpeta, comprueba que sus archivos coincidan con el informe antes de importarlos. Los datos locales se excluyen de Git.

En **Tools → Import folder…**, elige `data/sermons/`. El idioma del sufijo `.es.json`, `.en.json` u otro equivalente prevalece sobre el idioma de importación. Cada archivo válido actualiza la combinación de código e idioma y su índice FTS5. Si se repite una combinación en la carpeta, prevalece el último JSON válido por orden de nombre. El progreso y los errores aparecen encima de Lectura, incluso si la Biblioteca está colapsada.

## Control y proyección

En **Tools → Import language…** escribe un código de idioma como `es` o `en`. Se aplica a los archivos individuales y sirve de idioma predeterminado al importar carpetas. Usa **Tools → Import JSON…** para cargar un solo archivo. Para incorporar otra traducción, conserva el mismo `id` del sermón y elige su idioma. En Lectura puedes cambiar de traducción.

Al iniciar, WMB prepara en segundo plano la pantalla secundaria elegida anteriormente o la primera disponible. Enter o doble clic inicia la proyección. En **Configuración de visualización → Public** puedes cambiar de pantalla y guardar tu elección de monitor externo. La principal solo se activa manualmente durante la sesión.

Pulsa **Identificar pantallas** en esa misma pestaña para ver durante tres segundos el número de cada monitor. WMB asigna el 1 a la pantalla principal y numera las demás en el orden de detección. LIVE muestra el número y el nombre del destino seleccionado incluso antes de emitir.

Si se desconecta la salida en uso, WMB detiene LIVE y prepara otra secundaria disponible para el próximo envío. Puedes conectar el proyector con la aplicación abierta. **Sin pantalla secundaria** indica que puedes seguir usando las fuentes HTML sin proyectar sobre el control.

- **↑ / ↓** recorren los párrafos o fragmentos en Preview sin modificar Live.
- **Enter** envía la selección de Preview a Live.
- **← / →** retroceden o avanzan desde el texto en Live. Si preparaste otro párrafo, se conserva en Preview. Sin emisión activa, estas teclas no envían contenido.
- **Esc** desde el control o la proyección cierra la salida, deja Live en negro, apaga los indicadores de emisión y limpia las fuentes HTML. Preview sigue disponible. El siguiente Enter o doble clic vuelve a proyectar en el monitor elegido. Con la salida ya detenida, Esc permite cerrar los diálogos.

Activa **Frase exacta** para buscar texto contiguo, sin distinguir mayúsculas. Se conservan las tildes, la puntuación y los espacios internos. Con **Palabra entera** se exigen palabras completas. Desactívala para encontrar fragmentos. Fuera de la búsqueda de frase, selecciona **Todas las palabras** o **Cualquier palabra**. La búsqueda de palabras completas utiliza FTS5.

El cambio de idioma conserva la posición si existe. Las traducciones no tienen por qué estar alineadas por posición; comprueba el contenido antes de proyectarlo. Los marcadores y el historial se guardan en la base de datos local.

Public permite elegir el tema y peso de letra. En **Tools → Split long paragraphs** elige **Disabled** o un límite en caracteres. Las flechas recorren los fragmentos y un doble clic en lectura, búsqueda, guardados o historial envía el fragmento a Live. El límite se aplica a la presentación y no modifica el texto guardado.

En **Tools > Plugin** se inicia y detiene el servidor para fuentes de navegador de OBS. El valor predeterminado escucha solamente en `127.0.0.1:8765`; las URLs disponibles y el número de conexiones aparecen en Main. Para conectar otro equipo, configura una dirección accesible en la red y utiliza la IP del equipo en la URL. En Main se ajusta el intervalo y se puede activar el inicio automático, desactivado por defecto. Cada enlace permite copiar la URL y ampliar su QR. En Settings puedes editar la dirección y el puerto y abrir cada editor CSS. El **peso de fuente de las cuatro vistas HTML** se ajusta desde cualquier pestaña HTML de **Configuración de visualización**. Es independiente de Public. La opción Negrita sigue siendo individual por vista y establece un mínimo de Bold.

Configura la fuente de navegador en OBS a 1920 × 1080. Cada preset se adapta al tamaño disponible.

| Pestaña | Ruta | Estilo inicial |
| --- | --- | --- |
| HTML - Image | `/view/widescreen` | Pantalla completa. Añade una imagen en **Configuración de visualización → HTML - Image → Elegir fondo**. |
| HTML 1 | `/view/text` | Rótulo inferior con un degradado negro que se aclara hacia arriba. |
| HTML 2 | `/view/text2` | Panel derecho del 23 % de ancho. |
| HTML 3 | `/view/text3` | Pantalla completa con un fondo negro al 60 % de transparencia. |

Las rutas antiguas `/view/standard` y `/view/text-aux-control` siguen disponibles como alias de HTML 2 y HTML 3. Si ya tenías CSS personalizado, se conserva. En **Tools → Plugin → Custom CSS** selecciona la vista y edita o reemplaza la hoja de estilos. **Refresh pages (F5)** guarda y aplica los cambios. Para recuperar el estilo inicial, pulsa **Restore preset** y luego **F5**.

La flecha central del encabezado oculta o muestra el crédito y recuerda tu elección.

El ajuste de línea bloqueado mantiene cada línea explícita y reduce la tipografía para que quepa. En extractos largos conviene permitir saltos o dividir el párrafo. **Añadir HTML data tag** expone `data-sermon-id`, `data-language`, `data-position` y `data-part` en `#content`. El CSS de cada vista se carga al final y admite los selectores `#stage`, `#content`, `#text` y `#title`.

Después del build, `npx electron tests/electron-smoke.cjs` comprueba el control y las cuatro salidas HTML con una biblioteca temporal y un servidor de prueba local. La prueba abre la proyección en el monitor principal, verifica Esc desde ambas ventanas y comprueba que Live recupera la salida a pantalla completa con el texto correcto.
