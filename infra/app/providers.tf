# Application infrastructure, applied only by the pipeline with the mlc-deploy role.
# The state bucket comes from the bootstrap: terraform init -backend-config="bucket=<TF_STATE_BUCKET>".
terraform {
  # use_lockfile (native S3 state locking, no lock table) needs Terraform 1.10 or later.
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.23"
    }
  }

  backend "s3" {
    key          = "app/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "my-learning-coach"
      Environment = "dev"
      ManagedBy   = "terraform"
    }
  }
}

data "aws_caller_identity" "current" {}

locals {
  account_id   = data.aws_caller_identity.current.account_id
  boundary_arn = "arn:aws:iam::${local.account_id}:policy/mlc/mlc-boundary"
  # Without a domain the app is served on the CloudFront address (*.cloudfront.net).
  use_custom_domain = var.domain_name != ""
  fqdn              = local.use_custom_domain ? "${var.app_subdomain}.${var.domain_name}" : ""
}
