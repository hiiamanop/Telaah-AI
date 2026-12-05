# Public Release Checklist

Use this before making the repository public as a portfolio artifact.

## Never publish

- `.env`, API keys, bot tokens, tunnel tokens, webhook secrets.
- Stockbit `credentialStorage` values, session files, or cookie instructions.
- Personal email addresses, chat ids, owner ids, or phone numbers.
- Cloudflare tunnel ids, Access policies, or private hostnames.
- Real customer data or personal holdings.

## Sanitize for the public repository

| Item | Current location | Action |
|---|---|---|
| Private domain | `docs/DEPLOY_PODMAN_CLOUDFLARE.md`, `docs/TELEGRAM_HARMONIC_BRIEF.md`, `.env.example` | Replace with `https://your-domain.example` |
| Tunnel setup | `docs/DEPLOY_PODMAN_CLOUDFLARE.md` | Keep the concept, remove tokens, ids, and personal domain |
| Stockbit session flow | `docs/PHASE2_IDX_SCRAPER.md` | Replace with a short note that the integration is optional and private; remove cookie steps |
| Owner/chat ids | Telegram docs | Remove real ids |
| Git author emails | commit history | Use a fresh sanitized repository or a squashed initial commit for the public copy |
| Deployment topology | `deploy/`, docs | Keep only what is needed to understand the architecture |
| Live API samples | docs/scripts | Ensure no secret headers or real tokens |

## Add before publishing

- `LICENSE` (choose the license you actually want).
- `SECURITY.md` with a disclosure contact and supported versions.
- `CONTRIBUTING.md` if you want outside contributions.
- A clear data disclaimer and the unofficial-source note.
- A "public demo" path that uses public or synthetic data.

## Verification commands

```bash
git grep -nE 'TUNNEL_TOKEN|credentialStorage|Bearer [A-Za-z0-9]|sk-[A-Za-z0-9]|eyJ[A-Za-z0-9]' || true
git check-ignore -v .env data/stockbit_session.json 2>/dev/null || true
git status --short
```

## Strategy

The production repository and the public portfolio repository should not be the same artifact.

Recommended:

1. Keep this repository private for operations.
2. Create a public repository with the sanitized code, the case study, the evaluation harness, and a demo using public data.
3. Link the public repository and the case study, not the private deployment.

## Current audit

- No API key is committed in tracked files.
- `.env` is not present in the working tree.
- Private hostname and Stockbit session instructions are present in docs.
- No `LICENSE`, `SECURITY.md`, or `CONTRIBUTING.md`.
- Commit history contains personal author emails.

Destructive edits to operational docs are intentionally not applied without the owner's approval.
