# Guía del primer despliegue

Al terminar, tu app estará en una dirección `https://<algo>.cloudfront.net` y podrás entrar con tu usuario. Calcula **1 hora**, casi toda de espera.

## Cómo funciona, en 30 segundos

1. Preparas AWS **una sola vez** (paso 3).
2. Subes el código a tu repositorio de GitHub.
3. Cada vez que algo llega a la rama `main`, GitHub lo prueba y lo instala en tu AWS.

| Palabra                | Qué es                                                                 |
| ---------------------- | ---------------------------------------------------------------------- |
| Repositorio            | La carpeta del proyecto guardada en GitHub                             |
| Pipeline / Actions     | El robot de GitHub que prueba e instala                                |
| Terraform              | El programa que crea las cosas en AWS a partir de archivos             |
| Arranque (`bootstrap`) | La preparación única: permisos para que el robot pueda entrar a tu AWS |

## Reglas para no perderte

- Usa **la misma ventana de terminal** de principio a fin. Si la cierras, repite el paso 0.
- Copia y pega un bloque a la vez.
- Si algo falla, **no sigas**: mira "Si algo falla".

## Antes de empezar

Necesitas:

- una cuenta de AWS y un perfil de la CLI con `AdministratorAccess`;
- una cuenta de GitHub;
- `git`, AWS CLI 2, Terraform 1.10 o superior (el pipeline usa 1.15.1) y `gh`.

```bash
git --version && aws --version && terraform version && gh --version
```

No necesitas dominio propio.

Si tu cuenta pertenece a una organización de AWS, sus políticas (SCP) deben permitir los servicios de la app en `us-east-1`. Terraform ya agrega las etiquetas `Project=my-learning-coach` y `Environment=dev` al crear los recursos.

**¿Ya lo hiciste una vez?** Mira "Hacerlo de nuevo", al final.

## Paso 0. Clona y anota tus datos

```bash
git clone <url-de-este-repositorio> my-learning-coach
cd my-learning-coach
```

Cambia los valores y pega el bloque:

```bash
export GH_USER="tu-usuario-github"
export CORREO="tu-correo@ejemplo.com"
export AWS_PROFILE="tu-perfil-de-aws"
export AWS_REGION="us-east-1"
echo "$GH_USER | $CORREO | $AWS_PROFILE"   # ninguno vacío ni de ejemplo
```

## Paso 1. Comprueba las cuentas

**GitHub.** La cuenta activa debe ser la que va a tener el repositorio:

```bash
gh auth status
```

**AWS.** Inicia sesión (si usas IAM Identity Center, `aws sso login`) y confirma la cuenta:

```bash
aws sts get-caller-identity
```

`Account` debe ser la cuenta donde quieres la app. Terraform no lo comprueba: si no coincide, **detente**.

**Un chequeo más:**

```bash
aws iam list-open-id-connect-providers
```

Si ya aparece una línea con `token.actions.githubusercontent.com`, anótala: en el paso 3 tendrás que importarla.

## Paso 2. Crea tu repositorio privado

Úsalo **privado**: los registros del pipeline muestran el número de tu cuenta de AWS y la dirección de tu app.

```bash
git remote remove origin
gh repo create "$GH_USER/my-learning-coach" --private --source . --remote origin
```

Todavía no subas nada.

## Paso 3. Prepara AWS (una sola vez)

```bash
cd infra/bootstrap
terraform init
OWNER_ID=$(gh api "repos/$GH_USER/my-learning-coach" --jq .owner.id)
REPO_ID=$(gh api "repos/$GH_USER/my-learning-coach" --jq .id)
echo "$OWNER_ID $REPO_ID"   # deben salir dos números
```

**Solo si en el paso 1 apareció el proveedor de GitHub**, impórtalo antes de aplicar. Ojo: Terraform pasa a administrarlo y puede cambiar sus etiquetas; si otros proyectos lo usan, revisa el plan con cuidado.

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
terraform import -var github_owner="$GH_USER" -var github_repo=my-learning-coach \
  -var github_owner_id="$OWNER_ID" -var github_repo_id="$REPO_ID" \
  aws_iam_openid_connect_provider.github \
  "arn:aws:iam::$ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"
```

Aplica:

```bash
terraform apply -var github_owner="$GH_USER" -var github_repo=my-learning-coach \
  -var github_owner_id="$OWNER_ID" -var github_repo_id="$REPO_ID"
```

Lee lo que va a crear y escribe `yes`. **Bien:** `Apply complete!`

Ahora guarda en AWS la memoria de Terraform (el "estado"). El nombre del bucket se lee **antes** de copiar `backend.tf`:

```bash
BUCKET=$(terraform output -raw state_bucket)
echo "$BUCKET"   # mlc-tfstate-<número-de-cuenta>
cp backend.tf.example backend.tf
terraform init -migrate-state -backend-config="bucket=$BUCKET"
```

Responde `yes`. Solo si salió bien, borra las copias locales:

```bash
rm terraform.tfstate*
```

## Paso 4. Dale los datos a GitHub

Sigue en `infra/bootstrap`:

```bash
gh variable set AWS_ROLE_ARN --body "$(terraform output -raw deploy_role_arn)"
gh variable set TF_STATE_BUCKET --body "$(terraform output -raw state_bucket)"
gh variable set AWS_REGION --body "us-east-1"
gh secret set ALERT_EMAIL --body "$CORREO"
cd ../..
```

Comprueba que estén las 3 variables y el secreto:

```bash
gh variable list
gh secret list
```

## Paso 5. Despliega

Este comando **instala la app en tu AWS**:

```bash
git push -u origin main
gh run watch
```

Elige la ejecución `deploy`. Primero prueba todo y después instala. La primera vez puede tardar de 15 a 30 minutos, sobre todo por CloudFront.

**Bien:** termina en verde y el registro dice `Smoke test passed.` **Mal:** `gh run view --log-failed`.

La dirección de tu app:

```bash
aws cloudfront list-distributions --query 'DistributionList.Items[].DomainName' --output text
```

## Paso 6. Comprueba las etiquetas

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
aws s3api get-bucket-tagging --bucket "mlc-tfstate-$ACCOUNT_ID"
aws s3api get-bucket-tagging --bucket "mlc-web-$ACCOUNT_ID"
```

**Bien:** los dos muestran `Project` y `Environment`.

## Paso 7. Crea tu usuario

La contraseña necesita 12 o más caracteres, con mayúsculas, minúsculas y números.

```bash
export APP_USER="tu-usuario-de-la-app"
POOL_ID=$(aws cognito-idp list-user-pools --max-results 20 --query "UserPools[?Name=='mlc-users'].Id | [0]" --output text)
aws cognito-idp admin-create-user --user-pool-id "$POOL_ID" --username "$APP_USER" --message-action SUPPRESS
```

Pega **sola** la línea de tu terminal, presiona Enter y escribe la contraseña (no se ve):

```bash
read -rs "MLC_PASSWORD?Contraseña: "        # zsh
read -rsp "Contraseña: " MLC_PASSWORD       # bash
```

Y después:

```bash
aws cognito-idp admin-set-user-password --user-pool-id "$POOL_ID" --username "$APP_USER" --password "$MLC_PASSWORD" --permanent
unset MLC_PASSWORD
```

El último comando también sirve para cambiar la contraseña más adelante.

## Paso 8. Pruébala

Abre tu dirección de CloudFront y entra con tu usuario.

- [ ] Crear una meta
- [ ] Iniciar una sesión y escribir una nota
- [ ] Ver que dice "Guardado"
- [ ] Cerrar la sesión
- [ ] Recargar la página y ver tu nota

La API admite 5 peticiones por segundo con ráfagas de 10. Si ves respuestas **429**, mira [`infra/README.md`](../infra/README.md).

## Si algo falla

| Lo que ves                                                | Qué hacer                                                                                                             |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `EntityAlreadyExists` en el paso 3                        | Ya existe algo con ese nombre. Si es el proveedor OIDC, impórtalo (paso 3)                                            |
| `Not authorized to perform sts:AssumeRoleWithWebIdentity` | El nombre o los números del repositorio no coinciden con los reales. Repite el `apply` del paso 3                     |
| `The value cannot be empty` al guardar el estado          | El nombre del bucket llegó vacío: `BUCKET="mlc-tfstate-$(aws sts get-caller-identity --query Account --output text)"` |
| `Backend initialization required`                         | Falta el `init` con el bucket. Mira "Hacerlo de nuevo"                                                                |
| `AccessDenied` en `Terraform apply` del pipeline          | Al rol `mlc-deploy` le falta un permiso: agrégalo en `infra/bootstrap/policies.tf` y vuelve a aplicar el arranque     |
| `AccessDenied` al crear un bucket S3                      | Puede ser una política de tu organización. Revísala con quien la administra                                           |
| El despliegue aparece como omitido (_skipped_)            | Falta la variable `AWS_ROLE_ARN` (paso 4)                                                                             |
| La página no abre justo después del despliegue            | Espera 10 minutos                                                                                                     |
| `Smoke test failed`                                       | La app vuelve atrás sola. La primera vez no hay versión anterior; revisa las líneas `FAIL -`                          |

Para repetir un despliegue después de corregir algo en GitHub o AWS:

```bash
gh run list --workflow deploy
gh run rerun <id-de-la-ejecución>
```

## Hacerlo de nuevo

**En la misma cuenta** (cambiaste el arranque o usas otra máquina). El bucket ya existe: no uses `-migrate-state`.

```bash
cd infra/bootstrap
cp backend.tf.example backend.tf
terraform init -reconfigure -backend-config="bucket=mlc-tfstate-$(aws sts get-caller-identity --query Account --output text)"
OWNER_ID=$(gh api "repos/$GH_USER/my-learning-coach" --jq .owner.id)
REPO_ID=$(gh api "repos/$GH_USER/my-learning-coach" --jq .id)
terraform plan -var github_owner="$GH_USER" -var github_repo=my-learning-coach \
  -var github_owner_id="$OWNER_ID" -var github_repo_id="$REPO_ID"
```

Sin cambios en el código, el plan dice `No changes`. Si quiere crear todo otra vez, **detente**.

**En una cuenta nueva.** Borra solo la configuración local:

```bash
rm -rf infra/bootstrap/.terraform infra/bootstrap/backend.tf
ls infra/bootstrap/*.tfstate* 2>/dev/null   # no debe listar nada
```

Después sigue los pasos 1, 3 y 4 y repite la última ejecución de `deploy`. GitHub apunta a una sola cuenta.

Esta guía no cubre cómo borrar la app de una cuenta.

## Cuánto cuesta

Alrededor de 1 USD al mes, con avisos a los 3 USD previstos y a los 5 USD reales. Es una estimación: revisa la primera factura. El presupuesto cuenta **todo el costo de la cuenta**, no solo el de la app.

## Lo que esto no comprueba solo

La prueba de humo mira que la app responda y que las rutas estén protegidas. No mide velocidad, disponibilidad ni costo. No hay alarmas. Los datos se pueden recuperar hasta 7 días atrás.
