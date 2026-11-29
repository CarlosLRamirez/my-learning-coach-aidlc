# Resumen del código: U4 avance (`u4-progress`)

El código sigue el plan aprobado (`code-generation-plan.md`, pasos 1 a 10, todos marcados) y las instrucciones de `unit-test-instructions.md`. Está en la rama `bolt/b4-u4-progress`, creada desde `bolt/b3-u3-session`. No hay commits. No se llamó a AWS ni se desplegó nada. No se tocaron `.gitignore`, `.mcp.json` ni `discovery/`.

## Archivos creados y modificados

La lista exacta está en `source-manifest.json`.

| Área | Creados | Modificados |
|---|---|---|
| Servidor | `api/src/domain/progress/` (`days.ts`, `plant.ts`, `grid.ts`, `schemas.ts`), `services/progressService.ts`, `http/routes.json`, `scripts/export-routes.mjs` | `entities.ts`, `keys.ts`, `db.ts`, `sessionsRepo.ts`, `goalsRepo.ts`, `goalsService.ts`, `router.ts`, `logger.ts`, `app.ts`, `api/README.md` |
| Pruebas del servidor | 4 archivos unitarios `u4-*` y 2 de integración | `fixtures.ts`, `fakes.ts` |
| Interfaz | `progress/PlantFigure.tsx`, `StudyGrid.tsx`, `plantText.ts`, `screens/P5Result.tsx` | `types.ts`, `client.ts`, `App.tsx`, `slots/index.tsx`, `theme.css`, `P1Home.tsx`, `P2Goals.tsx`, `P2GoalsSections.tsx` |
| Pruebas de la interfaz | `web/test/u4/` (4 archivos), `e2e/u4-progress.spec.ts` | `web/test/helpers.ts`, `web/test/u3/resumeBanner.test.tsx`, `e2e/mockApi.ts`, `e2e/u1-skeleton.spec.ts`, `e2e/u3-session.spec.ts` |
| Infraestructura | — | `infra/app/api.tf` (3 rutas nuevas, 25 en total), `app.tftest.hcl`, `scripts/smoke-test.sh`, `infra/README.md`, `README.md` |

## Decisiones clave

- **Avance:** se calcula con funciones puras a partir de los registros `CLOSED#<closedLocalDay>#<closedAt>#<sessionId>`. Esos registros se escriben dentro de la transacción del cierre, que tiene como máximo 45 elementos, y se leen por C5 con lectura fuerte. Así el cálculo no lee las notas.
- **Sesiones antiguas:** el relleno único escribe los registros que falten con `Put` condicional y deja la marca `PROGRESS_BACKFILLED`.
- **Rutas:** se agregan `GET /api/progress`, `GET /api/goals/{goalId}` y la ruta de descarte de U3, que faltaba. Una prueba de Terraform compara `api.tf` con `routes.json`, que se genera desde el router.
- **Ilustraciones:** 6 dibujos SVG propios, que suman 0,9 KB.
- **Tamaño:** el paquete total pesa 124,0 KB. El paquete principal creció 5,0 KB, dentro del límite de 10 KB.

## Pruebas y cobertura

| Comando | Resultado |
|---|---|
| Unitarias del servidor (4 archivos) | 32/32 pasan |
| Integración del servidor (2 archivos) | 10/10 pasan |
| Unitarias de la interfaz (4 archivos) | 13/13 pasan |
| `npx playwright test e2e/u4-progress.spec.ts` | 8/8 pasan |
| `terraform -chdir=infra/app test` | 16/16 pasan |
| Regresión de U1 a U3: integración | 21/21 pasan |
| Regresión de U1 a U3: punta a punta | 26/26 pasan |
| `npx vitest run --coverage` (suite completa) | 303/303 pasan |

- **Cobertura:** 90,3 % de líneas, frente al piso del 80 %, que no se tocó.
- **Otras comprobaciones:** lint, tipos y formato están limpios.

## Pruebas escritas pero no ejecutadas aquí

| Prueba | Motivo |
|---|---|
| `scripts/smoke-test.sh` con las 3 rutas nuevas | Necesita la app desplegada; solo se comprobó su sintaxis |

## Desviaciones del plan

1. **Progress lee todo el historial.** El plan decía `toDay = today`, pero `progressService` pide todo el historial (`toDay = 9999-12-31`) y después ajusta `today`. Si `today` es anterior al último cierre, se usa ese último día, como pide `functional-spec.md`. Con `toDay = today`, las sesiones cerradas "después" de un `today` atrasado se perderían de la planta.
2. **Metas terminadas:** se abren con `<details>/<summary>`, que es accesible y funciona con teclado. Así sigue válida la prueba de U2 que exige que no tengan botones.
3. **Registro:** además de `sessionsRead`, se agrega el campo numérico `recordsWritten` para el relleno.
4. **Cierre repetido sin clave:** si el registro `CLOSED#` ya existía, responde 409 `CONFLICT` y queda registrado como `CLOSED_EXISTS`.
5. **Textos nuevos que no estaban en el diseño:** "Terminaste <meta>.", "Cargando los hitos..." y la etiqueta de los días futuros. El mensaje "Revivió y creció" de los mockups no se usa; se sigue BR13.6, que dice solo "Revivió".
6. **Pruebas de U1 y U3 actualizadas:** el cierre ahora lleva a P5 en lugar de P1, como dice el plan.
7. **Conteo de pruebas:** son 66 pruebas nuevas o cambiadas. El plan estimaba "unas 75", pero cada archivo tiene exactamente las pruebas que fija el plan.
