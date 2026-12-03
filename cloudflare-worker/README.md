# Kairos Macro Hub — Unified Cloudflare Worker (API + Cross-Device Sync)

Deploy this single Worker on Cloudflare's free tier (**0 ms cold starts**, **100,000 requests/day**, **1 GB KV storage**) to power:
1. **Cross-device Cloud Sync** (`/api/state`) across **Calendar Filter**, **Valuation Tool + Prior Week Lock**, **Quant Desk**, and **Central Bank Overrides**.
2. **Live G10 Central Bank Rates** (`/api/rates` via keyless BIS API + optional `FRED_API_KEY` overlay, plus `/api/fred`).
3. **Automated Weekly Economic Calendar Sync** (`/api/weekly-calendar`) on GitHub Pages and mobile devices.

---

## 5-Minute Setup (Cloudflare Dashboard)

1. **Create a KV Namespace**
   - In Cloudflare Dashboard → **Storage & Databases → KV** → **Create a namespace** named `KAIROS_STATE`.

2. **Create the Worker**
   - Go to **Workers & Pages → Create → Create Worker** (name it e.g. `kairos-macro-sync`).
   - Click **Edit Code**, replace the starter code with the full contents of `worker.js`, and click **Deploy**.
   - Note your Worker URL (e.g. `https://kairos-macro-sync.<your-subdomain>.workers.dev`).

3. **Bind KV & Add Private Secrets**
   - Open your Worker → **Settings → Bindings → Add → KV Namespace**:
     - Variable name: **`KAIROS_STATE`**
     - KV namespace: **`KAIROS_STATE`**
   - Go to **Settings → Variables and Secrets → Add**:
     - **`SYNC_TOKEN`** *(Type: Secret)* — choose any strong private passphrase you will enter once per device in Kairos Hub.
     - **`FRED_API_KEY`** *(Type: Secret, optional)* — your FRED API key for daily `DFEDTARU` / `ECBDFR` overlays.

4. **Connect Your Devices**
   - Open Kairos Macro Hub → click **Sync** in the top header.
   - Paste your Worker URL and your `SYNC_TOKEN`, click **Test Worker** (all 4 pills should turn green), then click **Connect & Sync**.
   - Repeat step 4 once on your phone/tablet/other laptop to share identical data everywhere.

---

## Optional CLI Deploy (`wrangler`)

```bash
cd cloudflare-worker
npx wrangler kv namespace create KAIROS_STATE
# Paste the returned id into wrangler.toml under [[kv_namespaces]]
npx wrangler secret put SYNC_TOKEN
npx wrangler secret put FRED_API_KEY
npx wrangler deploy
```
