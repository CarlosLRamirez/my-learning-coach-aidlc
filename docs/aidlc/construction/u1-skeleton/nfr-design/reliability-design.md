# Diseño de confiabilidad: U1 esqueleto

Este documento explica cómo se cumplen los requisitos de `reliability-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos de `functional-spec.md` y las reglas de reintento y cierre atómico de `contract-summary.md`. Los componentes están en `logical-components.md`.

## Datos

- **NFR2.1:** la función responde con éxito solo después de que la escritura en la tabla se confirma. Si la escritura falla, responde 500 y registra el error.
- **NFR2.2:** la tabla tiene activada la recuperación a un punto en el tiempo (35 días). El procedimiento para restaurar queda escrito junto a la infraestructura.
- **NFR2.3:** el cierre de sesión es una sola transacción. Escribe la sesión como completada y, desde U2, marca sus hitos. Usa una condición: la sesión tiene que seguir activa.
- **NFR2.4:** cada escritura lleva `Idempotency-Key`.
  - La clave se guarda como `IDEMP#<clave>` con la ruta, un resumen del cuerpo y la respuesta que se dio, dentro de la misma transacción que la escritura y con la condición de que no exista todavía.
  - Si ya existe con el mismo resumen, se devuelve la respuesta guardada. Si existe con otro cuerpo, se responde 409.
  - Cada clave lleva un atributo de vencimiento a 24 h que la tabla usa para borrarla sola. El borrado puede tardar, así que la lectura compara ese vencimiento con la hora actual y trata como inexistente una clave ya vencida. Al ir la clave dentro de la misma transacción condicional, dos envíos simultáneos de la misma clave no pueden duplicar.
- **NFR2.5:** la interfaz guarda las notas en la memoria de la página hasta que el servidor confirma. Si el guardado falla al terminar, se queda en P3 y muestra "No se pudo guardar" con Reintentar.
- **NFR2.6:** la fuente de verdad es la tabla. El navegador no guarda datos propios en U1.

## Despliegue

- **NFR9.1:** después de cada fusión a `main`, el pipeline aplica Terraform, sube la interfaz y publica una nueva versión de la función. Luego corre la prueba de humo, que no entra a la app ni escribe datos: comprueba la CDN por HTTPS, que `GET /api/health` responda 200 y que una ruta protegida responda 401 sin token.
- **NFR9.2:** cada despliegue guarda la versión anterior de la función (con un alias que apunta a la versión actual) y la versión anterior de la interfaz (con versionado de objetos del bucket). Si la prueba de humo falla, el pipeline vuelve el alias y los archivos a la versión anterior, e invalida la caché de la CDN.
- **NFR9.3:** la disponibilidad mensual se calcula como 1 − (minutos con la alarma de 5xx activa ÷ minutos del mes). La alarma NFR8.3 avisa por correo.

## Calidad y accesibilidad

- **NFR7.1:** GitHub Actions corre en cada cambio Prettier, ESLint, las pruebas con cobertura (umbral de 80 % de líneas) y las de punta a punta. Si alguna falla, bloquea la fusión.
- **NFR4.1:** las pruebas de punta a punta pasan un análisis automático de accesibilidad en cada pantalla de U1 y recorren el flujo W1-W6 solo con teclado.
