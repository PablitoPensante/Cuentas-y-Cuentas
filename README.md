# Mis cuentas

Aplicación personal para escritorio y móvil que administra cuentas, saldos, ingresos, gastos e importaciones de Excel. Usa Supabase Auth y políticas RLS para que cada usuario solo pueda leer y modificar su propia información.

## Funciones actuales

- Inicio de sesión por correo y contraseña, sin registro público.
- Datos financieros completamente separados entre usuarios.
- Dashboard con saldo consolidado y acceso directo a **Registrar movimiento**.
- Cuentas editables con saldo base, entradas, salidas y cantidad de movimientos.
- Creación, edición y desactivación de cuentas; al desactivar una cuenta se conserva el historial.
- Plan de cuotas del carro con meta, valor de cuota, barra de progreso y registro de cada pago.
- Plan de ahorro para la consola con meta editable, aporte sugerido y registro de ahorros.
- Importación de archivos `.xlsx` de hasta 10 MB y 10.000 filas de datos.
- Lectura automática de todas las hojas compatibles del libro, aunque sus encabezados estén en filas distintas.
- Reconocimiento del formato estándar Fecha/Tipo/Monto y del formato histórico separado en Ingresos/Egresos.
- Consolidación con hoja de origen, categorización automática, vista previa por hoja y prevención de duplicados.
- Referencia Excel editable únicamente por el propietario; no es obligatorio que las demás hojas tengan exactamente el mismo nombre.
- Sin botones ni funciones para descargar plantillas, copias compatibles, exportaciones o formatos oficiales.

## Activación con Supabase

1. Crea un proyecto en Supabase.
2. Ejecuta [supabase/schema.sql](supabase/schema.sql) en el SQL Editor.
3. En Authentication, desactiva el registro público.
4. Copia `.env.example` como `.env.local` y configura `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
5. Crea los dos usuarios privados con el script seguro descrito abajo.
6. Ejecuta `npm run dev`.

### Crear o actualizar los usuarios privados

El script [scripts/create-users.mjs](scripts/create-users.mjs) crea a Nancy como usuaria independiente y a Pablo como propietario. También carga únicamente para Pablo los saldos iniciales de Nequi, efectivo, Davivienda y Daviplata, el plan de cuotas del carro y el ahorro para la consola.

En una sesión temporal de PowerShell define las variables necesarias y ejecuta:

```powershell
$env:SUPABASE_URL = 'URL_DEL_PROYECTO'
$env:SUPABASE_SERVICE_ROLE_KEY = 'CLAVE_SERVICE_ROLE'
$env:NANCY_PASSWORD = 'CONTRASEÑA_ENTREGADA'
$env:PABLO_PASSWORD = 'CONTRASEÑA_ENTREGADA'
node scripts/create-users.mjs
```

Las contraseñas suministradas por el propietario no se escriben en el repositorio. La clave `service_role` es exclusivamente administrativa: nunca debe ponerse en `.env.local`, en variables `VITE_*` ni en el navegador.

## Cómo funciona la importación de Excel

1. Pablo entra como propietario y abre **Excel**.
2. Selecciona la cuenta que se usará cuando una hoja antigua no indique una cuenta.
3. Usa **Seleccionar Excel**. La aplicación revisa todas las hojas y detecta su fila de encabezados.
4. Los movimientos compatibles se consolidan en una sola vista previa, conservando la hoja y fila de origen.
5. Las filas válidas se pueden importar aunque otras filas antiguas tengan fechas incompletas.
6. **Cargar Excel como referencia** permite al propietario guardar una relación visual de columnas, sin convertirla en una restricción rígida.

Nancy puede importar sus propios movimientos, pero no puede modificar la referencia del propietario. Las hojas sin cuenta usan la cuenta elegida antes del análisis y las categorías históricas se relacionan con las categorías disponibles del usuario.

## Comandos

- `npm run dev`: servidor local.
- `npm run build`: validación de TypeScript y compilación de producción.
- `npm run lint`: revisión estática.
- `npm audit --omit=dev`: revisión de dependencias de producción.

## PWA y GitHub Pages

La compilación de producción usa la base `/Cuentas-y-Cuentas/`, genera una PWA instalable y nunca activa una versión nueva sin que el usuario pulse **Actualizar ahora**. La aplicación puede registrar trabajo pendiente antes de la recarga mediante `registerBeforePwaUpdate` o escuchando el evento cancelable `cuentas:pwa-before-update`.

Para desplegar:

1. En GitHub, configura **Settings → Pages → Source: GitHub Actions**.
2. Crea los secretos del repositorio `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. La clave `service_role` no debe configurarse en Actions ni en variables `VITE_*`.
3. En Supabase Auth agrega `https://<usuario>.github.io/Cuentas-y-Cuentas/` a las URL permitidas de redirección.
4. Publica en `main`; el workflow `.github/workflows/deploy-pages.yml` ejecutará instalación, lint, build y despliegue.

El service worker precarga únicamente archivos estáticos de la aplicación. Las solicitudes a Supabase, comprobantes y URL firmadas permanecen en modo red y no se guardan en caché. Los permisos de notificaciones solo se solicitan desde la acción explícita del usuario disponible en Ajustes.
