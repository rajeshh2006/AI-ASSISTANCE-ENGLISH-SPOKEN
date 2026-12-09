# SpeakBuddy Frontend (React + Vite + Tailwind PWA)

Mobile-first Progressive Web App for hands-free spoken English conversation with the FastAPI backend.

## Development

```bash
cd frontend
npm install
npm run dev
```

`vite.config.js` proxies `/chat`, `/health`, and `/voices` to `http://localhost:8000` during local development.

## Production Build

```bash
npm run build
```

For separate frontend/backend hosting, copy `.env.example` to `.env` and set `VITE_API_BASE_URL` to your FastAPI server URL.
