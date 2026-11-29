# Diseño de seguridad: U3 sesión completa

Este documento explica cómo se cumplen los requisitos de `security-requirements.md` con la tecnología de `tech-stack-decisions.md`. Cubre los flujos W13 a W17 de `functional-spec.md` y el contrato C3 de `contract-summary.md`. Ver `logical-components.md`.

U3 usa el autorizador, la validación con zod, el registro de campos cerrados y la política de contenido del esqueleto.

## Requisitos

- **NFR1.18 (búfer en el navegador):**
  - **Dónde vive:** `localStorage` bajo la clave `mlc.pendingSave.v1.<sessionId>`. Solo la pestaña dueña la escribe.
  - **Texto no guardado:** lo que no se pudo enviar se guarda aparte, bajo `mlc.unsaved.v1.<tabId>`. Pasa en tres casos: una pestaña que perdió la sesión (`SESSION_TAKEN`), una toma con `notesKept`, o una sesión que ya no está activa. Ninguna otra pestaña lo escribe ni lo borra. Se muestra como "Texto no guardado de esta pestaña", con "Copiar" y "Descartar", y solo "Descartar" lo borra.
  - **Qué guarda:** un objeto JSON con `sessionId`, `notes`, el estado del Pomodoro, `tabId`, `baseRevision`, `pendingAction` (guardado, descartar o cerrar) e `idempotencyKey`.
  - **Qué no guarda:** tokens ni datos de la meta.
  - **Cuándo se borra:** solo en los casos de NFR1.18.
  - **Al pulsar "Salir":**
    1. Se intenta enviar el búfer.
    2. Si no se puede, `ConfirmDialog` muestra "Tienes cambios sin guardar. Si sales ahora, se perderán.", con "Salir igual" y "Cancelar".
    3. Solo "Salir igual" borra el búfer y los tokens.
  - **Al abrir la app:** si hay un `PendingSave` de una sesión que ya no es la activa, no se envía a otra sesión.
    1. Su texto pasa a un texto no guardado y se muestra como "Texto no guardado de una sesión anterior", con "Copiar" y "Descartar".
    2. Se borra el `PendingSave` viejo.
    3. El texto solo desaparece cuando el usuario elige "Descartar".
- **NFR1.19:** los esquemas de zod de `PATCH` agregan `paused`, `pauseReason`, `tabId` (UUID), `baseRevision` (entero ≥ 0) y `takeOver`. El de `POST /api/sessions` agrega `tabId`, y el de `discard` no lleva cuerpo. Se validan antes de cualquier lógica, como en U1.
- **NFR1.20:** `POST /api/sessions/{id}/discard` ya está declarada con el autorizador desde el esqueleto. El router mantiene la comprobación de `sub`.
- **NFR1.21:** el sonido es `web/public/sounds/phase.ogg`. Lo sirve la CDN desde el mismo origen, se descarga con `fetch` y se reproduce con Web Audio. La descarga la permite la directiva `connect-src 'self'` que ya existe, así que la política de contenido no cambia.
