# Requisitos de observabilidad: U4 avance

Este documento deriva de NFR8 de `requirements.md`, de las reglas BR15.1 y BR15.3 de `rules.md` y de los flujos de `functional-spec.md`. Usa el formato de errores de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR8.13 | Las operaciones se registran con su nombre, `progress.get` y `goals.get`. Además, `progress.get` registra `durationMs` y el número de sesiones leídas, pero nunca fechas ni notas | Prueba unitaria del registro |
| NFR8.14 | Cada falla de carga se muestra en texto con Reintentar, sin bloquear el resto de la pantalla: "No pude cargar tu planta.", "No pude cargar tu avance." y "No pude cargar los hitos." | Pruebas de la interfaz |
