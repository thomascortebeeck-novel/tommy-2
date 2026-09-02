#!/usr/bin/env bash
# Audit Secret Manager + Cloud Run IAM for kidsnovel-6080e.
# Run after: gcloud auth login thomas.cortebeeck@kids-novel.com
set -euo pipefail

PROJECT="${PROJECT:-kidsnovel-6080e}"
REGION="${REGION:-europe-west1}"
ACCOUNT="${ACCOUNT:-}"
OUT_DIR="${OUT_DIR:-.tmp-audit}"

# Locate gcloud (handles Windows .cmd shim)
GCLOUD="$(command -v gcloud || true)"
if [[ -z "$GCLOUD" ]]; then
  for cand in \
    "/c/Program Files (x86)/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd" \
    "/c/Users/$USER/AppData/Local/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd" \
    "$HOME/google-cloud-sdk/bin/gcloud"; do
    [[ -x "$cand" ]] && GCLOUD="$cand" && break
  done
fi
[[ -z "$GCLOUD" ]] && { echo "gcloud not found" >&2; exit 1; }
[[ -n "$ACCOUNT" ]] && AUTH=(--account="$ACCOUNT") || AUTH=()

mkdir -p "$OUT_DIR"
echo "▶ Project: $PROJECT"
echo "▶ Output: $OUT_DIR/"

# ─── 1. Secrets inventory ─────────────────────────────────────────────────
echo "▶ [1/5] Secrets list…"
"$GCLOUD" secrets list \
  --project="$PROJECT" "${AUTH[@]}" \
  --format="json" >"$OUT_DIR/secrets.json"
echo "  • $(jq -r 'length' "$OUT_DIR/secrets.json") secrets found"

# ─── 2. Per-secret access policy ──────────────────────────────────────────
echo "▶ [2/5] Per-secret IAM policy…"
> "$OUT_DIR/secret-access.tsv"
echo -e "SECRET\tMEMBER\tROLE" >> "$OUT_DIR/secret-access.tsv"
jq -r '.[].name | split("/") | last' "$OUT_DIR/secrets.json" | while read -r SECRET; do
  POLICY=$("$GCLOUD" secrets get-iam-policy "$SECRET" --project="$PROJECT" "${AUTH[@]}" --format=json 2>/dev/null || echo "{}")
  echo "$POLICY" | jq -r --arg s "$SECRET" '.bindings[]? | .role as $r | .members[]? | [$s, ., $r] | @tsv' >> "$OUT_DIR/secret-access.tsv"
done
echo "  • $(( $(wc -l < "$OUT_DIR/secret-access.tsv") - 1 )) bindings captured"

# ─── 3. Cloud Run runtime SA per service ──────────────────────────────────
echo "▶ [3/5] Cloud Run services + runtime SAs…"
"$GCLOUD" run services list \
  --project="$PROJECT" "${AUTH[@]}" --region="$REGION" \
  --format="json" >"$OUT_DIR/run-services.json"
jq -r '.[] | [.metadata.name, (.spec.template.spec.serviceAccountName // "<DEFAULT-COMPUTE-SA>"), .status.url] | @tsv' "$OUT_DIR/run-services.json" \
  | column -t -s $'\t' > "$OUT_DIR/run-services.txt"
cat "$OUT_DIR/run-services.txt"

# ─── 4. Project IAM with default-Compute-SA flagging ──────────────────────
echo "▶ [4/5] Project IAM policy…"
"$GCLOUD" projects get-iam-policy "$PROJECT" "${AUTH[@]}" --format=json >"$OUT_DIR/project-iam.json"

PROJECT_NUMBER=$("$GCLOUD" projects describe "$PROJECT" "${AUTH[@]}" --format='value(projectNumber)')
DEFAULT_COMPUTE_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
APP_ENGINE_SA="${PROJECT}@appspot.gserviceaccount.com"

echo "▶ [5/5] Flagging over-broad / default-SA bindings…"
{
  echo "=== Members with broad roles (Editor / Owner / *.admin) ==="
  jq -r --arg dca "serviceAccount:$DEFAULT_COMPUTE_SA" --arg aea "serviceAccount:$APP_ENGINE_SA" '
    .bindings[]
    | select(.role | test("roles/(owner|editor|.*\\.admin)$"))
    | .role as $r
    | .members[]
    | [$r, .] | @tsv
  ' "$OUT_DIR/project-iam.json" | sort | uniq

  echo ""
  echo "=== Default Compute / App Engine SA bindings (CRITICAL if present + used by Cloud Run) ==="
  jq -r --arg dca "serviceAccount:$DEFAULT_COMPUTE_SA" --arg aea "serviceAccount:$APP_ENGINE_SA" '
    .bindings[]
    | .role as $r
    | .members[]
    | select(. == $dca or . == $aea)
    | [$r, .] | @tsv
  ' "$OUT_DIR/project-iam.json" | sort | uniq

  echo ""
  echo "=== Cloud Run services running as DEFAULT Compute SA ==="
  jq -r --arg dca "$DEFAULT_COMPUTE_SA" '
    .[] | select((.spec.template.spec.serviceAccountName // "") == "" or .spec.template.spec.serviceAccountName == $dca)
    | "  • " + .metadata.name + "  →  " + (.spec.template.spec.serviceAccountName // "<DEFAULT>")
  ' "$OUT_DIR/run-services.json"
} > "$OUT_DIR/findings.txt"

cat "$OUT_DIR/findings.txt"

echo ""
echo "▶ Done. Detailed JSON in $OUT_DIR/"
echo "▶ Summary findings: $OUT_DIR/findings.txt"
