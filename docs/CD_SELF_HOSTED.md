# Self-Hosted CD on the Tailscale Server

Status: draft. The server is currently offline, so this workflow has not been executed yet.

## Architecture

```text
PR / branch push
  -> GitHub-hosted CI
     -> typecheck, tests, eval inventory, lint, build
     -> scraper filing parser tests

merge to main
  -> self-hosted GitHub Actions runner on the Linux server (Tailscale)
     -> checkout (clean: false)
     -> podman build linux/amd64, tag = commit SHA
     -> backup durable data
     -> recreate the Podman pod with the new images
     -> wait for /api/health
     -> write deploy state
     -> on failure: roll back to the previous image tags
```

The CD workflow is `.github/workflows/cd.yml`.
The server-side deploy logic is `deploy/podman/release.sh`.

## Assumptions

- Server: Linux x86_64, Podman, systemd, Tailscale, git, curl.
- The GitHub runner runs as a dedicated user, for example `gh-runner`.
- The runner workspace is stable and holds the production `.env` and `data/`.
- Cloudflare Tunnel is still configured through `TUNNEL_TOKEN` in `.env`.
- The repository is `hiiamanop/Telaah-AI`.

## 1. Runner setup

Install a self-hosted runner on the server with the custom label `telaah`.

```bash
sudo useradd -m -s /bin/bash gh-runner
sudo su - gh-runner

mkdir -p ~/actions-runner
cd ~/actions-runner

RUNNER_VERSION=<latest-runner-version>
curl -fL -o actions-runner-linux-x64.tar.gz \
  "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-x64-${RUNNER_VERSION}.tar.gz"
tar xzf actions-runner-linux-x64.tar.gz

./config.sh \
  --url https://github.com/hiiamanop/Telaah-AI \
  --token <RUNNER_REGISTRATION_TOKEN> \
  --name telaah-prod \
  --labels telaah \
  --work /home/gh-runner/actions-runner/_work
```

Install it as a service:

```bash
sudo ./svc.sh install gh-runner
sudo ./svc.sh start
sudo ./svc.sh status
```

Get the registration token from GitHub:
Settings -> Actions -> Runners -> New self-hosted runner.

### Where production files live

The runner workspace is the deploy directory. Put production files there:

```text
/home/gh-runner/actions-runner/_work/Telaah-AI/Telaah-AI/
  .env
  data/
    brokers_registry.json
    qdrant_storage/
    ...
```

`cd.yml` checks out with `clean: false` on purpose. The default checkout clean would delete ignored files such as `.env` and `data/`.

Do not run `git clean -ffdx` in this workspace.

## 2. GitHub environment and branch protection

Create a GitHub Environment named `production`:

- Repository -> Settings -> Environments -> New environment -> `production`.
- Optional: add required reviewers for manual approval.
- The app secrets stay on the server in `.env`; do not add them to GitHub.

Protect `main`:

- Require pull requests.
- Require status checks:
  - `Typecheck, test, lint, build`
  - `Scraper filing parser tests`
- Do not allow direct pushes.

## 3. Workflow behavior

Triggered by:

- `push` to `main`;
- manual `workflow_dispatch`.

Steps:

1. Check out the commit with `clean: false`.
2. Verify `podman`, `curl`, `.env`, and `data/brokers_registry.json`.
3. Run `deploy/podman/release.sh` with:
   - `APP_IMAGE=telaah-ai:<commit-sha>`
   - `SCRAPER_IMAGE=telaah-scraper:<commit-sha>`

`release.sh`:

1. Builds the app and scraper images for `linux/amd64`.
2. Copies the current deploy state to `data/deploy/previous.env`.
3. Backs up durable data with `deploy/podman/backup.sh`.
4. Runs `deploy/podman/up.sh` with the new image tags.
5. Waits up to 120 seconds for `/api/health`.
6. Checks the root page.
7. On failure, rolls back to the previous image tags when they are available.
8. Writes `data/deploy/current.env` only after a successful deploy.

## 4. Manual operations

First deploy:

```bash
# On the server, in the runner workspace:
test -f .env
test -f data/brokers_registry.json
./deploy/podman/status.sh
```

Manual deploy of a commit:

```bash
APP_IMAGE=telaah-ai:<sha> \
SCRAPER_IMAGE=telaah-scraper:<sha> \
GITHUB_SHA=<sha> \
./deploy/podman/release.sh
```

Inspect status and logs:

```bash
./deploy/podman/status.sh
./deploy/podman/logs.sh app
./deploy/podman/logs.sh scraper
./deploy/podman/logs.sh tunnel
curl -fsS http://127.0.0.1:3000/api/health
```

State files:

```text
data/deploy/current.env   # last successful deploy
data/deploy/previous.env  # deploy before that
```

Manual rollback:

```bash
PREV_APP="$(grep -E '^APP_IMAGE=' data/deploy/previous.env | cut -d= -f2-)"
PREV_SCRAPER="$(grep -E '^SCRAPER_IMAGE=' data/deploy/previous.env | cut -d= -f2-)"

APP_IMAGE="$PREV_APP" SCRAPER_IMAGE="$PREV_SCRAPER" ./deploy/podman/up.sh
```

## 5. Failure modes

| Failure | Behavior |
|---|---|
| Image build fails | Running pod is untouched |
| Health check fails | Roll back to previous image tags when available |
| No previous state/images | Stop and require manual intervention |
| Tunnel token missing | App runs locally without the tunnel |
| Redis/Qdrant unhealthy | `/api/health` returns non-2xx and deploy fails |
| Scraper build fails | App deploy is blocked |

## 6. Security notes

- The runner user can build and run containers. Treat it as a privileged deployment identity.
- Never run untrusted pull-request workflows on this runner. `cd.yml` only runs on `main` and manual dispatch.
- Keep `.env`, tunnel tokens, and Stockbit sessions on the server only.
- Restrict Tailscale access with ACLs to the deployment host and the app ports.
- Pin the runner version and update it intentionally.
- Keep only the last few SHA-tagged images to control disk usage.

## 7. Later improvements

- Build the scraper image only when `scraper/**` changes.
- Add image pruning to `release.sh`.
- Add a deeper smoke test than `/api/health`.
- Consider a blue/green or rolling deploy if brief downtime is unacceptable.
- Add deploy notifications to Telegram.
