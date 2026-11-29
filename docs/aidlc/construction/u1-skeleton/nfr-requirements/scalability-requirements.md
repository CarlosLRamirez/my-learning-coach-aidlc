# Requisitos de escalabilidad: U1 esqueleto

Este documento deriva de NFR3 de `requirements.md` y de la tecnología sin servidores propios de `tech-stack-decisions.md`. Aplica a las piezas de `functional-spec.md` y `rules.md`. Hay un solo usuario, así que la escalabilidad se trata como un límite de costo y no como crecimiento.

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR3.1 | El costo de operación no supera 5 USD/mes con el uso de un solo usuario: hasta 5 sesiones al día y hasta 5.000 peticiones a la API al día, lo que deja margen para el autoguardado de U3 (unas 12 por minuto mientras se escribe) | Alertas de AWS Budgets a 3 USD previstos y 5 USD reales; revisión del costo real tras el primer mes |
| NFR3.2 | Todos los servicios cobran por uso, sin costos fijos por servidores encendidos (salvo el estado de Terraform, unos centavos) | Revisión de la infraestructura |
| NFR3.3 | La API limita a 10 peticiones por segundo, con ráfagas de 20, para que un error o un abuso no dispare el costo | Configuración del límite en API Gateway |
| NFR3.4 | Los datos de un usuario durante 1 año (hasta 1.825 sesiones, con notas de hasta 20.000 caracteres según `entities.md`) caben sin cambiar el diseño ni el costo | Estimación: menos de 50 MB en la base de datos (1.825 × 20 KB ≈ 37 MB en el peor caso) |
