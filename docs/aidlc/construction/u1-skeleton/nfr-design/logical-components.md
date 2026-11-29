# Componentes lógicos: U1 esqueleto

Este documento conecta el diseño no funcional con el diseño de infraestructura. Parte de `tech-stack-decisions.md`, de los requisitos `security-requirements.md`, `performance-requirements.md`, `scalability-requirements.md`, `reliability-requirements.md` y `observability-requirements.md`, de los flujos de `functional-spec.md` y de los contratos C1-C3 y C6 de `contract-summary.md`.

| Componente lógico | Qué contiene | Dominio de fallo | Radio de impacto si falla |
|---|---|---|---|
| CDN + bucket de la interfaz | La aplicación React estática, versionada por despliegue | Distribución | Ninguna pantalla carga. Los datos no se tocan |
| Servicio de usuarios | El usuario único, sus tokens y la sesión de 30 días | Identidad | No se puede entrar. Las sesiones ya abiertas siguen hasta que vence el token de acceso |
| API HTTP + autorizador JWT | Las rutas de C1-C3 y el límite de peticiones | Entrada al servidor | Fallan lecturas y escrituras. La interfaz muestra el error con Reintentar |
| Función de la API (una sola) | El código de las piezas Access, Goals y StudySession, separado en módulos | Cómputo | Igual que la API. Una función sola mantiene el arranque en frío y el costo bajos |
| Tabla de datos | Una tabla con metas, hitos, fuentes y sesiones, con recuperación a un punto en el tiempo | Persistencia | No se guarda ni se lee nada. Lo aceptado antes se conserva |
| Registros y alarmas | Registros de la función, 2 alarmas, presupuesto | Observación | No hay impacto en el usuario; solo se pierde visibilidad |
| Pipeline (GitHub Actions + rol OIDC) | Pruebas, Terraform, despliegue, prueba de humo y vuelta atrás | Entrega | No se despliega nada nuevo; la versión en producción sigue funcionando |

**Aislamiento:** la interfaz y la API fallan por separado. Un fallo de la API nunca borra lo que el navegador tiene en pantalla: las notas se conservan y se reintenta (NFR2.5).

**Recursos compartidos:** la tabla de datos y la función de la API los comparten todas las unidades (U1-U4), porque se despliegan como una sola aplicación. U2, U3 y U4 agregan módulos y rutas, pero no componentes nuevos.
