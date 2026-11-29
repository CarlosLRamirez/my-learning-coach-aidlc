variable "github_owner" {
  description = "GitHub user or organisation that owns the repository."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9-]{1,39}$", var.github_owner))
    error_message = "github_owner must be a valid GitHub user or organisation name."
  }
}

variable "github_repo" {
  description = "Name of the repository (without the owner)."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9._-]{1,100}$", var.github_repo))
    error_message = "github_repo must be a valid GitHub repository name."
  }
}

variable "github_owner_id" {
  description = "Numeric id of the repository owner (gh api repos/OWNER/REPO --jq .owner.id)."
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.github_owner_id))
    error_message = "github_owner_id must be the numeric id of the owner."
  }
}

variable "github_repo_id" {
  description = "Numeric id of the repository (gh api repos/OWNER/REPO --jq .id)."
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repo_id))
    error_message = "github_repo_id must be the numeric id of the repository."
  }
}

variable "domain_name" {
  description = "Domain of the existing Route 53 hosted zone in this account (for example example.com). Empty: no custom domain."
  type        = string
  default     = ""
}

variable "region" {
  description = "AWS region of every resource."
  type        = string
  default     = "us-east-1"
}
