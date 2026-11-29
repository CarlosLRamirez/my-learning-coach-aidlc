# Diseño de seguridad: U1 esqueleto

Cómo se cumplen los requisitos de `security-requirements.md` con la tecnología de `tech-stack-decisions.md`, sobre los flujos de `functional-spec.md` y el contrato C1 de `contract-summary.md`. Los componentes están en `logical-components.md`.

## Entrada y autorización

- **NFR1.1:** la pantalla P0 es el formulario propio de `functional-spec.md` (W1). Al pulsar Entrar, la interfaz autentica directamente contra el servicio de usuarios gestionado con el protocolo SRP, en el que la contraseña no viaja en claro, usando la biblioteca cliente oficial del servicio. La contraseña nunca llega a la API propia ni se guarda en el navegador. Los estados "Entrando..." y "Usuario o contraseña incorrectos" se derivan de la respuesta del servicio. No se usa la interfaz alojada.
- **NFR1.2:** el autorizador JWT de la API valida la firma, la emisión y la audiencia del token de acceso en todas las rutas, salvo `GET /api/health`. Sin token válido, la API responde 401 antes de llegar a la función.
- **NFR1.3:** el grupo de usuarios tiene el registro propio desactivado. El usuario único lo crea el autor una sola vez, con las instrucciones de `external-dependency-map.md`.
- **NFR1.4:** el token de renovación dura 30 días y el de acceso 15 minutos.
  - **Persistencia:** el token de renovación se guarda en el `localStorage` del dominio de la app, para que la sesión sobreviva a recargas y a cerrar el navegador. Los tokens de acceso e identidad viven solo en la memoria de la página.
  - **Renovación:** al abrir la app, la interfaz usa el token de renovación para pedir un token de acceso nuevo. Lo renueva en silencio un minuto antes de que venza. Si la renovación falla, vuelve a P0 conservando lo que había en pantalla (FR1.3).
  - **Salir:** revoca el token de renovación en el servicio y borra todo del navegador.
  - **Riesgo aceptado:** un token de renovación en `localStorage` podría leerse si se ejecutara código ajeno en la página. Se mitiga con la política de contenido estricta (NFR1.6) y sin scripts de terceros.
- **NFR1.5:** el servicio de usuarios aplica una contraseña de al menos 12 caracteres y su protección contra intentos repetidos.

## Datos en tránsito y en reposo

- **NFR1.6:** la CDN exige HTTPS (TLS 1.2 o superior) y redirige HTTP. La API se sirve por la misma CDN bajo `/api/*`, así que la interfaz y la API comparten origen y no hace falta CORS. Se agregan las cabeceras HSTS, `X-Content-Type-Options` y `Referrer-Policy`, más una política de contenido con `script-src 'self'` y `connect-src 'self'` más el dominio del servicio de usuarios.
- **NFR1.10:** la tabla de datos y el bucket usan el cifrado en reposo gestionado por AWS.
- **NFR1.11:** el bucket bloquea todo acceso público y solo lo lee la CDN, mediante control de acceso de origen.

## Entradas y salidas

- **NFR1.8:** cada ruta valida su cuerpo contra un esquema (tipos, largos de `entities.md`, valores permitidos) antes de cualquier lógica. Si no pasa, responde 400 con los campos que fallaron y no escribe nada.
- **NFR1.9:** la interfaz muestra los textos del usuario solo como texto, nunca como HTML. Cualquier inserción de HTML sin escapar está prohibida por regla del linter.

## Secretos y despliegue

- **NFR1.7:** no hay claves de larga duración. GitHub Actions asume un rol de AWS por federación OIDC, limitado al repositorio y a la rama `main`. Los identificadores públicos del servicio de usuarios se pasan como configuración de despliegue, no como secretos. Un escaneo de secretos corre en cada fusión.
- **NFR1.12:** el registro estructurado de la función solo acepta una lista cerrada de campos (identificador de petición, operación, código, duración). El registro de acceso de la API usa un formato JSON con solo `requestId`, `routeKey`, `status` y `responseLatency`, sin cabeceras, consultas ni cuerpos. Notas, metas y tokens nunca se registran.

## Permisos mínimos

| Quién | Puede |
|---|---|
| Función de la API | Leer y escribir solo su tabla y escribir sus registros |
| Rol del pipeline | Aplicar Terraform sobre los recursos de la app y subir la interfaz al bucket |
| CDN | Leer el bucket de la interfaz |
