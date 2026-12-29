# Fase 1: base local de Project WMB

## Objetivo y alcance
Aplicaci?n Windows x64 local, sin red, que importa el JSON legado `{id,titulo,parrafos}` y permite leer y buscar p?rrafos. Los p?rrafos se conservan literalmente; se usa `es` como idioma predeterminado. La importaci?n sustituye at?micamente solo la traducci?n coincidente. El archivo disponible en este repositorio es `sermon.json` en la ra?z; `fixtures/` est? vac?o. El mismo importador acepta ambos caminos.

## Estructura
```text
src/main/       Electron, SQLite, importaci?n y handlers IPC
src/preload/    puente aislado
src/shared/     tipos y contratos
src/renderer/   interfaz React
spec/           especificaci?n
fixtures/       datos de prueba opcionales
tests/          pruebas de integraci?n
```

## Contratos IPC
Todos son request/response mediante `invoke`; los errores se rechazan y cancelar la selecci?n devuelve null. `sermons:import-json(): SermonSummary | null` abre di?logo nativo y nunca acepta rutas del renderer. `sermons:list(): SermonSummary[]`; `sermons:paragraphs(id, language): {position,text}[]`; `sermons:search(query): {sermonId,title,language,position,text}[]`. El preload expone exclusivamente estas operaciones. B?squeda tokenizada, AND, sin sintaxis FTS arbitraria, hasta 100 resultados.

## Datos y migraci?n
`sermons(id)` identifica la obra; `translations(sermon_id,language,title)` identifica cada idioma; `paragraphs(id,sermon_id,language,position,text)` mantiene posici?n desde cero y una clave ?nica por traducci?n. La posici?n permite presentar textos paralelos cuando su alineaci?n sea conocida; no garantiza que dos traducciones est?n alineadas. FTS5 indexa texto con `unicode61 remove_diacritics 2`, y triggers sincronizan inserciones, cambios y borrados. La importaci?n legado valida el JSON, crea el serm?n y reemplaza la traducci?n espa?ola en una transacci?n. `user_version=1` identifica el esquema inicial; no existen migraciones de versiones previas. Los datos viven en `app.getPath('userData')/wmb.sqlite`.

## Comandos
`npm install`; `npm run dev`; `npm run typecheck`; `npm run build`; `npm test` (requiere haber ejecutado build). Se usa Electron, React, Vite y TypeScript; SQLite se proporciona mediante `node:sqlite` de Electron, que debe incluir FTS5.

## Convenciones y pruebas
TypeScript estricto, funciones peque?as y contratos tipados. Ejemplo: `getParagraphs(db, id, language)` devuelve p?rrafos ordenados. La prueba de integraci?n importa el JSON real, comprueba lectura, b?squeda y repetici?n de importaci?n. Verificar compilaci?n, tipos y pruebas tras cambios.

## L?mites y criterios
Siempre validar datos externos y aislar Node del renderer. No incluir scraping ni dependencias de The Table. Multi-monitor, proyecci?n, atajos, historial, marcadores, edici?n y UI biling?e quedan para fases posteriores. La fase se completa cuando build, typecheck y pruebas pasan y la app puede importar, listar y buscar sin red. La alineaci?n multiling?e y selecci?n de idiomas quedan pendientes de dise?o de producto.
