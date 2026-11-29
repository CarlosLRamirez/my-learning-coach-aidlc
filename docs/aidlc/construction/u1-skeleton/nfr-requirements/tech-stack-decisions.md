# Decisiones de tecnología: U1 esqueleto (aplica a todo el MVP)

Esta tecnología sirve para todo el MVP, porque se despliega como una sola aplicación (`contract-summary.md`). Se basa en:

- las respuestas Q1-Q6 de `nfr-requirements-questions.md`;
- los requisitos NFR1-NFR9 de `requirements.md`;
- el diseño de U1 (`functional-spec.md`, `rules.md`);
- las prácticas del equipo: test-after, 80 % de cobertura, un solo entorno y despliegue al fusionar.

| Capa | Elección | Por qué | Alternativa descartada |
|---|---|---|---|
| Lenguaje | TypeScript en interfaz y servidor (Q1) | Un solo lenguaje, un formateador y un linter, y los tipos de los contratos C2-C4 se comparten | Python en el servidor: dos cadenas de herramientas |
| Interfaz | React + Vite, como aplicación de una sola página estática | Se sirve como archivos estáticos (Q2), con el componente accesible nativo de HTML | Renderizado en servidor: necesita un servidor encendido |
| Servidor (API) | AWS Lambda con Node.js 22 (versión LTS con soporte hasta abril de 2027; se actualiza a la siguiente LTS cuando Lambda la ofrezca) detrás de API Gateway HTTP API (Q2) | Solo cobra cuando se usa; con un usuario queda en la capa gratuita | Contenedor o servidor siempre encendido: 4-5 USD/mes fijos |
| Datos | Amazon DynamoDB en modo bajo demanda, una tabla, con recuperación a un punto en el tiempo | Sin servidor, cobra por uso, permite transacciones (cierre atómico C3) | Base de datos relacional gestionada: costo fijo superior al presupuesto |
| Entrada | Amazon Cognito (grupo de usuarios, sin registro público; el usuario único lo crea el autor) y autorizador JWT en API Gateway (ADR-004) | La app nunca ve la contraseña; gratis bajo el límite de usuarios activos | Contraseña propia con hash: más código de seguridad que mantener |
| Distribución | Amazon S3 (privado) + Amazon CloudFront con HTTPS | HTTPS y CDN; capa gratuita amplia | Hosting de terceros: sale de la cuenta de AWS del autor |
| Infraestructura como código | Terraform (Q3), con estado remoto en un bucket S3 cifrado con bloqueo de estado | Describe toda la infraestructura y se aplica desde el pipeline | AWS CDK |
| Pruebas y despliegue | GitHub Actions con un rol de AWS por federación OIDC (Q4), sin claves guardadas | Cumple `team-practices.md`: credenciales nunca en el código | AWS CodePipeline |
| Pruebas | Vitest (unidad e integración, con cobertura) y Playwright (prueba de humo de punta a punta) | Mismo lenguaje; cobertura medible para el piso del 80 % | Jest: más lento con TypeScript nativo |
| Estilo | Prettier + ESLint (configuración estricta de TypeScript), que bloquean la fusión | `team-practices.md`, Code Style | — |
| Región | us-east-1 (Q5) | La más barata, con todos los servicios | — |
| Control de gasto | AWS Budgets con dos alertas: al 60 % del presupuesto (3 USD, gasto previsto) y al 100 % (5 USD, gasto real) | NFR3 y la preocupación principal del autor: avisa antes de llegar al tope | — |

**Consecuencias:**
- Las funciones bajo demanda tienen un arranque en frío de unos cientos de ms la primera vez tras un rato sin uso. Por eso el objetivo de rendimiento de NFR5 se fija con ese caso en mente (`performance-requirements.md`).
- Terraform necesita su estado remoto, que se crea una vez al preparar la cuenta (`external-dependency-map.md`).
