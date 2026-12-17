---
name: aigo
description: Operate AI-GO with the aigo CLI and kubectl. Use for cluster diagnostics, service deployments, tunnels, and applying exported catalog templates or infrastructure components.
---

# AI-GO Operations

AI-GO manages tenant workloads and self-hosted clusters. Every project maps to an isolated Kubernetes namespace. You act with the person's own CLI session and kubeconfig rights, so every mutation requires their explicit approval.

## Before anything

1. Ask which control plane URL (`--api-url` or `AIGO_API_URL`) to target. On a self-hosted cluster, also ask for the kubeconfig context (`--context`) and pass it to `kubectl` and `aigo doctor` commands that inspect the cluster. A hosted tenant has no kubeconfig: do not ask for one, and run `aigo doctor` without `--context`. Its cluster checks are then reported as skipped, which is expected.
2. Check CLI version, active authentication state, and control plane plus cluster health:

   ```sh
   aigo --version
   aigo auth whoami
   aigo doctor --context prod --output json
   ```

   On a hosted tenant, leave out `--context prod` from the last command. If the computer has no `aigo` CLI yet, or sign-in fails, follow the `aigo-getting-started` skill first.

   If `aigo doctor` reports a failure or warning, explain the plain-language summary and next-step hint before proceeding.
3. If no valid CLI session exists, sign in (saved credentials use `0600` file permissions):

   ```sh
   aigo login --email dev@example.com --save
   ```

4. High-privilege actions (`aigo connect`, `aigo ports open`, `aigo ports close`, `aigo billing set-cap`, secret reveals) require AAL3 passkey verification. Start step-up and let the person complete passkey approval on their own device:

   ```sh
   aigo auth step-up
   ```

## Reading and diagnostics

Read freely with read-only commands before proposing changes:

```sh
aigo doctor --context prod --output text
aigo logs --project shop --service api --tail 100 --timestamps
aigo logs --project shop --service api --follow
aigo ports list --project shop
aigo git builds --project shop --service api
aigo templates list
aigo components list
aigo marketplace list
aigo billing status
```

To inspect the cluster in the embedded local web console:

```sh
aigo ui --context prod
```

To open an AAL3-verified tunnel to an internal database or service:

```sh
aigo connect --project shop --target postgres --port 5432 --step-up
```

For raw Kubernetes inspection, use read-only `kubectl get`, `kubectl describe`, and `kubectl logs --context <context>`.

## Control plane deployments (plan -> apply)

Control plane writes follow `Read Live -> Pure Plan -> Dry-Run -> Guarded Apply`. API mutations (`POST /api/v1/projects/{project}/plan` followed by `POST /api/v1/projects/{project}/apply` with the returned `plan_token`) compute exact diffs, warnings, and risk before applying. Always show planned changes, warnings, and risk to the person and wait for a clear yes before deploying.

Common deployment commands:

- Pack a local directory and deploy it as a Container Service:

  ```sh
  aigo up . --project shop --service web --port 8080
  ```

- Deploy a container image, Compose stack, Blueprint, or local Worker:

  ```sh
  aigo deploy --project shop --service api --image ghcr.io/org/api:1.2.0 --port 8080 --replicas 2 --route-host api.example.com
  aigo deploy --project shop --compose docker-compose.yaml
  aigo deploy --project shop --blueprint aigo.toml
  aigo deploy --project shop --export-blueprint
  aigo dev --manifest wrangler.toml
  ```

After applying a deployment, verify health and logs with `aigo doctor` and `aigo logs`.

## Exporting and applying catalog templates and components

Every raw Kubernetes write goes through one exported file, a server-side diff the person approves, and a server-side apply of that exact file.

1. Inspect catalog templates and their required inputs (`needsDomain`, `needsClusterIssuer`, `inputs`, and `requires`) before exporting instead of hand-writing manifests, Compose files, or Helm commands, and do not guess versions or input values:

   ```sh
   aigo templates list --json
   ```

   Ask the person for every required input (`--domain` when `needsDomain` is true, `--cluster-issuer` when `needsClusterIssuer` is true, and `--set name=value` for each required non-generated entry in `inputs`). `aigo templates export` validates required inputs up front and fails if a required domain or input is missing. Export once with all required flags and keep that single file because each export generates fresh random passwords:

   ```sh
   aigo templates export wordpress --project shop --domain blog.example.com --cluster-issuer letsencrypt --set adminEmail=ops@example.com > wordpress.yaml
   ```

2. If the cluster lacks an infrastructure component listed in `requires`, ask which format fits the cluster (`helmchart` for K3s, RKE2, or clusters with `helm-controller`, `flux`, `argocd`, or `helm` for other clusters) and install that component first:

   ```sh
   aigo components export cert-manager --format helmchart > cert-manager.yaml
   ```

   The `helm` format outputs shell commands instead of Kubernetes objects. Show the complete script and run it only after a clear yes instead of steps 3 and 4.

   Keep the export's `Namespace` objects intact. Their `aigo.dev/platform: "true"` label tells AI-GO that the platform component lives there so project network policies allow communication, and their `pod-security.kubernetes.io/*` labels set the required Pod Security level. Never create a component's namespace manually with `kubectl create namespace` or hand-written YAML. If the namespace already exists, applying the export adds the labels to it.

   A component export can include custom resources whose CRDs are installed by that component's own chart (such as cert-manager `ClusterIssuer`). Until the chart is installed, `kubectl diff` and `kubectl apply` fail on those objects with "no matches for kind". Split such a file in two: run steps 3 to 5 on the cluster-known objects (`Namespace`, `HelmChart` or release, `Secret`) first, wait with `kubectl wait --for condition=established crd/<name> --context prod`, and then run steps 3 to 5 on the remaining custom resources.

3. Show the person the full diff and wait for a clear yes. Use `--field-manager aigo-catalog` for exported Catalog v3 templates (`wordpress.yaml`) and `--field-manager aigo` for exported infrastructure components (`cert-manager.yaml`):

   ```sh
   kubectl diff --server-side --field-manager aigo-catalog --context prod -f wordpress.yaml
   kubectl diff --server-side --field-manager aigo --context prod -f cert-manager.yaml
   ```

4. Apply that exact file with the matching field manager:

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

- Any choice the person has not made: versions, input values, domains, replica counts, storage sizes, target project, or kubeconfig context.
- Any plan or diff that deletes an object, scales to zero, removes a domain, opens a public L4 port, or clears protection finalizers. State clearly what will be affected or lost.
- Any object whose `metadata.managedFields` names Helm, Argo CD, or Flux: those controllers reconcile over direct edits. Ask whether to update the upstream chart or GitOps source instead.
- Any Secret value or bearer token: never print, log, or paste plaintext secrets. Reference Secret key names only.
- Any error you cannot explain from its message: quote the exact error and stop.
