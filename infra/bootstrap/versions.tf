# One-time bootstrap (applied by el autor with his own admin credentials, see README.md):
# the Terraform state bucket, the GitHub OIDC provider and the deploy role.
# The first apply uses local state; README.md explains how to migrate it to the bucket
# (key bootstrap/terraform.tfstate) with backend.tf.example.
terraform {
  # use_lockfile (native S3 state locking, no lock table) needs Terraform 1.10 or later.
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.23"
    }
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "my-learning-coach"
      Environment = "dev"
      ManagedBy   = "terraform-bootstrap"
    }
  }
}
