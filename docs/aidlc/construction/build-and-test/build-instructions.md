# Instrucciones de compilación: My Learning Coach (MVP)

Estas instrucciones sirven para compilar y comprobar el proyecto completo, con las 4 unidades: `u1-skeleton`, `u2-goals`, `u3-session` y `u4-progress`. Salen de los `code-summary.md` y `unit-test-instructions.md` de cada unidad. Todos los comandos se ejecutan desde la raíz del proyecto.

## Requisitos previos

| Herramienta | Versión | Para qué |
|---|---|---|
| Node.js y npm | 22 o superior (probado con 26) | Compilar, probar y ejecutar los scripts |
| Java | 17 o superior (probado con 21) | DynamoDB Local en las pruebas de integración |
| Terraform | 1.10 o superior (probado con 1.15.1) | Comprobar y probar la infraestructura (`use_lockfile`) |
| Chromium de Playwright | Lo instala `npx playwright install chromium` | Pruebas de punta a punta |
| gitleaks | La que use CI | Escaneo de secretos. No está instalado en esta máquina; corre en `ci.yml` |

No hace falta Docker ni una cuenta de AWS para compilar ni para probar.

## Instalación

```bash
npm ci
```

```bash
npx playwright install chromium
```

## Configuración del entorno

- No hay variables de entorno obligatorias para compilar ni para probar en local.
- Las pruebas de integración levantan DynamoDB Local solas, en un puerto libre, con `api/test/integration/global-setup.ts`.
- La configuración de Cognito de la interfaz (`/config.json`) la genera el pipeline al desplegar. En local, las pruebas usan la entrada de prueba de `e2e/`, que nunca entra en la compilación de producción.

## Compilación

```bash
npm run build
```

Compila la función (`api/dist/index.mjs`, unos 497 KB) y la interfaz (`web/dist/`).

## Comprobaciones estáticas

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm run format:check
```

```bash
npm run check:bundle
```

```bash
terraform -chdir=infra/app fmt -check -recursive
```

```bash
terraform -chdir=infra/app init -backend=false -input=false
```

```bash
terraform -chdir=infra/app validate
```

```bash
terraform -chdir=infra/bootstrap init -backend=false -input=false
```

```bash
terraform -chdir=infra/bootstrap validate
```

```bash
bash -n scripts/smoke-test.sh
```

```bash
bash -n scripts/deploy-app.sh
```

```bash
bash -n scripts/rollback.sh
```

`check:bundle` hace tres comprobaciones:

- el total del paquete no pasa de 200 KB comprimidos;
- el paquete principal no crece más de 10 KB sobre `scripts/bundle-baseline.json`;
- el sonido pesa 20 KB o menos.

## Verificación completa (el comando aprobado)

Es el mismo comando que se aprobó para verificar cada unidad:

```bash
npm run typecheck && npm run lint && npm run format:check && npm run test:coverage && npm run build && npm run check:bundle && npm run e2e && terraform -chdir=infra/app init -backend=false -input=false && terraform -chdir=infra/app test && terraform -chdir=infra/bootstrap init -backend=false -input=false && terraform -chdir=infra/bootstrap test
```

## Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| Fallan las pruebas de integración al arrancar | Java no está instalado o no está en el `PATH` | Instalar Java 17 o superior |
| Playwright dice que no encuentra el navegador | Falta Chromium | Ejecutar `npx playwright install chromium` |
| `terraform init` falla por el backend | Falta `-backend=false` en local | Usar los comandos tal como están escritos |
| Una prueba de foco falla solo con la suite completa | Se comprobaba el foco antes de que corriera el efecto de React. Ya está corregido en `web/test/u3/resumeBanner.test.tsx` | Volver a ejecutar; si se repite, avisar |
