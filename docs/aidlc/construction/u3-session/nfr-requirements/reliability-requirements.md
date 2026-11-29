# Requisitos de confiabilidad: U3 sesión completa

Este documento deriva de NFR2, NFR4, NFR7 y NFR9 de `requirements.md` y de las reglas BR9 a BR12 de `rules.md`. Cubre los flujos de `functional-spec.md` y las reglas de reintento de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

## Datos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR2.12 | Ningún cambio que el usuario ya hizo se pierde por falta de conexión, por recargar, por cerrar la pestaña o porque venció la sesión de usuario (401). Todo queda en el `PendingSave` hasta que el servidor lo confirma (BR10.2, BR12.3) | Pruebas de punta a punta: sin conexión, recargar y volver a conectar; 401 y volver a entrar |
| NFR2.13 | El servidor aplica un guardado solo si viene de la pestaña dueña y de la revisión actual (BR10.4). Lo comprueba con una condición sobre `ownerTabId` y `revision` en la misma escritura. La interfaz nunca muestra "Guardado" sin la confirmación del servidor.<br><br>El 409 lleva en el cuerpo `ownerTabId` y `revision`, y la pestaña lo trata así:<br>- Si `ownerTabId` es el suyo, la pestaña sigue siendo la dueña y solo tenía la revisión atrasada (por ejemplo, se perdió una respuesta). Adopta la revisión recibida y reenvía su cambio, sin avisar al usuario.<br>- Si es otro, otra pestaña tomó la sesión, y se aplica BR10.4. | Pruebas de integración: dos pestañas; revisión vieja con el mismo dueño; respuesta perdida |
| NFR2.14 | `workSecondsAccumulated` nunca baja, ni siquiera en una toma (BR10.5): el servidor guarda el mayor entre el valor guardado y el recibido | Prueba de integración |
| NFR2.15 | La sesión nueva nace con la pestaña que la inició como dueña: `POST /api/sessions` recibe `tabId` y guarda `ownerTabId` con `revision = 0` | Prueba de integración |
| NFR2.16 | Cada acción lógica (un guardado, descartar, cerrar) usa una sola `Idempotency-Key`. La clave se mantiene igual, junto con el mismo cuerpo, en todos los reintentos de esa acción, también después de volver a entrar tras un 401. Un guardado nuevo, con contenido distinto, lleva una clave nueva.<br><br>El servidor responde así a una clave repetida (U1):<br>- con el mismo cuerpo, devuelve la respuesta original, con su `revision`, sin volver a aplicarla y sin dar 409;<br>- con otro cuerpo, devuelve 409.<br><br>La clave de un descarte o un cierre pendiente se guarda en el `PendingSave` | Prueba de integración: guardado aplicado y respuesta perdida, reintento con la misma clave → 200 con la respuesta original | Prueba de la interfaz: reintentar tras un 401 reutiliza la clave |
| NFR2.17 | Descartar es una sola transacción: la sesión pasa a `discarded` con la condición `status = active` y se borra `ACTIVE_SESSION`. `LAST_CLOSED` no cambia (BR12.2) | Prueba de integración |

## Calidad, accesibilidad y despliegue

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR4.3 | P3 completa cumple lo básico de WCAG 2.1 AA:<br>- Pausar, Reanudar, Terminar, Descartar, "Sigo aquí" y "Usar aquí" funcionan con teclado.<br>- El cambio de fase se anuncia con una región `aria-live` educada.<br>- La fase y el ciclo se leen en texto, no solo por el color.<br>- El sonido nunca es la única señal. | Análisis automático de accesibilidad y recorrido con teclado en las pruebas de punta a punta |
| NFR7.3 | La cobertura de líneas sigue en 80 % o más sobre todo el proyecto. CI corre todas las pruebas de punta a punta, también las de U2, que quedaron pendientes. | Comando de cobertura y `ci.yml` |
| NFR9.5 | Los cambios a C3 se despliegan con la interfaz en el mismo despliegue:<br>- `tabId` y `baseRevision` son obligatorios en `PATCH`.<br>- Hay campos nuevos y la respuesta 409 `SESSION_TAKEN`.<br><br>Como el esqueleto aún no está desplegado, no hay sesiones viejas sin `revision`. Si existiera alguna, se lee como `revision = 0` y sin dueño, y la primera pestaña que la retoma la toma. | Revisión del contrato y prueba de humo |
