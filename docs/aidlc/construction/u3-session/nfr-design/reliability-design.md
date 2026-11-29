# Diseño de confiabilidad: U3 sesión completa

Este documento explica cómo se cumplen los requisitos de `reliability-requirements.md` con la tecnología de `tech-stack-decisions.md`. Cubre los flujos de `functional-spec.md` y las reglas de reintento de `contract-summary.md`. Ver `logical-components.md`.

## El ciclo de un guardado (NFR2.12, NFR2.13, NFR2.16)

En la interfaz, el módulo `sessionSync` sigue estos pasos en cada guardado:

1. **Cambio.** Un cambio en las notas, o un cambio de fase, pausa o reanudación, actualiza el estado local. Ese estado se escribe enseguida en el `PendingSave` de `localStorage` (Q1).
2. **Envío.** Si no hay un envío en curso, se programa uno para dentro de 4 s como máximo. Así queda 1 s para la petición y se cumple el guardado en 5 s o menos de BR10.1, porque la API responde en 500 ms o menos. El envío lleva una `Idempotency-Key` nueva, el `tabId`, la `baseRevision` conocida y el estado completo. La clave y el cuerpo se guardan en el `PendingSave` antes de enviar.
3. **Respuesta.**
   - **200:** se guarda la `revision` nueva. Si nadie cambió nada desde ese envío, se borra el `PendingSave` y el indicador dice "Guardado". Si hubo cambios, se programa otro envío.
   - **Fallo de red o 5xx:** se reintenta con la misma clave y el mismo cuerpo, según C3 (1, 2 y 4 s). Mientras tanto el indicador dice "Sin conexión, se guardará al volver" o "Guardando...". Tras el tercer fallo de un 5xx aparece "No se pudo guardar" con Reintentar.
   - **409:** se trata según su código, como dice la sección "En el servidor".
   - **401:** el texto queda en el búfer, se pide entrar y, al volver, se reintenta con la misma clave (BR12.3).
4. **Cambios durante un envío.** Si llegan cambios mientras hay un envío en curso, no se lanza otro en paralelo. El siguiente sale al terminar el actual. Así nunca hay dos guardados de la misma pestaña al mismo tiempo.

## En el servidor

- **NFR2.13, NFR2.14 y NFR2.16 (algoritmo de `PATCH /api/sessions/{id}`):** el servidor lee la sesión y luego escribe con una condición optimista sobre `revision`.
  1. **Leer.** `GetItem` de la sesión con lectura fuerte.
  2. **Repetición.** Si `lastSaveKey` de la sesión es igual a la `Idempotency-Key` recibida, ese guardado ya se aplicó. Se responde 200 con el estado actual, sin escribir nada (NFR2.16).

     La clave del último guardado vive en la propia sesión, no en un elemento `IDEMP#` aparte, así cada autoguardado es una sola escritura. Una clave más vieja que la última no puede llegar, porque cada pestaña envía de a un guardado a la vez.
  3. **Clasificar.** Según lo leído:
     - si `status` no es `active`, se responde 409 `SESSION_NOT_ACTIVE`, con el estado;
     - si no es `takeOver` y `ownerTabId` es otro, 409 `SESSION_TAKEN`;
     - si no es `takeOver`, el dueño es el mismo y `revision` es distinta de `baseRevision`, 409 `REVISION_STALE`.
  4. **Calcular.**
     - `workSecondsAccumulated = max(leído, recibido)`.
     - En una toma, las notas recibidas se aplican solo si `baseRevision` es mayor o igual que la `revision` leída. Si no, se conservan las guardadas y se responde `notesKept: true`.
  5. **Escribir.** Un solo `UpdateItem`, no una transacción. Escribe los valores calculados, `revision = leída + 1`, `lastSaveKey` y, en una toma, `ownerTabId = :tabId`. La condición es `revision = :revisionLeída AND status = active`. Si falla, porque alguien escribió entre la lectura y la escritura, se vuelve al paso 1 una vez, y después se responde 409 `CONFLICT`.
- **NFR2.15:** `POST /api/sessions` recibe `tabId` y guarda `ownerTabId = tabId`, `revision = 0` y `lastSaveKey` vacío.
- **Qué hace la interfaz con cada 409:**
  - `REVISION_STALE` o `CONFLICT`: adopta la `revision` recibida y reenvía, sin aviso. Lo hace como máximo 3 veces seguidas; después pasa al estado de error con Reintentar, así nunca hay un bucle.
  - **Descartar y completar no exigen ser la pestaña dueña:** son decisiones explícitas del usuario. La otra pestaña se entera en su siguiente guardado por `SESSION_NOT_ACTIVE`.
  - `SESSION_TAKEN`: detiene el reloj y muestra "Esta sesión sigue en otra pestaña" con "Usar aquí".
  - `SESSION_NOT_ACTIVE`:
    1. Guarda el texto no enviado como texto no guardado (ver `security-design.md`).
    2. Borra el `PendingSave` de esa sesión.
    3. Vuelve al Inicio con "Esta sesión ya se cerró o se descartó en otra pestaña. Tu texto no guardado está disponible para copiar."
- **NFR2.17 (descartar):** una transacción que hace tres cosas: actualiza la sesión a `discarded` y escribe `discardedAt` (con la condición `status = active`), borra `ACTIVE_SESSION` y escribe la clave de idempotencia `IDEMP#`, como en U1. `LAST_CLOSED` no se toca.
  - Si la sesión ya no está activa, se responde 409 `SESSION_NOT_ACTIVE` y la interfaz lo trata como arriba.
  - Cerrar y descartar sí guardan `IDEMP#`, como en U1, porque son acciones únicas. Así un reintento devuelve el mismo resultado.
- **Cierre y búfer:** "Completar sesión" envía primero el `PendingSave`, si existe, y espera su 200. Después cierra. Si el envío del búfer recibe `SESSION_NOT_ACTIVE`, el cierre no se intenta.

## Calidad, accesibilidad y despliegue

- **NFR4.3:**
  - P3 tiene una región `aria-live="polite"` para la fase y una `role="status"` para el indicador de guardado.
  - "¿Sigues ahí?" y "Esta sesión sigue en otra pestaña" usan `ConfirmDialog`, con trampa de foco.
  - El sonido acompaña al texto, nunca lo reemplaza.
- **NFR7.3:** las pruebas nuevas entran en la misma cobertura. `ci.yml` pasa a correr `npx playwright test`, con todas las pruebas de punta a punta, en lugar de una sola.
- **NFR9.5:** la interfaz y la función se despliegan juntas, como en U2. Una sesión sin `revision` se lee como `revision = 0` y sin dueño. La primera pestaña la toma con `takeOver`.
