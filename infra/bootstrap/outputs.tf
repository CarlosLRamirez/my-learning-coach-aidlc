output "deploy_role_arn" {
  description = "GitHub variable AWS_ROLE_ARN."
  value       = aws_iam_role.deploy.arn
}

output "state_bucket" {
  description = "GitHub variable TF_STATE_BUCKET."
  value       = aws_s3_bucket.tfstate.bucket
}

output "permissions_boundary_arn" {
  description = "Boundary required on every role created by the pipeline."
  value       = aws_iam_policy.boundary.arn
}

output "region" {
  description = "GitHub variable AWS_REGION."
  value       = var.region
}
