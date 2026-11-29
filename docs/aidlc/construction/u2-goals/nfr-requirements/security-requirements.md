# Requisitos de seguridad: U2 metas completas

Este documento deriva de NFR1 de `requirements.md`, de las reglas de `rules.md` (BR5 a BR8) y de los flujos W7 a W12 de `functional-spec.md`. Usa los contratos C2, C3 y C5 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U2 corre dentro de la misma aplicación que U1. Por eso hereda sin cambios la entrada con el servicio de usuarios, el autorizador JWT, HTTPS, el cifrado en reposo, los secretos fuera del código y el registro sin datos personales. Aquí solo van los requisitos que agregan las operaciones nuevas.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR1.13 | Todas las rutas nuevas de C2 exigen un token válido; sin él responden 401 sin datos. Son las de edición, hitos, fuentes, `finish`, `activate`, la lista de espera y las metas terminadas | Prueba de integración: cada ruta nueva sin token → 401 |
| NFR1.14 | Cada cuerpo nuevo se valida en el servidor antes de cualquier lógica: textos de 1 a 120 caracteres (título de hito, nombre de fuente, título de interés), definición ≤500 y fecha válida. Los identificadores siguen el formato del esqueleto. Lo inválido responde 400 con `fields` y no guarda nada | Pruebas unitarias de los esquemas nuevos |
| NFR1.15 | El servidor comprueba la pertenencia. El `sourceId` de una sesión es una fuente de la meta activa (BR7.3). Cualquier hito o fuente de una ruta pertenece a la meta de la ruta. Lo ajeno responde 400 si viene en el cuerpo y 404 si viene en la ruta, y nunca modifica otra meta. En el cierre, los `completedMilestoneIds` siguen BR8.2: los que ya no existen se ignoran y uno de otra meta hace fallar todo con 400 | Pruebas de integración con identificadores de otra meta |
| NFR1.16 | Los nombres de metas, hitos, fuentes e intereses se muestran solo como texto, también dentro de `ConfirmDialog` ("¿Mover <actual> a la lista de espera?") | Prueba: un nombre con `<script>` se muestra como texto en el diálogo |
| NFR1.17 | Una meta `finished` o `waiting` no acepta cambios. El servidor lo hace cumplir con una condición sobre `status`, no solo la interfaz (BR5.7, BR8.3) | Prueba de integración: editar una meta terminada o en espera → 409 |
