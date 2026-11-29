# Pipeline de entrega: U3 sesión completa

U3 usa el pipeline del esqueleto, con los flujos `ci`, `deploy` y `rollback`. Sigue las prácticas de `team.md` y lo que piden `reliability-design.md` (NFR7.3, NFR9.5), `performance-design.md` (NFR5.13) y `security-design.md` (NFR1.21), sobre los recursos de `infrastructure-specification.md`.

## Cambios en el flujo `ci`

| Paso | Cambio de U3 | Requisito |
|---|---|---|
| Punta a punta | `ci.yml` pasa de correr solo `e2e/u1-skeleton.spec.ts` a correr `npx playwright test`, con todas las pruebas de punta a punta: las de U1, U2 y U3. Así se cierra el pendiente de U2 | NFR7.3 |
| Pruebas | Las pruebas nuevas de U3 entran en la misma ejecución con cobertura, con el umbral del 80 % sin cambios | NFR7.3 |
| Tamaño | `check-bundle-size.mjs` comprueba además que `web/public/sounds/phase.ogg` pese 20 KB o menos | NFR5.13 |

## Despliegue de U3

1. **Infraestructura:** `terraform apply` no tiene cambios. El plan sale vacío.
2. **Función:** publica la versión con el `PATCH` nuevo. Esta versión exige `tabId` y `baseRevision` (NFR9.5).
3. **Interfaz:** sube el trozo de P3, el paquete principal y `sounds/phase.ogg`.
4. **Prueba de humo:** las comprobaciones de U1 y U2, más dos nuevas, ninguna de las cuales escribe datos:
   - `PATCH /api/sessions/x` sin token responde 401 JSON;
   - `GET /sounds/phase.ogg` responde 200.

**Compatibilidad durante el despliegue (NFR9.5):** la interfaz y la función se publican en el mismo despliegue. Mientras dura, que son pocos segundos:

- **Interfaz vieja con función nueva:** sus guardados reciben 400 porque falta `tabId`. Quedan en el estado de error con Reintentar y el texto se conserva.
- **Al recargar:** sale la interfaz nueva, que toma la sesión y envía lo pendiente.

Así no se pierde nada. Esto queda escrito en `infra/README.md`.

## Vuelta atrás

- **Automática:** la del esqueleto, que mueve el alias `live` y el `index.html` a la versión anterior.
- **Datos:** los atributos nuevos de la sesión (`revision`, `ownerTabId` y demás) quedan guardados, pero la función de U2 los ignora. Si la versión anterior se despliega con una sesión activa, esa sesión sigue funcionando con el guardado de U1 y U2.

## Secretos y variables

Sin cambios.
