data "aws_caller_identity" "current" {}

data "aws_route53_zone" "app" {
  count = var.domain_name != "" ? 1 : 0

  name         = var.domain_name
  private_zone = false
}

locals {
  account_id    = data.aws_caller_identity.current.account_id
  project_tag   = "my-learning-coach"
  boundary_name = "mlc-boundary"
  boundary_arn  = "arn:aws:iam::${local.account_id}:policy/mlc/${local.boundary_name}"
  deploy_role   = "mlc-deploy"
  # Immutable subject format of repositories created after 2026-07-15: names plus numeric ids.
  github_sub = "repo:${var.github_owner}@${var.github_owner_id}/${var.github_repo}@${var.github_repo_id}:ref:refs/heads/main"
}

# --- Terraform state bucket (versioned, private, encrypted; native S3 locking) ---

resource "aws_s3_bucket" "tfstate" {
  bucket = "mlc-tfstate-${local.account_id}"
}

resource "aws_s3_bucket_versioning" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_public_access_block" "tfstate" {
  bucket                  = aws_s3_bucket.tfstate.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# --- GitHub Actions OIDC federation (no long-lived keys, NFR1.7) ---

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "deploy" {
  name                 = local.deploy_role
  path                 = "/mlc/"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          # Only workflows running on the main branch of this repository.
          "token.actions.githubusercontent.com:sub" = local.github_sub
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "deploy" {
  name   = "mlc-deploy-permissions"
  role   = aws_iam_role.deploy.id
  policy = local.deploy_policy
}

# --- Permissions boundary for every role the pipeline creates (path /mlc/) ---

resource "aws_iam_policy" "boundary" {
  name        = local.boundary_name
  path        = "/mlc/"
  description = "Maximum permissions of roles created by the my-learning-coach pipeline."
  policy      = local.boundary_policy
}
