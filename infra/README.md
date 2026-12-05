# infra

Infrastructure for LOOP. The application is cloud-agnostic (CLAUDE.md rule 14): it needs an S3-compatible bucket, a
scanner that honours `POST /scan`, SMTP, and a Postgres database. Nothing here is required by the app code; it is one
way of providing those things.

| Path | Provider-specific? | What it is |
| --- | --- | --- |
| [clamav-scanner/](clamav-scanner/) | No | Reference malware scanner (clamd + freshclam + HTTP front). Runs on any container platform. |
| [minio/](minio/) | No | S3-compatible storage image used by the dev and DEV-VM compose files. |
| [terraform/](terraform/README.md) | Yes, one folder per provider | Infrastructure as code. `terraform/gcp/` is the MVP target (Google Cloud, `europe-west2`). |

## Adding another cloud provider

1. Create `terraform/<provider>/` with its own `versions.tf`, `variables.tf`, `main.tf`, `outputs.tf` and a
   `terraform.tfvars.example`. Do not share state or modules across providers until a second one is actually applied.
2. Provide only what the app's interfaces need (storage, scanner, SMTP relay or provider, Postgres, secret store).
   Application behaviour must not change per provider: if it would, the app is leaking a provider and that is a bug.
3. Put provider recipes in `docs/cloud-environment/` and keep provider names out of `apps/` and `packages/`.
4. Verify storage with the conformance suite and the scanner with its contract test
   ([deploy-storage-and-scanning.md](../docs/cloud-environment/deploy-storage-and-scanning.md)).
