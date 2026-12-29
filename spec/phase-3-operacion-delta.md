# Correcciones operativas y plugin OBS

La barra nativa conserva los menús existentes y añade Herramientas > Plugin. La pantalla principal queda seleccionada inicialmente, sin abrir proyección; cambiar de selector abre la pantalla elegida. Esc en proyección cierra esa ventana y devuelve el foco al control; Esc en control sigue enviando negro.

La pestaña del borde abre y cierra la biblioteca. En lectura, Preview y Live se identifican de manera independiente por sermón, idioma, posición y fragmento; pueden coincidir y mostrar ambos distintivos.

El peso tipográfico compartido para proyección y vistas OBS se guarda como 400, 500, 600, 700 u 800; el valor inicial es 600. Los ajustes existentes se completan con valores predeterminados sin perder preferencias. El panel del plugin tiene Main y Settings; su intervalo de actualización (50 a 10000 ms) limita la aplicación de eventos SSE, sin sondeo de red. El CSS de usuario se carga después de los estilos base. Las vistas permiten desbordamiento y desplazamiento en vez de ocultar texto.

Verificar migración de ajustes, entrega SSE, vistas, typecheck, build y pruebas; la operación en pantallas físicas y OBS requiere comprobación manual.
