---
name: aigo
description: Operate AI-GO with the aigo CLI and kubectl. Use for project discovery, workload deployment and removal, cluster diagnostics, tunnels, and applying exported catalog templates or infrastructure components.
---

# AI-GO Operations

AI-GO manages tenant workloads and self-hosted clusters. Every project maps to an isolated Kubernetes namespace. Get explicit approval before each mutation.

## Before anything

1. Confirm the control plane origin. Replace the example URL and export it for the whole operation, including login, deployment and logs. Repeat in every new shell or CI job. A single `--api-url` flag only affects that invocation.

   ```sh
   export AIGO_API_URL='https://team.example.com'
   ```

   If the deployment type is unclear, check `$AIGO_API_URL/api/v1/system/mode`. Stop if the response does not identify a supported mode.
2. Verify that the CLI lists both `aigo` and `aigo-install`, then check the signed-in tenant, identity and roles.

   ```sh
   aigo skills list --json
   aigo auth whoami
   ```

   If the CLI is missing or incompatible, stop and confirm the v2 executable path. If sign-in is required, have the person set the same URL in their terminal and run the command below. Repeat `aigo auth whoami` and stop if `tenant_id`, `principal_id` or `roles` differ from expectations. Never collect passwords or reset codes.

   ```sh
   aigo login --email dev@example.com --save
   ```

3. For hosted tenants (`cloud_saas` or `managed_dedicated`), use control plane commands only. Skip all Kubernetes steps and never request kubeconfig. For `self_hosted`, confirm the kubeconfig context only when cluster access is needed.
4. High-privilege actions (`aigo connect`, `aigo ports open`, `aigo ports close`, `aigo billing set-cap`, secret reveals) require AAL3 passkey verification. Start step-up and let the person complete passkey approval on their own device:

   ```sh
   aigo auth step-up
   ```

## Reading and diagnostics

Run `aigo projects list` to find visible projects. Use the first column as `--project`. With `--json`, use `id` and show the optional `display_name` to help identify the project. Ask if the intended project is unclear.

```sh
aigo projects list --json
aigo logs --project shop --service api --tail 100 --timestamps
aigo logs --project shop --service api --follow
aigo ports list --project shop
aigo git builds --project shop --service api
aigo templates list
aigo components list
aigo marketplace list
aigo billing status
```

For hosted diagnostics, use `aigo doctor --output json` only in an environment without a default Kubernetes connection. Even without `--context` the CLI can use local cluster settings. Skipped cluster checks are expected on a hosted tenant.

For self-hosted cluster diagnostics or the local web console, replace `prod` with the confirmed context. Explain warnings and failures before making changes.

```sh
aigo doctor --context prod --output json
aigo ui --context prod
```

To open an AAL3-verified tunnel to an internal database or service:

```sh
aigo connect --project shop --target postgres --port 5432 --step-up
```

For self-hosted Kubernetes inspection, pass the confirmed `--context` to each read-only `kubectl get`, `kubectl describe` or `kubectl logs` command.

## Control plane deployments (plan -> apply)

Control plane writes follow `Read Live -> Pure Plan -> Dry-Run -> Guarded Apply`. API mutations (`POST /api/v1/projects/{project}/plan` followed by `POST /api/v1/projects/{project}/apply` with the returned `plan_token`) compute exact diffs, warnings, and risk before applying. Always show planned changes, warnings, and risk to the person and wait for a clear yes before deploying.

Use `aigo dev -c wrangler.toml` for local development. To inspect a project's current state, run `aigo deploy --project shop --export-blueprint`. The deployment commands below apply changes immediately. Choose only the approved command.

- Pack a local directory and deploy it as a Container Service:

  ```sh
  aigo up . --project shop --service web --port 8080
  ```

- Deploy a container image, Compose stack, Blueprint, or local Worker:

  ```sh
  aigo deploy --project shop --service api --image ghcr.io/org/api:1.2.0 --port 8080 --replicas 2 --route-host api.example.com
  aigo deploy --project shop --compose docker-compose.yaml
  aigo deploy --project shop --blueprint aigo.toml
  aigo deploy --project shop -c wrangler.toml
  ```

After deployment, check `aigo logs` and use the diagnostics appropriate to the deployment mode.

## Remove one workload

Confirm the project ID, kind and deployed name. Preview the deletion without applying it.

```sh
aigo delete worker edge --project shop
```

Show the changes, affected routes, warnings and risk. Stop for explicit approval. Only then repeat the command with `--apply` to create and apply a fresh plan. The other kinds are `service`, `database` and `cron_job`. Deleting a database can cause data loss.

## Exporting and applying catalog templates and components on self-hosted clusters

Every raw Kubernetes write goes through one exported file, a server-side diff the person approves, and a server-side apply of that exact file.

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

## Embedded skill commands

Any user or agent with the `aigo` binary can list or print these embedded skill instructions directly:

```sh
aigo skills list
aigo skills show aigo
aigo skills show aigo-install
```

## Stop and ask

- Missing versions, input values, domains, replica counts, storage sizes, target project or, for self-hosted cluster operations, kubeconfig context.
- Any plan or diff that deletes an object, scales to zero, removes a domain, opens a public L4 port, or clears protection finalizers. State clearly what will be affected or lost.
- Any object whose `metadata.managedFields` names Helm, Argo CD, or Flux: those controllers reconcile over direct edits. Ask whether to update the upstream chart or GitOps source instead.
- Any Secret value or bearer token: never print, log, or paste plaintext secrets. Reference Secret key names only.
- Any error you cannot explain from its message: quote the exact error and stop.
