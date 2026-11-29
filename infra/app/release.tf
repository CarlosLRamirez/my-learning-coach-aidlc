# Release pointers for rollback (NFR9.2): the web sha and the function version, as JSON.
# Terraform creates them once with {"sha":"none","version":"1"}; afterwards only the pipeline
# updates them, so their value is ignored here.
resource "aws_ssm_parameter" "release_current" {
  name  = "/mlc/release/current"
  type  = "String"
  value = jsonencode({ sha = "none", version = "1" })

  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "release_previous" {
  name  = "/mlc/release/previous"
  type  = "String"
  value = jsonencode({ sha = "none", version = "1" })

  lifecycle {
    ignore_changes = [value]
  }
}
