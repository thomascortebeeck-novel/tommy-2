terraform {
  required_version = ">= 1.8"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 5.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 5.0"
    }
  }

  # Uncomment and configure after creating the GCS bucket for state:
  # backend "gcs" {
  #   bucket = "{{PROJECT_ID}}-tf-state"
  #   prefix = "novel-experience"
  # }
}
