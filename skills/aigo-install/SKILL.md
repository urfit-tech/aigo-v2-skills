---
name: aigo-install
description: Install a self-hosted AI-GO control plane on a Linux server or an existing Kubernetes cluster. Use for authorized installation, local console access, node boot, usage manifests and cluster maintenance. Exclude hosted tenant sign-in and local CLI setup.
---

# Install AI-GO

For hosted tenant sign-in, use the client instead. For maintenance on an existing cluster, skip installation and go directly to the relevant section. If installation is complete and they need the first admin account, start at step 6.

For authorized operators only. Verify the internal executable with `aigo-install skills list --json`. It should list only `aigo-install`. Use `aigo-install skills show aigo-install` to read this guide offline. The separate `aigo` client handles API bootstrap, diagnostics and tenant operations.

## Install a control plane

1. Ask for the target environment before running anything:
   - Server address and SSH access (for `k3s` or `rke2`), or the kubeconfig context (for `existing`).
   - Base domain (for example `example.com`) and TLS choice: DNS-01 ACME (`--dns-provider` + `--acme-email`), an existing wildcard secret (`--tls-wildcard-secret-name`), self-signed TLS (`--self-signed-tls`), or no wildcard TLS (`--no-wildcard-tls`).
   - Whether external S3 backups (`--s3-endpoint`, `--s3-region`, `--s3-bucket`, `--s3-credentials-source`) or a private image pull secret are required.
2. Inspect the server or cluster first (read-only) and tell the person what you found.
3. Choose a private directory outside source control. For a new installation the examples use `./install-bundle`. For a reinstall, locate the original bundle (older installs may use `./aigo-install`) and use its path for **both** commands. Stop if you cannot identify the existing secrets. Preview only the chosen distribution.

   ```sh
   aigo-install install --distribution k3s --domain example.com --acme-email ops@example.com --dns-provider cloudflare --output-dir ./install-bundle --dry-run
   ```

   For an existing Kubernetes cluster with self-signed TLS, use this preview.

   ```sh
   aigo-install install --distribution existing --domain example.com --self-signed-tls --output-dir ./install-bundle --dry-run
   ```

4. Wait for an explicit yes. Run only the approved command from the same working directory, removing just `--dry-run`. For example, on K3s run

   ```sh
   aigo-install install --distribution k3s --domain example.com --acme-email ops@example.com --dns-provider cloudflare --output-dir ./install-bundle
   ```

   For the existing cluster example, run

   ```sh
   aigo-install install --distribution existing --domain example.com --self-signed-tls --output-dir ./install-bundle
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

## Other operator commands

Confirm the target and obtain approval before making changes. Use `aigo-install ui --offline --seed-demo` for a local demo or `aigo-install ui --context prod` for the confirmed cluster. Check `aigo-install boot --help` before preparing an image or starting a dedicated node with `aigo-install boot`. Use `aigo-install agent-usage-manifest` to print the usage service, network policy and RBAC manifests for review.

## Exporting and applying catalog templates and components on self-hosted clusters

Confirm the API origin, client identity with `aigo auth whoami`, project and matching Kubernetes context. Replace `prod` throughout. Stop if another controller manages the target and ask whether to update its source. Every raw Kubernetes write goes through one exported file, a server-side diff the person approves, and a server-side apply of that exact file.

1. Inspect catalog templates and their required inputs (`needsDomain`, `needsClusterIssuer`, `inputs`, and `requires`) before exporting instead of hand-writing manifests, Compose files, or Helm commands, and do not guess versions or input values:

   ```sh
   aigo templates list --json
   ```

   Ask the person for every required input (`--domain` when `needsDomain` is true, `--cluster-issuer` when `needsClusterIssuer` is true, and `--set name=value` for each required non-generated entry in `inputs`). `aigo templates export` validates required inputs up front and fails if a required domain or input is missing. Export once with all required flags and keep that single file because each export generates fresh random passwords:

   Use a new private directory. Keep only successful, nonempty exports. Stop on any failure and discard partial output. Reuse a previous export only after confirming its target and contents.

   ```sh
   umask 077
   aigo templates export wordpress --project shop --domain blog.example.com --cluster-issuer letsencrypt --set adminEmail=ops@example.com > wordpress.yaml
   ```

2. If the cluster lacks an infrastructure component listed in `requires`, ask which format fits the cluster (`helmchart` for K3s, RKE2, or clusters with `helm-controller`, `flux`, `argocd`, or `helm` for other clusters) and install that component first:

   ```sh
   aigo components export cert-manager --format helmchart > cert-manager.yaml
   ```

   The `helm` format outputs shell commands instead of Kubernetes objects. Show the complete script and run it only after a clear yes instead of steps 3 and 4.

   Keep the export's `Namespace` objects intact. Their `aigo.dev/platform: "true"` label tells AI-GO that the platform component lives there so project network policies allow communication, and their `pod-security.kubernetes.io/*` labels set the required Pod Security level. Never create a component's namespace manually with `kubectl create namespace` or hand-written YAML. If the namespace already exists, applying the export adds the labels to it.

   A component export can include custom resources whose CRDs are installed by that component's own chart (such as cert-manager `ClusterIssuer`). Until the chart is installed, `kubectl diff` and `kubectl apply` fail on those objects with "no matches for kind". Split such a file in two: run steps 3 to 5 on the cluster-known objects (`Namespace`, `HelmChart` or release, `Secret`) first, wait with `kubectl wait --for condition=established crd/<name> --context prod`, and then run steps 3 to 5 on the remaining custom resources.

3. Diff one file at a time using the confirmed context and matching field manager. Exit 0 means no changes. On exit 1, review the diff with the person without disclosing secrets and wait for a clear yes. Any other status is an error. Stop without applying.

   ```sh
   kubectl diff --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   kubectl diff --server-side --field-manager aigo --context prod -f cert-manager.yaml
   ```

4. Apply only the approved file with the same context and field manager. Repeat the diff and approval if the file or target changed.

   ```sh
   kubectl apply --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   kubectl apply --server-side --field-manager aigo --context prod -f cert-manager.yaml
   ```

   `--field-manager aigo-catalog` matches AI-GO's field ownership for Catalog v3 application templates so AI-GO can later plan and apply template upgrades without conflicts; preserve template metadata (`templates.aigo.dev/*`, `app.kubernetes.io/instance`, `app.kubernetes.io/version`). `--field-manager aigo` matches AI-GO's field ownership for cluster infrastructure components so AI-GO can later manage or remove them; preserve component metadata (`catalog.aigo.dev/*`, `app.kubernetes.io/managed-by: aigo`). If apply reports a field conflict, another manager owns that field: stop and ask, and never pass `--force-conflicts` on your own.

5. Re-run diagnostics and report the results:

   ```sh
   aigo doctor --context prod --output json
   ```

To update something you deployed from a file, edit that same file and repeat steps 3 to 5.

To change an existing object you did not deploy, patch only the fields you intend to change. Show the person the patch and the server dry run, and only after their yes run the same command without `--dry-run`:

```sh
kubectl patch deployment api --namespace shop --context prod --patch-file api-patch.yaml --dry-run=server -o yaml
```

A patch preserves omitted fields, though list handling depends on resource type. Built-in kinds such as `Deployment` use strategic merge patch and merge `containers`, `env`, and `ports` by name. Custom resources accept only `--type merge` (which replaces any list included in the patch, so supply the full list) or `--type json` (to edit one list element). Never apply a partial file with `kubectl apply --server-side`, because server-side apply removes fields previously owned by that manager and omitted from the file.
