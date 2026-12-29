# Conversión e importación local de sermones · V1

## Objetivo y contrato

El operador convierte PDF con capa de texto en una carpeta portable y luego elige si quiere incorporarla a su biblioteca. Se procesa primero un PDF de muestra y se comparan los extremos con el original antes del lote completo.

1. `scripts/pdf-to-json/` usa PDF.js en Node, sin iniciar Electron. Genera un archivo por código e idioma, por ejemplo `49-1225.es.json`. Respeta las tres claves de fixtures/sermon.json. Ejemplo sintético
   ```json
   {"id":"49-1225","titulo":"Ejemplo","parrafos":["2 Texto de ejemplo."]}
   ```
   El prefijo conserva la numeración impresa aunque empiece en 2. El informe vincula cada posición del arreglo con paragraph_number y la página de origen. No se inventan fechas cuando el código es parcial.
2. El importador de carpeta en Electron usa el idioma del nombre generado y, para JSON antiguos, el idioma del formulario. El proceso principal recibe la selección mediante diálogo nativo, valida los datos, emite progreso por archivo y devuelve un resumen. Cada transacción sustituye una traducción por código e idioma y conserva las demás. Un error de archivo se aísla.

## Criterios de aceptación

- Unir líneas y páginas, respetar guiones léxicos, excluir cabeceras, folios y colofón. Registrar huecos, vacíos y caracteres sospechosos en data/import-report.json tras cada archivo. Un PDF ilegible o sin texto no crea un sermón vacío.
- Solo se leen archivos locales del nivel elegido. Datos generados y PDF quedan fuera de Git. No se cambia el esquema SQLite ni se añade OCR o scraping.
- Verificar con Node y SQLite temporal la búsqueda literal a través de página, un archivo inválido entre válidos, idiomas y reimportación. Probar el progreso en Electron con un perfil temporal.

## Ejecución

```powershell
npm run pdf-to-json -- --input data/pdfs --output data/sermons --report data/import-report.json
npm run typecheck
npm run build
npm test
```
