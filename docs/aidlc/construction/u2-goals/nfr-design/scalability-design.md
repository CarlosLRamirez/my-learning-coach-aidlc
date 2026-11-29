# Diseño de escalabilidad y costo: U2 metas completas

Cómo se cumplen los requisitos de `scalability-requirements.md` con la tecnología de `tech-stack-decisions.md`, sobre las entidades y flujos de `functional-spec.md` y el contrato C2 de `contract-summary.md`. Ver `logical-components.md`.

## Elementos nuevos de la tabla

La tabla es la misma única del esqueleto, con `PK = USER`. U2 agrega estos elementos:

| Elemento | SK | Uso |
|---|---|---|
| Interés | `WAITLIST#<interestId>` | Lista de espera. El `interestId` es un ULID, así que la consulta por prefijo los trae ya ordenados por fecha de alta |
| Contador de intereses | `WAITLIST_COUNT` | Tope de 200 intereses |
| Índice de meta en espera | `GOALSTATUS#waiting#<goalId>` | Lista "En espera". Copia `name`, `waitingSince` y el avance (hitos completados y totales) en el momento de pasar a espera |
| Índice de meta terminada | `GOALSTATUS#finished#<goalId>` | Lista de "Metas terminadas". Copia `name` y `finishedAt` |
| Contadores de la meta | atributos `milestoneCount` y `sourceCount` en `GOAL#<goalId>` | Topes de NFR3.5 |

La interfaz ordena la lista "En espera" por `createdAt` (intereses) o `waitingSince` (metas), con menos de 240 elementos. Las metas terminadas se ordenan por `finishedAt`, la más reciente primero.

## Requisitos

- **NFR3.5:**
  - Los topes se comprueban con condiciones sobre los contadores. Cada alta los incrementa y cada baja los reduce en la misma transacción. Marcar, desmarcar y cerrar no los tocan.
    - Agregar un hito exige `milestoneCount < 40`. Quitarlo exige `milestoneCount > 1` (BR5.2).
    - Agregar una fuente exige `sourceCount < 40`.
    - Agregar un interés exige `WAITLIST_COUNT < 200`.
  - Transacciones más grandes (detalle en `reliability-design.md`):
    - crear con `confirmReplace`: 46 elementos;
    - terminar: 45;
    - cerrar con 40 hitos: 44;
    - cambiar de meta: 8.

    Todas quedan por debajo de 100.
- **NFR3.6:**
  - No hay índices secundarios. Las listas se leen con `Query begins_with(SK, "GOALSTATUS#waiting#")`, `begins_with(SK, "WAITLIST#")` y `begins_with(SK, "GOALSTATUS#finished#")`, con lectura fuerte. Así, lo recién escrito aparece enseguida.
  - La copia del elemento de índice no se desactualiza, porque una meta en espera o terminada no se edita (BR8.3, BR5.7). La copia se escribe en la misma transacción que la pone en ese estado.
  - Costo: unas pocas escrituras más por cambio. Sigue en centavos al mes.
- **NFR3.7:** con 20 metas, 500 hitos y 200 intereses, cada lista es una consulta de menos de 200 elementos pequeños, con una sola página de 1 MB.
