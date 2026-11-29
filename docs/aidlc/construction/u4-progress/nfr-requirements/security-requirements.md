# Requisitos de seguridad: U4 avance

Este documento deriva de NFR1 de `requirements.md`, de las reglas BR13 a BR15 de `rules.md` y de los flujos W18 a W22 de `functional-spec.md`. Se apoya en los contratos C2 y C4 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U4 hereda la seguridad de U1 a U3: la entrada, el autorizador, HTTPS, la validación, el registro sin datos personales y la política de contenido.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR1.22 | `GET /api/progress` y `GET /api/goals/{goalId}` exigen un token válido. Sin él responden 401 sin datos | Prueba de integración y prueba de Terraform: las rutas nuevas tienen el autorizador |
| NFR1.23 | `today` se valida en el servidor: debe ser una fecha `YYYY-MM-DD` real, a no más de 2 días del día UTC del servidor. Lo inválido responde 400. `goalId` sigue el formato de U2 | Pruebas unitarias del esquema |
| NFR1.24 | Las ilustraciones de la planta son SVG propios incluidos en el paquete, sin cargar nada externo. La política de contenido no cambia | Revisión del código y de la política |
| NFR1.25 | `GET /api/goals/{goalId}` devuelve solo datos de la meta y sus hitos y fuentes, sin notas de sesiones | Prueba de integración |
