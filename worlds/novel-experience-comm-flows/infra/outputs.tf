output "api_url" {
  description = "Cloud Run URL for the API service"
  value       = google_cloud_run_v2_service.api.uri
}

output "worker_url" {
  description = "Cloud Run URL for the worker service (internal only)"
  value       = google_cloud_run_v2_service.worker.uri
}

output "db_connection_name" {
  description = "Cloud SQL connection name (for Cloud SQL Proxy)"
  value       = google_sql_database_instance.postgres.connection_name
}

output "assets_bucket" {
  description = "Cloud Storage bucket name for assets"
  value       = google_storage_bucket.assets.name
}

output "artifact_registry_repo" {
  description = "Artifact Registry repository URL"
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.images.repository_id}"
}

output "wif_provider" {
  description = "Workload Identity Federation provider resource name — set as the WIF_PROVIDER_PROD secret in GitHub"
  value       = google_iam_workload_identity_pool_provider.github.name
}

# Maps 1:1 to the GitHub secret WIF_SERVICE_ACCOUNT_PROD (see infra/README.md Phase 3).
output "wif_service_account" {
  description = "GitHub Actions service account email — set as the WIF_SERVICE_ACCOUNT_PROD secret in GitHub"
  value       = google_service_account.github_actions.email
}
