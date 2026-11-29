# Diseño de escalabilidad y costo: U3 sesión completa

Este documento explica cómo se cumplen los requisitos de `scalability-requirements.md` con la tecnología de `tech-stack-decisions.md`. Cubre los flujos de `functional-spec.md` y el contrato C3 de `contract-summary.md`. Ver `logical-components.md`.

- **NFR3.8:**
  - Los guardados se agrupan (`performance-design.md`) y el reloj guarda solo en sus eventos.
  - Si un día se pasan las 5.000 peticiones del supuesto de NFR3.1, no se rompe nada:
    - el límite de la API (10 por segundo, con ráfagas de 20) está muy por encima del ritmo de un guardado cada 5 s;
    - solo sube el costo, que en el peor caso calculado sigue por debajo de 5 USD, y la alerta de 3 USD avisa antes.
  - No se agrega un tope diario propio, porque cortaría el guardado de notas, que es lo que más importa (NFR2.12).
  - **Costo del peor caso**, recalculado con el algoritmo de `reliability-design.md`. Los precios son los de us-east-1 bajo demanda; la alerta de presupuesto sigue siendo la salvaguarda si cambian.
    - **Volumen:** unos 225.000 autoguardados al mes, cada uno con una lectura fuerte y un `UpdateItem` simple. No hay transacción ni elemento `IDEMP#` (la clave va en la sesión).
    - **Escrituras:** las notas son de 10 KB de media, así que cada guardado son unas 10 unidades de escritura. En total, unos 2,25 millones de unidades de escritura, unos 1,40 USD.
    - **Lecturas:** unas 3 unidades de lectura por guardado, unos 0,7 millones en total, unos 0,10 USD.
    - **API:** unas 225.000 peticiones, unos 0,25 USD.
    - **Lambda:** dentro de la capa gratuita.
    - **Total del peor caso de U3:** unos 1,75 USD. Con la base del esqueleto, de unos 1 USD, queda en unos 2,75 USD al mes, por debajo de 5 USD.
- **NFR3.9:**
  - El `PendingSave` es un solo registro que se reescribe en cada cambio.
  - Si `localStorage.setItem` lanza un error (`QuotaExceededError` o un modo privado sin almacenamiento), se captura. El búfer sigue en memoria y el indicador muestra el aviso de NFR3.9.
  - Nunca se lanza un error sin manejar.
- **NFR3.10:**
  - La sesión sigue siendo un elemento de `mlc-data` con `PK = USER` y `SK = SESSION#<startedAt>#<sessionId>`.
  - Los campos nuevos son `paused`, `pauseReason`, `ownerTabId`, `revision`, `lastSaveKey` y `discardedAt`.
  - El esquema de zod limita las notas a 20.000 caracteres. Con eso, el peor caso en bytes queda por debajo de 90 KB.
  - No hay elementos ni índices nuevos.
