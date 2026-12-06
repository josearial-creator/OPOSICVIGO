# Copia previa al corte: ejecución y evidencias privadas

No ejecutar hasta terminar la integración real y disponer de un candidato aprobado. No cambiar autoridades, rutas ni secretos. No copiar datos a GitHub/CI/chat. Mantener Vercel activo. Este procedimiento no certifica por sí solo la migración.

## 1. Ubuntu: reutilizar servicio instalado
Comprobar el checkout de la rama y CI del SHA candidato. Confirmar que no hay copia en curso, que el disco independiente está montado y que la configuración del servicio apunta al repositorio dedicado. No mostrar EnvironmentFile ni credenciales.

```sh
mountpoint -q /mnt/iomega || exit 1
df -h /mnt/iomega
sudo systemctl is-active rumbo-backup.timer
sudo systemctl show rumbo-backup.service -p ActiveState -p Result -p ExecMainStatus
```

Durante la ventana acordada, suspender escrituras desde todos los clientes y procesos de integración de Rumbo (no otros proyectos). Si no es posible asegurar la quiescencia, la copia sigue siendo útil pero no autoriza el corte. No desactivar el timer de forma permanente.

```sh
sudo systemctl start rumbo-backup.service &&
sudo systemctl show rumbo-backup.service -p Result -p ExecMainStatus &&
sudo journalctl -u rumbo-backup.service -n 15 --no-pager
```

Exigir Result=success, ExecMainStatus=0 y una línea nueva «Copia verificada» con snapshot ID y recuentos. El servicio verifica dump y SHA-256 por registro. Anotar ID exacto, nunca usar latest para verificar esta copia.

## 2. Restauración independiente del snapshot API
Usar el repositorio y contraseña ya configurados, sin leer ni imprimir la contraseña. Comprobar el ID anterior en el listado y verificar el repositorio. Estos comandos deben ejecutarse localmente por un operador autorizado; sustituir SNAPSHOT_ID por el ID exacto.

```sh
sudo restic -r /mnt/iomega/rumbo-restic --password-file /etc/rumbo-backup/restic-password snapshots --tag rumbo-api
sudo restic -r /mnt/iomega/rumbo-restic --password-file /etc/rumbo-backup/restic-password check
```

Para restaurar sin generar JSON personal en disco, usar el verificador de abajo desde el checkout actualizado. No enviar el contenido de restic dump al terminal. Mantener pipefail; un fallo en cualquiera de los procesos invalida la evidencia.

```bash
set -o pipefail
sudo restic -r /mnt/iomega/rumbo-restic --password-file /etc/rumbo-backup/restic-password dump SNAPSHOT_ID /rumbo.json |
python3 ops/rumbo-production/verify-api-restore.py
```

El verificador solo muestra recuentos y una huella global del archivo; no muestra identificadores ni contenido. Comparar recuentos con la copia fresca. Esto es recuperación independiente de la exportación API, no restauración de la aplicación ni comparación del contenido descifrado.

## 3. Cubrir fuentes no incluidas en backup.py
El backup instalado solo obtiene history, evolution, modules, favorites, notes y training; no confundir versiones de sobres con registros lógicos. Inventariar además:
- almacenamiento local por cada origen y dispositivo autorizado (IndexedDB/localStorage y borradores), incluidos registros pendientes de sincronizar;
- D1 y KV realmente utilizados por Rumbo, incluidos datos que no exponen las seis API; confirmar bindings y paginación en el entorno autorizado;
- observatorio, prácticas, integraciones y configuraciones, incluido Calendar y sus dependencias;
- material de recuperación de claves, identidad y revocación, preservando secretos por separado con permisos restrictivos.

Exportar mediante mecanismos existentes y aprobados; guardar cada exportación directamente cifrada o en almacenamiento temporal privado adecuado. No poner claves en un repositorio Git ni exportar credenciales de Google a logs. No crear un nuevo repositorio Restic ni ejecutar prune. Registrar IDs de snapshots y comprobar restauración de cada fuente. No sustituir datos reales por fixtures o por datos vacíos de la preview de distinto origen.

## 4. Evidencia y decisión
Conservar informe privado con fecha UTC, SHA de candidato, origen/dispositivo, recuento lógico, recuento de versiones, hash canónico del contenido, ID de copia, comparación con restauración, conflictos y limitaciones. Comparar origen congelado y destino descifrado en entorno privado. Usar REQUIRED_SOURCES y assessMigration de migration-release-gate.mjs; no marcar independentRestoreVerified hasta completar todas las fuentes y restauración real. No publicar hashes por registro ni datos personales en GitHub. HANDOFF solo recibe estado agregado y bloqueos sin secretos.

Si falta una fuente, hay truncamiento, discrepancia, conflicto sin resolver o no se puede restaurar, detener el corte. No activar Worker ni retirar Vercel. Si la ventana se cancela, reanudar las escrituras normales en la autoridad antigua y repetir la copia final cuando proceda.
