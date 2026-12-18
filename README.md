# Incidia · Gestión de incidencias

Maqueta **frontend only** de una herramienta de gestión de incidencias por departamentos. Está construida con **Vue 3 + Vite**, tiene la estética de **Inspinia** (sidebar oscura, color primario teal, topbar blanca, tarjetas y Bootstrap 5) y usa **SQLite de verdad dentro del navegador** mediante `sql.js` (WebAssembly), con persistencia en `IndexedDB`.

No hay backend ni login real: se cambia de usuario desde la barra superior para probar los distintos roles. Las notificaciones son simuladas y no se envía ningún correo.

## Puesta en marcha

```bash
npm install
npm run dev       # http://localhost:5173
npm run build
npm run preview
npm run deploy    # build + publicación en la rama gh-pages
npm test          # 16 pruebas del dominio y la base de datos
```

### Publicar en GitHub Pages

`npm run deploy` compila la aplicación y publica `dist/` en la rama `gh-pages` con `gh-pages` (incluye `.nojekyll`). El build usa rutas relativas (`base: './'`) y el router usa **hash history**, así que funciona tanto en `https://usuario.github.io/repositorio/` como en un dominio propio sin configurar redirecciones. Solo hay que seleccionar la rama `gh-pages` como origen en *Settings → Pages* del repositorio.

Las URLs pasan a tener la forma `https://usuario.github.io/repositorio/#/incidencias/14`; en local con `npm run dev` ocurre lo mismo (`http://localhost:5173/#/tablero`).

## Qué incluye

### Roles y usuarios de demostración

Al abrir por primera vez se entra como **Elena Vargas** (administradora y responsable de Dirección General). El menú de usuario de la esquina superior derecha permite cambiar a cualquiera de las 14 personas activas (Andrés Gil está inactivo para probar la reactivación).

| Rol | Quién | Qué aporta |
| --- | --- | --- |
| Administrador/a | Elena Vargas | Gestiona usuarios, departamentos, tipologías y resoluciones. También ve la extracción de datos. |
| Responsable de departamento | Elena, Lucía Fernández (Sistemas), Carlos Ruiz (Mantenimiento), Marta Gómez (Personas), Javier Morales (Administración y Finanzas) | Reasigna incidencias de su departamento, cambia su tipología, ve «Asignadas a mi equipo» en el tablero y accede a la extracción de datos. |
| Usuario/a | Resto del personal | Abre incidencias, acepta las de su departamento, comenta, resuelve si está asignado, confirma/rechaza cierres si es originante, sigue incidencias… |

### Incidencias

- **Alta** con título, tipología, departamento destinatario, texto explicativo e imágenes/archivos anexos (máx. 5 archivos de 3 MB por operación, guardados como BLOB en SQLite).
- **Cuatro estados**: `Creada` → `En curso` → `Cierre pendiente de confirmación` → `Cerrada`.
  - Cualquier persona activa del departamento destinatario puede **aceptar** una incidencia `Creada`; queda `En curso` y asignada a quien la acepta.
  - La persona asignada elige una **resolución disponible para la tipología actual** y escribe una explicación para proponer el cierre.
  - Solo el originante puede **confirmar** o **rechazar** el cierre. Al rechazarlo se exige motivo, la incidencia vuelve a `En curso`, se limpia la resolución propuesta y se avisa al responsable del departamento.
  - Una incidencia cerrada ya no cambia de estado; sí admite comentarios e información adicional.
- **Histórico completo**: tabla `incident_status_history` con cada estado, quién lo cambió, timestamp y nota; tabla `incident_history` con aceptaciones, reasignaciones, cambios de tipología, resoluciones, rechazos, cierres y movimientos de seguidores; tabla `incident_comments` para comentarios. La ficha muestra todo en una línea temporal y, en la columna lateral, el registro completo de estados con sus timestamps.
- **Seguidores**: cualquiera puede seguir/dejar de seguir una incidencia o añadir a otra persona. Se guarda `added_by` y `added_at`; la ficha muestra «Añadido por…». Pueden retirar a un seguidor: la propia persona, quien la añadió, un administrador o el responsable del departamento actual.
- **Comentarios**: cualquier persona activa puede añadir información (con adjuntos) a cualquier incidencia, incluso cerrada o ajena a su departamento.
- **Herramientas de responsable** (solo para el responsable del departamento actual de la incidencia):
  - **Reasignar** a otro departamento: se anula la persona asignada y la resolución, y la incidencia pasa a `Creada` pendiente de que el nuevo departamento la acepte. Los seguidores se conservan.
  - **Cambiar tipología**: permitido en `Creada` y `En curso`. No se permite mientras hay una propuesta de cierre pendiente de confirmación (para no invalidar la resolución elegida) ni sobre incidencias cerradas.

### Notificaciones simuladas (buzones)

No se envía correo real. Cada aviso se guarda en la tabla `notifications` con destinatario de tipo `user` o `department`, email del destinatario, evento, incidencia, autor, título, cuerpo, timestamp y `read_at`. La campana y la página **Notificaciones** muestran la bandeja personal y el buzón del departamento del usuario actual.

| Disparador | Destinatarios |
| --- | --- |
| Se crea una incidencia | Originante (acuse de recibo) **y** buzón del departamento destinatario. |
| Se comenta / se acepta / se cambia la tipología / se confirma el cierre | Originante, persona asignada y seguidores activos, excluyendo a quien realiza la acción. |
| Se reasigna a otro departamento | Originante **y** buzón del nuevo departamento destinatario. |
| La persona asignada propone el cierre | Originante (aunque sea también quien propone el cierre). |
| El originante rechaza el cierre | Responsable del departamento actual. Si el responsable es también la persona asignada, **recibe igualmente el aviso como responsable**. Si el departamento no tiene responsable, el rechazo se registra y la interfaz avisa de que no se pudo generar la notificación. |

### Tablero

Cada usuario ve:

- Incidencias `Creadas` pendientes de aceptar de su departamento (con botón para aceptar).
- Incidencias abiertas por él (en cualquier estado).
- Incidencias asignadas a él.
- Incidencias vivas de las que es seguidor.
- Si es responsable de un departamento, además: incidencias asignadas a personal de su departamento.

### Extracción de datos (restringida)

Visible solo para administradores y responsables de departamento. Se elige un periodo (con atajos de 7/30/90 días, año o todo) y se calcula sobre las **incidencias creadas en ese periodo**:

- Número de incidencias creadas.
- Número por tipología.
- Número por situación (estado actual).
- Número por causa de resolución (incluye «Sin resolución asignada» para las que aún no tienen propuesta).
- Tiempo de resolución de las cerradas: medio, mediano, mínimo, máximo y detalle por incidencia (desde la creación hasta el cierre definitivo; si hubo rechazos, el tiempo sigue contando).
- Exportación **CSV** de las incidencias del periodo (separador `;`, BOM UTF-8).

### Administración (solo administradores)

- **Usuarios**: alta/edición, departamento, rol de administrador, activar/desactivar. Salvaguardas: no se puede desactivar al usuario actual, a un responsable ni a alguien con incidencias vivas como originante o asignado; un responsable no puede cambiar de departamento sin reasignar antes su cargo; no se puede quitar el rol de administrador al usuario actual.
- **Departamentos**: nombre, **buzón de correo obligatorio**, descripción y responsable (debe ser una persona activa del propio departamento). Un departamento solo se puede eliminar si no tiene usuarios ni incidencias. Se permite crearlo sin responsable y avisa de que falta asignarlo.
- **Tipologías y resoluciones**: crear/renombrar/eliminar tipologías y añadir/editar/eliminar sus resoluciones. No se puede eliminar una tipología o resolución que esté siendo usada por incidencias.

## Detalles técnicos

- `src/db/repository.js`: toda la lógica de dominio y las consultas SQL. Valida permisos y reglas aunque la interfaz ya oculte las acciones; las operaciones de escritura van en transacción.
- `src/db/schema.js`: esquema SQLite (claves foráneas, `CHECK` de estados y restricciones de unicidad).
- `src/db/seed.js`: datos de demostración (5 departamentos, 15 usuarios, 7 tipologías, 29 resoluciones y 17 incidencias en distintos estados, con comentarios, seguidores, adjuntos y notificaciones). Las incidencias semilla se crean con las mismas operaciones de dominio para que el histórico sea coherente.
- `src/db/database.js`: carga de `sql.js` (wasm como asset de Vite) y persistencia de la base completa en `IndexedDB` (`incidia-local`). Cada cambio se guarda automáticamente. «Restablecer demo» en el menú de usuario borra la copia local y vuelve a generar los datos iniciales.
- `src/stores/app.js`: estado reactivo de la aplicación, usuario actual (guardado en `localStorage`), notificaciones y avisos.
- `src/views/`: Tablero, listado y alta de incidencias, ficha de incidencia, Notificaciones, Extracción de datos y las tres pantallas de administración.

## Sobre Inspinia

Inspinia es una plantilla comercial de WebAppLayers; no se han copiado ni redistribuido sus archivos CSS/JS. El tema de Incidia reproduce su lenguaje visual (sidebar oscura, primario teal `#1ab394`, topbar clara, tipografía Inter, tarjetas blancas sobre fondo gris azulado y componentes Bootstrap 5) con CSS propio en `src/styles/inspinia.css` e iconos Tabler (MIT). Si se dispone de una licencia de Inspinia, se puede sustituir la capa de estilos por la de la plantilla manteniendo las vistas.

## Limitaciones conocidas de la maqueta

- Sin backend, autenticación ni concurrencia real: los datos viven solo en el navegador donde se abre.
- Los correos no se envían; las notificaciones son registros internos que simulan bandejas y buzones.
- Los adjuntos se guardan íntegros en SQLite y la base completa se vuelve a serializar en cada cambio; es adecuado para una demo, no para grandes volúmenes.
- Los cambios de nombre de usuario, tipología o resolución no reescriben el texto de eventos históricos ya guardados (sí actualizan las vistas actuales).
