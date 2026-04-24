# Deploy TalentOS on Render (API) + Vercel (website)

This guide is written for **non-developers**: follow the steps in order. You will copy API keys and URLs between websites—keep this document open while you work.

**What goes where**

| Service | What it runs | Why |
|--------|----------------|-----|
| **MongoDB Atlas** | Database | Stores all your app data (free tier is fine to start). |
| **Render** | Node.js **backend** (API) | Your Express server, OpenAI calls, billing webhooks, JWT auth. |
| **Vercel** | **Next.js** frontend | The pages users see in the browser. |

**You do not edit code** for a normal deploy. You only paste **environment variables** into Render and Vercel as listed at the end.

**Before Atlas / Render / Vercel:** your code must live in a **GitHub** repository that Render and Vercel can read. Start with **Part 0** below.

---

## Part 0 — Push your code to GitHub

Render and Vercel deploy from **GitHub** (not from your laptop directly). Use one of the two methods below.

**Important:** Do **not** commit secret files. This repo includes a **`.gitignore`** so `node_modules`, `.env`, and `frontend/.env.local` are not uploaded. Keep using `.env` / `.env.local` **only on your computer** and set the same values again inside Render / Vercel dashboards.

### Step 1 — Create a GitHub account and install Git (if needed)

1. Go to **[https://github.com](https://github.com)** and sign up (or log in).
2. On Windows, install **Git**: **[https://git-scm.com/download/win](https://git-scm.com/download/win)**. Run the installer with default options.  
   - *Alternative (easier for some people):* install **GitHub Desktop** from **[https://desktop.github.com](https://desktop.github.com)** and use **Method B** below instead of typing commands.

### Step 2 — Create an empty repository on GitHub

1. While logged into GitHub, click the **“+”** (top right) → **“New repository”**.
2. **Repository name:** e.g. `TalentOS` (any name is fine).
3. Leave **Public** or choose **Private** (Render/Vercel can use private repos if you grant them access).
4. **Do not** add a README, .gitignore, or license on this screen (keeps first push simple). Click **“Create repository”**.
5. GitHub shows a page with a URL like `https://github.com/YOUR_USERNAME/YOUR_REPO.git` — **copy that URL**; you will need it below.

### Step 3 — Upload your project (pick Method A *or* Method B)

### Method A — Push using VS Code’s terminal (commands)

1. Open **VS Code** and open your **TalentOS** project folder (the folder that contains both `backend` and `frontend`).
2. **Terminal → New Terminal** (or `` Ctrl+` ``).
3. `cd` into your project folder if you are not already there (change the path if yours is different):

```powershell
cd "C:\Users\darsh\OneDrive\Desktop\TalentOS-cursor"
```

4. Run the rest **one block at a time** (replace the GitHub URL with yours from Step 2):

```powershell
git status
```

- If you see **“not a git repository”**, run:

```powershell
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

- If **`git status`** already shows files and a branch, you may only need:

```powershell
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

(If it says `remote origin already exists`, use `git remote set-url origin https://github.com/YOUR_USERNAME/YOUR_REPO.git` instead of `add`.)

5. When **Git** asks you to log in the first time, a **browser window** may open for **GitHub** authentication—approve it. If it asks for username/password in the terminal, use a **Personal Access Token** as the password (GitHub: **Settings → Developer settings → Personal access tokens**), not your GitHub account password.

6. Refresh your repository page on GitHub—you should see your folders (`backend`, `frontend`, etc.).

### Method B — Push using GitHub Desktop (clicks, no commands)

1. Install **GitHub Desktop** and sign in with your GitHub account.
2. **File → Add Local Repository…** → **Choose…** → select your **TalentOS** project folder.
3. If Desktop says this folder is **not a repository**, click **“create a repository”** here instead (or **Repository → Repository Settings** if needed), then publish:
   - **Publish repository** on GitHub, pick the account, name the repo, uncheck “Keep this code private” if you want it public, then **Publish**.
4. If the folder **already** has a repo, use **Publish repository** or **Push origin** in the top bar after committing any pending changes.

### Step 4 — Connect Render and Vercel to this repo

Later, when **Part B** (Render) and **Part C** (Vercel) tell you to pick a repository, choose **this same GitHub repo**. Every time you **push** new commits to `main`, you can redeploy (or turn on **auto-deploy** so pushes deploy automatically).

---

## Part A — MongoDB Atlas (database)

1. Open **[https://www.mongodb.com/atlas](https://www.mongodb.com/atlas)** in your browser.
2. Sign up or log in.
3. Click **“Create”** (or **“Build a Database”**).
4. Choose **M0 Free** (or paid if you prefer), pick a **region** close to you, then click **Create** / **Create Deployment**.
5. When Atlas asks **“How would you like to authenticate?”**:
   - Choose **Username and Password**.
   - Create a database username and a **strong password** (save them in a password manager).
6. Under **“Where would you like to connect from?”** choose **“My Local Environment”** first if offered, then add **network access**:
   - Go to **Network Access** in the left menu → **Add IP Address** → **Allow Access from Anywhere** → enter `0.0.0.0/0` → Confirm.  
   - *Why:* Render’s servers use changing IPs; this is the usual setup for small apps. For stricter security later, you can restrict IPs using Render’s docs.
7. Go to **Database** → click **Connect** on your cluster → **Drivers** → copy the **connection string** (it looks like `mongodb+srv://USER:PASSWORD@cluster...`).
8. Replace `<password>` in that string with your real database password (if the URL still has a placeholder).  
   - **Save this full string**—it is your `MONGO_URI` for Render.

---

## Part B — Render (backend API)

### B1 — Create the web service

1. Open **[https://render.com](https://render.com)** and sign up / log in (GitHub login is common).
2. Click **“New +”** (top right) → **“Web Service”**.
3. Connect your **GitHub** (or GitLab) account if asked, and **allow access** to the repository that contains this TalentOS project.
4. Select your **TalentOS** repository.
5. Fill in the form:
   - **Name:** e.g. `talentos-api` (this becomes part of your URL).
   - **Region:** choose one close to your users.
   - **Branch:** usually `main` (or whatever branch you use).
   - **Root Directory:** type **`backend`**  
     *(Important: this folder contains `package.json` for the API.)*
   - **Runtime:** **Node**
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance type:** Free is OK for testing; paid avoids “cold starts”.

6. Click **“Create Web Service”** (or **“Advanced”** then create—either path is fine if the fields above match).

### B2 — Environment variables on Render

After the service is created, open your service → left sidebar **“Environment”**.

Click **“Add Environment Variable”** for each row below (exact **Key** names matter).

**Required for the API to start in production**

| Key | What to paste |
|-----|----------------|
| `NODE_ENV` | `production` |
| `MONGO_URI` | Your full Atlas connection string from Part A. |
| `JWT_SECRET` | A long random string (at least 32 characters). You can generate one at **[https://1password.com/password-generator/](https://1password.com/password-generator/)** or any password generator. |
| `CORS_ORIGINS` | Your **Vercel** site URL(s), comma-separated, **no space after comma**. Example (replace with yours): `https://talentos.vercel.app`  
  If you will also use a `www` domain later, add both: `https://talentos.vercel.app,https://www.yourdomain.com` |
| `APP_PUBLIC_URL` | The **same** primary URL users use for the app—your Vercel URL, e.g. `https://talentos.vercel.app` (no trailing slash). Used for Stripe/Razorpay return links. |

**Signup (recommended for public production)**

| Key | What to paste |
|-----|----------------|
| `COMPANY_SIGNUP_SECRET` | Another long random string (different from `JWT_SECRET`). You will paste the **same value** again on Vercel in Part C. |

If you **omit** `COMPANY_SIGNUP_SECRET` on Render in production, **public company registration is disabled** (only you can create tenants another way). For a normal launch, **set it** and copy the same value to Vercel.

**OpenAI (your request)**

| Key | What to paste |
|-----|----------------|
| `OPENAI_API_KEY` | Your secret key from **[https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)**. |
| `OPENAI_MODEL` | Optional. Default in code is `gpt-4o-mini`. You can set `gpt-4o` if you prefer. |

**Behind Render’s proxy (recommended)**

| Key | Value |
|-----|--------|
| `TRUST_PROXY_HOPS` | `1` |

**Optional — billing, email, WhatsApp**

Only add these if you use those features (see `backend/.env.example` for the full list):

- Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`, etc.
- Razorpay: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_*`
- Email: `SMTP_*`, `EMAIL_FROM`
- Twilio: `TWILIO_*`

After adding variables, click **“Save Deploy”** or trigger **“Manual Deploy”** → **“Clear build cache & deploy”** if the service already failed once.

### B3 — Copy your API URL

1. On your Render service page, at the top you will see **URL**, e.g. `https://talentos-api.onrender.com`.
2. **Copy it.** Your frontend will call **`https://YOUR-SERVICE.onrender.com/api`** (note the `/api` at the end).

**Opening the Render link in the browser**

- The API is **not a website** at the root URL. Use **`https://yourservice.onrender.com/health`** to confirm it is running (`{"status":"ok"}`).
- The latest code adds a small JSON message at **`/`** so the link does not look “broken.” If you still see **`{"message":"Route not found"}`** at `/`, redeploy Render after pushing the newest `backend` code from this repo.
- End users open your **Vercel** URL for pages; the Render URL is only for **`/api/...`** calls from that site.

### B4 — Stripe / Razorpay webhooks (only if you use billing)

- **Stripe:** Dashboard → Developers → Webhooks → Add endpoint:  
  `https://YOUR-SERVICE.onrender.com/api/billing/webhooks/stripe`  
  Copy the **signing secret** into Render as `STRIPE_WEBHOOK_SECRET`.
- **Razorpay:** Dashboard → Webhooks → URL:  
  `https://YOUR-SERVICE.onrender.com/api/billing/webhooks/razorpay`  
  Set `RAZORPAY_WEBHOOK_SECRET` on Render to match.

---

## Part C — Vercel (frontend)

### If Vercel says “vercel.json required to deploy projects with multiple services”

That message appears when **Root Directory** is set to the **whole repository** (`.`). Vercel then sees both `frontend` and `backend` and tries to treat them as two services.

**What to do (recommended for this project):**

1. Do **not** paste Vercel’s suggested `experimentalServices` JSON unless you intentionally want to run the **Node API on Vercel too**. This project is designed with the **API on Render** and only the **website on Vercel**.
2. Click **Edit** next to **Root Directory**.
3. Change it from `./` to **`frontend`** (pick the folder that contains the Next.js `package.json`).
4. Click **Refresh** on the warning if it appears, or continue—after the root is `frontend`, the multi-service warning should go away.
5. Then click **Deploy**.

---

### C1 — New project

1. Open **[https://vercel.com](https://vercel.com)** and log in (GitHub is easiest).
2. Click **“Add New…”** → **“Project”**.
3. **Import** the same Git repository you used on Render.
4. **Before clicking Deploy**, set **Root Directory** (this step avoids the multi-service error above):
   - Click **Edit** next to Root Directory (or **“Configure”**).
   - Select the **`frontend`** folder as the root (the folder that contains **its own** `package.json` for Next.js). It must **not** stay as `./` (repository root).
5. **Framework Preset** should auto-detect **Next.js**. Leave defaults unless Vercel suggests otherwise.
6. Expand **“Environment Variables”** and add:

| Name | Value |
|------|--------|
| `NEXT_PUBLIC_API_URL` | `https://YOUR-SERVICE.onrender.com/api` ← use your real Render URL + `/api` |
| `COMPANY_SIGNUP_SECRET` | **Exactly the same** random string you set on Render for `COMPANY_SIGNUP_SECRET`. If you did not set signup secret on Render, leave this empty on Vercel too. |

7. Click **Deploy**.

### C2 — Production URL and CORS

1. When the deploy finishes, Vercel shows your live URL, e.g. `https://talentos.vercel.app`.
2. Go back to **Render** → **Environment** → set **`CORS_ORIGINS`** to that exact URL (and **`APP_PUBLIC_URL`** the same if not already).
3. **Save** and let Render redeploy.

If you add a **custom domain** in Vercel later, add that URL to `CORS_ORIGINS` as well (comma-separated).

### C3 — Signup flow

Your signup page uses a **server route** on Vercel that forwards signups to Render with the secret header. That is why `COMPANY_SIGNUP_SECRET` must match on **both** Render and Vercel.

---

## Part D — First login test

1. Open your **Vercel URL** in the browser.
2. Go to **Sign up**, create a company.
3. Log in from **Login**.

If something fails:

- **“Failed to fetch” / network error:** Check `NEXT_PUBLIC_API_URL` on Vercel (must end with `/api`) and that Render service is **Live** (not sleeping on free tier—wait ~30s and retry).
- **CORS error in browser console:** `CORS_ORIGINS` on Render must include your exact Vercel URL (`https://...`).
- **502 / application error on Render:** Check Render **Logs** tab; usually `MONGO_URI` or `JWT_SECRET` missing/wrong.

---

## Checklist (copy and tick)

- [ ] Atlas cluster created; `MONGO_URI` saved  
- [ ] Render web service: **Root Directory** = `backend`  
- [ ] Render: `NODE_ENV`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS`, `APP_PUBLIC_URL`  
- [ ] Render: `OPENAI_API_KEY` (and optional `OPENAI_MODEL`)  
- [ ] Render: `TRUST_PROXY_HOPS` = `1`  
- [ ] Render: `COMPANY_SIGNUP_SECRET` (optional but recommended)  
- [ ] Vercel: **Root Directory** = `frontend`  
- [ ] Vercel: `NEXT_PUBLIC_API_URL` = `https://….onrender.com/api`  
- [ ] Vercel: `COMPANY_SIGNUP_SECRET` matches Render  
- [ ] After first Vercel deploy: updated `CORS_ORIGINS` + `APP_PUBLIC_URL` on Render with real Vercel URL  

---

## What was changed in your codebase (already done)

- **OpenAI:** New file `backend/src/services/aiProvider.js`. If `OPENAI_API_KEY` is set on Render, resume parsing, candidate scoring, interview questions, and job descriptions use OpenAI; if the key is missing or the API errors, the app **falls back** to the old local logic so nothing breaks.
- **`backend/package.json`:** adds the official `openai` npm package.
- **`backend/.env.example`:** documents `OPENAI_API_KEY` and `OPENAI_MODEL`.
- **`backend/src/controllers/aiController.js`:** calls the new provider (async).

You only paste keys in **Render** (and URLs/secrets on **Vercel** as above)—no manual code edits required.

---

## Optional details you can send someone to tune further

If you hire a developer later, they might ask:

- **Custom domain** (e.g. `app.yourcompany.com`) on Vercel + DNS records  
- **Stripe live vs test** keys and webhook URLs  
- **Stronger security** (e.g. IP allowlist for Atlas instead of `0.0.0.0/0`)

None of that is required to get a first working deploy on Render + Vercel.
