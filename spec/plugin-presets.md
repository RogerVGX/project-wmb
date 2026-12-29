# Plugin y operación de lectura

El operador configura las cuatro fuentes locales desde Tools → Plugin. Este cambio amplía los módulos de lectura y visualización. Las capturas guían la disposición de los controles de WMB.

| Salida | Ruta de navegador | Presentación inicial a 1920 × 1080 |
| --- | --- | --- |
| HTML - Image | /view/widescreen | Pantalla completa con imagen local opcional, centrada y a escala |
| HTML 1 | /view/text | Tercio inferior con degradado de negro a transparente hacia arriba |
| HTML 2 | /view/text2 | Panel derecho del 23 % de ancho |
| HTML 3 | /view/text3 | Pantalla completa con negro al 40 % de opacidad, texto opaco |

Se conservan los identificadores de almacenamiento y los enlaces existentes. Al actualizar, cada CSS no vacío se respeta. El operador puede editar, reemplazar, vaciar o restaurar el CSS de cada salida. F5 en el editor guarda y refresca las vistas conectadas. El servidor sigue siendo de solo lectura y el inicio automático es opcional.

El plugin conserva Main, Settings, los QR y los editores por vista con la paleta oscura de WMB. Presentación muestra solo el nombre y el acceso a Custom CSS por vista. Las pestañas HTML de Configuración de visualización comparten un peso de fuente independiente de Public.

Esc con salida activa tiene prioridad desde cualquiera de las ventanas de WMB. Cierra la proyección, conserva Preview, limpia Live y quita los indicadores verdes. El panel Live queda negro y las fuentes OBS retiran el contenido. El siguiente envío recupera la última pantalla seleccionada durante la sesión. Antes de elegir pantalla se admite Live sin monitor. Si no hay salida activa, Esc permite cerrar los diálogos.

↑ y ↓ preparan un párrafo o fragmento. Enter lo publica. ← y → cambian el texto emitido desde la posición Live y guardan el cambio en el historial. Si Preview estaba siguiendo Live, lo acompaña. Si se preparó otra selección, se conserva. Sin Live, las flechas horizontales no emiten. Los límites del sermón no generan envíos duplicados. Los campos editables conservan sus teclas.

Tools → Split long paragraphs ofrece desactivación y longitudes en caracteres. El menú sincroniza los cambios con lectura y SQLite sin modificar el párrafo original.

La búsqueda admite frase exacta, palabras enteras o parciales y la combinación de todas o cualquiera de las palabras. El crédito del encabezado se puede ocultar y recuperar. Comprobar migración, filtros, rutas y estilos con npm run typecheck, npm run build, npm test y la prueba de Electron con perfil temporal.
