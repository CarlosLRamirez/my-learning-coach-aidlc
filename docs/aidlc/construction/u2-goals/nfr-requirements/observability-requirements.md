# Requisitos de observabilidad: U2 metas completas

Este documento deriva de NFR8 de `requirements.md`, de los flujos W7 a W12 de `functional-spec.md` y de las reglas de `rules.md`. Respeta el formato de errores de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U2 hereda del esqueleto el registro estructurado con campos cerrados, las 2 alarmas, la retención de 14 días y la ruta de salud.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR8.7 | Cada operación nueva registra su nombre en `operation` (por ejemplo `goals.activate`, `milestones.toggle`, `waitlist.add`). El registro nunca incluye títulos, nombres ni definiciones | Prueba unitaria del registro |
| NFR8.8 | Todo error de una operación de U2 se muestra en la pantalla donde ocurrió, en texto y con Reintentar. Un 409 por regla de negocio muestra el mensaje de la regla, no un error genérico. Ejemplos: "La meta necesita al menos un hito" y "Termina o descarta la sesión activa antes de cambiar de meta." | Pruebas de la interfaz |
| NFR8.9 | Los rechazos por regla (409) se registran con su `errorCode` y no cuentan como 5xx. No disparan la alarma de errores del esqueleto | Prueba unitaria del registro y revisión de la alarma |
