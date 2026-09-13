provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project = var.project_id
  region  = var.region
}

locals {
  name_prefix = "novel-${var.env}"
  labels = {
    env     = var.env
    managed = "terraform"
    app     = "novel-experience"
  }
}

# ── APIs ───────────────────────────────────────────────────────────────────────
resource "google_project_service" "services" {
  for_each = toset([
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "secretmanager.googleapis.com",
    "storage.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudscheduler.googleapis.com",
    "cloudtasks.googleapis.com",
  ])
  service            = each.key
  disable_on_destroy = false
}

# ── Artifact Registry ──────────────────────────────────────────────────────────
resource "google_artifact_registry_repository" "images" {
  repository_id = "novel-images"
  format        = "DOCKER"
  location      = var.region
  labels        = local.labels

  depends_on = [google_project_service.services]
}

# ── Cloud SQL (Postgres 15) ────────────────────────────────────────────────────
resource "google_sql_database_instance" "postgres" {
  name             = "novel-pg"
  database_version = "POSTGRES_15"
  region           = var.region

  settings {
    tier = var.db_tier
    # ZONAL, not REGIONAL: db-f1-micro is a shared-core tier and does NOT support
    # HA/REGIONAL. The instance was created zonal (see cutover runbook); keep it.
    availability_type = "ZONAL"
    disk_autoresize   = true
    disk_size         = 10

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
    }

    ip_configuration {
      # Public IP with NO authorized_networks: the instance is reachable ONLY
      # through the IAM-authenticated Cloud SQL Auth Proxy — Cloud Run connects
      # via the built-in socket (--add-cloudsql-instances) using the runtime SA's
      # cloudsql.client role, and an operator connects from a laptop via
      # `cloud-sql-proxy --token`. (Private IP would make the laptop-based
      # data-sync tooling unreachable without a VPC bastion.) TLS is enforced.
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }
  }

  deletion_protection = true
  depends_on          = [google_project_service.services]

  lifecycle {
    # Narrow drift protection: ignore ONLY disk growth (from disk_autoresize) and
    # the root password. Do NOT ignore the whole `settings` block — that would
    # silently drop ip_configuration / tier / availability changes on apply.
    ignore_changes = [settings[0].disk_size, root_password]
  }
}

resource "google_sql_database" "db" {
  name     = var.db_name
  instance = google_sql_database_instance.postgres.name
}

# ── Cloud Storage bucket (assets / uploads) ────────────────────────────────────
resource "google_storage_bucket" "assets" {
  name          = "${var.project_id}-${local.name_prefix}-assets"
  location      = var.region
  force_destroy = false
  labels        = local.labels

  uniform_bucket_level_access = true

  versioning {
    enabled = true
  }

  lifecycle_rule {
    condition { age = 365 }
    action { type = "Delete" }
  }

  depends_on = [google_project_service.services]
}

# ── Secret Manager ─────────────────────────────────────────────────────────────
# Runtime secrets (database-url, worker-shared-secret, whatsapp-*, resend-*, etc.)
# are created and populated out-of-band and mounted at deploy time by deploy.yml —
# see infra/README.md for the full list. No TF-managed secret placeholders here.

# ── Workload Identity Federation (GitHub Actions keyless auth) ─────────────────
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github-pool"
  display_name              = "GitHub Actions pool"
  description               = "Keyless OIDC auth for GitHub Actions CI/CD"
  disabled                  = false

  depends_on = [google_project_service.services]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-provider"
  display_name                       = "GitHub OIDC provider"
  description                        = "Trusts GitHub Actions OIDC tokens from ${var.github_owner}/${var.github_repo}"

  attribute_mapping = {
    "google.subject"             = "assertion.sub"
    "attribute.actor"            = "assertion.actor"
    "attribute.repository"       = "assertion.repository"
    "attribute.repository_owner" = "assertion.repository_owner"
  }

  # Restrict token exchange to this repository owned by the expected org/user.
  attribute_condition = "assertion.repository_owner == '${var.github_owner}' && assertion.repository == '${var.github_owner}/${var.github_repo}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }

  depends_on = [google_iam_workload_identity_pool.github]
}

# ── Service account for GitHub Actions ────────────────────────────────────────
resource "google_service_account" "github_actions" {
  account_id   = "github-actions-sa"
  display_name = "GitHub Actions service account"
}

# Allow the WIF pool to impersonate the service account
resource "google_service_account_iam_member" "wif_binding" {
  service_account_id = google_service_account.github_actions.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_owner}/${var.github_repo}"
}

# Minimal permissions needed by CI/CD
resource "google_project_iam_member" "github_run_developer" {
  project = var.project_id
  role    = "roles/run.developer"
  member  = "serviceAccount:${google_service_account.github_actions.email}"
}

resource "google_project_iam_member" "github_storage_admin" {
  project = var.project_id
  role    = "roles/storage.admin"
  member  = "serviceAccount:${google_service_account.github_actions.email}"
}

resource "google_project_iam_member" "github_ar_writer" {
  project = var.project_id
  role    = "roles/artifactregistry.writer"
  member  = "serviceAccount:${google_service_account.github_actions.email}"
}

resource "google_project_iam_member" "github_cloudbuild_editor" {
  project = var.project_id
  role    = "roles/cloudbuild.builds.editor"
  member  = "serviceAccount:${google_service_account.github_actions.email}"
}

# The web deploy job runs `firebase deploy --only hosting` as this SA — it needs
# Firebase Hosting admin (without it the deploy 403s: "caller does not have
# permission" on firebasehosting.googleapis.com). Added 2026-07-12 after the
# first prod deploy surfaced the gap.
resource "google_project_iam_member" "github_firebase_hosting" {
  project = var.project_id
  role    = "roles/firebasehosting.admin"
  member  = "serviceAccount:${google_service_account.github_actions.email}"
}

# ── Dedicated Cloud Run service account ───────────────────────────────────────
resource "google_service_account" "cloud_run" {
  account_id   = "${local.name_prefix}-run-sa"
  display_name = "Cloud Run service account (${var.env})"
}

# Grant Cloud Run SA access to read secrets
resource "google_project_iam_member" "run_secret_accessor" {
  project = var.project_id
  role    = "roles/secretmanager.secretAccessor"
  member  = "serviceAccount:${google_service_account.cloud_run.email}"
}

# Grant Cloud Run SA access to connect to Cloud SQL (needed when the service is
# deployed with --add-cloudsql-instances so DATABASE_URL can reach novel-pg
# over the unix socket). Added 2026-07-02 alongside the deploy secret wiring.
resource "google_project_iam_member" "run_cloudsql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.cloud_run.email}"
}

# NOVA-316: generateEmailVerificationLink/getUser call Identity Toolkit, which
# needs an explicit role. verifyIdToken does NOT (it only fetches public signing
# keys) — so auth working is not evidence this does. Without this, branded
# verification mail 403s in prod while everything else looks healthy.
resource "google_project_iam_member" "run_sa_firebase_auth_admin" {
  project = var.project_id
  role    = "roles/firebaseauth.admin"
  member  = "serviceAccount:${google_service_account.cloud_run.email}"
}

# Let the GitHub Actions deployer "act as" the Cloud Run runtime SA. `gcloud run
# deploy` sets each service's identity to `cloud_run`, which requires the deploying
# principal to hold iam.serviceAccountUser ON that SA. Without this, every dev
# deploy fails at the deploy step (build+push succeed):
#   PERMISSION_DENIED: Permission 'iam.serviceaccounts.actAs' denied on service
#   account novel-prod-run-sa@… (fixed 2026-07-02).
resource "google_service_account_iam_member" "github_actas_run_sa" {
  service_account_id = google_service_account.cloud_run.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.github_actions.email}"
}

# ── Cloud Run: API (public) ────────────────────────────────────────────────────
resource "google_cloud_run_v2_service" "api" {
  name     = "novel-api"
  location = var.region
  labels   = local.labels

  template {
    service_account = google_service_account.cloud_run.email

    containers {
      image = var.api_image

      ports {
        container_port = 8080
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }

      # Runtime secrets (APP_SECRETS and friends) are not mounted via Terraform —
      # deploy.yml injects them at deploy time from named Secret Manager secrets
      # created out-of-band. See infra/README.md for the full list.

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }
    }

    scaling {
      min_instance_count = 0
      max_instance_count = 10
    }
  }

  # CI/CD owns the deployed revision: deploy.yml sets the image, env vars,
  # secret mounts, and labels via gcloud on every deploy. Terraform manages
  # only the service skeleton (scaling, ports, SA, ingress). Without this
  # guard ANY terraform apply that touches the service — including one pulled
  # in as a dependency of a targeted apply — would roll it back to the
  # bootstrap placeholder image and strip the runtime env (near-miss caught
  # 2026-07-24 during the sweep-cadence apply).
  lifecycle {
    ignore_changes = [
      client,
      client_version,
      labels,
      template[0].labels,
      template[0].containers[0].image,
      template[0].containers[0].env,
      template[0].containers[0].resources[0].cpu_idle,
      template[0].containers[0].volume_mounts,
      template[0].volumes,
    ]
  }

  depends_on = [
    google_project_service.services,
    google_project_iam_member.run_secret_accessor,
  ]
}

# Allow unauthenticated calls to API
resource "google_cloud_run_v2_service_iam_member" "api_public" {
  name     = google_cloud_run_v2_service.api.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# ── Cloud Run: Worker (private) ────────────────────────────────────────────────
resource "google_cloud_run_v2_service" "worker" {
  name     = "novel-worker"
  location = var.region
  labels   = local.labels

  template {
    service_account = google_service_account.cloud_run.email

    containers {
      image = var.worker_image

      ports {
        container_port = 8081
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }

      # Runtime secrets (APP_SECRETS and friends) are not mounted via Terraform —
      # deploy.yml injects them at deploy time from named Secret Manager secrets
      # created out-of-band. See infra/README.md for the full list.

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }
    }

    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }
  }

  # Worker is not publicly accessible
  ingress = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  # Same CI-owns-the-revision guard as the api service above.
  lifecycle {
    ignore_changes = [
      client,
      client_version,
      labels,
      template[0].labels,
      template[0].containers[0].image,
      template[0].containers[0].env,
      template[0].containers[0].resources[0].cpu_idle,
      template[0].containers[0].volume_mounts,
      template[0].volumes,
    ]
  }

  depends_on = [
    google_project_service.services,
    google_project_iam_member.run_secret_accessor,
  ]
}

# ── Custom domain: api.novel-experience.com → API service ─────────────────────
# Prereqs (one-time, human): verify novel-experience.com ownership in Google
# Search Console with the same account terraform runs as, then add a DNS
# CNAME  api.novel-experience.com → ghs.googlehosted.com.
# Managed TLS is provisioned automatically once DNS resolves (~15 min).
resource "google_cloud_run_domain_mapping" "api" {
  count    = var.api_custom_domain == "" ? 0 : 1
  name     = var.api_custom_domain
  location = var.region
  project  = var.project_id

  metadata {
    namespace = var.project_id
    labels    = local.labels
  }

  spec {
    route_name = google_cloud_run_v2_service.api.name
  }
}

# ── API → worker service-to-service auth ──────────────────────────────────────
# The worker is INGRESS_INTERNAL + private; the API calls it with an OIDC
# identity token (callWorkerTask attaches it when WORKER_OIDC_AUDIENCE is set).
# Both services share the cloud_run SA, so grant it run.invoker on the worker.
resource "google_cloud_run_v2_service_iam_member" "worker_invoker_api" {
  name     = google_cloud_run_v2_service.worker.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.cloud_run.email}"
}

# ── Cloud Scheduler: day-of sweep + dispatch (prod has no manual operator) ────
# Locally these are manual POSTs; in the cloud, Scheduler drives them. Jobs
# authenticate with OIDC (service account) AND the app-level x-worker-token.
variable "worker_shared_secret" {
  description = "App-level shared secret for /tasks/* (same value as the worker-shared-secret Secret Manager secret)"
  type        = string
  sensitive   = true
  default     = ""
}

# Booking-aware cadence (2026-07-23 sweep-cost design): experiences run only
# Friday/Saturday evenings, so the fine-grained schedules are scoped to that
# window (15:00-23:59 Brussels) and an hourly base job reconciles everything
# else — status transitions, refunds, and the T-24h essentials all tolerate
# <=1h lag. Cloud Tasks (below) remains the exact-time primary delivery path;
# every job here is a reconciliation backstop. dispatch-push covers NOVA-313
# web push (real sends need PUSH_TRANSPORT=fcm + the fcm-service-account
# secret mounted).
locals {
  sweep_jobs = {
    "dayof-sweep-evening"   = { path = "/tasks/dayof", schedule = "*/10 15-23 * * 5,6" }
    "dayof-sweep-base"      = { path = "/tasks/dayof", schedule = "0 * * * *" }
    "dispatch-evening"      = { path = "/tasks/dispatch", schedule = "*/5 15-23 * * 5,6" }
    "dispatch-base"         = { path = "/tasks/dispatch", schedule = "0 * * * *" }
    "dispatch-push-evening" = { path = "/tasks/dispatch-push", schedule = "*/5 15-23 * * 5,6" }
    "dispatch-push-base"    = { path = "/tasks/dispatch-push", schedule = "0 * * * *" }
    # dispatch-email was originally created OUTSIDE Terraform (gcloud, NOVA-310)
    # and kept polling */5 24/7 after the 2026-07-24 cadence change — adopted
    # into the map here; the operator deletes the old unmanaged
    # `novel-prod-dispatch-email` job after applying.
    "dispatch-email-evening" = { path = "/tasks/dispatch-email", schedule = "*/5 15-23 * * 5,6" }
    "dispatch-email-base"    = { path = "/tasks/dispatch-email", schedule = "0 * * * *" }
  }
}

resource "google_cloud_scheduler_job" "sweep" {
  # nonsensitive() unmarks only the boolean guard (for_each keys may not derive
  # from sensitive values) — the secret itself stays sensitive.
  for_each  = { for k, v in local.sweep_jobs : k => v if nonsensitive(var.worker_shared_secret != "") }
  name      = "${local.name_prefix}-${each.key}"
  region    = var.region
  schedule  = each.value.schedule
  time_zone = "Europe/Brussels" # cron evaluated in local time — evening window is DST-safe

  http_target {
    http_method = "POST"
    uri         = "${google_cloud_run_v2_service.worker.uri}${each.value.path}"
    body        = base64encode("{}")
    headers = {
      "Content-Type"   = "application/json"
      "x-worker-token" = var.worker_shared_secret
    }
    oidc_token {
      service_account_email = google_service_account.cloud_run.email
      audience              = google_cloud_run_v2_service.worker.uri
    }
  }
}

# ── Cloud Tasks: exact-time message dispatch ───────────────────────────────────
# 2026-07-20: replaces 5/10-min Cloud Scheduler polling above as the primary
# delivery path (those jobs are demoted to an hourly reconciliation safety net
# — see docs/superpowers/specs/2026-07-20-triggered-worker-cost-architecture-design.md).
resource "google_cloud_tasks_queue" "messages" {
  name     = "${local.name_prefix}-message-dispatch"
  location = var.region

  retry_config {
    max_attempts = 5
    min_backoff  = "10s"
    max_backoff  = "300s"
  }

  depends_on = [google_project_service.services]
}

# API and worker share one runtime SA (google_service_account.cloud_run) —
# both enqueue tasks (API from user-facing routes, worker from the day-of
# state machine), so both need enqueuer on the same grant.
resource "google_project_iam_member" "run_sa_cloudtasks_enqueuer" {
  project = var.project_id
  role    = "roles/cloudtasks.enqueuer"
  member  = "serviceAccount:${google_service_account.cloud_run.email}"
}
