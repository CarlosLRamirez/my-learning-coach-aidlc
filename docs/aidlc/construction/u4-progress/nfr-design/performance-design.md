# Diseño de rendimiento: U4 avance

Este documento explica cómo se cumplen los requisitos de `performance-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos de `functional-spec.md` y los tiempos de espera de `contract-summary.md`. Ver `logical-components.md`.

- **NFR5.14:** `GET /api/progress` hace una consulta por prefijo sobre `CLOSED#`.
  - Con 2.000 registros de unos 120 bytes son unos 240 KB, es decir, a lo sumo una página de 1 MB.
  - El cálculo en memoria es lineal y tarda menos de 5 ms.
  - Si la consulta devuelve más de una página, se siguen leyendo las páginas hasta el final.
- **NFR5.15:** el espacio `plant` pide el avance en paralelo con las otras lecturas del Inicio y muestra un esqueleto de tarjeta mientras tanto. Un error en el avance no afecta las otras tarjetas.
- **NFR5.16:** P5 se abre con la respuesta del cierre, que ya trae el tiempo. El avance de la meta y el progreso se piden en paralelo.
- **NFR5.17:**
  - P5 y las ilustraciones van en su propio trozo del paquete, que se carga con `React.lazy` y se precarga al abrir P4.
  - Cada SVG pesa menos de 2 KB.
  - La comprobación de tamaño mide que el paquete principal no crezca más de 10 KB.
- **NFR6.4:** P5 no agrega pasos al cierre.
