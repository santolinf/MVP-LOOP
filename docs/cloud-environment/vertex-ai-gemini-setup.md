# Switching on Gemini CV extraction (Vertex AI) on the DEV VM

> Phase 4A.2, [ADR 0014](../design-and-planning/adr/0014-ai-providers-for-cv-extraction.md). Written 22 Nov 2026.
> Nothing here has been run yet: the code, Terraform and compose changes are in the repo, but the Terraform has **not**
> been applied and `LLM_PROVIDER` is still `mock` everywhere. Treat the checks in section 5 as the first real test.

## 0. Before you start (the gate)

Vertex AI Gemini in `europe-west2` for CV text is approved (ADR 0014, 28 Nov 2026), so `LLM_PROVIDER=vertex` may be used
for real contractor CVs. For first checks use the synthetic fixtures in `apps/api/test/fixtures/cv/` ("Morgan
Testcase"), which contain no personal data.

You need: owner or editor on the GCP project (`<your-project-id>`, region `europe-west2`), Terraform, and `gcloud`
logged in with `gcloud auth application-default login`.

## 1. Apply the Terraform (enables the API and the VM's role)

The change adds `aiplatform.googleapis.com` to the enabled APIs and binds `roles/aiplatform.user` to the VM's service
account (`infra/terraform/gcp/main.tf`, `iam.tf`). It also renames the service account's display name from "(no roles)".

```powershell
cd infra/terraform/gcp
terraform init
terraform plan
```

Read the plan. Expected: **create** `google_project_service.this["aiplatform.googleapis.com"]` and
`google_project_iam_member.vm_vertex`, and **update in place** the service account display name. Nothing should be
destroyed or recreated (in particular, not the VM). If it wants to replace the VM, stop and ask.

```powershell
terraform apply
```

Rollback: remove the IAM binding with `terraform destroy -target google_project_iam_member.vm_vertex`, or delete the
resource block and apply.

## 2. Check the VM can get a token and reach Vertex

```bash
gcloud compute ssh loop-dev --zone europe-west2-a --tunnel-through-iap
```

On the VM, ask the metadata server for a token (prints the token length only, not the token):

```bash
curl -s -H "Metadata-Flavor: Google" \
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" | wc -c
```

Then confirm the app container can reach it too (Docker's default bridge can):

```bash
docker compose -f docker-compose.vm-dev.yml --env-file .env.vm-dev exec app \
  node -e "fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',{headers:{'Metadata-Flavor':'Google'}}).then(r=>console.log(r.status))"
```

Expect `200`. If it fails, see Troubleshooting.

## 3. Turn it on

On the VM, edit `.env.vm-dev` (the compose file already passes these through, defaulting to `mock`):

```bash
LLM_PROVIDER=vertex
VERTEX_PROJECT=<your-project-id>
# VERTEX_LOCATION=europe-west2   # default; production refuses anything else
# VERTEX_MODEL=gemini-3.5-flash  # default; see section 6
```

Restart only the app:

```bash
docker compose -f docker-compose.vm-dev.yml --env-file .env.vm-dev up -d app
```

## 4. Try it with a synthetic CV only

Through the join journey (or the API) upload `cv-text.pdf` from `apps/api/test/fixtures/cv/`. Then read the run, status
and field count only (not the field content):

```bash
source .env.vm-dev   # brings POSTGRES_USER and POSTGRES_DB into this shell
cat > /tmp/runs.sql <<'SQL'
select status, error, jsonb_array_length(coalesce(fields, '[]'::jsonb)) as nfields
from "ExtractionRun" order by "createdAt" desc limit 3;
SQL
docker compose -f docker-compose.vm-dev.yml --env-file .env.vm-dev exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < /tmp/runs.sql
```

Expected: `READY` with `error` empty and `nfields` > 0; the AI profile review page shows fields with their source excerpts.
In the app log you should see `vertex extraction finished` with a duration and token counts, and no CV text:

```bash
docker compose -f docker-compose.vm-dev.yml --env-file .env.vm-dev logs app | grep -E "vertex|cv text"
docker compose -f docker-compose.vm-dev.yml --env-file .env.vm-dev logs app | grep -c -E "ZEBRA7Q2|Morgan"   # expect 0
```

## 5. What failures look like

| Symptom | Likely cause |
| --- | --- |
| Run `PENDING` for a while, then `COULD_NOT_READ` / `RETRIES_EXHAUSTED` | Vertex calls keep failing. Check the log for `vertex request failed` and its HTTP status. |
| `vertex: HTTP 403` | The VM service account lacks `roles/aiplatform.user`, or the API is not enabled yet (it can take a few minutes after apply). |
| `vertex: HTTP 404` | Wrong `VERTEX_MODEL` or `VERTEX_LOCATION` (the model may not be offered in `europe-west2`). |
| `vertex: HTTP 429` | Quota. Retries back off; request more quota if it persists. |
| `vertex: timeout` | Slow model or long CV. The run ends as "took too long" and the contractor can retry or continue manually. Check `durationMs` in the `vertex extraction finished` lines (or the harness timing summary) before raising `VERTEX_TIMEOUT_MS` (default 45000) or `EXTRACTION_DEADLINE_MS` (default 90000). |
| `vertex: metadata token HTTP ...` | The container cannot reach the metadata server (section 2). |
| `COULD_NOT_READ` / `NO_FIELDS` | The model returned nothing that survived the evidence check. Expected for a CV with no usable text. |
| App will not start: `VERTEX_PROJECT is required` | `LLM_PROVIDER=vertex` without `VERTEX_PROJECT`. |

## 6. Open items before this is more than a smoke test

- **Pin the model.** On 2 Dec 2026 `gemini-2.5-flash` was listed for `europe-west2` but returned 404 for this project;
  `gemini-3.5-flash` and `gemini-4-argon` answered. The default is `gemini-3.5-flash`. Confirm that choice (cost, accuracy
  from the evaluation set) and pin an exact version (`TODO(spec)` in `apps/api/src/config/index.ts`). To list what a
  region offers: `GET https://europe-west2-aiplatform.googleapis.com/v1beta1/publishers/google/models` with
  `Authorization: Bearer $(gcloud auth print-access-token)` and `x-goog-user-project: <project>`.
- **Request shape verified once.** The provider's real request (structured output with an enum key) was accepted by
  `gemini-3.5-flash` in `europe-west2` for the synthetic `cv-text.pdf`: 15 evidenced fields in about 6 s.
- **Accuracy and `EXTRACTION_MIN_CONFIDENCE`.** Needs the 30-50 CV evaluation set from 4A.0; do not tune on guesses.
- **Field list** still the Phase 4 one; align with the V33 AI profile review (`TODO(spec)`).
- **Cost and quota.** Set a budget alert on the project (a budget exists if `billing_account_id` was set in Terraform).

## 7. Turning it off again

Set `LLM_PROVIDER=mock` (or remove the line) in `.env.vm-dev` and run `up -d app`. Runs already stored are unaffected.
