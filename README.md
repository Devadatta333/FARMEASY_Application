# FarmEasy

FarmEasy is a farm-to-consumer marketplace for agricultural produce. It is a three-service application: a React single-page app, an Express/MongoDB REST API, and a Python RAG chatbot service backed by Gemini and FAISS.

## Technology stack

| Service | Stack | Default port |
| --- | --- | --- |
| `frontend/` | React 18, Vite 5, Redux Toolkit, React Router, Axios, Tailwind CSS | 5173 |
| `backend/` | Node.js, Express 4, MongoDB/Mongoose 8, JWT, Cloudinary (optional), Nodemailer | 3333 |
| `AI/` | Python 3.11+, FastAPI, Uvicorn, LangChain, `langchain-google-genai`, FAISS, pydantic-settings | 8000 |

Node.js 18 or newer is required for the Vite 5 toolchain (the development environment uses Node 24). Python 3.11 or newer is required by the AI service (the provided `AI/Dockerfile` uses `python:3.11-slim`).

## Architecture and communication

```
Browser (React, Vite)
  │  Axios: VITE_API_BASE_URL (default http://localhost:3333/api)
  │  Authorization: Bearer <JWT from localStorage "farmeasy_token">
  ▼
Express API (/api/auth, /api/users, /api/products, /api/orders,
             /api/wishlist, /api/dashboard, /api/ai)
  │  Mongoose models: User, Product, Order, Wishlist
  │  fetch POST http://localhost:8000/chat + X-Internal-Key header
  ▼
FastAPI AI service (/chat, /health, /ingest)
  │  Gemini (answers/embeddings) + local FAISS index (AI/data/faiss_index)
  ▼
MongoDB (local instance or Atlas)
```

- The frontend sends all API calls through `frontend/src/api/axiosClient.js`. `VITE_API_BASE_URL` defaults to `http://localhost:3333/api`. Vite also proxies `/api` to port 3333 in development.
- Google Sign-In uses Google Identity Services: the browser obtains an ID token and sends it to `POST /api/auth/google`; the backend verifies it with `google-auth-library` using `GOOGLE_CLIENT_ID`. No Google client secret is used by the backend.
- AI chat is authenticated at the backend with a JWT, then forwarded to the AI service with the shared `X-Internal-Key`. The AI service rejects requests with a missing/incorrect key and exposes an unauthenticated `/health` endpoint.
- Password reset emails are sent through SMTP when configured; otherwise the development mailer logs the message to the backend console.

## Installation

Use separate terminals for each service.

```bash
# 1. Backend
cd backend
npm install

# 2. Frontend
cd frontend
npm install

# 3. AI service
cd AI
python -m pip install -r requirements.txt
```

MongoDB must be reachable at the URI configured in `backend/.env` (local `mongod`, Docker, or MongoDB Atlas). No MongoDB server is started by this repository.

## Environment setup

Copy each example file and fill in real values. Do not commit the resulting `.env` files.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp AI/.env.example AI/.env
```

On Windows PowerShell, use `Copy-Item` instead of `cp`.

### Backend (`backend/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No (default `3333`) | API listen port |
| `NODE_ENV` | No (default `development`) | Controls stack traces and reset-token response |
| `MONGO_URI` | Yes | MongoDB connection string (legacy alias `MongoURL` is still accepted) |
| `JWT_SECRET` | Yes | Signing secret for auth tokens (legacy alias `AuthSecret` is still accepted) |
| `JWT_EXPIRE` | No (default `30d`) | Token lifetime |
| `CLIENT_URL` | No (default `http://localhost:5173`) | CORS origin and password-reset link base |
| `GOOGLE_CLIENT_ID` | Yes | Verifies Google ID tokens |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | No | Real email delivery; unset means console mail mock |
| `SMTP_PORT` | No (default `587`) | SMTP port |
| `FROM_EMAIL`, `FROM_NAME` | No | Sender identity |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Cloud image hosting; set all three or none (none uses `backend/uploads/`) |
| `AI_SERVICE_URL` | No (default `http://localhost:8000`) | FastAPI base URL |
| `AI_INTERNAL_KEY` | Yes | Shared secret sent to the AI service; must equal `INTERNAL_API_KEY` in `AI/.env` |

The backend validates configuration at startup and exits with a message naming any missing or placeholder-required variables. Values are never printed.

### Frontend (`frontend/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | No (default `http://localhost:3333/api`) | API base URL |
| `VITE_GOOGLE_CLIENT_ID` | Yes | Google Identity Services client ID |
| `VITE_WEATHER_API_KEY` | No | Optional OpenWeatherMap key; blank uses the keyless Open-Meteo fallback |

Only `VITE_*` variables are available to browser code, and they are embedded in the production bundle. Never put private keys in `frontend/.env`.

### AI service (`AI/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_API_KEY` | Yes | Gemini API key |
| `INTERNAL_API_KEY` | Yes | Shared secret; must equal `AI_INTERNAL_KEY` in `backend/.env` |
| `CHAT_MODEL` | No | Gemini chat model (default `gemini-3.6-flash`) |
| `FALLBACK_MODELS` | No | Comma-separated fallback models |
| `EMBEDDING_MODEL` | No | Gemini embeddings model |
| `INDEX_DIR` | No | FAISS index directory (default `AI/data/faiss_index`) |
| `RAW_DATA_DIR` | No | Local text document directory (default `AI/data/raw`) |
| `URLS_FILE` | No | Web-source URL list (default `AI/data/urls.txt`) |
| `TOP_K` | No (default `4`) | Number of retrieved chunks |
| `SCORE_THRESHOLD` | No (default `1.3`) | Maximum FAISS L2 distance for context |

Relative path values (`INDEX_DIR`, `RAW_DATA_DIR`, `URLS_FILE`) are resolved from `AI/`, so the service behaves the same whether it is started from the repository root or from `AI/`. The AI service validates its two required secrets at import time and fails with a message naming missing variables.

## Starting the services

From the repository root:

```bash
# Backend (nodemon) — same as `npm run dev`
npm run dev

# Frontend
npm run dev:frontend

# AI service (uvicorn with reload via AI/main.py)
npm run dev:ai
```

For `npm run dev:ai`, a Python environment with `AI/requirements.txt` installed must be active (for example, activate `AI/.venv` first). Service-specific commands below work from inside each service directory.

Service-specific equivalents:

```bash
cd backend && npm run dev      # or npm start for plain node
cd frontend && npm run dev
cd AI && python main.py        # or: uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### AI virtual environment (Windows)

```powershell
cd AI
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python main.py
```

If PowerShell script execution is blocked, use `.\.venv\Scripts\activate.bat` from `cmd.exe`, or run the venv Python directly:

```powershell
cd AI
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe main.py
```

Do not install AI dependencies into the global Python environment unless you intentionally want a global setup.

Production build for the frontend: `npm run build:frontend` (or `cd frontend && npm run build`), then `npm run preview` inside `frontend/`.

Docker alternative for the AI service: `docker build -t farmeasy-ai AI` then run the image with `--env-file AI/.env` and port 8000 exposed.

## MongoDB setup

Use any reachable MongoDB deployment:

- Local: install MongoDB and run `mongod` on port 27017, then use `mongodb://127.0.0.1:27017/farmeasy` as `MONGO_URI`.
- Atlas: create a cluster/database and use its SRV connection string as `MONGO_URI`.

On first public product listing with an empty database, the backend seeds sample products and a demo farmer (see `backend/controllers/productController.js`). The backend exits if the database connection fails at startup.

## AI vector index / ingestion

The knowledgebase is built from `AI/data/raw/*.txt` and URLs in `AI/data/urls.txt`. `AI/app/rag/ingest.py` loads and splits these documents, generates Gemini embeddings, and atomically writes `index.faiss` and `index.pkl` into `INDEX_DIR`.

Options:

1. Run from the `AI/` directory after configuring `AI/.env`:
   ```bash
   cd AI
   python -m app.rag.ingest
   ```
2. Or call the protected endpoint while the AI service is running, using the internal key:
   ```bash
   curl -X POST http://localhost:8000/ingest -H "X-Internal-Key: <INTERNAL_API_KEY>"
   ```

The service lazily loads the index at startup and on the first chat request if it appears later. `/health` reports `index_loaded`. Without a valid key or Gemini access, chat requests fail with a clear 5xx response from the backend.

## Running AI tests

Use the AI virtual environment so dependencies are resolved consistently:

```powershell
cd AI
.\.venv\Scripts\python.exe -m unittest tests.test_ai_service.TestFarmEasyAIService.test_01_ssrf_url_validation tests.test_ai_service.TestFarmEasyAIService.test_02_document_chunking
.\.venv\Scripts\python.exe -m unittest tests.test_ai_service.TestFarmEasyAIService.test_03_faiss_index_exists_and_loads tests.test_ai_service.TestFarmEasyAIService.test_08_chat_authenticated_flow
```

Notes:
- `test_03_faiss_index_exists_and_loads` and `test_08_chat_authenticated_flow` require valid local `AI/.env` credentials (`GOOGLE_API_KEY`, `INTERNAL_API_KEY`) and network access to the configured Gemini models.
- `test_08_chat_authenticated_flow` also depends on Gemini generation availability at runtime; transient provider errors should be treated as external-service failures, not as a passed test.

## Phase 1 business rules

- **Quantities:** FarmEasy quantities are whole-number kilograms. Product inventory may be `0` (out of stock), but cart and order item quantities must be positive integers. Fractional, zero, and negative order quantities are rejected by the backend.
- **Single-farmer checkout:** Orders are validated server-side so every product in one order belongs to the same farmer. The existing client-side “replace cart” prompt remains in place.
- **Transactions:** Order creation, stock deduction, order cancellation, and stock restoration use MongoDB sessions/transactions with the same session passed to every participating read/write. The backend fails closed if a transaction cannot run; there is no unsafe non-transactional fallback.
- **Demo payments:** The QR code and Card/UPI/Net Banking simulator are DEMO only. No real bank/UPI account is connected. Digital demo orders receive payment status `DemoPaid`, never genuine `Paid`.
- **Payment claims and verification:** A customer may submit a claim (`PATCH /api/orders/:id/payment-claim`), which sets `PaymentClaimed`. Only an admin can record independently verified real receipt (`PATCH /api/orders/:id/payment` with `Paid` or `Failed`). Payment status is independent of fulfillment status; delivering an order never marks it paid.
- **Fulfillment:** Farmers/admin manually advance status through `Pending → Confirmed → Processing → Shipped → Delivered`. Invalid transitions (for example, `Delivered → Pending` or skipping directly to `Delivered`) are rejected. Cancellation uses the dedicated cancel endpoint so inventory restoration remains transactional. `Delivered` and `Cancelled` are terminal.

Backend rule tests:

```bash
cd backend
npm test
```

## Security notes

- `.env` files, virtual environments, generated FAISS indexes, and build outputs are git-ignored. Example files contain placeholders only.
- The backend now has no hardcoded JWT, Google, or internal-service secret fallbacks; required secrets must be supplied through `backend/.env` and `AI/.env`.
- `AI_INTERNAL_KEY` and `INTERNAL_API_KEY` must match, and should be long random values. Rotate them together if exposed.
- Keep `GOOGLE_CLIENT_ID` in both frontend and backend consistent. The Google OAuth client secret is not used by this codebase and must never be placed in `VITE_*` variables.
- Cloudinary credentials are optional backend-only secrets; without them uploads are stored locally under `backend/uploads/`.
- If a key or secret is ever committed, rotate it first: removing a file does not remove it from Git history.

## Common setup and startup errors

| Symptom | Likely cause |
| --- | --- |
| `Missing or placeholder backend environment variable(s): ...` | `backend/.env` is missing or still contains placeholders from the example |
| `Missing VITE_GOOGLE_CLIENT_ID` in the browser console | `frontend/.env` is missing or the variable is unset |
| `Missing or placeholder AI service environment variable(s): ...` | `AI/.env` is missing or has placeholder `GOOGLE_API_KEY`/`INTERNAL_API_KEY` |
| `MongoDB Connection Error ...` on backend start | MongoDB is not running or `MONGO_URI` is wrong |
| AI chat returns 503 or 504 | AI service is not running, key mismatch, Gemini quota/rate limit, or index missing |
| Google sign-in fails | Client ID mismatch between frontend and backend, or unauthorized JavaScript origin |
| Local uploaded images do not load | Backend `/uploads` static route unavailable or frontend/backend origin mismatch |
| `Each order item quantity must be a whole number greater than 0` | Cart contains fractional/zero/negative quantity; normalize or re-add the item |
| `An order can only contain products from a single farmer` | Cart mixes farmers; clear it and reorder from one farmer |
| `Cannot change order status from ...` | Invalid fulfillment transition; use the next allowed status shown in the dashboard |
| `A payment claim cannot be submitted...` | Claim already exists, was already verified, or the order uses the demo-paid state |
| `Only an admin can verify payments` | Non-admin attempted to mark a payment Paid/Failed |
