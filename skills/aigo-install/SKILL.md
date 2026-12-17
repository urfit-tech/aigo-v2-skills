---
name: aigo-install
description: Install a self-hosted AI-GO control plane on a Linux server or an existing Kubernetes cluster. Use for server installation and bootstrap. Exclude hosted tenant sign-in and local CLI setup.
---

# Install AI-GO

Confirm the person intends to run their own control plane. If they already have a hosted tenant URL, stop here and help them connect the CLI to that tenant. Use `aigo install` to generate installation manifests and scripts for self-hosted deployments.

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
6. Verify control plane and cluster readiness with bounded-timeout diagnostics:

   ```sh
   aigo doctor --context prod --output text
   ```

7. Once the control plane is reachable, guide the person through bootstrapping the first tenant and admin account (using their chosen email, tenant name, and bootstrap token):

   ```sh
   aigo bootstrap --email admin@example.com --tenant-name acme --save
   ```

## What stays with the person

- Provisioning and paying for the server or cloud infrastructure.
- Configuring public DNS records for their own domain.
- Registering passkeys on their own device and keeping passwords, bootstrap tokens, and API credentials private.

After installation completes, use the `aigo` skill to deploy services, inspect logs, manage templates and components, and run ongoing diagnostics.
