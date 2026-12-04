# Copia independiente de Rumbo (Ubuntu)

No ejecutar desde GitHub Actions con credenciales personales. El proceso lee exclusivamente las seis rutas privadas de Cloudflare y cifra el resultado en un repositorio Restic independiente. No escribe datos en Cloudflare, no elimina archivos y no genera JSON personal en disco sin cifrar. Verifica cada copia mediante restic dump y SHA-256. No es una restauración en la aplicación; conserva los sobres y las anotaciones remotas para una recuperación posterior. No captura registros aún locales, D1, credenciales ni datos de módulos que no hayan sincronizado. Las API de notas y entrenamiento tienen un límite de 1000; el programa falla de forma explícita si llega a él. KV es eventualmente consistente, por lo que la exportación no es una transacción global.

## Instalación manual (no ejecutada)

1. Instalar Python 3 y Restic en el servidor. Crear una cuenta de sistema sin inicio de sesión llamada rumbo-backup. Copiar backup.py a /opt/rumbo-backup/backup.py, propiedad de root.
2. Crear /etc/rumbo-backup con propietario root, grupo rumbo-backup y modo 0750. Crear los archivos access y restic-password con modo 0600 y propietario rumbo-backup. Introducir la contraseña privada de Rumbo y una contraseña independiente para Restic usando un editor local, nunca GitHub, chat ni argumentos de shell. Guardar ambas en un lugar seguro por separado.
3. Elegir un repositorio Restic dedicado en un disco independiente montado (no el disco del servidor ni el mismo repositorio de Backrest sin revisión). Dar acceso de escritura únicamente a la cuenta de servicio. Inicializarlo una sola vez con restic init bajo esa cuenta y las variables adecuadas.
4. Crear /etc/rumbo-backup/config, propietario root, modo 0600, con estas variables (sustituir la ruta por la real):

    RUMBO_ACCESS_FILE=/etc/rumbo-backup/access
    RESTIC_PASSWORD_FILE=/etc/rumbo-backup/restic-password
    RESTIC_REPOSITORY=/ruta/del/disco/montado/rumbo-restic

5. Instalar las unidades en /etc/systemd/system. Crear un override de rumbo-backup.service con ReadWritePaths apuntando al repositorio real y RequiresMountsFor a la ruta del disco (este último en [Unit]). Asegurarse de que el montaje existe: no copiar al directorio subyacente por error.
6. Ejecutar systemctl daemon-reload, systemctl start rumbo-backup.service y journalctl -u rumbo-backup.service -n 20. Solo si aparece "Copia verificada" con los recuentos correctos, habilitar systemctl enable --now rumbo-backup.timer. Confirmar con systemctl list-timers rumbo-backup.timer.

No habilitar la eliminación automática de copias. Revisar espacio y retención tras verificar las restauraciones. El repositorio debe quedar incluido en el plan de protección independiente adecuado, evitando copias recursivas. La contraseña del repositorio es imprescindible para recuperar datos. Los sobres cifrados de la aplicación también requieren su frase original.
