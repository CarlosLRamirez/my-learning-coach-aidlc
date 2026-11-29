# Bootstrap checks with a mocked AWS provider (no credentials, nothing is created).
mock_provider "aws" {
  # Real-looking identifiers, so the assertions can name the exact role and zone ARNs.
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }

  mock_data "aws_route53_zone" {
    defaults = { arn = "arn:aws:route53:::hostedzone/Z0123456789EXAMPLE" }
  }

  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mlc/mlc-deploy" }
  }
}

variables {
  github_owner = "octo-example"
  github_repo  = "my-learning-coach"

  github_owner_id = "111"
  github_repo_id  = "222"
  domain_name     = "example.com"
}

run "deploy_role_trusts_only_main_of_this_repository" {
  command = apply

  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == "repo:octo-example@111/my-learning-coach@222:ref:refs/heads/main"
    error_message = "The deploy role must trust only the main branch of the repository."
  }

  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:aud"] == "sts.amazonaws.com"
    error_message = "The OIDC audience must be sts.amazonaws.com."
  }

  assert {
    condition     = aws_iam_role.deploy.max_session_duration == 3600
    error_message = "Deploy credentials must last at most 1 hour."
  }
}

run "boundary_protects_the_project_tag_and_state_bucket_is_private" {
  command = apply

  assert {
    condition = anytrue([
      for statement in jsondecode(aws_iam_policy.boundary.policy).Statement :
      statement.Effect == "Deny" && contains(statement.Condition["ForAnyValue:StringEquals"]["aws:TagKeys"], "Project")
      if can(statement.Condition["ForAnyValue:StringEquals"]["aws:TagKeys"])
    ])
    error_message = "The boundary must deny removing the Project tag."
  }

  assert {
    condition = anytrue([
      for statement in jsondecode(aws_iam_policy.boundary.policy).Statement :
      statement.Effect == "Deny" && statement.Condition.Null["aws:RequestTag/Project"] == "true"
      if can(statement.Condition.Null["aws:RequestTag/Project"])
    ])
    error_message = "The boundary must deny creating resources without the Project tag."
  }

  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.tfstate.block_public_acls,
      aws_s3_bucket_public_access_block.tfstate.block_public_policy,
      aws_s3_bucket_public_access_block.tfstate.ignore_public_acls,
      aws_s3_bucket_public_access_block.tfstate.restrict_public_buckets,
    ])
    error_message = "The state bucket must block all public access."
  }
}

// NFR2.3: the role cannot change its own permissions, trust, tags or session duration, nor be
// deleted by itself.
run "deploy_role_cannot_modify_or_delete_itself" {
  command = apply

  assert {
    condition = length([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : statement
      if statement.Sid == "DenySelfModification" && statement.Effect == "Deny" &&
      toset(statement.Resource) == toset(["arn:aws:iam::123456789012:role/mlc/mlc-deploy"]) &&
      !can(statement.Condition)
    ]) == 1
    error_message = "DenySelfModification must unconditionally deny on the deploy role itself."
  }

  assert {
    condition = length(setsubtract(
      [
        "iam:UpdateRole", "iam:TagRole", "iam:UntagRole",
        "iam:UpdateAssumeRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy", "iam:AttachRolePolicy",
        "iam:DetachRolePolicy", "iam:DeleteRolePermissionsBoundary", "iam:PutRolePermissionsBoundary", "iam:DeleteRole",
      ],
      flatten([
        for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
        statement.Action if statement.Sid == "DenySelfModification"
      ])
    )) == 0
    error_message = "DenySelfModification must include UpdateRole, TagRole, UntagRole and the previous actions."
  }
}

run "deploy_role_cannot_change_the_permissions_boundary" {
  command = apply

  assert {
    condition = length([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : statement
      if statement.Sid == "DenyBoundaryChanges" && statement.Effect == "Deny" &&
      toset(statement.Resource) == toset(["arn:aws:iam::123456789012:policy/mlc/mlc-boundary"]) &&
      toset(statement.Action) == toset(["iam:CreatePolicyVersion", "iam:DeletePolicy", "iam:DeletePolicyVersion", "iam:SetDefaultPolicyVersion"])
    ]) == 1
    error_message = "DenyBoundaryChanges must keep denying changes to mlc-boundary."
  }
}

// FR2.2, NFR2.2: the file variables set domain_name = "example.com".
run "with_a_domain_route53_permissions_are_limited_to_the_app_zone" {
  command = apply

  assert {
    condition = length([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : statement
      if statement.Sid == "Route53AppZone" && statement.Effect == "Allow" &&
      toset(statement.Resource) == toset(["arn:aws:route53:::hostedzone/Z0123456789EXAMPLE"]) &&
      contains(statement.Action, "route53:ChangeResourceRecordSets")
    ]) == 1
    error_message = "Route 53 record changes must be allowed on the app zone only."
  }

  assert {
    condition = length([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : statement
      if statement.Sid == "Route53Changes" &&
      toset(statement.Action) == toset(["route53:GetChange"]) &&
      toset(statement.Resource) == toset(["arn:aws:route53:::change/*"])
    ]) == 1
    error_message = "Only route53:GetChange is allowed on change ids."
  }

  // No other statement may grant Route 53 changes (reads such as List* are fine).
  assert {
    condition = alltrue(flatten([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement : [
        for action in statement.Action :
        statement.Sid == "Route53AppZone" || !can(regex("^route53:(Change|Create|Delete|Update|Associate|Disassociate|\\*)", action))
      ] if statement.Effect == "Allow"
    ]))
    error_message = "No statement other than Route53AppZone may change Route 53."
  }
}

run "without_a_domain_the_deploy_role_has_no_route53_zone_permissions" {
  command = apply

  variables {
    domain_name = ""
  }

  assert {
    condition = length([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      statement if contains(["Route53AppZone", "Route53Changes"], statement.Sid)
    ]) == 0
    error_message = "No Route 53 change permissions without a custom domain."
  }
}

// IAM rejects a policy whose action has a wildcard as the service prefix ("*:Something"), and
// the mocked provider does not check it.
run "no_policy_action_has_a_wildcard_service_prefix" {
  command = apply

  assert {
    condition = alltrue(flatten([
      for document in [aws_iam_policy.boundary.policy, aws_iam_role_policy.deploy.policy] : [
        for statement in jsondecode(document).Statement : [
          for action in flatten([statement.Action]) : can(regex("^[a-z0-9-]+:[A-Za-z0-9*]+$", action))
        ]
      ]
    ]))
    error_message = "Every policy action must name its service explicitly."
  }

  // IAM quotas: 6,144 characters for a managed policy, 10,240 for the inline policies of a role.
  assert {
    condition     = length(aws_iam_policy.boundary.policy) <= 6144 && length(aws_iam_role_policy.deploy.policy) <= 10240
    error_message = "A policy exceeds the IAM size quota."
  }
}

// Without these, creating the API stage with access logging fails with AccessDenied.
run "deploy_role_can_enable_the_api_access_log_only_in_the_app_region" {
  command = apply

  assert {
    condition = anytrue([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      contains(statement.Action, "logs:CreateLogDelivery") && statement.Condition.StringEquals["aws:RequestedRegion"] == "us-east-1"
      if statement.Sid == "ApiGatewayAccessLogDelivery"
    ])
    error_message = "The deploy role needs log delivery permissions, limited to the app region."
  }
}
