# Requisitos de observabilidad: U3 sesión completa

Este documento deriva de NFR8 de `requirements.md`, de las reglas BR10.3 y BR12.2 de `rules.md` y de los flujos W14 a W17 de `functional-spec.md`. Usa el formato de errores de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U3 hereda el registro cerrado, las 2 alarmas y la retención del esqueleto.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR8.10 | El indicador de guardado tiene 4 estados en texto: "Guardando...", "Guardado", "Sin conexión, se guardará al volver" y "No se pudo guardar" (este último con Reintentar). Nunca queda en "Guardado" si el último cambio no se confirmó | Pruebas de la interfaz de cada estado |
| NFR8.11 | Las operaciones nuevas se registran con su nombre: `sessions.autosave`, `sessions.takeOver` y `sessions.discard`. Los 409 `SESSION_TAKEN` se registran con su `errorCode` y no cuentan como 5xx | Prueba unitaria del registro |
| NFR8.12 | Un error de guardado que no es de conexión ni de sesión vencida se registra en el servidor con su código. En la interfaz queda visible hasta que un guardado posterior tiene éxito | Pruebas de la interfaz |
