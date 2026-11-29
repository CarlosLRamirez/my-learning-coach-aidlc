# Componentes lógicos: U2 metas completas

Este documento conecta el diseño no funcional de U2 con el diseño de infraestructura. Parte de `tech-stack-decisions.md` y de los requisitos de `security-requirements.md`, `performance-requirements.md`, `scalability-requirements.md`, `reliability-requirements.md` y `observability-requirements.md`, para los flujos de `functional-spec.md` y el contrato C2 de `contract-summary.md`.

U2 no agrega componentes lógicos ni recursos de AWS. Reparte su trabajo en los componentes que ya existen:

| Componente lógico | Qué agrega U2 | Dominio de fallo | Radio de impacto si falla |
|---|---|---|---|
| API HTTP + autorizador JWT | 13 rutas nuevas de C2, todas con autorizador | Entrada al servidor | Fallan las operaciones de metas; la interfaz muestra el error con Reintentar |
| Función de la API | Módulos de metas, hitos, fuentes y lista de espera en Goals, más la condición nueva en el inicio de sesión | Cómputo | Igual que la API. El cierre y el inicio de sesión siguen en la misma función |
| Tabla de datos | Elementos de interés, índice por estado y contadores (`scalability-design.md`) | Persistencia | No se guarda ni se lee nada. Las transacciones dejan todo como estaba |
| CDN + bucket de la interfaz | El trozo de P2 y los espacios de P1 y P4 | Distribución | Ninguna pantalla carga |
| Registros y alarmas | Nombres de operación nuevos, sin alarmas nuevas | Observación | Solo se pierde visibilidad |

**Aislamiento:** si P2 falla al cargar, el Inicio, la sesión y el cierre siguen funcionando, porque P2 es un trozo aparte. Un error en una operación de metas nunca corta una sesión de estudio en curso.

**Recursos compartidos:** la tabla, la función y la API las comparten U1 a U4, como ya establece el esqueleto.
