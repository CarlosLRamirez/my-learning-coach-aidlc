# Pipeline de entrega: U4 avance

U4 usa el pipeline del esqueleto: los flujos `ci`, `deploy` y `rollback`, con prueba de humo y vuelta atrás automática. Sigue las prácticas de `team.md` y lo que piden `reliability-design.md` (NFR7.4 y NFR9.6), `performance-design.md` (NFR5.17) y `security-design.md` (NFR1.22), sobre los recursos de `infrastructure-specification.md`.

## Cambios en el flujo `ci`

| Paso | Cambio de U4 | Requisito |
|---|---|---|
| Terraform | `app.tftest.hcl` agrega una prueba que compara las 25 rutas de `api.tf` con la lista de rutas que exporta el router (`api/src/http/routes.json`, que el router genera). Si falta una ruta o sobra una, la prueba falla. Así no se repite el hueco de la ruta de descarte | NFR1.22 |
| Pruebas | Las pruebas de U4 entran en la misma ejecución con cobertura, y el umbral del 80 % no cambia. `npx playwright test` incluye `e2e/u4-progress.spec.ts` | NFR7.4 |
| Tamaño | Sin cambios en la comprobación de tamaño; P5 se mide como un trozo más | NFR5.17 |

## Despliegue de U4

U4 forma parte del primer despliegue, junto con U1 a U3. Los pasos son los de siempre, más estas comprobaciones nuevas en la prueba de humo, ninguna de las cuales escribe datos:

- `GET /api/progress?today=<hoy>` sin token responde 401 en JSON. Así se sabe que la ruta existe y está protegida.
- `POST /api/sessions/x/discard` sin token responde 401 en JSON. Así se confirma la ruta de U3 que faltaba.
- `GET /api/goals/x` sin token responde 401 en JSON.

Como estas respuestas las da el autorizador, también se mantiene la comprobación de `version` en `GET /api/health`, que agregó U3 y que sí pasa por la función.

## Vuelta atrás

- **Automática:** la del esqueleto.
- **Datos:** los registros `CLOSED#` quedan en la tabla. Una versión anterior a U4 no los lee y no le molestan.

## Secretos y variables

Sin cambios.
