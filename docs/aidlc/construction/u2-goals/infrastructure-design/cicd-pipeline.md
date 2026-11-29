# Pipeline de entrega: U2 metas completas

U2 usa sin cambios de estructura el pipeline del esqueleto: los flujos `ci`, `deploy` y `rollback` de `.github/workflows/`, con prueba de humo y vuelta atrás automática. Sigue las prácticas de `team.md` y lo que piden `reliability-design.md` (NFR9.4, NFR7.2), `performance-design.md` (NFR5.9) y `security-design.md` (NFR1.13), sobre los recursos de `infrastructure-specification.md`.

## Cambios en el flujo `ci`

| Paso | Cambio de U2 | Requisito |
|---|---|---|
| Pruebas | Se suman las pruebas unitarias y de integración de U2 a la misma ejecución, con el umbral del 80 % sin cambios | NFR7.2 |
| Compilación y tamaño | `check-bundle-size.mjs` agrega un segundo control: el paquete principal no crece más de 10 KB comprimidos respecto del tamaño registrado en `scripts/bundle-baseline.json`. El total sigue con su límite de 200 KB | NFR5.9 |
| Terraform | `app.tftest.hcl` agrega una prueba: toda ruta salvo `GET /api/health` tiene autorizador, y hay 22 rutas en total (9 de U1 y 13 de U2) | NFR1.13 |
| Punta a punta | Se suma `e2e/u2-goals.spec.ts`, con axe en P2 y en `ConfirmDialog`, y el recorrido con teclado | NFR4.2 |

## Despliegue de U2

El despliegue de U2 recorre los mismos pasos del flujo `deploy`.

1. **Infraestructura:** `terraform apply` agrega las 13 rutas. Es un cambio aditivo: si falla, las rutas de U1 siguen en servicio.
2. **Función:** publica una versión con los módulos de U2 y la condición nueva en `POST /api/sessions` (NFR2.10).
3. **Interfaz:** sube el trozo de P2 y el paquete principal con los espacios de P1 y P4.
4. **Prueba de humo:** las comprobaciones del esqueleto más una nueva: `GET /api/waitlist` sin token responde 401 con cuerpo JSON. Así se confirma que las rutas nuevas existen y están protegidas.

**Orden y compatibilidad (NFR9.4):** la interfaz y la función se publican en el mismo despliegue.

- La interfaz anterior sigue funcionando con la función nueva, porque solo se agregaron campos y rutas. `doneDefinition` puede llegar nula solo en metas creadas desde un interés, y esas metas no existen antes de U2.
- La función anterior también sirve a la interfaz nueva, salvo en las rutas nuevas, que responderían 404. Por eso la vuelta atrás mueve las dos juntas.

## Vuelta atrás

- **Automática:** la del esqueleto. Mueve el alias `live` y el `index.html` a la versión anterior.
- **Datos:** si se vuelve a la versión de U1 después de usar U2, los elementos `WAITLIST#…` y `GOALSTATUS#…` quedan en la tabla sin uso. La función de U1 los ignora, porque nunca consulta esos prefijos. Una meta en espera no aparece en U1, pero no se pierde: vuelve a verse al desplegar U2 de nuevo.
- **Rutas:** si se revierte el commit de Terraform, las 13 rutas se quitan sin tocar las de U1.

## Secretos y variables

Sin cambios. U2 no necesita variables ni secretos nuevos.
