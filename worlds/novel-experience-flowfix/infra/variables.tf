variable "project_id" {
  description = "GCP project ID"
  type        = string
  default     = "novel-experience-c405f"
}

variable "region" {
  description = "GCP region for all resources"
  type        = string
  default     = "europe-west1"
}

variable "env" {
  description = "Deployment environment: dev or prod"
  type        = string
  default     = "prod"
  validation {
    condition     = contains(["dev", "prod"], var.env)
    error_message = "env must be 'dev' or 'prod'."
  }
}

variable "github_owner" {
  description = "GitHub organisation or username that owns the repository"
  type        = string
  default     = "thomascortebeeck-novel"
}

variable "github_repo" {
  description = "GitHub repository name (without owner) — the repo CI/CD runs from; must match for WIF to trust its OIDC tokens"
  type        = string
  default     = "novel-experience-new"
}

variable "db_tier" {
  description = "Cloud SQL machine tier — db-f1-micro is the cheapest shared-core tier (~€7/mo running, ~€1/mo stopped; operator cost rule 2026-07-10)"
  type        = string
  default     = "db-f1-micro"
}

variable "api_custom_domain" {
  description = "Custom domain mapped to the public API Cloud Run service (empty = no mapping). Requires the domain to be verified in Google Search Console and a DNS CNAME to ghs.googlehosted.com."
  type        = string
  default     = "api.novel-experience.com"
}

variable "db_name" {
  description = "Postgres database name"
  type        = string
  default     = "novel"
}

variable "api_image" {
  description = "Full Artifact Registry image URL for the API service"
  type        = string
  # Placeholder used on first bootstrap; CI/CD replaces this on first push
  default = "gcr.io/google-samples/hello-app:1.0"
}

variable "worker_image" {
  description = "Full Artifact Registry image URL for the worker service"
  type        = string
  # Placeholder used on first bootstrap; CI/CD replaces this on first push
  default = "gcr.io/google-samples/hello-app:1.0"
}
