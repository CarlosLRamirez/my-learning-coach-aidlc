# Requisitos de seguridad: U3 sesión completa

Este documento deriva de NFR1 de `requirements.md`, de las reglas BR10 a BR12 de `rules.md` y de los flujos W13 a W17 de `functional-spec.md`. Se apoya en el contrato C3 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U3 corre en la misma aplicación que U1 y U2, y hereda de ellas la entrada con el servicio de usuarios, el autorizador, HTTPS, la validación por esquemas, el registro sin datos personales y la política de contenido. Aquí van solo los requisitos que agrega U3.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR1.18 | El búfer sin conexión (`PendingSave`) guarda solo lo necesario para reenviar la sesión: `sessionId`, notas, estado del Pomodoro, `tabId`, `baseRevision` y las `Idempotency-Key` de las acciones pendientes (NFR2.16). No guarda tokens ni datos de la meta, y usa una clave propia de la app.<br><br>Se borra en estos casos:<br>- cuando el servidor confirma el guardado;<br>- cuando el servidor confirma que la sesión se completó o se descartó;<br>- al pulsar "Salir": primero se intenta enviar. Si no se puede, `ConfirmDialog` avisa "Tienes cambios sin guardar. Si sales ahora, se perderán." con "Salir igual" y "Cancelar". Solo se borra si se elige "Salir igual" (NFR2.12) | Prueba de la interfaz: después de "Salir", el almacenamiento local no tiene `PendingSave` ni tokens de acceso |
| NFR1.19 | Los cuerpos nuevos de `PATCH` (`paused`, `pauseReason`, `tabId`, `baseRevision`, `takeOver`) y de `discard` se validan en el servidor antes de cualquier lógica. `tabId` debe tener el formato de un UUID. Lo inválido responde 400 sin guardar nada | Pruebas unitarias de los esquemas |
| NFR1.20 | La ruta de descarte exige un token válido, como las demás. Sin él responde 401 sin datos | Prueba de integración: descarte sin token → 401 |
| NFR1.21 | El sonido del cambio de fase es un archivo propio de la app, servido desde el mismo origen. No se usa ningún servicio externo, así la política de contenido sigue sin cambios | Revisión del código y de la política de contenido |
