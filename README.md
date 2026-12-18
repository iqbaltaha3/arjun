# Arjun Booth Agent

Electoral intelligence platform combining **23 Assembly Constituencies** (9,541 booths, 7.59M registered voters, and historical Form 20 results) inside two indexed SQLite databases (`electoral_core.db` and `voters.db`), paired with **Arjun AI** (LangGraph + Gemini on Vertex AI + live web search).

## Project Structure

- `scripts/build_sqlite_dbs.py` — One-time ETL pipeline compiling `electoral_core.db` and `voters.db`
- `backend/` — FastAPI backend (`uvicorn app.main:app`) + LangGraph SQL/Web agent
- `frontend/` — React + TypeScript + Tailwind + Apache ECharts SPA
- `cloudbuild.yaml` — Google Cloud Build CI/CD deploying `arjun-backend` & `arjun-frontend` to Cloud Run

## Local Development

1. Start the FastAPI backend:
   ```bash
   cd backend
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
2. Start the React frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open http://localhost:5173 (Vite proxies `/api/*` to `http://127.0.0.1:8000`).

## Google Cloud Run + Cloud Build Deployment

1. Upload the SQLite databases to GCS once (never commit `data/*.db` to GitHub):
   ```bash
   gcloud config set project my-booth-agent
   gcloud storage buckets create gs://my-booth-agent-electoral-data --location=us-central1
   gcloud storage cp data/electoral_core.db data/voters.db gs://my-booth-agent-electoral-data/
   ```
2. Create the Artifact Registry repository once:
   ```bash
   gcloud artifacts repositories create arjun-app \
     --repository-format=docker \
     --location=us-central1
   ```
3. Grant Cloud Build permissions (`roles/run.admin`, `roles/iam.serviceAccountUser`) and grant Cloud Run runtime service account `roles/aiplatform.user` + `roles/storage.objectViewer` on `gs://my-booth-agent-electoral-data`.
4. Connect `https://github.com/iqbaltaha3/arjun` in **Cloud Build → Triggers** pointing to `cloudbuild.yaml` on pushes to `main`.
