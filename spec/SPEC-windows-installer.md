# Instalador de Windows x64 · 0.2.5

## Objetivo

El operador instala o actualiza Project WMB con un único archivo Setup sin conexión. Se conserva la biblioteca de quien ya usaba la [distribución portable](windows-portable.md).

## Cambios y límites

- `npm run dist:win` entrega NSIS x64 por usuario con electron-builder. Se mantienen la identidad `org.projectwmb.desktop`, el monograma oficial y la semilla verificada. El portable queda como compilación opcional.
- La versión procede de `package.json`. El autor Roger Ramirez identifica a la compañía en las propiedades de los ejecutables y al editor en Aplicaciones instaladas. La firma Authenticode queda fuera de esta versión.
- El escritorio y el menú Inicio tienen un acceso Project WMB cada uno. La nueva versión sustituye la anterior con la misma identidad de instalación.
- Se conserva `%APPDATA%\project-wmb\wmb.sqlite` fuera del directorio de binarios. Solo se copia la semilla si falta la base. Actualizar, desinstalar y reinstalar normalmente conserva el perfil.
- No modificar IPC, el esquema, la biblioteca de trabajo ni los flujos de proyección. Las pruebas deben evitar instalaciones, procesos o accesos preexistentes y usar un perfil temporal.

## Aceptación

1. Pasan `npm run typecheck`, `npm run build`, `npm test` y `npm run dist:win`. Se verifican arquitectura, versión, compañía e iconos.
2. En Windows, `npm run test:installer` comprueba el registro por usuario, ambos accesos, arranque limpio con 495 sermones y 116.274 párrafos, FTS5 y reinstalación. Se puede indicar un Setup anterior para comprobar un salto de versión.
3. Tras guardar un sermón propio, un marcador e historial de prueba, el perfil sobrevive a la actualización y a la desinstalación con reinstalación. Al terminar se retira solo la instalación de prueba.
