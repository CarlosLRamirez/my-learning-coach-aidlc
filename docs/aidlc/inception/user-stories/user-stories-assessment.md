# Evaluación: ¿hacen falta historias de usuario?

**Decisión:** Ejecutar.

**Razón:** el MVP es una app con interfaz y un flujo de sesión de varios pasos (inicio, sesión, cierre, resultado), con reglas de negocio no triviales: avance por hitos, planta que crece, se marchita y revive, autoguardado y cambio de día a medianoche (`requirements.md`). Las historias con criterios Dado/Cuando/Entonces convierten esos requisitos en casos que se pueden probar uno por uno, que es lo que piden las reglas de la fase de Inception.

**Factores considerados**

| Factor | Valor |
|---|---|
| Tipo de proyecto | Nuevo (greenfield), app web |
| Alcance de cara al usuario | Alto: 5 pantallas y un flujo completo |
| Personas | Un solo usuario (el autor), en distintas situaciones de uso |
| Complejidad | Estándar, con varias reglas de estado (planta, día estudiado, sesión a medias) |

**Dónde aportan más valor las historias**

- Retomar tras una pausa: es el punto de quiebre del Discovery y la métrica de menos de 2 minutos (`requirements.md`, FR7.2, NFR5).
- El cierre con nota obligatoria, porque de él depende "dónde me quedé".
- Las reglas de la planta y de la cuadrícula de días, que se prueban con fechas concretas.
- Es la etapa donde se pueden cerrar con criterios los puntos que dejó abiertos la revisión de requisitos (R-01 a R-03).
