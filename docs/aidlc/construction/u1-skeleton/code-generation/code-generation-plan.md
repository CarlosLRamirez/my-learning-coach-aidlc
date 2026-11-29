# Plan de generación de código: U1 esqueleto (`u1-skeleton`)

## Summary

- Builds: el esqueleto de punta a punta: entrar, crear la meta, iniciar una sesión, tomar notas, cerrarla y ver "dónde me quedé", con su API, su infraestructura en AWS y su pipeline
- Touches: `package.json`, `api/`, `web/`, `e2e/`, `infra/bootstrap/`, `infra/app/`, `.github/workflows/`, `scripts/`, `README.md` y 7 líneas nuevas al final de `.gitignore`
- Tests: unas 107 pruebas: 76 unitarias (Vitest), 13 de integración contra DynamoDB Local, 8 de punta a punta con accesibilidad (Playwright) y 10 de Terraform (`terraform test`)

## Contexto

**Insumos:**

- Historias de U1 según `unit-of-work-story-map.md`: US1.1, US2.1, y la parte de U1 de US3.1, US3.2 y US5.1.
- Diseño funcional: `functional-spec.md` (W1-W6), `entities.md` y `rules.md` (BR1.1-BR4.3).
- Contratos C1, C2, C3, C5 y C6 de `contract-summary.md`.
- Diseño no funcional: `security-design.md`, `performance-design.md`, `scalability-design.md`, `reliability-design.md` y `observability-design.md`.
- Infraestructura: `infrastructure-specification.md`, `monitoring-design.md` y `cicd-pipeline.md`.
- Tecnología (`tech-stack-decisions.md`):
  - TypeScript en todo, React y Vite en la interfaz.
  - Node.js 22 en Lambda (arm64), DynamoDB y Cognito.
  - Terraform y GitHub Actions.
  - Vitest y Playwright para las pruebas; Prettier y ESLint para formato y estilo.
- Orden de pruebas, según el Testing Contract (`team.md`): primero se implementa cada capa y luego se escriben y ejecutan sus pruebas.
- Volumen de pruebas: estrategia estándar, con 5-8 pruebas por componente e integración en las fronteras clave. Piso de `mvp`: 80 % de líneas y pruebas en CI antes de fusionar.

**Archivos que ya estaban:** `.gitignore`, `.mcp.json`, el Discovery Brief y los 3 prototipos no se tocan. La única excepción es `.gitignore`: se agregan al final, fuera del bloque de AI-DLC, `node_modules/`, `dist/`, `coverage/`, `.terraform/`, `*.tfstate*`, `playwright-report/` y `test-results/`. Sin eso, el repositorio subiría dependencias, compilados y estado local de Terraform.

**Lo que hace el autor, fuera de este plan** (`external-dependency-map.md`; el código no lo necesita para construirse ni para pasar sus pruebas):

1. Crear el repositorio privado en GitHub.
2. Ejecutar una vez el arranque de `infra/bootstrap/`.
3. Cargar las variables y secretos del pipeline.
4. Crear el usuario de Cognito.
5. Confirmar el correo de avisos.

Este plan no despliega ni aplica nada en AWS.

## Pasos

### Step 1: Estructura del proyecto y configuración base
- [x] `git init -b main` en la raíz (`team.md`: la carpeta se vuelve repositorio, con rama `main`, antes de Construcción). La rama de esta entrega es `bolt/b1-u1-skeleton`.
- [x] `package.json` raíz con espacios de trabajo npm `api` y `web`, `"engines": { "node": ">=22" }`, `.nvmrc` con `22`, `tsconfig.base.json` estricto, `.editorconfig`.
- [x] `.prettierrc.json` y `eslint.config.js` (configuración plana, con typescript-eslint, react-hooks, jsx-a11y y la regla `react/no-danger` como error, por NFR1.9).
- [x] Las 7 líneas nuevas de `.gitignore` (ver Contexto).
- Implementa: NFR7.1 (formato y lint), NFR1.9.

### Step 2: Preparar el ejecutor de pruebas
- [x] `vitest.config.ts` raíz con dos proyectos, `api` (entorno node) y `web` (entorno jsdom). La cobertura usa v8 con umbral de **80 % de líneas** sobre `api/src` y `web/src`, sin contar los archivos de arranque.
- [x] `api/test/integration/global-setup.ts` levanta DynamoDB Local con el paquete `dynamo-db-local`, que necesita Java, y crea la tabla con las claves `PK` y `SK` y el TTL `expiresAt`.
- [x] `playwright.config.ts` con Chromium. Sirve la compilación de punta a punta con `vite preview` y usa `@axe-core/playwright`.
- [x] Una prueba mínima, `api/test/unit/smoke.test.ts`, para comprobar que el comando de `unit-test-instructions.md` corre antes de la primera capa.
- Implementa: NFR7.1.

### Step 3: Modelo de datos: implementar (`api/src/domain/`)
- [x] `entities.ts`: los tipos de `entities.md`.
  - **MacroGoal:** `goalId`, `name` (1-120), `doneDefinition` (1-500), `deadline` (fecha), `status` (`active|waiting|finished`), `createdAt` y `finishedAt`.
  - **Milestone:** `milestoneId`, `goalId`, `title` (1-120), `position`, `completed` y `completedAt`.
  - **Source:** `sourceId`, `goalId` y `name`. Solo el tipo; la gestión es de U2.
  - **StudySession:** `sessionId`, `goalId`, `todayGoal` (1-200), `sourceId`, `status` (`active|completed|discarded`), `startedAt`, `closedAt`, `closedLocalDay`, `workSecondsAccumulated`, `notes` (≤20.000), `closingNote` (≤1.000), `goalMet`, `completedMilestoneIds` y `clientUpdatedAt` (C3).
- [x] `schemas.ts`: esquemas zod de los cuerpos de C2 y C3, con los límites de `entities.md`. Implementa NFR1.8.
- [x] `keys.ts`: claves de `scalability-design.md`, con `PK = USER`.
  - Meta, hito y fuente: `GOAL#<goalId>`, `GOAL#<goalId>#MS#<milestoneId>` y `GOAL#<goalId>#SRC#<sourceId>`.
  - Sesión: `SESSION#<startedAt>#<sessionId>`.
  - Idempotencia: `IDEMP#<clave>`.
  - Punteros:
    - `ACTIVE_GOAL` guarda `goalId`.
    - `ACTIVE_SESSION` guarda la **SK completa** de la sesión (`sessionSk`) y su `sessionId`, según `infrastructure-specification.md`.
    - `LAST_CLOSED` guarda `closingNote`, `closedAt` y `sessionId`.
  - Cada elemento lleva el atributo `type`, que lo distingue en la tabla.
- [x] `progress.ts`: `percent = floor(completed * 100 / total)`, y 0 si `total` es 0 (BR2.3, C2).
- [x] `closingNote.ts`: la nota es válida si tiene al menos 3 caracteres `\p{L}` o `\p{N}` (BR3.5).
- Implementa: BR2.3, BR3.5, NFR3.4, NFR1.8.

### Step 4: Modelo de datos: pruebas
- [x] `api/test/unit/domain/schemas.test.ts` (8 pruebas): cuerpos válidos de meta y sesión; meta sin nombre, sin fecha o sin hitos (con `fields`); textos sobre el máximo; fecha inválida; `todayGoal` solo con espacios.
- [x] `api/test/unit/domain/rules.test.ts` (7 pruebas): avance con 0, 1 y 3 de 4 hitos; nota de cierre con `"ab"`, `"   "`, `"a1b"` y `"¡ñu!"`; forma de las claves.

### Step 5: Acceso a datos: implementar (`api/src/repo/`)
- [x] `db.ts`: cliente de DynamoDB Document con el nombre de la tabla desde `TABLE_NAME` y el punto de acceso opcional `DYNAMODB_ENDPOINT` (solo en pruebas). Los errores de AWS se convierten en errores tipados: conflicto de condición o fallo de infraestructura.
- [x] `goalsRepo.ts`:
  - `getActiveGoal`: una lectura de `ACTIVE_GOAL` y una consulta `begins_with(SK, "GOAL#<id>")`.
  - `createGoal`: una transacción que pone la meta, sus hitos y `ACTIVE_GOAL` con `attribute_not_exists(PK)`; si ya existe, da conflicto (BR2.4).
  - También expone `GoalsInternal` de C5: `getActiveGoal`, y `completeMilestones`, que en U1 recibe la lista vacía y añade al cierre una comprobación de que cada hito es de la meta.
- [x] `sessionsRepo.ts`:
  - `getActiveSession`: lee `ACTIVE_SESSION` y luego la sesión por su SK.
  - `createSession`: una transacción que pone la sesión y `ACTIVE_SESSION` con `attribute_not_exists` (BR3.3).
  - `updateNotes`: actualiza `notes`, `workSecondsAccumulated` (solo si crece) y `clientUpdatedAt`, con la condición `status = active`.
  - `closeSession`: una sola transacción (NFR2.3) que pone la sesión en `completed` con la condición `status = active`, borra `ACTIVE_SESSION`, escribe `LAST_CLOSED` y aplica `completeMilestones`.
  - `getLastClosed`: una lectura de `LAST_CLOSED`.
- [x] `idempotencyRepo.ts`: escribe `IDEMP#<clave>` con `route`, `bodyHash`, `response` y `expiresAt` (24 h), dentro de la transacción de cada escritura y con la condición `attribute_not_exists`. Al leer, una clave vencida cuenta como inexistente (NFR2.4).
- Implementa: NFR2.1, NFR2.3, NFR2.4, NFR2.6, NFR3.4, NFR5.2, BR2.4, BR3.3, BR3.7 y C5.

### Step 6: Acceso a datos: pruebas de integración contra DynamoDB Local
- [x] `api/test/integration/goalsRepo.test.ts` (4 pruebas): crear y leer la meta activa con sus hitos; la segunda meta da conflicto; sin meta devuelve vacío; la lectura usa la clave y no recorre la tabla (se comprueba que no hay llamadas `Scan`).
- [x] `api/test/integration/sessionsRepo.test.ts` (6 pruebas): crear y leer la sesión activa; la segunda da conflicto; `updateNotes` en una sesión cerrada da conflicto; `workSecondsAccumulated` nunca baja; el cierre actualiza la sesión, `ACTIVE_SESSION` y `LAST_CLOSED` juntos; si una condición falla, no se guarda nada.
- [x] `api/test/integration/idempotencyRepo.test.ts` (2 pruebas): con la misma clave, la segunda escritura no duplica; una clave vencida se trata como nueva.

### Step 7: Lógica de negocio: implementar (`api/src/services/`)
- [x] `goalsService.ts`:
  - Valida la meta (BR2.1).
  - Crea la meta o devuelve 409 si ya hay una activa (BR2.4).
  - Arma la respuesta `Goal` de C2, con `progress` (BR2.3), `sources: []` y `readyToStudy`.
- [x] `sessionsService.ts`:
  - **Iniciar:** con la meta de hoy no vacía (BR3.1), con `sourceId` nulo permitido (BR3.2) y con una meta activa lista (409 si no la hay). Si ya hay una sesión activa, devuelve 409 con ella en el cuerpo (BR3.3).
  - **Guardar notas:** guarda `notes` y `workSecondsAccumulated` (BR3.8, BR3.4).
  - **Cerrar:** valida la nota (BR3.5) y `goalMet` (BR3.6), y guarda `closedLocalDay` (BR3.9). Si la sesión ya está cerrada, devuelve la misma sesión (BR3.7).
- [x] `idempotency.ts`:
  - `bodyHash` es el SHA-256 del cuerpo.
  - Con la misma clave y el mismo cuerpo, devuelve la respuesta guardada.
  - Con la misma clave y otro cuerpo, devuelve 409 (NFR2.4).
- Implementa: BR2.1, BR2.3, BR2.4, BR3.1-BR3.9 y NFR2.4.

### Step 8: Lógica de negocio: pruebas
- [x] `api/test/unit/services/goalsService.test.ts` (6 pruebas): meta válida; cada campo faltante; segunda meta con 409; armado del avance; `readyToStudy`; error de la tabla propagado.
- [x] `api/test/unit/services/sessionsService.test.ts` (8 pruebas): iniciar; iniciar sin meta de hoy; iniciar con una sesión activa (409 con la sesión); iniciar sin meta activa (409); guardar notas; cerrar válido; cerrar con nota corta o sin `goalMet` (400); cerrar dos veces devuelve la misma sesión.
- [x] `api/test/unit/services/idempotency.test.ts` (5 pruebas): misma clave y mismo cuerpo; misma clave y otro cuerpo con 409; clave nueva; clave vencida; resumen estable ante el orden de los campos.

### Step 9: API: implementar (`api/src/http/`, `api/src/handler.ts`)
- [x] `handler.ts`: entrada de Lambda para eventos v2 de la API HTTP.
- [x] `router.ts` con las rutas de U1:
  - `GET /api/health`: sin autorización y sin tocar la tabla (NFR8.6).
  - `GET /api/me`: con los datos del JWT ya validado por el autorizador (C1).
  - `GET /api/goals/active` y `POST /api/goals` (C2).
  - `GET /api/sessions/active`, `POST /api/sessions`, `PATCH /api/sessions/{id}`, `POST /api/sessions/{id}/close` y `GET /api/sessions/last-closing-note` (C3).
- [x] Defensa en profundidad: si falta el claim `sub` del autorizador, responde 401 sin datos (BR1.1, NFR1.2).
- [x] Las escrituras exigen `Idempotency-Key`; si falta, responde 400. El cuerpo se valida con zod antes de cualquier lógica (NFR1.8).
- [x] `errors.ts`: el formato de error de C2/C3 (`{ error: { code, message, fields? } }`) y los códigos 400, 401, 404, 409 y 500. Un 500 nunca filtra detalles.
- [x] `logger.ts`: una línea JSON por petición, con solo `requestId`, `operation`, `status`, `errorCode` y `durationMs`. Cualquier otro campo se descarta (NFR8.1, NFR1.12).
- Implementa: AC1.1.4, NFR1.2, NFR1.8, NFR1.12, NFR2.1, NFR8.1, NFR8.6, C1, C2 y C3.

### Step 10: API: pruebas
- [x] `api/test/unit/http/router.test.ts` (8 pruebas): `GET /api/health` da 200; sin `sub` da 401 sin datos; `GET /api/goals/active` da 404 y luego 200; `POST /api/goals` sin `Idempotency-Key` da 400; un cuerpo inválido da 400 con `fields`; una ruta desconocida da 404 JSON; un error interno da 500 sin detalles; el cierre se repite sin duplicar.
- [x] `api/test/unit/http/logger.test.ts` (3 pruebas): solo los campos permitidos; las notas y los tokens nunca aparecen; un error registra `errorCode`.
- [x] `api/test/integration/handler.test.ts` (1 prueba): el recorrido de W2 a W6 por el handler contra DynamoDB Local.

### Step 11: Interfaz: implementar (`web/`)
- [x] `index.html` y `vite.config.ts`. El código se divide por pantalla con `React.lazy`. `src/theme.css` lleva las variables de `design-system-mapping.md` (fondo `#121218`, principal `#8575ff`, texto sobre principal `#121218`).
- [x] **`src/auth/`** (NFR1.1, NFR1.4):
  - `AuthAdapter` es una interfaz. `cognitoAuth.ts` la implementa con `amazon-cognito-identity-js` (SRP, sin la interfaz alojada).
  - **Almacenamiento:** un almacén propio guarda solo el token de renovación en `localStorage`. Los tokens de acceso e identidad viven en memoria.
  - **Renovación:** silenciosa, un minuto antes del vencimiento.
  - **Salir:** revoca el token y borra todo.
  - La configuración de Cognito (región, grupo y cliente) se lee de `/config.json`, que el pipeline genera al desplegar. No va en el código.
- [x] **`src/api/client.ts`** (contrato y NFR5.5):
  - Corta cada petición a los 10 s.
  - Reintenta los 5xx y los fallos de red con esperas de 1, 2 y 4 s más azar. Los 4xx, incluido el 429, no se reintentan.
  - Pone `Idempotency-Key` (con `crypto.randomUUID`) en cada escritura y la reutiliza en sus reintentos.
  - Ante un 401, pasa a P0 sin perder lo que había en pantalla (NFR8.2).
- [x] **Pantallas:**
  - `P0Login`: W1, BR1.2, BR1.3, con "Entrando...".
  - `P1Home`: W3, BR2.2, BR4.1, BR4.2. Hace las dos lecturas en paralelo, muestra esqueletos de tarjeta y muestra "0 de N hitos, 0 %".
  - `P2GoalForm`: W2, BR2.1. Marca cada campo que falta y conserva lo escrito.
  - `P3Session`: W4, W5, BR3.1, BR3.2, BR3.8. Muestra "Sin fuente" y guarda las notas al perder el foco, con 3 reintentos y "No se pudo guardar" con Reintentar.
  - `P4Close`: W6, BR3.4-BR3.6, BR3.9. Mide el tiempo con `performance.now`, que no depende de la hora del sistema. "Guardando..." no acepta un segundo clic.
- [x] **Espacios de C6, vacíos en U1:** `resumeBanner`, `goalProgress` (con "0 de N"), `deadlineNotice`, `plant`, `sourcePicker` y `closeMilestones`. Componentes compartidos: `PrimaryButton` y `ConfirmDialog`.
- [x] **Navegación** por estado, sin enrutador externo, para mantener el tamaño del paquete (NFR5.4). Los textos del usuario se muestran solo como texto (NFR1.9), y cada elemento interactivo lleva `data-testid`.
- Implementa: AC1.1.1-AC1.1.3, AC2.1.1-AC2.1.3, AC3.1.1-AC3.1.4, AC3.2.1, AC3.2.2 (parte de U1: abre la sesión; el Pomodoro es de U3), AC3.2.3 (parte de U1: "Sin fuente"), AC5.1.1-AC5.1.3 y AC5.1.5. También NFR1.1, NFR1.4, NFR2.5, NFR5.1, NFR5.4, NFR5.5 y NFR6.1.

### Step 12: Interfaz: pruebas
- [x] **`web/test/`** (Vitest con Testing Library), unas 30 pruebas:
  - `client.test.ts` (7): reintentos de 5xx, sin reintento de 4xx ni de 429, corte a los 10 s, misma `Idempotency-Key` en los reintentos, 401 lleva a P0, mensaje tras el tercer fallo.
  - `auth.test.ts` (5): solo el token de renovación llega a `localStorage`; renovación programada; renovación fallida lleva a P0; salir lo borra todo; error genérico de entrada.
  - `P1Home.test.tsx` (5): primera vez, con meta y nota, sin sesiones, error con Reintentar, esqueletos mientras carga.
  - `P2GoalForm.test.tsx` (4): guardar válido, campos que faltan sin perder lo escrito, 409, agregar hito.
  - `P3Session.test.tsx` (4): botón desactivado con el motivo, "Sin fuente", guardar al perder el foco, "No se pudo guardar".
  - `P4Close.test.tsx` (5): datos del cierre, nota corta, Sí/No obligatorio, un solo envío con "Guardando...", `closedLocalDay` local.
- [x] **`e2e/u1-skeleton.spec.ts`** (Playwright), 8 pruebas: W1 correcta e incorrecta; W2; W3; W4; W5; W6 con doble clic sin duplicar; recorrido W1-W6 solo con teclado. Cada pantalla pasa el análisis de axe sin violaciones (NFR4.1).
  - La API se simula con `page.route` según C1-C3.
  - La entrada usa un `AuthAdapter` falso que se monta solo desde `e2e/main.e2e.tsx`, una entrada de Vite aparte.
  - **Aviso de seguridad:** ese adaptador salta la entrada real y existe solo para las pruebas. La compilación de producción usa `web/src/main.tsx`. Un paso de CI busca en `web/dist` la marca `E2E_FAKE_AUTH` y falla si la encuentra.

### Step 13: Infraestructura: Terraform (`infra/`)
- [x] **`infra/bootstrap/`** (Q2 de la infraestructura):
  - El bucket `mlc-tfstate-<cuenta>`.
  - El proveedor OIDC de GitHub.
  - El rol `mlc-deploy`, con la confianza en `repo:<owner>/<repo>:ref:refs/heads/main` y los permisos acotados por servicio, prefijo, etiqueta y zona.
  - Un límite de permisos `mlc-boundary` para los roles que cree el pipeline. Incluye una condición que impide quitar la etiqueta `Project` (`aws:TagKeys`), y deniega crear sin ella.
  - Variables: `github_owner`, `github_repo`, `domain_name`.
- [x] **`infra/app/`**: un archivo por grupo, según `infrastructure-specification.md` y `monitoring-design.md`.
  - `providers.tf`: backend S3 con `use_lockfile` y `default_tags`.
  - `web.tf`: bucket con versionado, OAC y reglas de ciclo de vida; CloudFront con `CachingDisabled` y `AllViewerExceptHostHeader` en `/api/*`; función de reescritura de la SPA solo en `/*`; política de cabeceras de respuesta. Sin respuestas de error personalizadas.
  - `dns.tf`: la zona como `data`, el certificado de ACM con su validación y los alias A y AAAA.
  - `auth.tf`: Cognito, con el registro propio desactivado, contraseña de 12 caracteres o más, SRP, tokens de 15 min y 30 días, y revocación activa.
  - `api.tf`: la API HTTP con el autorizador JWT, las 9 rutas, `default_route_settings` de 10 rps con ráfagas de 20, el registro de acceso JSON y 14 días de retención.
  - `lambda.tf`: la función arm64 de 512 MB y 6 s, la versión 1 y el alias `live`, con `ignore_changes` sobre el código, `publish` y `function_version`; el rol de mínimo privilegio y los registros de 14 días.
  - `data.tf`: DynamoDB `mlc-data` bajo demanda, con recuperación a un punto en el tiempo, TTL `expiresAt` y protección contra borrado.
  - `monitoring.tf`: SNS `mlc-alerts`, las alarmas `mlc-api-5xx` (con su expresión de métricas) y `mlc-api-latency-p95`, y el presupuesto de 5 USD con avisos al 60 % previsto y al 100 % real.
  - `release.tf`: los parámetros `/mlc/release/current` y `/mlc/release/previous`, con `ignore_changes` sobre `value`.
  - `variables.tf`: `domain_name`, `app_subdomain`, `alert_email` (sensible), `lambda_package_path` y `table_name`.
- [x] **`infra/app/tests/*.tftest.hcl`** (10 pruebas con `mock_provider`):
  - El bucket bloquea el acceso público y solo se lee por OAC.
  - La CDN no tiene respuestas de error personalizadas y su función de reescritura está solo en `/*`.
  - La política de contenido trae `connect-src`.
  - El límite de la API es de 10 rps con ráfagas de 20.
  - El autorizador está en toda ruta salvo `/api/health`.
  - Cognito tiene el registro propio desactivado y los tokens con su duración.
  - La tabla tiene recuperación a un punto en el tiempo y TTL.
  - El rol de la función solo accede a su tabla.
  - Hay 2 alarmas hacia SNS.
  - El presupuesto es de 5 USD con sus dos avisos.
- Terraform no tiene una herramienta de cobertura de líneas: sus pruebas no aportan cifra al 80 %, que se mide solo sobre `api/src` y `web/src`.
- Implementa: NFR1.2-NFR1.7, NFR1.10, NFR1.11, NFR2.2, NFR3.1-NFR3.3, NFR8.3-NFR8.5 y NFR9.3.

### Step 14: Configuración de entorno y pipeline (`.github/workflows/`, `scripts/`)
- [x] `.github/workflows/ci.yml`: en cada subida que no sea a `main` corre los pasos 1-7 de `cicd-pipeline.md`:
  - formato y lint, incluidos `terraform fmt -check` y `validate`;
  - tipos;
  - Vitest con cobertura, con Java para DynamoDB Local;
  - compilación y comprobación de tamaño;
  - `terraform test`;
  - Playwright;
  - gitleaks;
  - la búsqueda de la marca `E2E_FAKE_AUTH`.
- [x] `.github/workflows/deploy.yml`: en cada subida a `main` corre los pasos 1-9 de `cicd-pipeline.md`, con `concurrency: deploy`, OIDC, el primer despliegue y la vuelta atrás automática. Genera `config.json` desde las salidas de Terraform.
- [x] `.github/workflows/rollback.yml`: se dispara a mano con un sha.
- [x] Scripts:
  - `scripts/check-bundle-size.mjs`: falla si el paquete supera 200 KB comprimido (NFR5.4).
  - `scripts/smoke-test.sh`: las 5 comprobaciones de la prueba de humo, con 3 reintentos.
  - `scripts/deploy-app.sh` y `scripts/rollback.sh`: los pasos 5-9.
  - `.gitleaks.toml`.
- Implementa: NFR1.7, NFR5.4, NFR7.1, NFR9.1 y NFR9.2.

### Step 15: Documentación y trazabilidad
- [x] `README.md` raíz: qué es, cómo correr todo en local y los prerrequisitos (Node.js 22, Java 17 o superior, Terraform 1.7 o superior).
- [x] `infra/bootstrap/README.md`: los 5 pasos del autor, con comandos exactos.
- [x] `infra/README.md`: restaurar datos, la vuelta atrás manual, qué revisar ante cada aviso y las consultas de Logs Insights.
- [x] Las rutas de U1 documentadas en `api/README.md`, con enlace a `contract-summary.md`.

## Trazabilidad historia → paso

| Historia (parte de U1) | Pasos |
|---|---|
| US1.1 Entrar | 9, 10, 11, 12, 13 (Cognito y autorizador) |
| US2.1 Crear la meta | 3-12 |
| US3.1 Ver el Inicio (meta, fecha y "dónde me quedé") | 5-12 |
| US3.2 Iniciar sesión (meta de hoy, "Sin fuente") | 3-12 |
| US5.1 Cerrar (nota, Sí/No e idempotencia) | 3-12 |
| Sin historia: NFR de seguridad, costo, despliegue y monitoreo | 1, 2, 13, 14, 15 |

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "team",
  "ordering": "el asistente implementa cada capa comprobable y, antes de pasar a la siguiente, escribe y ejecuta las pruebas de esa capa.",
  "scope": "mvp",
  "test_strategy": "standard",
  "project_type": "greenfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: test-after\n- **Methodology evidence**: El autor eligió la opción A en Q3 (\"se implementa y\n  luego se prueba\"); coincide con el valor por defecto de `org.md` y, como el\n  asistente escribe el código y las pruebas, el orden no consume horas de\n  el autor.\n- **Ordering**: el asistente implementa cada capa comprobable y, antes de pasar\n  a la siguiente, escribe y ejecuta las pruebas de esa capa.\n- Mantenemos el piso del alcance `mvp`: al menos 80 % de cobertura de líneas y\n  pruebas automáticas ejecutadas en CI antes de fusionar a `main`; este piso no\n  se rebaja para que un paso pase.\n- La estrategia de pruebas activa decide el volumen y los tipos de prueba; el\n  piso del alcance se suma a ella.\n- Las pruebas se ejecutan sin preparación manual más allá de los prerrequisitos\n  documentados."
    }
  ],
  "obligations": {
    "strategy": "standard",
    "strategy_volume": [
      "Five to eight tests per component.",
      "Unit tests plus integration tests for key boundaries.",
      "Add E2E, performance, or security tests when requirements demand them."
    ],
    "scope_floor": [
      "Meet an 80% line-coverage floor.",
      "Run the selected tests in CI before merge."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:57cb1291d2dd2f509e6597481eabc46358b66aba01b67e898408540f5a3df7e8",
  "contract_sha256": "sha256:662ec6216fa166a10bf3514a71dad9ca2ff2f93199a652068bcc2b8e6b338f51"
}
```
