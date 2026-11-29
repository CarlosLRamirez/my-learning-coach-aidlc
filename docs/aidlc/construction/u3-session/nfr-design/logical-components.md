# Componentes lógicos: U3 sesión completa

Este documento conecta el diseño no funcional de U3 con el de infraestructura. Parte de:

- `tech-stack-decisions.md`;
- los requisitos de `security-requirements.md`, `performance-requirements.md`, `scalability-requirements.md`, `reliability-requirements.md` y `observability-requirements.md`;
- los flujos de `functional-spec.md` y el contrato C3 de `contract-summary.md`.

U3 no agrega recursos de AWS. Agrega piezas lógicas en la interfaz y amplía las del servidor:

| Componente lógico | Qué contiene | Dominio de fallo | Radio de impacto si falla |
|---|---|---|---|
| `pomodoroClock` (interfaz) | El reloj monotónico, las fases y la pausa automática | Navegador | El reloj se detiene; las notas y el guardado siguen |
| `sessionSync` (interfaz) | El búfer en `localStorage`, el envío agrupado, los reintentos, el dueño y la revisión | Navegador y red | Sin conexión: los cambios esperan en el búfer y nada se pierde |
| `SaveIndicator` (interfaz) | Los 4 estados en texto | Navegador | Solo se pierde visibilidad |
| Función de la API (módulos de StudySession) | `PATCH` condicional, toma, descarte e inicio con `tabId` | Cómputo | Fallan los guardados; la interfaz los retiene en el búfer |
| Tabla de datos | Los campos nuevos de la sesión | Persistencia | No se guarda nada nuevo; lo confirmado se conserva |

**Aislamiento:** el reloj y el guardado son piezas separadas. Si el guardado falla, el reloj sigue. Si el reloj falla, las notas se siguen guardando.
