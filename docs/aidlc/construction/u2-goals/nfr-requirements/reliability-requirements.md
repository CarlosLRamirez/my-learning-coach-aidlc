# Requisitos de confiabilidad: U2 metas completas

Este documento deriva de NFR2, NFR4, NFR7 y NFR9 de `requirements.md`, de las reglas BR5.6, BR6.4, BR6.5, BR6.7 y BR8.2 de `rules.md` y de los flujos de `functional-spec.md`. Respeta las reglas de reintento y de cierre atómico de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U2 hereda tres cosas del esqueleto:

- cada escritura responde con éxito solo después de guardarse;
- la recuperación de datos a un punto en el tiempo;
- las claves de idempotencia en cada escritura.

## Datos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR2.7 | Cambiar de meta (BR6.4) es una sola transacción. La meta activa pasa a `waiting`, la elegida pasa a `active` y el puntero de meta activa cambia. Si algo falla, nada cambia y nunca quedan dos metas activas ni ninguna | Prueba de integración que fuerza el fallo de una condición |
| NFR2.8 | Pasar a espera y volver no pierde nada. Hitos, estados, fuentes y avance quedan idénticos (BR6.5) | Prueba de integración: comparar la meta antes y después |
| NFR2.9 | El cierre con hitos sigue siendo una sola transacción con la sesión (C3, C5). Antes de llamar a `completeMilestones`, el servidor descarta los identificadores de hitos que ya no existen (BR8.2), así C5 solo recibe hitos que existen. Un hito de otra meta hace fallar todo el cierre con 400 (BR8.2). Para distinguir los dos casos sin buscar en toda la tabla, cada `milestoneId` lleva como prefijo el `goalId` de su meta (`<goalId>-<n>`): un id con el prefijo de otra meta es ajeno (400), y uno con el prefijo de la meta activa que no está entre sus hitos es un hito quitado (se ignora) | Pruebas de integración de los tres casos |
| NFR2.10 | Cambiar de meta (BR6.7) y terminar la meta se rechazan con 409 mientras haya una sesión activa. Terminar no está en BR5.6: este requisito lo agrega, por la misma razón que BR6.7, para que el cierre siempre marque hitos de la meta que sigue activa (BR8.2, FR7.3). La condición va en los dos sentidos, y como la tabla aborta las transacciones que se cruzan, no hay carrera: (a) cambiar o terminar incluye una condición de que no exista el puntero de sesión activa; (b) iniciar una sesión (`POST /api/sessions`) incluye una condición de que el puntero de meta activa apunte a esa meta y que la meta siga `active`. Marcar hitos en Metas sí se permite con una sesión activa | Prueba de integración en los dos sentidos, incluida una carrera simulada | Prueba de integración con una sesión activa |
| NFR2.11 | Repetir una escritura con la misma `Idempotency-Key` no duplica hitos, fuentes ni intereses, ni vuelve a cambiar de meta | Pruebas de integración de repetición |

## Calidad, accesibilidad y despliegue

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR4.2 | P2 completa y `ConfirmDialog` cumplen lo básico de WCAG 2.1 AA: se usan con teclado, el diálogo atrapa el foco, Esc cancela y el foco vuelve al botón que lo abrió. El texto normal tiene un contraste de al menos 4,5:1, y el estado de un hito no se comunica solo con color | Análisis automático de accesibilidad y recorrido con teclado en las pruebas de punta a punta |
| NFR7.2 | La cobertura de líneas sigue en 80 % o más sobre todo el proyecto, con el código de U2 incluido | Comando de cobertura del pipeline |
| NFR9.4 | U2 cambia C2 de tres formas:<br>- Agrega rutas: `POST /api/goals/{goalId}/activate` y `GET /api/goals?status=waiting\|finished`.<br>- Agrega campos: `kind` en la lista de espera y `finishedAt` en `Goal`.<br>- Relaja `doneDefinition` para que admita nulo. Es un cambio que no rompe, porque U1 siempre la envía con valor, pero se cambian la interfaz y el servidor en el mismo despliegue, como pide la regla de cambios de C2.<br><br>Los datos de U1 no necesitan migración | Revisión del contrato; prueba de humo del esqueleto |
