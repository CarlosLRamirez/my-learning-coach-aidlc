# Requisitos de escalabilidad y costo: U4 avance

Este documento deriva de NFR3 de `requirements.md`, de las entidades de `entities.md` (que se calculan y no se guardan) y de los flujos de `functional-spec.md`. Se apoya en los contratos C4 y C5 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR3.11 | Calcular el avance cuesta poco aunque crezca el historial. Por cada sesión completada se lee un registro pequeño, de unos 120 bytes, nunca la sesión completa con sus notas. Con 2.000 sesiones, cada cálculo lee unos 240 KB, unas 60 unidades de lectura fuerte | Prueba de integración que mide los bytes leídos |
| NFR3.12 | El avance se pide como máximo 2 veces por sesión, al abrir el Inicio y al abrir el Resultado. Con 5 sesiones al día cuesta menos de 0,10 USD al mes, dentro del tope de 5 USD | Cálculo en el diseño y alertas de AWS Budgets |
| NFR3.13 | U4 no agrega recursos de AWS ni índices secundarios. Si hace falta un registro por sesión, se escribe en la misma transacción del cierre (C3) | Revisión de la infraestructura |
