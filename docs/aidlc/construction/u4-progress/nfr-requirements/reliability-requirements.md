# Requisitos de confiabilidad: U4 avance

Este documento deriva de NFR2, NFR4, NFR7 y NFR9 de `requirements.md` y de las reglas BR13 a BR15 de `rules.md`. Cubre los flujos de `functional-spec.md` y respeta los contratos C3 a C5 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

## Datos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR2.18 | Justo después de cerrar una sesión, la planta y la cuadrícula ya la cuentan, con lectura fuerte. Lo que lee Progress se escribe en la misma transacción del cierre | Prueba de integración: cerrar una sesión y leer el avance enseguida |
| NFR2.19 | El cálculo es determinista: con las mismas sesiones y el mismo `today`, el resultado siempre es igual. Las sesiones se ordenan por `closedAt` y, si coinciden, por `sessionId` | Pruebas unitarias con el mismo historial en otro orden |
| NFR2.20 | Las sesiones descartadas nunca cuentan. Las sesiones cerradas antes de que existiera U4, que no tienen su registro para Progress, se incluyen de todos modos. No se pierde ninguna sesión | Prueba de integración con sesiones de antes de U4 |
| NFR2.21 | Las fechas de la cuadrícula se calculan con aritmética de días sobre `YYYY-MM-DD`, sin horas ni zonas horarias. El cambio de horario de verano no repite ni salta días | Pruebas unitarias en las fechas de cambio de horario |

## Calidad, accesibilidad y despliegue

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR4.4 | La planta y la cuadrícula cumplen lo básico de WCAG 2.1 AA:<br>- la planta tiene texto alternativo con su nivel y su estado;<br>- cada celda de la cuadrícula dice su fecha y si se estudió, con una marca que no es solo color;<br>- P5 se recorre con el teclado. | Análisis automático de accesibilidad y recorrido con teclado en las pruebas de punta a punta |
| NFR7.4 | La cobertura de líneas sigue en 80 % o más sobre todo el proyecto. El cálculo de la planta y de la cuadrícula tiene pruebas de cada regla de BR13 y BR14. | Comando de cobertura |
| NFR9.6 | Los cambios de U4 se despliegan con la interfaz en un solo despliegue:<br>- C2 gana `GET /api/goals/{goalId}`;<br>- C4 cambia la ventana de días y agrega `isFuture`, `levelName` y `lastEvent`;<br>- C5 agrega `closedAt`. | Prueba de humo |
