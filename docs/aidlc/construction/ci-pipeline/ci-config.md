# Configuración de CI: My Learning Coach (MVP)

El pipeline usa **GitHub Actions** y está en `.github/workflows/`. Se armó en el esqueleto (U1) y cada unidad lo fue ampliando. Sigue `team.md` y el diseño de infraestructura de cada unidad (`cicd-pipeline.md`). Usa los resultados de `build-and-test/` y la respuesta Q1 de `ci-pipeline-questions.md`.

## Flujos

| Flujo | Disparador | Qué hace | Acceso a AWS |
|---|---|---|---|
| `ci.yml` | Cada `push` a cualquier rama que no sea `main`; también lo llama `deploy.yml` | Ejecuta las barreras de calidad de `quality-gates.md` y sube la compilación como artefacto | Ninguno. El rol OIDC solo confía en `main` |
| `deploy.yml` | Cada `push` a `main` | 1) Vuelve a correr `ci.yml` completo. 2) Asume el rol `mlc-deploy` por OIDC. 3) Ejecuta `terraform plan` y `apply`. 4) Publica la función y mueve el alias `live`. 5) Sube la interfaz. 6) Corre la prueba de humo. 7) Si algo falla, vuelve a la versión anterior | Sí, por OIDC y con una duración máxima de 1 hora |
| `rollback.yml` | Manual (`workflow_dispatch`, con un sha) | Vuelve la función y la interfaz al sha que se indique | Sí, por OIDC |

`deploy.yml` usa `concurrency: deploy` y no cancela un despliegue en curso.

## Ramas y fusión (Q1: A)

1. El asistente trabaja cada entrega en una rama `bolt/<slug>` y la sube.
2. `ci.yml` corre en esa rama.
3. Cuando el autor aprueba la entrega en su punto de control, y solo si `ci` está en verde, el asistente fusiona a `main` con squash, en un solo commit con el nombre de la entrega.
4. No hay regla de protección de `main`, porque una cuenta personal gratuita no la permite en repositorios privados.
5. La segunda barrera es `deploy.yml`: antes de tocar AWS vuelve a correr todas las comprobaciones, y si alguna falla no despliega nada.

## Artefactos

| Artefacto | Dónde | Retención |
|---|---|---|
| Compilación de la interfaz (`web/dist`) y paquete de la función (`dist/api.zip`) | Artefacto `build` de GitHub Actions, del mismo commit | 7 días |
| Informe de Playwright (solo si falla) | Artefacto `playwright-report` | 7 días |
| Versión publicada de la función | Versiones de Lambda, con el alias `live` | Mientras exista la función |
| Interfaz publicada | Bucket `mlc-web-<cuenta>` (versionado) y `releases/<sha>/index.html` | Las versiones anteriores se borran a los 30 días |
| Registro de versiones | SSM `/mlc/release/current` y `/mlc/release/previous` | Permanente |

## Variables y secretos de GitHub

| Nombre | Tipo | Contenido |
|---|---|---|
| `AWS_ROLE_ARN` | Variable | ARN del rol `mlc-deploy` que deja el arranque |
| `AWS_REGION` | Variable | `us-east-1` |
| `DOMAIN_NAME` | Variable | El dominio en Route 53 |
| `APP_SUBDOMAIN` | Variable | El subdominio de la app |
| `TF_STATE_BUCKET` | Variable | El bucket del estado de Terraform |
| `ALERT_EMAIL` | Secreto | El correo para los avisos |

No hay ninguna clave de AWS guardada en GitHub.

## Cambios en esta etapa

- `ci.yml`: el comentario del paso 6 decía que corrían las pruebas de punta a punta de U1 a U3. Ahora dice U1 a U4. El paso ya corría todas, con `npx playwright test`.

## Pendiente: primera ejecución real

Todavía no se ha ejecutado ningún flujo en GitHub, porque el repositorio remoto aún no existe. La primera ejecución de `ci.yml` también es la primera ejecución real de gitleaks. Antes de la primera fusión a `main` hace falta lo siguiente:

1. Crear el repositorio privado.
2. Ejecutar `infra/bootstrap`.
3. Cargar las variables y el secreto de la tabla de arriba.
