# Arranque de Project WMB · 0.2.1

Cambio solicitado sobre [la pantalla de carga de 0.2.0](SPEC-visual-workspace.md).

## Objetivo y criterios

- Mostrar el monograma al abrir el portable, durante la extracción previa a Electron. Al ejecutar Electron directamente, el splash será su primera ventana.
- Contar 7000 ms de logo visible desde la primera aparición, incluyendo el tiempo del lanzador. Mantener las curvas, duraciones y desfase de las animaciones originales. Al acabar el fundido, mantener el rectángulo visible otros 7000 ms. El control se revela al cumplirse los dos tramos y estar lista la biblioteca. Si el equipo necesita más tiempo, se espera. Cerrar la aplicación cancela el arranque.
- Abrir la base, preparar la caché y montar el control después del primer dibujo de Electron. Conservar los contratos de control, el perfil de usuario, las salidas y el trabajo sin conexión.
- El encabezado muestra «Only Believe».

## Implementación y pruebas

1. Medir la versión anterior en un perfil temporal. Comprobar el tiempo hasta Electron con el portable y con la aplicación descomprimida.
2. Separar la entrada de Electron del trabajo de biblioteca y sincronizar la animación de `assets/splash.html` con el primer fotograma y la señal del control. Probar las dos condiciones de apertura y la cancelación.
3. Integrar el primer fotograma del lanzador Windows con el mismo reloj. Validar tanto el arranque directo como el portable, sin instalar dependencias adicionales en el PC de destino.

Comandos de verificación en Windows: `npm run typecheck`, `npm run build`, `npm test`, `node_modules/.bin/electron.cmd tests/electron-smoke.cjs`, `npm run dist:win` y `npm run test:portable`.
