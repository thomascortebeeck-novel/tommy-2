#!/usr/bin/env bash
# One-time: create per-service runtime SAs + grant the minimum roles each needs.
# Idempotent — safe to re-run.
#
#   bash scripts/security/bootstrap-service-accounts.sh [--prod|--dev]
#
# AFTER running:
#   1. Migrate Secret Manager bindings from default Compute SA → these SAs:
#        ROLE=roles/secretmanager.secretAccessor
#        gcloud secrets add-iam-policy-binding <SECRET> \
#          --member="serviceAccount:<SA_EMAIL>" --role="$ROLE"
#   2. Revoke Editor / wide bindings on the default Compute SA:
#        gcloud projects remove-iam-policy-binding kidsnovel-6080e \
#          --member="serviceAccount:<PROJECT_NUMBER>-compute@developer.gserviceaccount.com" \
#          --role="roles/editor"
#   3. Re-deploy with backend/deploy-all.sh (uses --service-account).
set -euo pipefail

PROJECT="${PROJECT:-kidsnovel-6080e}"
ENV_SUFFIX=""
[[ "${1:-}" == "--dev" ]] && ENV_SUFFIX="-dev"

# service → list of roles
declare -A ROLES_FOR
ROLES_FOR[auth-profile]="roles/cloudsql.client roles/secretmanager.secretAccessor roles/storage.objectAdmin roles/datastore.user roles/cloudtasks.enqueuer"
ROLES_FOR[characters]="roles/cloudsql.client roles/secretmanager.secretAccessor roles/storage.objectAdmin roles/datastore.user"
ROLES_FOR[story-preview]="roles/cloudsql.client roles/secretmanager.secretAccessor roles/storage.objectAdmin roles/datastore.user"
ROLES_FOR[story-generation]="roles/cloudsql.client roles/secretmanager.secretAccessor roles/storage.objectAdmin roles/datastore.user roles/cloudtasks.enqueuer"
ROLES_FOR[payments]="roles/cloudsql.client roles/secretmanager.secretAccessor"
ROLES_FOR[support]="roles/cloudsql.client roles/secretmanager.secretAccessor"
ROLES_FOR[storage]="roles/cloudsql.client roles/secretmanager.secretAccessor roles/storage.objectAdmin"
ROLES_FOR[gateway]="roles/run.invoker"  # gateway just fans out to other services

SERVICES=(auth-profile characters story-preview story-generation payments support storage gateway)

for SVC in "${SERVICES[@]}"; do
  SA_NAME="kidsnovel-${SVC}-svc${ENV_SUFFIX}"
  SA_EMAIL="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"

  if ! gcloud iam service-accounts describe "$SA_EMAIL" --project="$PROJECT" >/dev/null 2>&1; then
    echo "▶ Creating $SA_EMAIL"
    gcloud iam service-accounts create "$SA_NAME" \
      --project="$PROJECT" \
      --display-name="Cloud Run runtime: $SVC${ENV_SUFFIX}"
  else
    echo "✓ Exists: $SA_EMAIL"
  fi

  for ROLE in ${ROLES_FOR[$SVC]}; do
    gcloud projects add-iam-policy-binding "$PROJECT" \
      --member="serviceAccount:$SA_EMAIL" \
      --role="$ROLE" \
      --condition=None \
      --quiet >/dev/null
    echo "  + $ROLE"
  done
done

echo ""
echo "▶ Done. Next: bind Secret Manager secrets to these SAs, revoke default Compute SA's Editor."
