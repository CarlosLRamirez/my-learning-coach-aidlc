# Diseño de rendimiento: U1 esqueleto

Cómo se cumplen los requisitos de `performance-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos W3 y W6 de `functional-spec.md` y los tiempos de espera de `contract-summary.md`. Ver `logical-components.md`.

- **NFR5.1 (Inicio en ≤3 s):**
  - La interfaz se sirve desde la CDN, con archivos versionados en caché larga y un `index.html` sin caché.
  - El Inicio pide en paralelo la meta activa y la última nota de cierre, y muestra esqueletos de tarjeta mientras tanto.
  - Cada lectura es una sola consulta por clave a la tabla.
- **NFR5.2 (API ≤500 ms):** cada operación hace como máximo 2 lecturas o una transacción en la tabla, y nunca recorre la tabla. Para lograrlo, el estado se lee por puntero (ver el esquema de claves en `scalability-design.md`):
  - Meta activa: leer `ACTIVE_GOAL`, que apunta a la meta, y una consulta por prefijo `GOAL#<id>` que trae la meta, sus hitos y sus fuentes.
  - Sesión activa: una lectura de `ACTIVE_SESSION`.
  - "Dónde me quedé": una lectura de `LAST_CLOSED`, que se actualiza dentro de la transacción del cierre.
- **NFR5.3 (arranque en frío ≤2 s):** una sola función pequeña, con el código empaquetado y minimizado, sin dependencias pesadas, en Node.js 22 y con 512 MB de memoria.
- **NFR5.4 (≤200 KB):** el paquete de la interfaz se divide por pantalla y su tamaño se comprueba en el pipeline, que falla si supera el límite.
- **NFR5.5 (10 s):** el cliente HTTP de la interfaz corta cada petición a los 10 s y aplica los reintentos de `contract-summary.md`.
- **NFR6.1 (cierre en ≤3 acciones):** el cierre es una sola pantalla con la nota, Sí/No y "Completar sesión", sin pasos intermedios.
