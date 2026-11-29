# Arranque (`bootstrap`)

Se aplica una sola vez, a mano, con credenciales de administrador, en `us-east-1`. Crea:

- el bucket del estado, `mlc-tfstate-<cuenta>`;
- el proveedor OIDC de GitHub;
- el rol `mlc-deploy` (solo lo puede asumir la rama `main` de tu repositorio) y el límite de permisos `mlc-boundary`.

Después, el pipeline trabaja con ese rol, sin claves guardadas. Los comandos paso a paso están en [`docs/guia-primer-despliegue.md`](../../docs/guia-primer-despliegue.md), pasos 2 a 4.

| Variable                            | Valor                                               |
| ----------------------------------- | --------------------------------------------------- |
| `github_owner`                      | Usuario u organización dueña del repositorio        |
| `github_repo`                       | Nombre del repositorio                              |
| `github_owner_id`, `github_repo_id` | `gh api repos/<dueño>/<repo> --jq '.owner.id, .id'` |
| `domain_name`                       | Opcional, solo con dominio propio                   |

El correo de avisos se guarda como secreto `ALERT_EMAIL` para que no aparezca en los registros del pipeline.

## Permisos

`policies.tf` define lo que el pipeline puede hacer. Revísalo antes de aplicar. El permiso para activar el registro de accesos de API Gateway incluye `logs:PutResourcePolicy`, que afecta a toda la cuenta en la región: usa una cuenta dedicada si eso te preocupa.

**Dominio propio (opcional).** Sin dominio, la app usa la dirección `*.cloudfront.net`, no se crean certificado ni registros DNS, el rol `mlc-deploy` no puede cambiar zonas de Route 53 y no se puede exigir TLS 1.2 como mínimo. Para añadir un dominio, ahora o más adelante:

1. Su zona de Route 53 debe existir en la misma cuenta.
2. Aplica de nuevo el arranque con las mismas variables del primer `apply` y además `-var domain_name=<tu-dominio>`. Esto da al rol permisos de Route 53 solo sobre esa zona. Repite `domain_name` en cada aplicación posterior del arranque, o los permisos se quitan.
3. Define en GitHub las dos variables:

   ```bash
   gh variable set DOMAIN_NAME   --body "<tu-dominio>"
   gh variable set APP_SUBDOMAIN --body "<subdominio>"
   ```

4. El siguiente despliegue crea el certificado y los registros, y la app pasa a `https://<subdominio>.<tu-dominio>`.

El dominio se define en dos sitios (`-var domain_name` en el arranque y `DOMAIN_NAME` en GitHub) y **deben coincidir**: no hay comprobación automática. Si defines `DOMAIN_NAME` sin `APP_SUBDOMAIN`, el plan falla.
