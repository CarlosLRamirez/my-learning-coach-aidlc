# Requisitos de escalabilidad y costo: U3 sesión completa

Este documento deriva de NFR3 de `requirements.md`, de las entidades de `entities.md`, de la regla BR10.1 de `rules.md` y de los flujos de `functional-spec.md`. Se apoya en el contrato C3 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U3 hereda el tope de 5 USD al mes y el límite de peticiones del esqueleto.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR3.8 | El autoguardado cabe en el presupuesto. Las cuentas usan estos supuestos:<br>- **Uso realista:** una sesión de 2 horas con unos 30 minutos escribiendo da unos 360 guardados de notas. Se suman unos 30 por fases y pausas, ya que el reloj no se guarda en cada segundo, solo al cambiar de fase, al pausar o al reanudar. Con 5 sesiones son unas 2.000 al día, dentro de las 5.000 peticiones al día de NFR3.1.<br>- **Peor caso:** escribir sin parar 2 horas en 5 sesiones da 1.440 guardados por sesión y unas 7.500 peticiones al día, con reintentos. Eso son unas 225.000 al mes. Su costo estimado es de unos 0,25 USD en la API y unos 1,40 USD en escrituras de la tabla, con notas de 10 KB de media. El total sigue por debajo de 5 USD, y la alerta de 3 USD del esqueleto avisa antes.<br><br>U3 no agrega recursos de AWS ni costo fijo | Cálculo en el diseño; alertas de AWS Budgets del esqueleto; prueba de la interfaz: el reloj solo guarda en los cambios de fase, pausa y reanudación |
| NFR3.9 | El almacenamiento local del navegador guarda como máximo 1 `PendingSave`. Lleva hasta 20.000 caracteres de notas, que pesan hasta unos 80 KB en UTF-16, muy por debajo del límite de 5 MB del navegador. Si escribir en el almacenamiento local falla (sin espacio o en modo privado), el búfer sigue en memoria y el indicador dice "Este navegador no permite guardar sin conexión: no cierres la pestaña hasta ver «Guardado»" | Prueba de la interfaz con notas de 20.000 caracteres y con `localStorage` que falla |
| NFR3.10 | La sesión sigue siendo un solo elemento de la tabla. Con 20.000 caracteres de notas, en el peor caso de 4 bytes por carácter en UTF-8, más los campos nuevos, pesa menos de 90 KB. Queda por debajo del límite de 400 KB de la tabla | Prueba de integración con 20.000 caracteres de 4 bytes |
