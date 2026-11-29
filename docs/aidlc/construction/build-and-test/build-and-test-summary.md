# Resumen de compilación y pruebas: My Learning Coach (MVP)

## Estado general

- **Compilación:** correcta. También pasaron, sin errores, la comprobación de tipos, el lint, el formato, el tamaño del paquete y la validación de Terraform. Ver `build-instructions.md`.
- **Pruebas:** todas pasan.
  - Vitest: 303/303.
  - Playwright en Chromium real: 34/34.
  - Terraform: 18/18.
  - Cobertura de líneas: 90,29 %, con piso del 80 %.
  - Detalle en `test-results.md`.
- **Cobertura entre unidades:** pasa. Todos los FR, sus criterios de aceptación y los NFR están construidos, sin ninguno sin cubrir. Ver `cross-unit-traceability.md`.
- **Requisitos previos:** Node.js 22 o superior, Java 17 o superior, Terraform 1.10 o superior y Chromium de Playwright.

## Tipos de prueba

| Tipo | Dónde corre | Archivos |
|---|---|---|
| Unitarias del servidor | Node (Vitest) | `api/test/unit/` |
| Integración del servidor | Node con DynamoDB Local real | `api/test/integration/` |
| Unitarias de la interfaz | jsdom, un emulador de navegador | `web/test/` |
| Punta a punta con accesibilidad (axe) y teclado | Chromium real (Playwright) con la API simulada | `e2e/*.spec.ts` |
| Infraestructura | `terraform test` con proveedor simulado | `infra/app/tests/`, `infra/bootstrap/tests/` |
| Integración entre unidades | Ver `integration-test-instructions.md` | — |

Con la estrategia estándar no se generan instrucciones de rendimiento ni de seguridad.

## Cobertura esperada

- **Proyecto:** al menos 80 % de líneas sobre `api/src` y `web/src` (piso de `mvp`, `team.md`). Resultado: 90,29 %.
- **Por unidad:** ninguna unidad tiene una meta de cobertura propia. Todas entran en el piso del proyecto.

## Target Verification Matrix

Las fuentes de cada objetivo son los `nfr-requirements/*.md` de cada unidad (`<unidad>/nfr-requirements`) y el Testing Contract de los planes. La evidencia usa estas abreviaturas:

| Abreviatura | Qué es |
|---|---|
| **[V]** | `npx vitest run --coverage`: 303/303 en Node y jsdom, con DynamoDB Local |
| **[E]** | `npx playwright test`: 34/34 en Chromium real |
| **[T]** | `terraform test` en app y bootstrap: 18/18 |
| **[B]** | `npm run build` y `npm run check:bundle` |
| **[L]** | `npm run lint`, `typecheck` y `format:check` |

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| TC-COV | Testing Contract (`team.md`) | ≥80 % de líneas en la suite completa | 90,29 % | [V], salida 0 | build-and-test | Met |
| TC-CI | Testing Contract: "Run the selected tests in CI before merge." | Pruebas en CI antes de fusionar | CI Pipeline, más adelante en este plan, configura CI para correr estas pruebas antes de fusionar | `ci.yml` escrito; no se ejecutó aquí | ci-pipeline | N/A |
| NFR1.1 | u1-skeleton | La contraseña nunca llega a la API propia | Entrada con SRP directa a Cognito | [V] `web/test/auth.test.ts`; [E] W1 | build-and-test | Met |
| NFR1.2 | u1-skeleton | Toda ruta salvo la de salud exige token; sin él, 401 | Autorizador en 25 rutas; el router devuelve 401 sin `sub` | [T] `jwt_authorizer_on_every_route_except_health`; [V] `router.test.ts` | build-and-test | Met |
| NFR1.3 | u1-skeleton | Registro público desactivado | `allow_admin_create_user_only` | [T] `cognito_has_no_self_sign_up…` | build-and-test | Met |
| NFR1.4 | u1-skeleton | 30 días de renovación, 15 min de acceso, "Salir" revoca | Configuración de Cognito y `tokenStore` | [T]; [V] `auth.test.ts` | build-and-test | Met |
| NFR1.5 | u1-skeleton | Bloqueo tras intentos fallidos; contraseña de al menos 12 caracteres | Política de contraseña configurada; el bloqueo es el propio de Cognito | [T] | build-and-test | Met |
| NFR1.6 | u1-skeleton | Solo HTTPS (TLS 1.2 o superior) y redirección desde HTTP | `redirect-to-https`, TLSv1.2_2021 | [T] | build-and-test | Met |
| NFR1.7 | u1-skeleton | Sin secretos en el código; despliegue con OIDC; escaneo de secretos | OIDC limitado a `main`; gitleaks no se ejecutó (no está instalado) | [T] `deploy_role_trusts_only_main…`; gitleaks: pendiente | ci-pipeline | Unverified |
| NFR1.8 | u1-skeleton | Validación en el servidor con los límites de `entities.md` | Esquemas de zod; responde 400 | [V] `schemas.test.ts` | build-and-test | Met |
| NFR1.9 | u1-skeleton | Los textos se muestran escapados | Regla `react/no-danger`; sin HTML insertado | [L]; [V] | build-and-test | Met |
| NFR1.10 | u1-skeleton | Cifrado en reposo | SSE en DynamoDB y S3 | [T] | build-and-test | Met |
| NFR1.11 | u1-skeleton | Bucket no público, solo lo lee la CDN | OAC y bloqueo de acceso público | [T] `web_bucket_blocks_public_access…` | build-and-test | Met |
| NFR1.12 | u1-skeleton | Registros sin notas, tokens ni datos personales | Lista cerrada de campos | [V] `logger.test.ts` | build-and-test | Met |
| NFR1.13 | u2-goals | Rutas de U2 con token | 13 rutas con el autorizador | [T] `u2_routes_use_the_jwt_authorizer…`; [V] `u2-router.test.ts` | build-and-test | Met |
| NFR1.14 | u2-goals | Cuerpos nuevos validados antes de la lógica | zod | [V] `u2-schemas.test.ts` | build-and-test | Met |
| NFR1.15 | u2-goals | Pertenencia de hitos y fuentes | Prefijo `<goalId>-` | [V] `u2-rules`, `u2-sessions.test.ts` | build-and-test | Met |
| NFR1.16 | u2-goals | Nombres como texto, también en el diálogo | Nodos de texto | [V] `ConfirmDialog.test.tsx` | build-and-test | Met |
| NFR1.17 | u2-goals | Las metas en espera y las terminadas no aceptan cambios | Condición `status` en la tabla | [V] `u2-goalsRepo.test.ts` | build-and-test | Met |
| NFR1.18 | u3-session | El búfer guarda solo lo necesario; "Salir" lo confirma | `sessionSync` | [V] `sessionSync.test.ts` | build-and-test | Met |
| NFR1.19 | u3-session | Cuerpos de PATCH validados | zod | [V] `u3-schemas.test.ts` | build-and-test | Met |
| NFR1.20 | u3-session | Descartar exige token | Ruta declarada en U4 con el autorizador | [T] `u4_routes_use_the_jwt_authorizer…`; [V] `u3-router.test.ts` | build-and-test | Met |
| NFR1.21 | u3-session | Sonido propio del mismo origen | `phase.ogg` generado por un script propio | [B]; [E] | build-and-test | Met |
| NFR1.22 | u4-progress | Rutas de U4 con token | 3 rutas con el autorizador | [T]; [V] `u4-router.test.ts` | build-and-test | Met |
| NFR1.23 | u4-progress | `today` validado; responde 400 | zod; a ±2 días del día UTC | [V] `u4-router.test.ts` | build-and-test | Met |
| NFR1.24 | u4-progress | SVG propios, sin recursos externos | 6 SVG, 0,9 KB | [B]; [V] `PlantFigure.test.tsx` | build-and-test | Met |
| NFR1.25 | u4-progress | `GET /api/goals/{id}` sin datos de sesiones | Consulta solo `GOAL#<id>` | [V] `u4-goals.test.ts` | build-and-test | Met |
| NFR2.1 | u1-skeleton | Responde "éxito" solo tras guardar | El servidor responde después de escribir | [V] integración | build-and-test | Met |
| NFR2.2 | u1-skeleton | Recuperación a un punto en el tiempo de 35 días | PITR activado | [T] `table_has_point_in_time_recovery…` | build-and-test | Met |
| NFR2.3 | u1-skeleton | El cierre es una sola transacción | `TransactWriteItems` | [V] `sessionsRepo.test.ts` | build-and-test | Met |
| NFR2.4 | u1-skeleton | Repetir con la misma clave no duplica | `IDEMP#` | [V] `idempotencyRepo.test.ts` | build-and-test | Met |
| NFR2.5 | u1-skeleton | Un fallo al guardar no pierde lo escrito | Búfer y Reintentar | [V]; [E] | build-and-test | Met |
| NFR2.6 | u1-skeleton | Borrar el navegador no pierde datos | Los datos viven en la tabla | [V] integración | build-and-test | Met |
| NFR2.7 | u2-goals | Cambiar de meta es una sola transacción | Tabla de transacciones | [V] `u2-goalsRepo.test.ts` | build-and-test | Met |
| NFR2.8 | u2-goals | Pasar a espera y volver no pierde nada | Ida y vuelta idénticas | [V] `u2-goalsRepo.test.ts` | build-and-test | Met |
| NFR2.9 | u2-goals | El cierre con hitos es atómico | Ignora los hitos que ya no existen; 400 si son ajenos | [V] `u2-sessions.test.ts` | build-and-test | Met |
| NFR2.10 | u2-goals | No se cambia ni se termina la meta con una sesión activa | Condición en los dos sentidos | [V] `u2-sessions.test.ts` (carrera) | build-and-test | Met |
| NFR2.11 | u2-goals | La misma clave no duplica | Idempotencia | [V] `u2-goalsRepo.test.ts` | build-and-test | Met |
| NFR2.12 | u3-session | Nada se pierde sin conexión, al recargar o con un 401 | `PendingSave` | [V] `sessionSync.test.ts`; [E] sin conexión, recarga y 401 | build-and-test | Met |
| NFR2.13 | u3-session | Dueño y revisión de la sesión | `UpdateItem` condicional | [V] `u3-sessionsRepo.test.ts`; [E] dos pestañas | build-and-test | Met |
| NFR2.14 | u3-session | El tiempo estudiado nunca baja | Se guarda el máximo | [V] `u3-sessionsRepo.test.ts` | build-and-test | Met |
| NFR2.15 | u3-session | La sesión nueva nace con dueño | `ownerTabId` y `revision = 0` | [V] | build-and-test | Met |
| NFR2.16 | u3-session | Una clave por acción, con respuesta repetida | `lastSaveKey` e `IDEMP#` | [V] `u3-sessionsRepo.test.ts` | build-and-test | Met |
| NFR2.17 | u3-session | Descartar es una sola transacción | Sin tocar `LAST_CLOSED` | [V] `u3-sessionsRepo.test.ts` | build-and-test | Met |
| NFR2.18 | u4-progress | La sesión cerrada cuenta enseguida | `CLOSED#` en la transacción y lectura fuerte | [V] `u4-progress.test.ts` | build-and-test | Met |
| NFR2.19 | u4-progress | El cálculo es determinista | Funciones puras con desempate | [V] `u4-plant.test.ts` | build-and-test | Met |
| NFR2.20 | u4-progress | Las descartadas no cuentan; relleno de las sesiones viejas | Relleno con `Put` condicional | [V] `u4-progress.test.ts` | build-and-test | Met |
| NFR2.21 | u4-progress | Fechas sin saltos por el horario de verano | Aritmética de días | [V] `u4-days.test.ts` | build-and-test | Met |
| NFR3.1 | u1-skeleton | Costo de 5 USD al mes o menos | Estimado: unos 1,50 USD con uso realista y unos 2,75 USD en el peor caso. El costo real no se midió | Presupuesto configurado [T]; sin factura real | ninguna (Operación se omite en el plan) | Unverified |
| NFR3.2 | u1-skeleton | Sin costos fijos | Todo es bajo demanda; sin VPC ni NAT | [T] | build-and-test | Met |
| NFR3.3 | u1-skeleton | 10 rps con ráfagas de 20 | `default_route_settings` | [T] `api_default_route_throttling…` | build-and-test | Met |
| NFR3.4 | u1-skeleton | Cabe un año de datos | Esquema de una tabla | [V] | build-and-test | Met |
| NFR3.5 | u2-goals | Topes de 40 hitos, 40 fuentes y 200 intereses | Contadores con condición | [V] `u2-goalsRepo`, `u2-waitlist.test.ts` | build-and-test | Met |
| NFR3.6 | u2-goals | Sin índices secundarios; lectura inmediata | `GOALSTATUS#` | [V] `u2-waitlist.test.ts`; [T] | build-and-test | Met |
| NFR3.7 | u2-goals | El volumen de un año no cambia los tiempos | Prueba con volumen | [V] `u2-goalsRepo.test.ts` | build-and-test | Met |
| NFR3.8 | u3-session | El autoguardado cabe en el presupuesto | 12 guardados por minuto como máximo; el reloj solo guarda en sus eventos | [V] `sessionSync.test.ts` | build-and-test | Met |
| NFR3.9 | u3-session | El búfer local no pasa de 1 registro; fallo de `localStorage` cubierto | Probado con `QuotaExceededError` | [V] `sessionSync.test.ts` | build-and-test | Met |
| NFR3.10 | u3-session | La sesión pesa menos de 90 KB | Límite de 20.000 caracteres | [V] `u3-schemas.test.ts` | build-and-test | Met |
| NFR3.11 | u4-progress | El avance no lee notas | Se miden los bytes leídos | [V] `u4-progress.test.ts` (2.000 sesiones) | build-and-test | Met |
| NFR3.12 | u4-progress | Costo de U4 menor que 0,10 USD | Lecturas pequeñas | [V] y cálculo en el diseño | build-and-test | Met |
| NFR3.13 | u4-progress | Sin recursos nuevos | Solo rutas | [T] | build-and-test | Met |
| NFR4.1 | u1-skeleton | P0 a P4 accesibles con teclado y axe | Sin violaciones | [E] `u1-skeleton.spec.ts` (Chromium) | build-and-test | Met |
| NFR4.2 | u2-goals | P2 y el diálogo accesibles | Sin violaciones | [E] `u2-goals.spec.ts` (Chromium) | build-and-test | Met |
| NFR4.3 | u3-session | P3 accesible | Sin violaciones | [E] `u3-session.spec.ts` (Chromium) | build-and-test | Met |
| NFR4.4 | u4-progress | Planta, cuadrícula y P5 accesibles | Sin violaciones | [E] `u4-progress.spec.ts` (Chromium) | build-and-test | Met |
| NFR5.1 | u1-skeleton | Inicio en 3 s o menos con una conexión doméstica | No medido con la app desplegada | Solo en local con la API simulada | ninguna (Operación se omite en el plan) | Unverified |
| NFR5.2 | u1-skeleton | API p95 de 500 ms o menos con la función activa | No medido en AWS | Alarma configurada [T] | ninguna | Unverified |
| NFR5.3 | u1-skeleton | Arranque en frío de 2 s o menos | No medido en Lambda real | Paquete de 497 KB [B] | ninguna | Unverified |
| NFR5.4 | u1-skeleton | 200 KB comprimidos o menos | 124,0 KB | [B] | build-and-test | Met |
| NFR5.5 | u1-skeleton | Tiempo de espera de 10 s | Configurado en el cliente | [V] `client.test.ts` | build-and-test | Met |
| NFR5.6 | u2-goals | Inicio en 3 s o menos con U2 | No medido con la app desplegada | Mismas 2 lecturas comprobadas [E] | ninguna | Unverified |
| NFR5.7 | u2-goals | Operaciones de U2 con p95 de 500 ms o menos; sin `Scan` | Sin `Scan` en local; p95 real no medido | [V] espía sin `Scan` | ninguna | Unverified |
| NFR5.8 | u2-goals | Marcar un hito cambia la pantalla al momento | Actualización optimista | [V] `P2Goals.test.tsx` | build-and-test | Met |
| NFR5.9 | u2-goals | Metas en su propio trozo; 10 KB o menos en el principal | P2 en un trozo de 5,2 KB | [B] | build-and-test | Met |
| NFR5.10 | u3-session | Guardado en 5 s o menos; 12 por minuto como máximo | Comprobado | [V] `sessionSync.test.ts`; [E] guardado a los 5 s | build-and-test | Met |
| NFR5.11 | u3-session | El reloj se desvía como máximo 1 s por fase | Reloj monotónico | [V] `pomodoroClock.test.ts` | build-and-test | Met |
| NFR5.12 | u3-session | Retomar en 3 s o menos con una conexión doméstica | No medido con la app desplegada | Una sola lectura [E] | ninguna | Unverified |
| NFR5.13 | u3-session | U3 suma 10 KB o menos; sonido de 20 KB o menos | Paquete principal +5,0 KB en total; sonido de 8,3 KB | [B] | build-and-test | Met |
| NFR5.14 | u4-progress | `progress.get` con p95 de 500 ms o menos y 2.000 sesiones | En local, una consulta; p95 real no medido | [V] `u4-progress.test.ts` | ninguna | Unverified |
| NFR5.15 | u4-progress | La planta no retrasa el Inicio (3 s o menos) | Carga en paralelo; tiempo real no medido | [E] | ninguna | Unverified |
| NFR5.16 | u4-progress | P5 enseguida; planta y cuadrícula en 2 s o menos | Tiempo real no medido | [E] | ninguna | Unverified |
| NFR5.17 | u4-progress | P5 y la planta suman 15 KB o menos | Trozo de 0,9 KB | [B] | build-and-test | Met |
| NFR6.1 | u1-skeleton | El cierre en 3 acciones como máximo | 3 acciones | [E] W6 | build-and-test | Met |
| NFR6.2 | u2-goals | Marcar hitos al cerrar es opcional | Las casillas no son obligatorias | [E] | build-and-test | Met |
| NFR6.3 | u3-session | Terminar no suma pasos | P4 se abre enseguida | [E] | build-and-test | Met |
| NFR6.4 | u4-progress | El Resultado no suma acciones | "Volver al inicio" es opcional | [E] | build-and-test | Met |
| NFR7.1 | u1-skeleton | ≥80 % de líneas; Prettier y ESLint | 90,29 %; lint y formato limpios. La ejecución en CI se cubre en TC-CI | [V]; [L] | build-and-test | Met |
| NFR7.2 | u2-goals | Cobertura ≥80 % con U2 | 90,29 % | [V] | build-and-test | Met |
| NFR7.3 | u3-session | Cobertura ≥80 %; CI corre todas las pruebas de punta a punta | 90,29 %; `ci.yml` corre `npx playwright test` | [V]; revisión de `ci.yml` | build-and-test | Met |
| NFR7.4 | u4-progress | Cobertura ≥80 %; cada regla de la planta probada | 90,29 %; 12 pruebas de la planta | [V] | build-and-test | Met |
| NFR8.1 | u1-skeleton | Errores registrados con sus campos | Registro JSON | [V] `logger.test.ts` | build-and-test | Met |
| NFR8.2 | u1-skeleton | Errores visibles con Reintentar | Mensajes en pantalla | [V]; [E] | build-and-test | Met |
| NFR8.3 | u1-skeleton | Alarma de 5xx | Configurada | [T] `two_alarms…`, `u3_three_alarms…` | build-and-test | Met |
| NFR8.4 | u1-skeleton | Alarma de latencia p95 | Configurada | [T] | build-and-test | Met |
| NFR8.5 | u1-skeleton | Retención de 14 días | Configurada | [T] | build-and-test | Met |
| NFR8.6 | u1-skeleton | `GET /api/health` responde 200 | Responde con `version` | [V] `router.test.ts` | build-and-test | Met |
| NFR8.7 | u2-goals | Nombres de operación | Registrados | [V] `u2-router.test.ts` | build-and-test | Met |
| NFR8.8 | u2-goals | Mensajes de las reglas (409) | Por `code` | [V] `errors.test.ts` | build-and-test | Met |
| NFR8.9 | u2-goals | Un 409 no cuenta como 5xx | Son 4xx | [V] | build-and-test | Met |
| NFR8.10 | u3-session | Indicador de guardado con 4 estados | Comprobado | [V] `SaveIndicator.test.tsx` | build-and-test | Met |
| NFR8.11 | u3-session | Operaciones de sesión registradas | Registradas | [V] `u3-router.test.ts` | build-and-test | Met |
| NFR8.12 | u3-session | Error de guardado con su código | Se muestra el `errorCode` | [V] `sessionSync.test.ts` | build-and-test | Met |
| NFR8.13 | u4-progress | `progress.get` con `sessionsRead` | Registrado | [V] `u4-router.test.ts` | build-and-test | Met |
| NFR8.14 | u4-progress | Fallos de carga con Reintentar | Comprobado | [V]; [E] | build-and-test | Met |
| NFR9.1 | u1-skeleton | Despliegue al fusionar con prueba de humo | `deploy.yml` y `smoke-test.sh` escritos; nunca se desplegó | Solo `bash -n` | ninguna (Operación se omite en el plan) | Unverified |
| NFR9.2 | u1-skeleton | Vuelta atrás automática si falla la prueba de humo | `rollback.sh` escrito; nunca se ejecutó | Solo `bash -n` | ninguna | Unverified |
| NFR9.3 | u1-skeleton | 99 % de disponibilidad mensual | Sin app desplegada no se puede medir | — | ninguna | Unverified |
| NFR9.4 | u2-goals | Los cambios de C2 se despliegan juntos | Documentado en `api/README.md`; despliegue conjunto pendiente | Revisión | build-and-test | Met |
| NFR9.5 | u3-session | Los cambios de C3 se despliegan juntos | Documentado; prueba de humo escrita | Revisión; `bash -n` | build-and-test | Met |
| NFR9.6 | u4-progress | Los cambios de U4 se despliegan juntos; rutas iguales al código | La prueba de rutas contra `routes.json` pasa | [T] `u4_api_routes_match…` | build-and-test | Met |

**Resumen:** 110 objetivos. 95 `Met`, 14 `Unverified`, 1 `N/A` y 0 `Not Met`.

## Disposición

| Aspecto | Estado |
|---|---|
| Lista para compilar | Sí |
| Lista para probar | Sí. Todo lo que se puede probar en local pasa, con 90,29 % de cobertura |
| Lista para desplegar | El código, la infraestructura y el pipeline están escritos y probados, pero aún no se desplegaron |

**Lo que falta para desplegar:**

1. Que el autor cree el repositorio privado en GitHub.
2. Que ejecute una vez `infra/bootstrap`.
3. Que cargue las variables y los secretos del pipeline.
4. Que cree el usuario en Cognito.
5. Que confirme el correo de avisos.

## Limitaciones y pendientes

- **Objetivos sin verificar:** 14 objetivos necesitan la app desplegada en AWS. Son la latencia y el tiempo de carga reales, el arranque en frío, la prueba de humo, la vuelta atrás, la disponibilidad y el costo real. El plan omite las etapas de Operación, así que ninguna etapa posterior los verifica, salvo el escaneo de secretos, que corre en CI (ci-pipeline).
- **gitleaks:** no está instalado en esta máquina. Corre en `ci.yml`.
- **Contrato:** los cambios a C2, C3, C4 y C5 están documentados en `api/README.md`. Falta pasarlos a `contract-summary.md`.
- **Menores aceptados en las revisiones:**
  - una carrera muy improbable entre el cierre y el guardado de otra pestaña;
  - un 409 innecesario si se pierde una respuesta y otra pestaña guarda entre medio;
  - el texto no guardado de una pestaña recargada no se vuelve a mostrar;
  - el relleno de U4 corre en serie dentro de la primera lectura del avance.
- **Textos de la interfaz redactados al construir, pendientes de revisión:** "¿Sigues ahí?", "Esta sesión sigue en otra pestaña", los avisos de P4 y "Terminaste <meta>.".
