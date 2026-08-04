# Hosting & sharing this platform for free

The platform is a plain Node.js app with **zero dependencies** and a single JSON
data file, so it runs anywhere Node runs. Below are three ways to share it,
from easiest to most permanent.

---

## Option A — Share your own machine temporarily (fastest, 2 minutes)

Good for a quick test with a few people while your computer stays on.

1. Start the app locally:
   ```bash
   npm start          # runs on http://localhost:3000
   ```
2. In a **second terminal**, open a free public tunnel to it. Any one of these
   works without an account:
   - **Cloudflare Tunnel** (recommended, no signup):
     ```bash
     # install once: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
     cloudflared tunnel --url http://localhost:3000
     ```
   - **localtunnel** (needs Node, no signup):
     ```bash
     npx localtunnel --port 3000
     ```
   - **ngrok** (free account): `ngrok http 3000`
3. The tunnel prints a public `https://…` URL. Send that link to anyone — each
   person registers, gets randomly assigned to a group, and their data saves to
   your `data.json`.

Trade-off: the link only works while **both** your app and the tunnel are
running, and it changes each restart. Great for a pilot, not for a month-long
study.

---

## Option B — Free always-on cloud host (recommended for a real study)

These platforms run Node apps on a free tier and give you a permanent URL.

### Render.com (free web service)
1. Push this folder to a **GitHub** repo (see "Getting the code to GitHub" below).
2. On https://render.com → **New → Web Service** → connect the repo.
3. Settings:
   - **Runtime:** Node
   - **Build command:** `npm install`
   - **Start command:** `npm start`
   - **Instance type:** Free
4. Add an environment variable so it uses the port Render assigns:
   the app already reads `PORT` automatically, so nothing to change.
5. Deploy. You get a URL like `https://your-app.onrender.com` to share.

> **Important — data persistence:** free tiers on Render/Railway/Fly use an
> *ephemeral* filesystem, so `data.json` can be wiped on restart/redeploy. For a
> real study, attach a **persistent disk** (Render offers a small free disk) and
> set `DB_PATH` to a path on that disk, e.g. `DB_PATH=/var/data/data.json`.
> Then export results periodically (see below).

### Other equivalent free options
- **Railway.app** — similar flow; free trial credit. Set start command `npm start`.
- **Fly.io** — `fly launch` detects Node; add a small volume for `data.json`.
- **Glitch.com** — paste/import the project, runs instantly; sleeps when idle.
- **Replit** — import the repo, press Run; good for demos.

All of them read the `PORT` env var, which this app already honors, and run
`npm start` — no code changes needed.

---

## Option C — Free-tier virtual server (most control)

An Oracle Cloud "Always Free" VM, Google Cloud e2-micro free tier, or AWS free
tier gives you a full Linux box:

```bash
# on the server, after installing Node 22+:
git clone <your-repo>            # or copy the folder up with scp
cd marketing-assessment-platform
npm install
PORT=80 DB_PATH=/home/ubuntu/data.json npm start
```

Put it behind a reverse proxy (Caddy or Nginx) to get free HTTPS via Let's
Encrypt, then share the domain/IP. This is the most durable option but needs
the most setup.

---

## Getting the code to GitHub (needed for Options B/C)

```bash
cd <this folder>
git init
git add .
git commit -m "Marketing assessment platform"
# create an empty repo on github.com, then:
git remote add origin https://github.com/<you>/marketing-assessment-platform.git
git push -u origin main
```

A `.gitignore` is included so your `data.json`, `logins.xlsx`, and stray files
are **not** committed (you don't want candidate data in a public repo).

---

## Collecting your results from a hosted deployment

Your data lives in `data.json` on the host. To turn it into spreadsheets:

- **Login dataset (email + login time):**
  ```bash
  python3 export_logins.py data.json logins.xlsx
  ```
- **A/B analysis (control vs test):**
  ```bash
  node query.js            # printed table
  node query.js --json     # machine-readable
  ```

On Render/Railway you can run these from the platform's **Shell** tab, or
download `data.json` and run them locally. Either way, keep periodic backups of
`data.json` — that single file is your entire dataset.

---

## Which should you pick?

- **Just showing a few colleagues today?** → Option A (Cloudflare Tunnel).
- **Running the actual recruitment study over days/weeks?** → Option B (Render
  with a persistent disk) — free, always-on, permanent link.
- **Want full control / your own domain / lots of candidates?** → Option C.

## A note before collecting real candidate data
This build serves plain HTTP locally, but Options A–C all give you **HTTPS**
automatically (tunnels and cloud hosts terminate TLS for you). When you go live,
also set the session cookie's `Secure` flag in `server.js` for defense in depth.
