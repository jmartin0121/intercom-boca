# Intercom

Piloto multiusuario. GitHub recibe el código; Supabase, los registros privados; Cloudflare Pages, solo la carpeta compilada `dist`. No compartas los casos, el Word o comprobantes de campo en el repositorio. No apliques este esquema en Almacén, Recepciones o Incidencias.

## Preparación privada

1. Crear un proyecto Supabase exclusivo. Revisar el costo real primero y no contratar sin autorización.
2. Ejecutar por separado en ese proyecto `database/01-esquema.sql`, la carga privada `02-carga-privada.sql` (carpeta hermana Datos_privados), y `database/03-backup.sql`. Después, aplica `database/04-hitos-apartamento.sql` para agregar los hitos de señalización y ubicación. No guardar la carga en GitHub. Antes de habilitar acceso, concilia el conteo con el levantamiento autorizado y verifica que no se hayan marcado cierres no documentados.
3. Desactivar registros públicos y sesiones anónimas en Auth. Crear solamente usuarios autorizados. Para vincularlos, desde el SQL Editor, ejecutar una instrucción como esta con el UUID verificado que muestra Auth; asignar `admin`, `tecnico` o `consulta` según corresponda, sin compartir contraseñas por chat:

```sql
insert into public.intercom_members(user_id,role,display_name)
values ('UUID-DE-AUTH', 'admin', 'Nombre de la persona');
```

Administración crea, edita y exporta. Técnico actualiza casos existentes. Consulta puede ver el tablero. No hay acceso a los datos para visitantes sin una cuenta autorizada. La bitácora de la base registra quién guardó cada cambio. No se permite eliminar casos desde el tablero.

## Publicación en Cloudflare Pages

1. Crear un repositorio independiente con la visibilidad que confirme el responsable. Subir únicamente el contenido de esta carpeta (nunca la carpeta Datos_privados).
2. En Cloudflare Pages, seleccionar integración con GitHub y elegir ese repositorio. Rama de producción: `main`. Comando: `npm run build`. Directorio de salida: `dist`.
3. Configurar `INTERCOM_SUPABASE_URL` y `INTERCOM_SUPABASE_PUBLISHABLE_KEY`. Esta última se incluye en el navegador por diseño. Nunca poner una clave `secret` o `service_role` en Cloudflare Pages, archivos del sitio ni GitHub. Configura también INTERCOM_APPROVED_PROJECT_REF con el identificador del proyecto exclusivo de Intercom. La compilación rechaza una URL que no coincida con esa referencia.
4. Verificar primero con un caso sintético y dos cuentas, en sesiones distintas: sin iniciar sesión no hay datos; Consulta no guarda; Técnico guarda uno de los hitos; el Tablero de Consulta recibe la actualización y el historial sin recargar. Probar conflicto con dos ediciones del mismo caso y reconexión. No declarar la edición en vivo verificada hasta completar esta prueba contra el proyecto real.
5. Si hay avances guardados en el piloto HTML local, exportar el JSON y reconciliarlo por identificador y versión; no sustituir automáticamente el progreso ni cargar el Word por segunda vez. El SQL inicial es idempotente respecto a los identificadores originales; no sobrescribe avances existentes.
6. Descargar el respaldo JSON desde la sesión de Administración y guardarlo en una carpeta privada de iCloud Drive. El respaldo no incluye contraseñas ni claves. No funciona como base en vivo ni está programado para subirse a iCloud automáticamente. Restaurar el respaldo completo es una operación administrativa independiente, no una carga cotidiana.

## Instalar desde el navegador

Tras publicarse por HTTPS en Cloudflare Pages, abre la URL del tablero y toca **Instalar app**. Si el navegador no abre el instalador, las instrucciones dentro del tablero muestran cómo hacerlo desde Chrome o Edge y desde Safari de iPhone/iPad. El icono abre la misma web en una ventana dedicada, con la misma cuenta y los datos de Supabase; no se requiere una tienda de aplicaciones.

La página de respaldo sin conexión no guarda credenciales, solicitudes al API ni datos de los casos. Necesitas Internet para consultar y guardar avances. Antes del lanzamiento, comprobar instalación en Chrome/Edge, «Agregar a pantalla de inicio» en Safari iPhone/iPad y apertura por el icono. Confirmar que el equipo pueda guardar desde el móvil y ver el cambio en otra sesión de escritorio.

## Verificaciones disponibles

`npm ci` y `npm test` prueban el esquema, los permisos y la carga en PostgreSQL local embebido. El repositorio solo incluye datos sintéticos de prueba. `node build.mjs --unconfigured` construye una vista sin conexión al proyecto. La versión publicada debe apuntar al proyecto Supabase real y no incluye el levantamiento en los archivos estáticos.

La fecha de incorporación al tablero no es la fecha del levantamiento original. Los registros «Correcto» del Word no se cuentan como reparaciones cerradas; «Sin respuesta» no confirma una falla.