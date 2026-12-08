# Telaah v.2 — Google OAuth2 Login

**Status:** deployed to production on 2026-12-07 (auth commit `7ce8c1e`; current production `c72e031`). Google OAuth client and the six auth env vars are configured on `webos`. Proxy, synthetic-session analyze/QA, bad-state callback, and real owner browser login have passed.

## Model akses

Telaah memakai **Google OAuth2 / OpenID Connect Authorization Code + PKCE** dengan **allowlist email**. Satu deployment bisa dipakai beberapa email; setiap email menjadi owner terpisah.

- Hanya email di `AUTH_ALLOWED_EMAILS` yang boleh masuk. Isinya bisa satu atau beberapa email, dipisahkan koma, atau aturan domain seperti `@std.stei.itb.ac.id`.
- Set `AUTH_ALLOW_ANY_GOOGLE_EMAIL=1` untuk membuka login ke **semua akun Google yang email-nya sudah terverifikasi**. Ini open registration, bukan whitelist.
- Owner ID diturunkan dari Google `sub`, bukan email, sehingga perubahan email tidak memindahkan report.
- Report store, cache exact, dan cache semantic memakai owner ID yang sama.
- Semua route aplikasi dan API dilindungi proxy; hanya login, auth callback, health, dan endpoint cron/webhook bertanda secret yang publik.

## Environment

```env
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://telaah.hiiamanop.my.id/api/auth/callback
AUTH_ALLOWED_EMAILS=you@example.com,@std.stei.itb.ac.id
# Optional: allow any verified Google email (open registration)
AUTH_ALLOW_ANY_GOOGLE_EMAIL=0
AUTH_SESSION_SECRET=long-random-secret
AUTH_SESSION_VERSION=1
# Optional; default data/auth/events.jsonl
AUTH_EVENTS_FILE=
APP_URL=https://telaah.hiiamanop.my.id
```

Catatan:

- `GOOGLE_REDIRECT_URI` harus **persis** sama dengan authorized redirect URI di Google Cloud Console.
- `AUTH_ALLOWED_EMAILS` boleh berisi beberapa email dipisahkan koma, tanpa spasi juga boleh. Setiap email menjadi owner terpisah, dengan report, chat, dan cache sendiri.
- Entri yang diawali `@` adalah aturan domain: semua akun Google dengan domain persis itu boleh masuk. Contoh `@std.stei.itb.ac.id` mengizinkan `mahasiswa@std.stei.itb.ac.id`, tetapi tidak `mahasiswa@stei.itb.ac.id` atau subdomain lain.
- Contoh campuran: `AUTH_ALLOWED_EMAILS=saya@gmail.com,teman@gmail.com,@std.stei.itb.ac.id`. Setelah mengubah `.env`, recreate container app agar environment baru terbaca.
- `AUTH_ALLOW_ANY_GOOGLE_EMAIL=1` membuka aplikasi untuk semua akun Google terverifikasi; setiap login menjadi owner baru. Gunakan hanya kalau risiko pemakaian GPU, storage, dan session Stockbit oleh publik sudah diterima.
- `AUTH_SESSION_SECRET` minimal 32 byte acak. Jangan memakai secret yang sama dengan API key lain.
- `AUTH_SESSION_VERSION` adalah versi global session. Naikkan nilainya lalu restart untuk mencabut semua cookie lama.
- `AUTH_EVENTS_FILE` opsional; default `data/auth/events.jsonl`.
- `OWNER_SECRET` tetap dipakai untuk fallback owner cookie lokal/test; production sebaiknya memakai `AUTH_SESSION_SECRET`.

## Setup Google Cloud

1. Buka Google Cloud Console → **APIs & Services** → **Credentials**.
2. Buat **OAuth client ID** tipe **Web application**.
3. Isi **Authorized redirect URIs**:
   - `http://localhost:3000/api/auth/callback`
   - `https://telaah.hiiamanop.my.id/api/auth/callback`
4. Simpan client ID dan client secret ke `.env` server.
5. Set `AUTH_ALLOWED_EMAILS` ke daftar email Google yang diizinkan, dipisahkan koma.
6. Recreate container app agar environment baru terbaca.

Tidak perlu mengaktifkan Google People API; scope `openid email profile` cukup.

## Alur login

```text
GET /api/auth/login
  → buat state, nonce, PKCE verifier
  → set cookie HttpOnly (state/nonce/verifier/next)
  → redirect ke accounts.google.com

Google callback
  → GET /api/auth/callback?code=...&state=...
  → verifikasi state cookie
  → tukar code + PKCE verifier ke token endpoint
  → verifikasi signature ID token dengan Google JWKS
  → verifikasi issuer, audience, exp, nonce, email_verified
  → cek email di AUTH_ALLOWED_EMAILS
  → buat signed session cookie
  → redirect ke halaman awal

GET /api/auth/logout
  → hapus session cookie
  → redirect /login
```

## Session

- Cookie: `telaah_auth`, HttpOnly, SameSite=Lax, Secure di production.
- Isi: `sub`, `email`, `name`, `picture`, `ownerId`, `jti`, `sessionVersion`, `iat`, `exp`.
- TTL: 7 hari.
- Signature: HMAC-SHA256.
- `AUTH_SESSION_SECRET` wajib ada; tanpa itu login tidak dikonfigurasi.
- Revocation: naikkan `AUTH_SESSION_VERSION` lalu restart. Semua token dengan versi lama ditolak.
- Audit: login sukses/gagal ditulis ke `data/auth/events.jsonl` (tanpa token/secret).
  Owner bisa melihatnya di `/ops` atau `GET /api/auth/events`.

## Owner isolation

- `ownerId = own_google_<sha256(sub)[:24]>`.
- `/api/analyze` menyimpan report ke report store dengan owner ini (TTL 7 hari).
- `/api/qa` hanya bisa mengambil report dari owner yang sama.
- `/api/reports/<id>` mengambil report owner-scoped untuk canvas.
- Exact cache dan semantic cache memakai owner ini.
- API tanpa session → 401.
- Page tanpa session → redirect `/login?next=...`.

## Public endpoints

Proxy mengizinkan:

- `/login`
- `/api/auth/login`
- `/api/auth/callback`
- `/api/auth/logout`
- `/api/auth/me`
- `/api/health`
- `/api/health/live`
- `/api/health/ready`
- `/api/telegram/webhook` (secret Telegram)
- `/api/brief/harmonic` (Bearer `BRIEF_SECRET`)
- `/api/alerts/run` (secret alert)
- `/api/stockbit/session-check` (secret)

Endpoint lain memerlukan session.

## Security notes

- State dan nonce mencegah CSRF/replay.
- PKCE mencegah code interception.
- ID token diverifikasi dengan JWKS Google, bukan hanya decode.
- `email_verified` harus true.
- Return path hanya relatif; `//evil.com` dan URL absolut ditolak.
- Session cookie HttpOnly; tidak bisa dibaca JavaScript.
- Logout menghapus cookie sesi.
- Tidak ada refresh token Google yang disimpan.

## Deployment checklist

1. ~~Buat OAuth client di Google Cloud.~~ Done 2026-12-07.
2. ~~Set enam environment variable di `.env` production.~~ Done; `.env` backed up before edit.
3. ~~Backup `.env` sebelum edit.~~ Done.
4. ~~`npm run build`.~~ Done via `deploy/podman/up.sh`.
5. ~~Restart pod.~~ Done.
6. Buka `/login`, login dengan email allowlist. **Pending owner confirmation.**
7. Cek `/api/auth/me` mengembalikan email yang benar.
8. Analyze satu emiten → dapat `reportId`.
9. QA dengan `reportId` → 200.
10. Logout → `/login`.
11. Buka `/api/analyze` tanpa cookie → 401. Verified.

Catatan: jika Google Cloud project masih berstatus **Testing**, email owner harus terdaftar sebagai test user di OAuth consent screen. Jika tidak, Google menampilkan `Access blocked` sebelum callback.

## Belum termasuk

- Role admin/viewer.
- Multi-tenant invitation flow.
- Refresh token Google.
- Account deletion/export.
- SSO perusahaan (SAML).
