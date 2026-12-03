# Ventas de eBay desde la PC

> **Ya no se usa.** eBay le pone captcha al Edge controlado por este script. Lo semanal ahora es la extensión: ver [ebay-extension.md](ebay-extension.md).

eBay pide iniciar sesión para ver las **vendidas**, así que el trabajo de GitHub ya no puede leerlas. Las lee la PC de Ogar (Windows) con Microsoft Edge y una **cuenta de eBay solo para el proyecto**. No uses la cuenta personal: eBay no permite lectura automática y podría suspender la cuenta.

El script va despacio (6 a 10 segundos por carta). Desde México eBay muestra pesos y "Vendido"; el script los pasa a dólares con el tipo de cambio que ya guardamos. Si eBay pide captcha o volver a iniciar sesión, se detiene, y no intenta saltárselo.

## Una sola vez

1. Instala [Node 22 LTS](https://nodejs.org) y [Git](https://git-scm.com).
2. En PowerShell:
   ```powershell
   cd $HOME\Documents
   git clone https://github.com/Master1101/micolector.git
   cd micolector
   npm install
   ```
3. Crea `apps\api\.env` con una línea: `DATABASE_URL=` + la URL de Neon (la misma del secreto de GitHub).
4. Crea la cuenta de eBay del proyecto con un correo aparte.
5. Inicia sesión una vez (se abre Edge; escribe tú el correo y la contraseña, y marca "Stay signed in"):
   ```powershell
   npm run ebay:pc -w api -- --login
   ```
   La sesión queda guardada en `%USERPROFILE%\.micolector\ebay-perfil`.

## Correrlo

```powershell
cd $HOME\Documents\micolector
git pull
npm run ebay:pc -w api -- --limit 300
```

Se abre una ventana de Edge que va buscando sola. Puedes minimizarla, pero no la cierres. 300 cartas tardan unos 40 minutos.

## Cada semana, solo (Programador de tareas)

En PowerShell como administrador (martes 3 am, después del sync del lunes):

```powershell
$a = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c cd /d %USERPROFILE%\Documents\micolector && git pull && npm run ebay:pc -w api -- --limit 300 >> %USERPROFILE%\.micolector\ebay.log 2>&1"
$t = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Tuesday -At 3am
Register-ScheduledTask -TaskName "MiColector eBay" -Action $a -Trigger $t -Description "Ventas de eBay de MiColector"
```

La PC tiene que estar prendida y con tu sesión de Windows abierta. Si en `ebay.log` sale "inicio de sesión", corre otra vez `--login`.

La variable `EBAY_ENABLED` de GitHub puede quedarse en 0: si está en 1, el trabajo de GitHub solo se detiene en la primera carta.
