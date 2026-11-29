# Diseño de observabilidad: U1 esqueleto

Cómo se cumplen los requisitos de `observability-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos de `functional-spec.md` y los errores de `contract-summary.md`. Ver `logical-components.md`.

- **NFR8.1 (registro estructurado):** cada petición registra una línea JSON con `requestId` (el de la API, propagado a la función), `operation`, `status`, `errorCode` y `durationMs`. Solo se permiten esos campos.
- **NFR8.2 (errores visibles):** el cliente HTTP de la interfaz convierte cada fallo en un mensaje en texto con Reintentar. Nunca descarta un error en silencio.
- **NFR8.3 (alarma de 5xx):** una alarma sobre la métrica de errores 5xx de la API. Salta con más de 5 % de 5xx en 15 min cuando hubo al menos 20 peticiones, o con 3 o más errores 5xx en 15 min sin importar el volumen. La segunda condición cubre el uso de un solo usuario. Los datos faltantes cuentan como sin infracción. Alimenta el cálculo de disponibilidad de NFR9.3.
- **Destino de los avisos (Q1 de `nfr-design-questions.md`):** las alarmas y las alertas de AWS Budgets se envían por un tema de notificaciones a un correo que el autor indica al configurar la cuenta. Ese correo se pasa como variable de despliegue y no se escribe en el código ni en el repositorio.
- **NFR8.4 (alarma de latencia):** una alarma con el percentil 95 de latencia por encima de 2 s en 15 min y al menos 5 peticiones en esa ventana.
- **NFR8.5 (retención):** los registros de la función y de la API se guardan 14 días.
- **NFR8.6 (salud):** `GET /api/health` responde 200 `{ "status": "ok" }` sin tocar la tabla. Es la única ruta sin autorizador.
- **Panel:** no hay panel propio. Las 2 alarmas y los registros bastan para un usuario, y así no se agrega costo.
