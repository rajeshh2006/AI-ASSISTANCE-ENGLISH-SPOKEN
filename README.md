# SpeakBuddy — Real-Time English & Hinglish Conversation Partner (PWA + FastAPI)

Full-stack single-service Progressive Web App (React + Vite + Tailwind CSS frontend served by a FastAPI backend) powered by **Groq** and **Edge TTS** (plus optional Groq Orpheus).

## Features

- **Hands-Free Voice Call Mode:** Web Speech API (`en-US`, `en-IN`, `hi-IN`) with echo cancellation, noise suppression, 2-second silence auto-send, instant tap-to-interrupt, and `navigator.wakeLock` screen-awake support.
- **3 Conversation Modes:**
  - **English** — Pure spoken English practice with subtle grammar recasting.
  - **Hinglish → English** — Speak mixed Hindi + English; AI replies in easy, natural English.
  - **Hinglish ↔ Hinglish** — Casual Indian Hindi + English mix on both sides.
- **Multiple Neural Voices:** `Emma`, `Ava`, `Brian`, `Neerja Expressive`, `Swara`, `Madhur`, `Prabhat`, plus optional Groq Orpheus voices.
- **Mobile PWA Ready:** Installable on Android Chrome (**Add to Home Screen**) with `manifest.json`, service worker (`sw.js`), and cold-start waking-up indicator for Render Free Tier.
- **Single-Service Architecture:** FastAPI serves `/api/chat`, `/api/health`, `/api/voices`, and the compiled React `frontend/dist` bundle at `/`.

---

## Local Development

### 1. Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env and set your GROQ_API_KEY

uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend (Vite Dev Server)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` — Vite automatically proxies `/api/*` requests to `http://localhost:8000`.

### 3. Production Single-Server Check (Local)

```bash
./build.sh
uvicorn main:app --host 0.0.0.0 --port 8000
```

Then open `http://localhost:8000` to verify FastAPI serving both the React app at `/` and the API at `/api/health` and `/api/chat`.

---

## Deploying to Render.com (Free Tier — Single Web Service)

### Step 1: Push Your Code to GitHub

From the repository root:

```bash
git init
git add .
git commit -m "Prepare SpeakBuddy for Render single-service deployment"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

*(`.gitignore` already excludes `.env`, `.venv/`, `frontend/node_modules/`, and `frontend/dist/` so your API key is never pushed.)*

### Step 2: Create a Web Service on Render

1. Log in to [Render.com](https://render.com) and click **New + → Web Service**.
2. Connect your GitHub account and select `<YOUR_REPO>`.
3. Configure the Web Service settings:
   - **Name:** `speakbuddy` (or any name you prefer)
   - **Region:** Choose nearest (e.g. Singapore for India)
   - **Branch:** `main`
   - **Instance Type:** **Free**
   - **Option A — Python Runtime (uses `build.sh`):**
     - **Runtime:** `Python 3`
     - **Build Command:** `./build.sh`
     - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Option B — Docker Runtime (uses multi-stage `Dockerfile`):**
     - **Runtime:** `Docker` (auto-detected from `Dockerfile`; no extra build/start command needed).
4. Scroll to **Environment Variables** and add:
   - **Key:** `GROQ_API_KEY`
   - **Value:** `<your_actual_groq_api_key>`
   - *(Optional)* **Key:** `GROQ_MODEL` → **Value:** `qwen/qwen3.8-27b` (skips the initial model fallback lookup on startup).
5. Click **Create Web Service**.

### Step 3: Verify & Install as Mobile PWA

1. Wait for Render to finish building and show **Live**.
2. Visit `https://<your-service-name>.onrender.com/api/health` to confirm `{"status":"ok",...,"groq_configured":true}`.
3. Open `https://<your-service-name>.onrender.com` on **Android Chrome**:
   - Note: On the Free Tier, Render sleeps after 15 minutes of inactivity; the app automatically displays a **"Waking up server (30–50s)"** indicator on cold start until the backend responds.
   - Tap Chrome's menu (**⋮**) → **Add to Home screen** / **Install app** to run full-screen like a native app over HTTPS (with full Microphone + Wake Lock support).

---

## Running Tests

```bash
pip install -r requirements-dev.txt
pytest
```
