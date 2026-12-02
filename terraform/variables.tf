variable "aws_region" {
  type        = string
  description = "AWS region for every resource in this configuration."
  default     = "us-east-1"
}

variable "name_prefix" {
  type        = string
  description = "Short lowercase prefix for resource names."
  default     = "minicad"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,20}$", var.name_prefix))
    error_message = "name_prefix must start with a letter and contain only lowercase letters, digits, and hyphens (21 characters max)."
  }
}

variable "api_image" {
  type        = string
  description = "Container image for the API task. Supply an image URI such as an ECR repository and tag. There is no default."

  validation {
    condition     = length(trimspace(var.api_image)) > 0
    error_message = "api_image is required."
  }
}

variable "db_name" {
  type        = string
  description = "PostgreSQL database name."
  default     = "minicad"

  validation {
    condition     = can(regex("^[a-z][a-z0-9_]{0,62}$", var.db_name))
    error_message = "db_name must start with a letter and contain only lowercase letters, digits, and underscores."
  }
}

variable "db_username" {
  type        = string
  description = "PostgreSQL master username. The password is generated at apply time and is not stored in this repo."
  default     = "minicad"

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9_]{0,62}$", var.db_username))
    error_message = "db_username must start with a letter and contain only letters, digits, and underscores."
  }
}

variable "auth_issuer" {
  type        = string
  description = "Value of Auth__Issuer on the API task."
  default     = "minicad"
}

variable "auth_audience" {
  type        = string
  description = "Value of Auth__Audience on the API task."
  default     = "minicad"
}

variable "api_desired_count" {
  type        = number
  description = "Number of API tasks the ECS service keeps running."
  default     = 1

  validation {
    condition     = var.api_desired_count >= 0
    error_message = "api_desired_count must be zero or greater."
  }
}
