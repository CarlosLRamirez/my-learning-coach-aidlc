# My Learning Coach

App de estudio para un solo usuario, serverless en AWS. Al abrirla responde tres preguntas: **dónde te quedaste**, **qué toca hoy** y **cómo esta sesión acerca tu meta grande**.

- Una meta macro con hitos, fuentes y una lista de espera para los demás intereses.
- Sesiones de estudio con meta del día, Pomodoro, notas con autoguardado y nota de cierre.
- Avance visible: una planta que crece al cumplir la meta del día y una cuadrícula de días estudiados.

El detalle está en [`docs/funcionalidades.md`](docs/funcionalidades.md). La interfaz y la documentación están en español.

## Cómo se creó: AI-DLC y AI-DLC Discovery

Esta aplicación se construyó de principio a fin siguiendo estas dos metodologías de AWS, ambas en su última versión publicada al momento de construirla (noviembre de 2026):

| Metodología                                                                             | Versión | Para qué se usó                                                                      | Qué quedó en este repo                                        |
| --------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| [AI-DLC Discovery](https://github.com/aws-samples/sample-aidlc-discovery)               | v3.0.0  | Decidir qué construir: señales, _Working Backwards_, prototipo, validación y entrega | [`discovery/`](discovery/): el brief y tres prototipos        |
| [AI-DLC (AI-Driven Development Life Cycle)](https://github.com/awslabs/aidlc-workflows) | v2.11.5 | Requisitos, diseño, código, pruebas y despliegue, con aprobación humana en cada paso | [`docs/aidlc/`](docs/aidlc/): documentos de producto y diseño |

La carpeta `.claude/` contiene AI-DLC listo para usarse con Claude Code, y `aidlc/` es su espacio de trabajo, vacío. Si quieres seguir desarrollando la app con el mismo método, ejecuta `/aidlc` y describe el cambio. Nada de esto hace falta para desplegar la app.

Los documentos de `docs/aidlc/` son un registro histórico del diseño del MVP, anonimizado. Describen las decisiones de ese momento; para operar la app, manda lo que dicen las guías.

## Arquitectura

| Parte           | Carpeta                                            | Tecnología                                                                  |
| --------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| Interfaz        | `web/`                                             | React + Vite, TypeScript                                                    |
| API             | `api/`                                             | AWS Lambda (Node.js 22, arm64), API Gateway HTTP API, DynamoDB              |
| Entrada         | `web/src/auth/`                                    | Amazon Cognito con formulario propio (SRP)                                  |
| Infraestructura | `infra/`                                           | Terraform: `bootstrap/` (una sola vez) y `app/` (la aplica el pipeline)     |
| Pipeline        | `.github/workflows/`                               | GitHub Actions con un rol de AWS por OIDC, sin claves guardadas             |
| Pruebas         | `api/test/`, `web/test/`, `e2e/`, `infra/*/tests/` | Vitest, DynamoDB Local, Testing Library, Playwright + axe, `terraform test` |

CloudFront sirve la interfaz (`/*`, desde S3) y la API (`/api/*`) en el mismo origen. Las rutas están en [`api/README.md`](api/README.md).

## Despliega la tuya

Necesitas una cuenta de AWS con permisos de administrador y una cuenta de GitHub. No hace falta dominio propio. El costo previsto es de alrededor de 1 USD al mes, con aviso por correo si se acerca a 5 USD; es una estimación, revisa tu factura.

**Sigue la guía paso a paso: [`docs/guia-primer-despliegue.md`](docs/guia-primer-despliegue.md).** En resumen:

1. Clonas este repo y lo subes a un repositorio **privado** tuyo.
2. Aplicas una vez `infra/bootstrap` con tus credenciales de AWS.
3. Cargas 3 variables y 1 secreto en GitHub.
4. Subes a `main`: el pipeline prueba, crea la infraestructura, publica la app y corre una prueba de humo.
5. Creas tu usuario en Cognito.

Antes de empezar, ten en cuenta:

- La región es `us-east-1` y los recursos usan el prefijo `mlc-`: **una instalación por cuenta**.
- Los recursos llevan las etiquetas `Project=my-learning-coach` y `Environment=dev`.
- No hay alarmas: el único aviso por correo es el del presupuesto.

## Correr en local

Prerrequisitos: Node.js 22 o superior, Java 17 o superior (para DynamoDB Local), Terraform 1.10 o superior. No hace falta Docker ni cuenta de AWS.

```bash
npm ci
npx playwright install chromium
```

| Qué                                                       | Comando                                                                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Formato y lint                                            | `npm run format:check` y `npm run lint`                                                                            |
| Tipos                                                     | `npm run typecheck`                                                                                                |
| Pruebas de Vitest con cobertura (piso del 80 % de líneas) | `npx vitest run --coverage`                                                                                        |
| Punta a punta con accesibilidad                           | `npx playwright test`                                                                                              |
| Infraestructura                                           | `terraform -chdir=infra/app init -backend=false` y `terraform -chdir=infra/app test` (igual con `infra/bootstrap`) |
| Compilar                                                  | `npm run build`                                                                                                    |
| Tamaño de la interfaz                                     | `npm run check:bundle`                                                                                             |
| Lista de rutas de la API                                  | `node scripts/export-routes.mjs` (con `--check` solo comprueba)                                                    |

Para ver la interfaz en local contra AWS hace falta `web/public/config.json` con `region`, `userPoolId` y `userPoolClientId`. En producción lo escribe el pipeline.

Las pruebas de punta a punta usan una entrada aparte (`e2e/main.e2e.tsx`) con un inicio de sesión falso y simulan la API. CI falla si esa entrada llega a la compilación de producción.

## Cómo se entrega

1. Trabaja en una rama. Cada subida corre `ci.yml`: formato, lint, tipos, pruebas, compilación, `terraform test`, Playwright y escaneo de secretos.
2. Con `ci` en verde, haz squash a `main`.
3. `deploy.yml` repite las comprobaciones, aplica Terraform **sin pedir aprobación del plan**, publica y corre la prueba de humo. Si falla, vuelve a la versión anterior (no revierte la infraestructura).

Sin la variable `AWS_ROLE_ARN`, el despliegue se omite y solo corren las comprobaciones.

Más: [preparación única](infra/bootstrap/README.md) y [operación](infra/README.md) (restaurar datos, volver atrás, diagnosticar).

## Licencia

[MIT-0](LICENSE). El contenido de `.claude/` es de [AI-DLC](https://github.com/awslabs/aidlc-workflows) (AWS Labs), también MIT-0.
