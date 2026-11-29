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
- Importación de archivos `.xlsx` de hasta 5 MB y 5.000 movimientos.
- Modelo Excel definido por el propietario: detecta hoja, fila de encabezados y columnas, y permite relacionarlas con los campos de la aplicación.
- Validación estricta contra el modelo activo y prevención de duplicados.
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

## Cómo funciona el modelo Excel

1. Pablo entra como propietario y abre **Excel**.
2. Usa **Cargar Excel como nuevo modelo**.
3. La aplicación detecta la hoja, la fila de encabezados y las columnas.
4. El propietario relaciona Fecha, Tipo, Cuenta, Categoría, Descripción, Monto y la Nota opcional.
5. Al activarlo, cualquier importación posterior debe coincidir con esa misma hoja, fila y orden de columnas.

Nancy puede usar el modelo activo para importar sus propios movimientos, pero no puede modificarlo. Las cuentas y categorías mencionadas en cada archivo deben existir en el usuario que realiza la importación.

## Comandos

- `npm run dev`: servidor local.
- `npm run build`: validación de TypeScript y compilación de producción.
- `npm run lint`: revisión estática.
- `npm audit --omit=dev`: revisión de dependencias de producción.
