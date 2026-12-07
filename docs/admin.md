# Panel de admin (solo en tu PC)

Un tablero con lo esencial del sitio: **en vivo** (quién está ahora y qué ve), **tráfico** (visitas por día y hora, nuevos vs. los que regresan, de dónde llegan, países, dispositivos, páginas), **usuarios** (registros, activos, portafolios), **catálogo** (cartas sin precio, solo listado, sin PSA 10/9, por juego) y **salud** (tamaño de la base, últimas corridas, errores, eBay, mensajes de ayuda).

## Por qué es seguro

- **No está en internet.** Corre en tu PC y escucha solo en `127.0.0.1`: ni otra compu de tu red ni nadie de fuera lo puede abrir. No se publica en Vercel (nada del sitio lo importa).
- **Contraseña.** Solo se guarda su hash (scrypt) en `%USERPROFILE%\.micolector\admin.json`, fuera del repo. Tras 5 intentos fallidos se bloquea 1 min, luego 2, 4… hasta 1 h.
- **Sesión** en memoria (cookie HttpOnly + SameSite=Strict, 8 h). Al cerrar el panel se cierran todas.
- **Solo lectura.** Cada consulta corre en una transacción `read only`: el panel no puede cambiar ni borrar nada en la base.
- Contra trucos del navegador: solo contesta si la página se abrió como `127.0.0.1`/`localhost` (DNS rebinding), revisa el origen de cada envío y manda CSP estricta (sin scripts de fuera, no se puede meter en un iframe).
- Lo que el sitio guarda de cada visita es anónimo (ver abajo): aunque alguien viera el panel, no hay IPs ni a quién pertenece cada visita.

## Usarlo

Una sola vez (si ya tienes `Documents\micolector` con `apps\api\.env` y su `DATABASE_URL`, como para eBay, sáltate el paso 2):

1. PowerShell:
   ```powershell
   cd $HOME\Documents\micolector
   git pull
   npm install
   ```
2. Si no existe, crea `apps\api\.env` con una línea `DATABASE_URL=` + la URL de Neon (la pegas tú).

Cada vez:

```powershell
cd $HOME\Documents\micolector
npm run admin -w api
```

La primera vez te pide crear la contraseña (mínimo 12 caracteres). Luego se abre solo `http://127.0.0.1:4848`. Para cerrarlo: `Ctrl+C` en la ventana de PowerShell.

- Cambiar la contraseña: `npm run admin -w api -- --password`
- Otro puerto: `$env:ADMIN_PORT=4900; npm run admin -w api`
- Extra opcional: en Neon puedes crear un rol de solo lectura y usar esa URL solo para el panel.

## Qué mide el sitio (anónimo)

Tabla `visits` (migración 025), una fila por página vista, se borra a los 90 días:

| Campo | Qué es |
| --- | --- |
| `visitor` | huella de **un día**: sha256(sal del día + IP + navegador). La sal cambia cada día y la de ayer se borra, así que no se puede seguir a alguien de un día a otro ni sacar la IP. |
| `is_new` | el navegador no tenía la marca `mc_visto` en su almacenamiento (es una bandera, no un identificador). |
| `source` | solo el dominio de donde llegó (`google.com`) o `utm_source`; vacío = directo. |
| `country` | país que da Vercel (`x-vercel-ip-country`). |
| `device`, `lang`, `logged` | celular/tableta/computadora, idioma del navegador, si tenía sesión (sin decir cuál). |

Los bots conocidos no se cuentan. El aviso de privacidad ya lo explica (7 dic 2026).

Para medir una campaña, comparte el link con `?utm_source=nombre` (ej. `https://micolector.vercel.app/?utm_source=instagram-bio`).
