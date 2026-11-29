# Resumen del código: U1 esqueleto (`u1-skeleton`)

El código sigue el plan aprobado (`code-generation-plan.md`, pasos 1 a 15, todos marcados) y las instrucciones de `unit-test-instructions.md`.

La carpeta ya es un repositorio git (`git init -b main`) y el trabajo está en la rama `bolt/b1-u1-skeleton`. Aún no hay commits. No se aplicó ni desplegó nada en AWS y no se creó ningún repositorio remoto.

## Archivos creados y modificados

Todos son nuevos, salvo `.gitignore`. Ahí solo se agregaron 7 líneas al final, fuera del bloque de AI-DLC. Los demás archivos que ya estaban en el proyecto no se tocaron. La lista exacta de rutas está en `source-manifest.json`.

| Área | Rutas |
|---|---|
| Configuración | `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.base.json`, `tsconfig.json`, `.editorconfig`, `.prettierrc.json`, `.prettierignore`, `eslint.config.js`, `vitest.config.ts`, `playwright.config.ts`, `.gitleaks.toml`, `README.md` |
| API | `api/src/domain/` (entidades, esquemas zod, claves, avance, nota de cierre), `api/src/repo/` (DynamoDB, metas, sesiones, idempotencia), `api/src/services/`, `api/src/http/` (router, errores, registro), `api/src/app.ts`, `api/src/handler.ts`, `api/README.md` |
| Pruebas de la API | `api/test/unit/` (dominio, servicios, http), `api/test/integration/` (DynamoDB Local), `api/test/fixtures.ts` |
| Interfaz | `web/src/` (`App.tsx`, `main.tsx`, `theme.css`, `api/`, `auth/`, `components/`, `slots/`, `lib/time.ts`, `screens/P0Login` a `P4Close`) |
| Pruebas de la interfaz | `web/test/` (cliente, entrada y pantallas P1 a P4) |
| Punta a punta | `e2e/` (entrada de Vite aparte con un `AuthAdapter` falso, API simulada y `u1-skeleton.spec.ts`) |
| Infraestructura | `infra/bootstrap/` (bucket del estado, OIDC, rol `mlc-deploy` y su límite de permisos), `infra/app/` (CDN, DNS, Cognito, API, Lambda, tabla, monitoreo y parámetros de versión), `infra/README.md` |
| Pipeline | `.github/workflows/ci.yml`, `deploy.yml`, `rollback.yml`; `scripts/check-bundle-size.mjs`, `smoke-test.sh`, `deploy-app.sh`, `rollback.sh` |

## Decisiones clave

- **Entrada:** P0 es un formulario propio que usa SRP con `amazon-cognito-identity-js`. Un almacén propio guarda solo el token de renovación en `localStorage`. La configuración de Cognito se lee de `/config.json`, que genera el pipeline.
- **Un solo origen:** la API se sirve bajo `/api/*` en la CDN. Una función de CloudFront reescribe las rutas de la SPA solo en `/*`, sin respuestas de error personalizadas, para que los 404 de la API lleguen intactos.
- **Datos:** una tabla con `PK = USER` y punteros `ACTIVE_GOAL`, `ACTIVE_SESSION` (que guarda la SK completa) y `LAST_CLOSED`.
  - El cierre es una sola transacción con condiciones.
  - Las claves de idempotencia viajan en la misma transacción y comparan su vencimiento al leerse.
- **Validación:** el router valida el cuerpo con zod antes de cualquier lógica y antes de consultar la clave de idempotencia.
- **Prueba de punta a punta:** usa un `AuthAdapter` falso que existe solo en `e2e/main.e2e.tsx`. **Aviso de seguridad:** ese adaptador salta la entrada real. CI falla si la marca `E2E_FAKE_AUTH` aparece en `web/dist`. Hoy aparece solo en `e2e/dist`.
- **Terraform y pipeline:** Terraform crea la función con su versión 1 y el alias `live`, y luego ignora el código y la versión del alias. Desde ahí solo el pipeline los cambia.

## Pruebas y cobertura

Todos los comandos de `unit-test-instructions.md` se ejecutaron desde la raíz:

| Comando | Resultado |
|---|---|
| Comprobación del ejecutor | 2/2 pasan |
| Unitarias de la API (8 archivos) | 47/47 pasan |
| Integración de la API con DynamoDB Local (4 archivos) | 13/13 pasan |
| Unitarias de la interfaz (6 archivos) | 30/30 pasan |
| Playwright `e2e/u1-skeleton.spec.ts` | 8/8 pasan; axe sin violaciones en P0 a P4 |
| `terraform test` en `infra/app` | 10/10 pasan |
| `terraform test` en `infra/bootstrap` | 2/2 pasan |
| `npx vitest run --coverage` (suite completa) | 90/90 pasan |

- **Cobertura de líneas:** 81,5 % (652 de 800) sobre `api/src` y `web/src`. Supera el piso del 80 % sin tocar el umbral.
- **Otras cifras de cobertura:** sentencias 79,0 %, ramas 69,8 % y funciones 78,6 %.
- **Archivos al 0 % en las pruebas unitarias:**
  - `web/src/App.tsx` y `web/src/screens/P0Login.tsx`: el plan no les da prueba unitaria y los cubre Playwright.
  - `web/src/components/ConfirmDialog.tsx`: U1 no lo usa todavía.
- **Otras comprobaciones:** también pasan `typecheck`, `eslint .`, `prettier --check .` y `terraform fmt -check` y `validate`.
- **Paquete de la interfaz:** 106,1 KB comprimido, frente al límite de 200 KB.

## Pruebas escritas pero no ejecutadas aquí

| Prueba | Motivo |
|---|---|
| Flujos `ci.yml`, `deploy.yml` y `rollback.yml` | Todavía no hay repositorio remoto en GitHub, y esta etapa no toca AWS. Corren cuando el autor cree el repositorio y haga el arranque |
| `scripts/smoke-test.sh`, `deploy-app.sh` y `rollback.sh` | Necesitan la app desplegada. Solo se comprobó su sintaxis con `bash -n` |
| Escaneo de secretos con gitleaks | gitleaks no está instalado en esta máquina. Corre en `ci.yml` |
| Arranque en frío de ≤2 s (NFR5.3) | Solo se puede medir en Lambda real. El paquete minimizado pesa 464 KB |

## Desviaciones del plan

1. **Versiones de dependencias:** se usan zod 4 y Vitest 5 para evitar vulnerabilidades conocidas de las versiones anteriores. `npm audit` da 0 vulnerabilidades.
2. **Terraform 1.10 o superior**, en lugar de la 1.7 que dicen el plan y las instrucciones de pruebas. `use_lockfile` del backend S3 lo exige. `required_version` y `README.md` dicen 1.10. Localmente está la 1.15.1.
3. **Una prueba pudo llamar a AWS.** Antes de una corrección, una ejecución de `logger.test.ts` pudo enviar una lectura al punto de acceso público de DynamoDB con credenciales ficticias. AWS la rechaza y no escribió nada. Se corrigió de dos formas:
   - el router ahora valida el cuerpo antes de leer la clave de idempotencia (NFR1.8);
   - la prueba usa un punto de acceso local inalcanzable.
4. **Pruebas de Terraform:** se agregaron 2 en `infra/bootstrap/tests/`, porque el comando de las instrucciones las ejecuta.
5. **Cierre repetido sin `ACTIVE_SESSION`:** se busca la sesión con una consulta acotada a las 50 sesiones más recientes. Es un `Query`, no un `Scan`. El cierre normal hace 2 lecturas y 1 transacción.
6. **Límites de validación sin origen en `entities.md`:** hasta 50 hitos por meta (una transacción admite como máximo 100 elementos), hasta 50 hitos por cierre, `workSecondsAccumulated` hasta 24 h e identificadores `^[A-Za-z0-9_-]{1,64}$`. No se agregaron entidades ni campos al modelo de datos.
7. **Textos y controles que no estaban en el diseño:**
   - mensajes por campo en el formulario de meta;
   - un mensaje cuando el servicio de entrada no responde;
   - un botón "Salir" en la cabecera, que cumple el cierre de sesión de `security-design.md`;
   - un título `h1` oculto en P1, para la accesibilidad.
8. **Variable sin uso:** `LOG_LEVEL` está en Terraform, como dice la especificación, pero el código aún no la lee.
