---
name: aigo
description: Plan AI-GO browser or desktop automation, share Bot computers, or use the aigo client to sign in, list projects, download Worker files, deploy or remove workloads, inspect logs, and open verified tunnels.
---

# AI-GO tenant workflows

Get explicit approval before each mutation.

## Plan browser or desktop automation

For planning alone, no login or CLI command is needed. Check whose account the job needs, whether someone must interact with the screen, when it runs and who else should have access.

- Use a personal computer for local files, an existing browser sign-in or a desktop application. Keep it awake, online and signed in.
- Choose a Box for a separate Linux desktop. Sign in there with a dedicated account. Pausing it stops work. Before relying on Chromium, test a blank page. If the cluster denies its sandbox, leave the sandbox enabled and use a supported computer or an approved API.
- Choose an App for unattended work against an authorized API. Use a Worker schedule or a container CronJob with scoped service credentials. Apps do not inherit browser sign-ins. Limit parallel work and make retries safe.

For either computer, schedule Bot triggers only when it can run. Stagger jobs that need the same display and check member limits. Check run history and test how failures and missed runs reach the operator.

Have the person handle verification or two-factor prompts on their trusted screen. Never collect passwords, verification codes or browser cookies. If each run needs approval, plan for human participation.

In Settings → Computers → Manage access, grant Use only to trusted people. Sharing can expose files, signed-in accounts and subscription usage across chats. Everyone includes future teammates. Members can start a new chat with the shared runtime. Adding a person to a chat can also grant computer access after confirmation. Removing them from the chat leaves that access in place. To revoke it, turn off team-wide access, keep the intended members and set that person to No access.

## Before using the control plane

1. Set the confirmed control plane origin in every shell or CI job. Replace the example below. In PowerShell on Windows x64, replace the `export` line with `$env:AIGO_API_URL = 'https://team.example.com'`.

   ```sh
   export AIGO_API_URL='https://team.example.com'
   ```

2. Verify that the CLI lists only `aigo`, then check the signed-in tenant, identity and roles.

   ```sh
   aigo skills list --json
   aigo auth whoami
   ```

   If the CLI is missing or incompatible, stop and confirm the v2 executable path. If sign-in is required, have the person set the same console URL in their own terminal. For a passkey, ask them to run:

   ```sh
   aigo login --passkey --email dev@example.com
   ```

   The person enters the terminal code on their console, checks the tenant and email, and approves with their passkey within five minutes. On Windows, open the printed link manually. On macOS and Linux, `--no-browser` skips automatic opening. If the option or endpoint is unavailable, check the CLI and server versions. For password sign-in, use `aigo login --email dev@example.com` instead. Never collect passwords, verification codes, links or tokens.

   Repeat `aigo auth whoami` and stop if `tenant_id`, `principal_id` or `roles` differ from expectations. An existing `AIGO_TOKEN` takes precedence over saved credentials.

3. High-privilege actions (`aigo pull`, `aigo connect`, `aigo ports open`, `aigo ports close`, `aigo billing set-cap`, secret reveals) require AAL3 passkey verification. Start step-up and let the person complete passkey approval on their own device:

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

To open an AAL3-verified tunnel to an internal database or service:

```sh
aigo connect --project shop --target postgres --port 5432 --listen 127.0.0.1:15432 --step-up
```

Without `--listen`, the command only prints connection details.

## Download deployed Worker files

Use a personal session with View, Deploy and ReadSecret on the project. Complete passkey step-up first. Wait for any rollout to finish, then choose a new directory. The default is the Worker name in the current directory.

```sh
aigo pull --project shop --worker inventory --outdir ./inventory-copy
```

Pull writes the deployed files and the current `wrangler.toml` without executing code or overwriting an existing path. The manifest can change independently of the bundle. Pull cannot recover original source files omitted from the deployment. Project secrets stay on the platform, but files may contain hardcoded values. Review the files before running or sharing them. Check routes, access controls and `--secret` names before proposing a redeploy.

For a Worker group, keep the downloaded files for inspection. The merged manifest cannot reproduce the original bindings. Both deploy and dry-run stop before building. Use the original project and pass `-c` for each manifest, primary Worker first.

## Control plane deployments (plan -> apply)

Control plane writes follow `Read Live -> Pure Plan -> Dry-Run -> Guarded Apply`. API mutations (`POST /api/v1/projects/{project}/plan` followed by `POST /api/v1/projects/{project}/apply` with the returned `plan_token`) compute exact diffs, warnings, and risk before applying. Always show planned changes, warnings, and risk to the person and wait for a clear yes before deploying.

Use `aigo dev -c wrangler.toml` for local development. To inspect a project's current state, run `aigo deploy --project shop --export-blueprint`. The deployment commands below apply changes immediately. Choose only the approved command.

### Build a Container Service from source

Free (`cloud_saas`) disables Service builds, including Git builds. Dedicated (`managed_dedicated`) supports builds. For `self_hosted`, confirm persistent object storage before uploading a directory. If builds are unavailable, check whether the tenant and project permit a prebuilt image.

Each `aigo up` uploads the directory and replaces the build configuration. It preserves runtime environment variables and Secret references. It omits `build_secret_keys`, which allows all project build keys. If the build must use only some keys or none, stop before upload and use a deployment path that enforces that selection.

Match the existing port and repeat any `--context-dir` and `--dockerfile` on every run. Omitting `--dockerfile` selects Railpack even if a Dockerfile exists. Omit `--route-host` to preserve routes. A new Service starts without a public route.

```sh
aigo up . --project shop --service web --port 8080 --dockerfile Dockerfile
aigo git builds --project shop --service web
```

Match the service's `build_id` in `build_runs` to the same ID in `items`. Require `status: succeeded` and `auto_deployed: true` to confirm the deployment write. Otherwise check `error_summary` and the Builds tab. Do not resubmit an uncertain write. Verify ready replicas and the expected route separately.

### Deploy a container image, Compose stack, Blueprint, or local Worker

For a Worker, omit `--secret` to preserve the existing references, repeat it for the complete replacement set, or use `--clear-secret-refs` to remove them all. Pass key names only.

```sh
aigo deploy --project shop --service api --image ghcr.io/org/api:1.2.0 --port 8080 --replicas 2
aigo deploy --project shop --compose docker-compose.yaml
aigo deploy --project shop --blueprint aigo.toml
aigo deploy --project shop -c wrangler.toml
```

After deployment, check `aigo logs` for the approved project and service. To read this guide offline, run `aigo skills show aigo`.

## Remove one workload

Confirm the project ID, kind and deployed name. Preview the deletion without applying it.

```sh
aigo delete worker edge --project shop
```

Show the changes, affected routes, warnings and risk. Stop for explicit approval. Only then repeat the command with `--apply` to create and apply a fresh plan. The other kinds are `service`, `database` and `cron_job`. Deleting a database can cause data loss.

## Stop and ask

- Missing versions, input values, domains, replica counts, storage sizes or target project.
- Any plan that deletes a resource, scales to zero, removes a domain or opens a public L4 port. State clearly what will be affected or lost.
- Any Secret value or bearer token: never print, log, or paste plaintext secrets. Reference Secret key names only.
- Any error you cannot explain from its message: quote the exact error and stop.
