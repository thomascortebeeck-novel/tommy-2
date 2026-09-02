#!/bin/bash
# Deploy all KidsNovel Cloud Run services with per-service runtime SAs (least-privilege).
# Run from the backend/ directory.
#
# IMPORTANT: This script binds each service to a dedicated runtime SA:
#   kidsnovel-<NN>-svc@<PROJECT>.iam.gserviceaccount.com
# Create the SAs once via scripts/security/bootstrap-service-accounts.sh
# (or in console) before running this. NEVER run as the default Compute SA —
# that has Editor on the project.

set -euo pipefail

PROJECT="kidsnovel-6080e"
REGION="europe-west1"

# Map: service → runtime SA name (without project suffix)
declare -A SA_FOR
SA_FOR[01-auth-profile]="kidsnovel-auth-profile-svc"
SA_FOR[02-characters]="kidsnovel-characters-svc"
SA_FOR[03-story-preview]="kidsnovel-story-preview-svc"
SA_FOR[04-story-generation]="kidsnovel-story-generation-svc"
SA_FOR[05-payments]="kidsnovel-payments-svc"
SA_FOR[06-support]="kidsnovel-support-svc"
SA_FOR[07-storage]="kidsnovel-storage-svc"
SA_FOR[gateway]="kidsnovel-gateway-svc"

SERVICES=(
  "01-auth-profile"
  "02-characters"
  "03-story-preview"
  "04-story-generation"
  "05-payments"
  "06-support"
  "07-storage"
  "gateway"
)

echo "=== Deploying all KidsNovel services ==="
echo "Project: $PROJECT | Region: $REGION"
echo ""

for SERVICE in "${SERVICES[@]}"; do
  SA_NAME="${SA_FOR[$SERVICE]}"
  SA_EMAIL="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"

  # Fail fast if the per-service SA doesn't exist — better than silently
  # falling back to the default Compute SA (Editor on the project).
  if ! gcloud iam service-accounts describe "$SA_EMAIL" \
      --project="$PROJECT" >/dev/null 2>&1; then
    echo "✗ Runtime SA $SA_EMAIL missing."
    echo "  Bootstrap with: bash ../scripts/security/bootstrap-service-accounts.sh"
    exit 1
  fi

  echo "--- Deploying $SERVICE (runtime SA: $SA_EMAIL) ---"
  gcloud run deploy "kidsnovel-$SERVICE" \
    --source=. \
    --region="$REGION" \
    --project="$PROJECT" \
    --service-account="$SA_EMAIL" \
    --no-allow-unauthenticated \
    --quiet \
    --dockerfile="$SERVICE/Dockerfile" \
    2>&1 || {
      # Fallback: build with docker and deploy image
      echo "Source deploy failed, trying docker build..."
      IMAGE="$REGION-docker.pkg.dev/$PROJECT/cloud-run-source-deploy/kidsnovel-$SERVICE:latest"
      docker build -f "$SERVICE/Dockerfile" -t "$IMAGE" .
      docker push "$IMAGE"
      gcloud run deploy "kidsnovel-$SERVICE" \
        --image="$IMAGE" \
        --region="$REGION" \
        --project="$PROJECT" \
        --service-account="$SA_EMAIL" \
        --no-allow-unauthenticated \
        --quiet
    }
  echo ""
done

# Gateway needs to be publicly invocable; explicitly allow after deploy.
echo "▶ Allowing public invoke on gateway only…"
gcloud run services add-iam-policy-binding "kidsnovel-gateway" \
  --project="$PROJECT" \
  --region="$REGION" \
  --member="allUsers" \
  --role="roles/run.invoker" >/dev/null

echo "=== All services deployed ==="
echo ""
echo "Now set the service URLs on the gateway:"
echo "Run: ./set-gateway-urls.sh"
