# Trazabilidad entre unidades: My Learning Coach (MVP)

Este documento sale de `aidlc engine sensor-traceability --stage build-and-test`, ejecutado el 2026-11-28.

**Veredicto: PASA.** Revisó 113 elementos: 35 FR, 9 NFR y 69 criterios de aceptación. Ninguno quedó sin cubrir (`uncovered: []`) y ninguno quedó pasado a otra unidad sin construirse (`handed_off`: ninguno).

## Requisitos funcionales

Los 35 FR, de FR1.1 a FR9.5, quedan cubiertos por los criterios de aceptación de sus historias:

| Grupo | Unidades | Criterios |
|---|---|---|
| FR1 Entrar y sesión | U1, U3 | AC1.1.1 a AC1.1.4, AC1.2.1 y AC1.2.2 |
| FR2 Metas | U1, U2 | AC2.1.1 a AC2.6.3 y AC3.1.x |
| FR3 Lista de espera | U2 | AC2.4.1 a AC2.5.3 |
| FR4 Fuentes | U2 | AC2.6.1 a AC2.6.3 y AC3.2.x |
| FR5 Inicio | U1, U2, U4 | AC2.1.x, AC3.1.x, AC3.2.x, AC3.3.1 y AC3.3.2 |
| FR6 Pomodoro y notas | U3 | AC4.1.1 a AC4.3.2 |
| FR7 Autoguardado y retomar | U3 | AC4.2.x y AC7.1.1 a AC7.1.4 |
| FR8 Cierre y descarte | U1, U2, U3 | AC5.1.1 a AC5.2.3 |
| FR9 Avance | U4 | AC6.1.1 a AC6.3.5 |

## Requisitos no funcionales

| NFR | Unidades que lo detallan |
|---|---|
| NFR1 Seguridad | U1 (NFR1.1 a 1.12), U2 (1.13 a 1.17), U3 (1.18 a 1.21), U4 (1.22 a 1.25) |
| NFR2 Durabilidad | U1 (2.1 a 2.6), U2 (2.7 a 2.11), U3 (2.12 a 2.17), U4 (2.18 a 2.21) |
| NFR3 Costo | U1 (3.1 a 3.4), U2 (3.5 a 3.7), U3 (3.8 a 3.10), U4 (3.11 a 3.13) |
| NFR4 Accesibilidad | U1 a U4 (4.1 a 4.4) |
| NFR5 Rapidez | U1 (5.1 a 5.5), U2 (5.6 a 5.9), U3 (5.10 a 5.13), U4 (5.14 a 5.17) |
| NFR6 Cierre breve | U1 a U4 (6.1 a 6.4) |
| NFR7 Calidad | U1 a U4 (7.1 a 7.4) |
| NFR8 Errores visibles | U1 (8.3 en la trazabilidad; 8.1 a 8.6 en sus requisitos) |
| NFR9 Despliegue | U1 (9.1 a 9.3), U2 (9.4), U3 (9.5), U4 (9.6) |

Que el diseño los cubra no quiere decir que estén verificados. 14 objetivos NFR necesitan la app desplegada y quedan `Unverified`: ver la matriz de `build-and-test-summary.md`.

## Criterios de aceptación: dónde se construyen

| Criterio | Unidad y archivo |
|---|---|
| AC1.1.1 | U1: `web/src/App.tsx` |
| AC1.1.2, AC1.1.3 | U1: `web/src/screens/P0Login.tsx` |
| AC1.1.4 | U1: `api/src/http/router.ts` |
| AC1.2.1, AC1.2.2 | U3: `web/src/session/sessionSync.ts` |
| AC2.1.1 | U1: `web/src/screens/P1Home.tsx` |
| AC2.1.2, AC2.1.3 | U1: `web/src/screens/P2GoalForm.tsx` |
| AC2.2.1 | U2: `web/src/screens/P2Goals.tsx` |
| AC2.2.2, AC2.5.2 | U2: `api/src/repo/goalsRepo.ts` |
| AC2.2.3, AC2.4.1, AC2.6.1 | U2: `web/src/screens/P2GoalsSections.tsx` |
| AC2.3.1, AC2.3.3, AC2.6.2, AC2.6.3 | U2: `web/src/slots/index.tsx` |
| AC2.3.2 | U2: `api/src/services/goalsService.ts` |
| AC2.4.2 a AC2.4.4 | U2: `api/src/services/waitlistService.ts` |
| AC2.5.1 | U2: `web/src/components/ConfirmDialog.tsx` |
| AC2.5.3 | U2: `api/test/integration/u2-goalsRepo.test.ts` |
| AC3.1.1 | U1: `P1Home.tsx` y U2: `slots/index.tsx` |
| AC3.1.2 a AC3.1.4, AC3.2.1 | U1: `web/src/screens/P1Home.tsx` |
| AC3.2.2 | U1: `web/src/screens/P3Session.tsx` |
| AC3.2.3 | U1: `P3Session.tsx` y U2: `slots/index.tsx` (U3 muestra el nombre de la fuente) |
| AC3.3.1 | U4: `web/src/progress/PlantFigure.tsx` |
| AC3.3.2, AC6.2.1 a AC6.2.5 | U4: `api/src/domain/progress/plant.ts` |
| AC4.1.1 a AC4.1.4, AC4.3.1, AC4.3.2 | U3: `web/src/session/pomodoroClock.ts` |
| AC4.1.5 | U3: `e2e/u3-session.spec.ts` |
| AC4.2.1, AC4.2.2 | U3: `web/src/session/sessionSync.ts` |
| AC4.2.3 | U3: `web/src/components/SaveIndicator.tsx` |
| AC4.2.4, AC5.2.2, AC7.1.4 | U3: `api/src/repo/sessionsRepo.ts` |
| AC5.1.1 a AC5.1.3 | U1: `web/src/screens/P4Close.tsx` |
| AC5.1.4 | U2: `api/src/services/sessionsService.ts` |
| AC5.1.5 | U1: `api/src/services/sessionsService.ts` |
| AC5.2.1, AC5.2.3, AC7.1.2 | U3: `web/src/screens/P3Session.tsx` |
| AC6.1.1, AC6.1.2 | U4: `web/src/screens/P5Result.tsx` |
| AC6.3.1 a AC6.3.3 | U4: `api/src/domain/progress/grid.ts` |
| AC6.3.4 | U4: `web/src/progress/StudyGrid.tsx` |
| AC6.3.5 | U4: `api/src/domain/progress/days.ts` |
| AC7.1.1 | U3: `web/src/slots/index.tsx` |
| AC7.1.3 | U3: `web/src/screens/P4Close.tsx` |

## Elementos sin cubrir

Ninguno.

## Hallazgos para la aprobación

- **Ruta de descarte:** la de U3 faltaba en API Gateway. U4 la agregó, y una prueba de Terraform compara ahora las rutas de la infraestructura con las del código.
- **Comportamiento en el navegador:** las pruebas de punta a punta corrieron en Chromium real con la API simulada. La entrada real con Cognito y la API real en AWS no se probaron, porque la app no está desplegada.
