# Pipeline de entrega: U1 esqueleto

Este documento describe la entrega con GitHub Actions. Sigue las prácticas de `team.md`: tronco `main` con squash, un solo entorno, despliegue al fusionar, prueba de humo y vuelta atrás automática.

También se basa en:

- `reliability-design.md`, por NFR9.1, NFR9.2 y NFR7.1;
- `security-design.md`, por NFR1.7;
- `performance-design.md`, por NFR5.4;
- los recursos de `infrastructure-specification.md`.

## Flujo de ramas

1. El asistente trabaja cada entrega (Bolt) en una rama corta `bolt/<slug>` y la sube al repositorio privado.
2. Cada subida a una rama distinta de `main` dispara el flujo `ci` (ver abajo).
3. Cuando `ci` está en verde y el autor aprueba la entrega en su punto de control, el asistente hace el squash a `main` con un commit que lleva el nombre de la entrega.
4. La subida a `main` dispara el flujo `deploy`, que vuelve a correr las comprobaciones de `ci` antes de tocar AWS.

**Por qué se vuelven a correr las comprobaciones:** en un repositorio privado de una cuenta personal gratuita, GitHub no deja proteger `main` con comprobaciones obligatorias. Por eso el asistente fusiona solo con `ci` en verde, y `deploy` repite las comprobaciones como segunda barrera. Si fallan, no despliega nada (NFR7.1).

## Flujo `ci`: cada subida a una rama de entrega

| Paso | Qué hace | Bloquea si |
|---|---|---|
| 1. Preparar | Instala Node.js 22 con `npm ci` y caché | Fallan las dependencias |
| 2. Formato y lint | `prettier --check`, `eslint` (con la regla que prohíbe insertar HTML, NFR1.9), `terraform fmt -check` y `terraform validate` sobre `infra/app` | Hay cualquier error |
| 3. Tipos | `tsc --noEmit` en la interfaz y en la función | Hay cualquier error |
| 4. Pruebas | Vitest con cobertura, con un umbral del 80 % de líneas (NFR7.1, `team.md`) | Falla alguna prueba o la cobertura queda bajo el 80 % |
| 5. Compilar | Compila la interfaz con Vite y empaqueta la función con esbuild. Comprueba el tamaño de la interfaz (≤200 KB, NFR5.4) | Falla la compilación o se supera el tamaño |
| 6. Punta a punta | Playwright sobre la interfaz compilada, con la API local simulada según C1-C3. Incluye el análisis automático de accesibilidad y el recorrido W1-W6 solo con teclado (NFR4.1) | Falla algún caso |
| 7. Secretos | Escaneo de secretos del repositorio con gitleaks (NFR1.7) | Encuentra un posible secreto |

`ci` no tiene acceso a AWS. El rol OIDC solo confía en `main`.

## Flujo `deploy`: cada subida a `main`

Solo puede correr un despliegue a la vez (`concurrency: deploy`, sin cancelar el que está en curso).

1. **Comprobaciones:** los pasos 1 a 7 de `ci`. Si alguno falla, el flujo termina sin tocar AWS.
2. **Credenciales:** asume el rol `mlc-deploy` por OIDC, con duración máxima de 1 h. No hay claves guardadas.
3. **Guardar la versión actual:** lee `/mlc/release/current` y lo copia en `/mlc/release/previous`.
4. **Infraestructura:**
   - `terraform plan` sobre `infra/app`, con su salida en el resumen del trabajo.
   - `terraform apply` del plan guardado.
   - Si `apply` falla, el flujo se detiene. La aplicación anterior sigue en servicio, porque el código y la interfaz no se han tocado.
5. **Función:**
   - Sube el paquete con `update-function-code` y publica una versión nueva.
   - Mueve el alias `live` a esa versión. El cambio es atómico y afecta solo a peticiones nuevas.
6. **Interfaz:**
   - Sube los archivos con hash, sin borrar los anteriores.
   - Sube `index.html` a la raíz y una copia a `releases/<sha>/index.html`.
   - Invalida `/index.html` en la CDN.
7. **Registrar:** escribe en `/mlc/release/current` el sha y la versión de la función.
8. **Prueba de humo:** dura menos de 2 min, no entra a la app y no escribe datos (NFR9.1).
   - La dirección pública responde 200 por HTTPS y trae las cabeceras de seguridad.
   - `GET /api/health` responde 200 `{ "status": "ok" }` a través de la CDN.
   - Una ruta protegida (`GET /api/sessions/active`) sin token responde 401 con cuerpo JSON, no con `index.html`.
   - Una ruta de la interfaz sin archivo (por ejemplo `/sesion`) responde 200 con `index.html`, gracias a la función de reescritura.
   - Cada comprobación reintenta hasta 3 veces con 10 s de espera, para dar tiempo a la invalidación de la caché.
9. **Vuelta atrás automática** (si falla el paso 5, el 6 o el 8):
   - Mueve el alias `live` a la versión guardada en `/mlc/release/previous`.
   - Copia `releases/<sha-anterior>/index.html` a la raíz e invalida `/index.html`.
   - Restaura `/mlc/release/current` y repite la prueba de humo.
   - Marca el trabajo como fallido, para que GitHub avise al autor por correo.

### Primer despliegue

El primer despliegue sigue los mismos pasos, con estas diferencias:

- **Paso 3:** `/mlc/release/current` todavía no existe. El flujo detecta que falta y se salta el paso.
- **Paso 4:** Terraform crea los parámetros con `{"sha":"none","version":"1"}`. También crea la función con el paquete de este commit, su versión 1 y el alias `live`.
- **Paso 5:** publica la versión 2 y mueve `live` a ella. Así el código queda igual que en cualquier despliegue posterior.
- **Paso 9, si falla:**
  - Cuando `previous` vale `"sha":"none"`, no hay interfaz anterior a la que volver. La vuelta atrás borra el `index.html` de la raíz, de modo que la app no se sirve a medias, y deja el alias en la versión 1.
  - El trabajo se marca como fallido.
  - Como no había nada en servicio antes, el autor no pierde nada.

### Correspondencia de pasos y barreras

| Barrera | Paso | Requisito |
|---|---|---|
| Calidad del código | `ci` y paso 1 de `deploy` | NFR7.1, NFR4.1, NFR5.4, NFR1.9 |
| Sin secretos | `ci` paso 7 y credenciales OIDC | NFR1.7 |
| Aprobación humana | Squash a `main` solo tras la aprobación del autor | `team.md`, Way of Working |
| Funciona en producción | Prueba de humo | NFR9.1 |
| Volver a lo que funcionaba | Vuelta atrás automática | NFR9.2 |

## Vuelta atrás manual y límites

- **Cambios de infraestructura:** la vuelta atrás automática solo restaura la función y la interfaz, no la infraestructura. Si un cambio de Terraform rompe algo, se revierte el commit en `main` y el pipeline vuelve a aplicar el estado anterior. Para los datos, ver la restauración en `infrastructure-specification.md`.
- **Cambios de datos:** las versiones de la función deben poder leer los datos que dejó la versión anterior, porque los cambios de esquema solo agregan. Así, volver la función atrás nunca rompe datos ya escritos.
- **Vuelta atrás manual:** el flujo `rollback` se dispara a mano desde GitHub y ejecuta el paso 9 con un sha elegido. Queda descrito en `infra/README.md`.

## Secretos y variables del pipeline

| Nombre | Tipo en GitHub | Contenido |
|---|---|---|
| `AWS_ROLE_ARN` | Variable | El ARN del rol `mlc-deploy` que deja el arranque |
| `AWS_REGION` | Variable | `us-east-1` |
| `DOMAIN_NAME` y `APP_SUBDOMAIN` | Variable | El dominio de la zona de Route 53 y el subdominio de la app (Q1, Q3) |
| `ALERT_EMAIL` | Secreto | El correo de avisos. Es un secreto para que no aparezca en los registros |
| `TF_STATE_BUCKET` | Variable | El bucket del estado que deja el arranque |

No hay ninguna clave de AWS guardada en GitHub ni en el código.

## Arranque de una sola vez (Q2)

El autor lo ejecuta una sola vez, en unos 15 minutos, con instrucciones en `infra/bootstrap/README.md`:

1. Crear el repositorio privado.
2. Desde su computadora, con sus credenciales de administrador de AWS, ejecutar `terraform apply` en `infra/bootstrap/`. Esto crea el bucket del estado, el proveedor OIDC y el rol `mlc-deploy`.
3. Copiar las salidas a las variables y secretos de GitHub de la tabla anterior.
4. Confirmar la suscripción de correo de `mlc-alerts` cuando llegue, después del primer despliegue.
5. Crear el usuario único en Cognito, según `external-dependency-map.md`.

El estado del arranque se guarda en el mismo bucket, bajo la clave `bootstrap/`, después de migrarlo desde el estado local inicial.
