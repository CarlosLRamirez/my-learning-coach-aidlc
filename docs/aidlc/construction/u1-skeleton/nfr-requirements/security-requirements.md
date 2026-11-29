# Requisitos de seguridad: U1 esqueleto

Este documento deriva de NFR1 de `requirements.md`, de la regla BR1.1 de `rules.md`, del flujo W1 de `functional-spec.md`, del contrato C1 de `contract-summary.md` y de Q6 de `nfr-requirements-questions.md`. La tecnología está en `tech-stack-decisions.md`.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR1.1 | La entrada la hace el servicio de usuarios gestionado. La app nunca recibe, guarda ni registra la contraseña | Revisión de código: no hay campo de contraseña en la API propia. Prueba: las peticiones a la API llevan solo un token |
| NFR1.2 | Toda operación de la API, salvo la de salud, exige un token válido del servicio de usuarios. Sin él responde 401 sin datos (BR1.1) | Prueba de integración: cada ruta sin token → 401 |
| NFR1.3 | El registro público está desactivado. Solo existe el usuario único, creado por el autor | Revisión de la infraestructura: registro propio deshabilitado |
| NFR1.4 | La sesión dura 30 días en el navegador (token de renovación) y se cierra al pulsar "Salir", que revoca el token de renovación y borra los tokens del navegador (Q6). El token de acceso dura 15 minutos: es lo máximo que sigue valiendo un token copiado después de "Salir", un riesgo aceptado porque el autorizador no consulta revocaciones | Prueba: tras "Salir", el token de renovación ya no sirve y el navegador no tiene tokens |
| NFR1.5 | Tras 5 intentos fallidos de entrada seguidos, el servicio de usuarios bloquea temporalmente los intentos. La contraseña tiene al menos 12 caracteres | Configuración del servicio de usuarios revisada en la infraestructura |
| NFR1.6 | Todo el tráfico va por HTTPS (TLS 1.2 o superior). Lo que llegue por HTTP se redirige a HTTPS | Prueba de humo: petición HTTP → redirección |
| NFR1.7 | Ninguna credencial, clave o secreto va en el código ni en el repositorio. El despliegue usa un rol temporal por federación (OIDC) | Escaneo de secretos en el pipeline; revisión de código |
| NFR1.8 | Todas las entradas se validan en el servidor con los límites de `entities.md` (longitudes, tipos, valores permitidos). Lo inválido responde 400 sin guardar nada | Pruebas de unidad de validación (BR2.1, BR3.1, BR3.5) |
| NFR1.9 | Los textos del usuario (notas, metas) se muestran escapados en la interfaz y nunca se interpretan como HTML | Prueba: una nota con `<script>` se muestra como texto |
| NFR1.10 | Los datos se guardan cifrados en reposo (cifrado gestionado por AWS) | Revisión de la infraestructura |
| NFR1.11 | El bucket de la interfaz no es público: solo lo lee la CDN | Revisión de la infraestructura |
| NFR1.12 | Los registros nunca incluyen notas, tokens ni datos personales; solo identificadores y códigos de error | Revisión de código del registro |

## Amenazas consideradas

| Amenaza | Mitigación |
|---|---|
| Alguien adivina la URL y accede a los datos | NFR1.2 y NFR1.3 |
| Robo de credenciales del despliegue | NFR1.7: no hay claves de larga duración |
| Inyección de código en notas | NFR1.8 y NFR1.9 |
| Fuerza bruta contra la entrada | NFR1.5 |
| Computadora compartida con la sesión abierta | NFR1.4: "Salir" revoca la sesión. La sesión de 30 días es un riesgo aceptado por el autor (Q6) |
