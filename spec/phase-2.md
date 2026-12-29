# Fase 2: control y proyección

## Objetivo y capacidades
El operador busca en FTS5 mientras escribe, prepara un párrafo y lo envía a una ventana de proyección. Módulos: biblioteca (datos y búsqueda), actividad (historial y marcadores), proyección (estado y pantallas) y control React (depende de los anteriores). La proyección es local y no depende de red.

## Comportamiento
- Preview selecciona una traducción y posición sin modificar Live. Live transmite la selección y registra historial. Esc envía negro; flechas cambian la selección sin transmitirla, salvo cuando se pulsa Live.
- La ventana de proyección es independiente, sin bordes y a pantalla completa en el monitor elegido. Al abrirla o recargarla recibe el último estado, inicialmente negro. Cerrar la ventana de control cierra la aplicación.
- Historial y marcadores persisten en SQLite y se identifican por sermón, idioma y posición. Reimportar una traducción no los borra; si el párrafo ya no existe, se omite de las listas.
- El selector de idioma conserva la posición cuando existe en la traducción seleccionada; si no existe, informa al usuario. La coincidencia por posición es provisional y no implica alineación editorial. El importador local permite escoger el código de idioma para incorporar traducciones.
- Las flechas no interceptan escritura en campos editables; Esc siempre limpia la proyección desde control.

## Contratos y límites
El proceso principal conserva el estado Live, administra monitores y envía eventos a la proyección por preload aislado. Los argumentos IPC se validan y Live se resuelve desde SQLite. La migración a `user_version=2` añade tablas sin alterar datos existentes. No se agrega scraping ni proyección desde contenido remoto.

## Verificación
`npm run typecheck`, `npm run build` y `npm test`. Las pruebas cubren migración, persistencia, sustitución de traducción y consulta. Comprobación manual: abrir proyección en monitor secundario, enviar Live, navegar en Preview, usar Esc y cambiar de idioma. La disponibilidad real de monitores requiere Windows con pantallas conectadas.
