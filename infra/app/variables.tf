variable "domain_name" {
  description = "Domain of the existing Route 53 hosted zone (GitHub variable DOMAIN_NAME). Empty: use the CloudFront address."
  type        = string
  default     = ""
}

variable "app_subdomain" {
  description = "Subdomain of the app (GitHub variable APP_SUBDOMAIN). Only used with domain_name."
  type        = string
  default     = ""

  validation {
    condition     = var.app_subdomain == "" || can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", var.app_subdomain))
    error_message = "app_subdomain must be a single DNS label."
  }
}

variable "alert_email" {
  description = "E-mail address for budget alerts (GitHub secret ALERT_EMAIL)."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.alert_email))
    error_message = "alert_email must be an e-mail address."
  }
}

variable "lambda_package_path" {
  description = "Path of the API zip built from the same commit (used only when the function is created)."
  type        = string
}

variable "table_name" {
  description = "DynamoDB table of the app. Change it only to switch to a restored table (infra/README.md)."
  type        = string
  default     = "mlc-data"

  validation {
    condition     = startswith(var.table_name, "mlc-")
    error_message = "table_name must start with mlc- (the deploy role is scoped to that prefix)."
  }
}

variable "region" {
  description = "AWS region of every resource."
  type        = string
  default     = "us-east-1"
}
