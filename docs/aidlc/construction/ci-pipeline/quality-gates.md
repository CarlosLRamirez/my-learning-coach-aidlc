# Barreras de calidad: My Learning Coach (MVP)

Cada barrera bloquea la fusión: el asistente no fusiona sin `ci` en verde (Q1 de `ci-pipeline-questions.md`). Además bloquea el despliegue, porque `deploy.yml` vuelve a correrlas antes de tocar AWS. Cada una corresponde a un comando que la etapa de pruebas ya ejecutó en local (`build-and-test/test-results.md`).

| # | Barrera | Paso en `ci.yml` | Comando de la etapa de pruebas | Umbral | Requisito |
|---|---|---|---|---|---|
| 1 | Formato | Prettier | `npm run format:check` | Sin diferencias | NFR7.1 |
| 2 | Lint | ESLint | `npm run lint` | 0 errores; incluye la regla que prohíbe insertar HTML | NFR7.1, NFR1.9 |
| 3 | Formato y validación de Terraform | Terraform fmt y validate | `terraform fmt -check` y `validate` | Sin diferencias; configuración válida | NFR7.1 |
| 4 | Tipos | TypeScript | `npm run typecheck` | 0 errores | NFR7.1 |
| 5 | Pruebas con cobertura | Vitest with coverage | `npx vitest run --coverage` | Todas pasan; al menos 80 % de líneas (umbral en `vitest.config.ts`, que nunca se baja) | NFR7.1 a NFR7.4, `team.md` |
| 6 | Compilación | Build web and API | `npm run build` | Compila | NFR7.1 |
| 7 | Tamaño del paquete | Bundle size | `npm run check:bundle` | Total de 200 KB comprimidos o menos; paquete principal con 10 KB o menos de crecimiento sobre la línea base; sonido de 20 KB o menos | NFR5.4, NFR5.9, NFR5.13, NFR5.17 |
| 8 | La entrada de prueba no llega a producción | The fake e2e AuthAdapter… | Búsqueda de `E2E_FAKE_AUTH` en `web/dist` | 0 coincidencias | NFR1.1 |
| 9 | Infraestructura | Terraform test | `terraform test`, en app y bootstrap | Todas pasan; incluye las rutas de `api.tf` contra `routes.json` | NFR1.2, NFR1.22, NFR3.3 y otros |
| 10 | Punta a punta con accesibilidad, en Chromium | Playwright | `npx playwright test` | Todas pasan; axe sin violaciones; recorridos con teclado | NFR4.1 a NFR4.4 |
| 11 | Secretos | Gitleaks | gitleaks, que no está instalado en local | 0 hallazgos | NFR1.7 |

**Después de desplegar** (`deploy.yml`, sin bloquear la fusión porque se ejecuta tras ella):

- **Prueba de humo:** comprueba HTTPS, `GET /api/health` con la versión publicada, 401 sin token en las rutas protegidas y el sonido con `audio/ogg`.
- **Si falla:** la vuelta atrás automática deja la función y la interfaz en la versión anterior.

**Qué ejecutó la etapa de pruebas:**

- Las barreras 1 a 10 se ejecutaron en local y pasaron. La 10 corrió en Chromium real.
- La barrera 11 queda para la primera ejecución en GitHub.
- La prueba de humo y la vuelta atrás quedan para el primer despliegue.
