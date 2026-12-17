---
name: aigo-install
description: Install a self-hosted AI-GO control plane on a Linux server or an existing Kubernetes cluster. Use for server installation and bootstrap. Exclude hosted tenant sign-in and local CLI setup.
---

# Install AI-GO

Confirm the person intends to run their own control plane. If they already have a hosted tenant URL, stop here and help them connect the CLI to that tenant. If installation is complete and they need the first admin account, start at step 6.

## How to work

1. Ask for the target environment before running anything:
   - Server address and SSH access (for `k3s` or `rke2`), or the kubeconfig context (for `existing`).
   - Base domain (for example `example.com`) and TLS choice: DNS-01 ACME (`--dns-provider` + `--acme-email`), an existing wildcard secret (`--tls-wildcard-secret-name`), self-signed TLS (`--self-signed-tls`), or no wildcard TLS (`--no-wildcard-tls`).
   - Whether external S3 backups (`--s3-endpoint`, `--s3-region`, `--s3-bucket`, `--s3-credentials-source`) or a private image pull secret are required.
2. Inspect the server or cluster first (read-only) and tell the person what you found.
3. Preview the generated bundle with `--dry-run` before writing files or applying changes:

   ```sh
   aigo install --distribution k3s --domain example.com --acme-email ops@example.com --dns-provider cloudflare --dry-run
   ```

4. Wait for an explicit yes, then generate the install bundle to disk:

   ```sh
   aigo install --distribution k3s --domain example.com --acme-email ops@example.com --dns-provider cloudflare --output-dir ./aigo-install
   ```

   For an existing Kubernetes cluster:

   ```sh
   aigo install --distribution existing --domain example.com --self-signed-tls --output-dir ./aigo-install
   ```

5. Review the generated `install.sh` and manifests with the person before running the installer. Never rotate existing secrets (`--rotate-secrets`) without explicit confirmation.
6. Confirm the newly installed control plane origin and the cluster context separately. Replace both example values. Keep the same `AIGO_API_URL` for diagnostics and bootstrap. Repeat the export in any new shell. The Kubernetes context alone does not select the API.

   ```sh
   export AIGO_API_URL='https://team.example.com'
   aigo doctor --context prod --output text
   curl -qfsS "$AIGO_API_URL/api/v1/system/mode"
   ```

7. Check that the response shows `mode` set to `self_hosted` and `needs_bootstrap` set to `true`. Stop if either value is missing or different. Get approval before creating the first tenant and admin. Have the person use the same origin in their own terminal and supply their chosen email, tenant name and private bootstrap token.

   ```sh
   aigo bootstrap --email admin@example.com --tenant-name acme --save
   aigo auth whoami
   ```

   Verify `tenant_id`, `principal_id` and `roles` before any further changes. Stop on a mismatch.

## What stays with the person

- Provisioning and paying for the server or cloud infrastructure.
- Configuring public DNS records for their own domain.
- Registering passkeys on their own device and keeping passwords, bootstrap tokens, and API credentials private.

After installation completes, use the `aigo` skill to deploy services, inspect logs, manage templates and components, and run ongoing diagnostics.
