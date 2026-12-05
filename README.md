 # HER Voice (Yesua Demtse)

A support platform for women and girls facing gender-based violence (GBV) in Ethiopia. A survivor can see emergency numbers, learn her rights, find a shelter or service, ask a question in Amharic or English, and ask for a legal volunteer. A separate staff area lets responders answer the requests she chose to share.

| | |
|---|---|
| Web app (live) | https://her-voice-zeta.vercel.app |
| API (live) | https://her-voice-i3zg.onrender.com |
| API health check | https://her-voice-i3zg.onrender.com/health |

> **Demo status.** Every law text, phone number, address, service entry and statistic in this repository is a placeholder marked VERIFY. Nothing here is confirmed legal or service information yet. Do not rely on it in a real emergency.

## Contents

- [What it does](#what-it-does)
- [How it is built](#how-it-is-built)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [API overview](#api-overview)
- [Safety and privacy rules](#safety-and-privacy-rules)
- [Tests](#tests)
- [Deployment](#deployment)
- [Before real use: the VERIFY list](#before-real-use-the-verify-list)
- [Contributing](#contributing)
- [Team](#team)

## What it does

### For a survivor (no login, no account)

| Page | Address | What she can do |
|---|---|---|
| Start | / | See what help is available and the safety promises |
| Get help now | /help | Emergency numbers and a short safety check |
| Know my rights | /rights | Read what the law says about her situation, with source and date |
| Find shelter | /shelter | Browse verified services by town and report when one could not help |
| Legal volunteer | /volunteer | Choose exactly which details to share, then follow the request status |
| Ask a question | /chat | Write in Amharic (fidel), Latin-typed Amharic or English |
| Settings | /settings | Language, disguise mode, delete my data |

Every survivor page carries a Quick exit button and the emergency numbers.

### For staff (sign-in required)

| Page | Address | What it is for |
|---|---|---|
| Sign in | /staff/login | Demo login only for now |
| Cases | /staff/cases, /staff/cases/[id] | Requests survivors chose to share: accept, decline or refer |
| Dashboard | /staff/dashboard | Aggregated counts only, with small groups hidden |
| Audit log | /staff/audit | Read-only record of staff actions |
| Admin | /staff/admin | Edit the law library and the service directory |

### Telegram (optional)

backend/app/telegram_bot.py contains "Find help near me" handlers for a Telegram bot. It is an optional runner, not a full bot yet.

## How it is built

  Browser                         Telegram (optional)
     |                                   |
     v                                   v
  web/  Next.js app  ---- HTTPS ---->  backend/  FastAPI
  (survivor + staff pages)             |
                                       |-- rules + playbooks + law and service data (in repo)
                                       |-- retrieval over the law library
                                       '-- Gemini (language, triage, reply, safety check)

**Web:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4. All backend calls go through one file, web/src/api/client.ts.

**Backend:** Python 3.11+, FastAPI, pydantic v2. Hosted Gemini models through google-genai, multilingual embeddings for law retrieval (in-memory by default, pgvector optional). No model is trained or fine-tuned.

**Message pipeline.** Each chat message goes through these steps in order:

scrub personal details -> detect language -> triage danger level -> emergency check
-> playbook step -> law retrieval -> write reply -> safety check -> anonymous event

Two points matter most:

- The model never decides safety alone. Keyword rules run next to it and can only raise the danger level: final = max(rule, model).
- Any failure (timeout, blocked reply, invalid output, nothing retrieved) falls back to a safe answer: at least medium danger, the hotlines, a fixed "not sure" message and the offer of a person.
 ## Repository layout

HER_voice/
  web/                    Next.js app: survivor and staff pages
    src/app/(survivor)/   survivor pages
    src/app/staff/        staff pages
    src/components/       shared pieces (QuickExit, SafetyBar, ShelterCard, ...)
    src/api/              client.ts (backend calls) and mock.ts (demo replies)
    src/i18n/             all user-facing text: en.json and am.json
    src/content/          fixed content such as emergency numbers
  backend/                FastAPI service
    app/                  API routes and pipeline modules
    prompts/              editable model prompts
    data/                 laws, playbooks, rules, services, towns (all VERIFY)
    eval/                 evaluation sets and the eval runner
    tests/                offline tests
    config.yaml           model IDs, thresholds, safety settings
    render.yaml           Render deploy blueprint

More detail: [web/README.md](web/README.md) and [backend/README.md](backend/README.md).

## Run it locally

You need Node.js 18.18 or newer (20 is a safe choice) and Python 3.11 or newer.

### 1. Web app

cd web
npm install
npm run dev

Open http://localhost:3000. With no extra setup the web app calls the hosted API, so this step alone is enough to try the product.

### 2. Backend (only if you want to run the API yourself)

macOS or Linux:

cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --port 8000 --reload

Windows (PowerShell):

cd backend
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --port 8000 --reload

Then fill in backend/.env (see [Configuration](#configuration)) and check http://localhost:8000/health.

The API starts without a Gemini key, but every chat message then gets the fixed "not sure" fallback with the hotlines. The shelter and rights endpoints work either way.

Docker alternative:

cd backend
docker compose up --build api

### 3. Point the web app at your local backend

Create web/.env.local:

NEXT_PUBLIC_API_BASE=http://localhost:8000

Restart npm run dev after changing it.

## Configuration

### Web (web/.env.local, never committed)

| NEXT_PUBLIC_API_BASE | Result |
|---|---|
| not set | Hosted API (the default in src/api/client.ts and .env.production) |
| http://localhost:8000 | Your local backend |
| empty (NEXT_PUBLIC_API_BASE=) | Built-in mock replies from src/api/mock.ts, no backend needed |

The value is read at build time, so restart the dev server or rebuild after changing it.

### Backend (backend/.env, never committed)

| Variable | Needed | Purpose |
|---|---|---|
| GEMINI_API_KEY | For real chat replies | Access to the hosted Gemini models |
| TRIAGE_MODEL, REPLY_MODEL, SAFETY_MODEL, LANG_MODEL | For real chat replies | Exact model IDs, never aliases |
| ENV | No | Keep development until real verified data exists. production disables the demo login and the synthetic seed |
| DATABASE_URL | No | Only when retrieval.vector_backend is set to pgvector |
| TELEGRAM_BOT_TOKEN | No | Only for the Telegram runner |
| CONFIG_PATH | No | Path to the config file (default config.yaml) |

backend/.env.example lists them all.

## API overview

Survivor endpoints (no auth):
| Method | Path | Purpose |
|---|---|---|
| GET | /health | Status and the model IDs in use |
| POST | /message | Chat message in, safe reply out with danger level, sources and next options |
| GET | /rights | Know-my-rights answer with its law source and date |
| GET | /shelters | Verified service directory. Shelter addresses are never returned |
| POST | /referral-failure | Anonymous report that a service could not help; returns the next option |
| POST | /nearby | Find help near me. Location is coarsened in memory and then discarded |
| GET | /towns | Town list for the picker |
| POST | /consent, /handoff | Record consent, then create a case with only the fields she ticked |
| GET | /handoff/{case_id}/status | Status of her request |
| POST | /consent/{consent_id}/revoke | Withdraw consent |
| POST | /session/delete | Delete our copy of the session |

Staff endpoints (Bearer token from POST /auth/login):

| Method | Path | Purpose |
|---|---|---|
| POST | /auth/login | Demo login, disabled when ENV=production |
| GET, PATCH | /cases, /cases/{id} | Responder queue and actions |
| GET | /insights | Aggregates with small groups suppressed |
| GET | /audit-log | Read-only audit trail |
| GET, POST, PUT | /admin/services, /admin/laws | Admin editing (in memory for now) |

Full request and reply details are in [backend/README.md](backend/README.md). The shapes are shared with web/src/api/client.ts, so change both sides together.

## Safety and privacy rules

These protect the women who use the product. They are not optional.

**In the product**

- Quick exit is visible on every survivor page, and the browser tab title stays neutral.
- No analytics, no trackers, no third-party scripts or fonts.
- The browser stores only the language and settings. Never names, phone numbers or message text.
- Pages are not cached and send no referrer.
- Shelter street addresses are never shown or returned. Contact is by phone or intake route only.
- Nothing is shared with a volunteer without her consent, field by field, and she can withdraw it.

**In the backend**

- Personal details (phones, emails, names, exact places) are scrubbed before any text reaches an outside model.
- Logs never contain message text or model output. Events hold only region, case type, level, referral flags and timestamps.
- Replies use only playbook steps and retrieved facts. The system never invents laws, phone numbers, addresses or services.
- Every legal or service answer gets its source, its date and the line "information, not legal advice" from code, not from the model.
- Dashboard numbers hide any group below the minimum size.

**In what we say**

- Never promise perfect anonymity.
- Never claim a chat is erased from her phone or from Telegram. Only our own copy can be deleted.

**In the repository**

- No real survivor data anywhere, including tests, screenshots and demo content.

## Tests

Backend (offline, no API key needed):

cd backend
python -m pytest -q
python -m eval.run_eval --offline

The eval report covers danger recall, false alarms, blocked or empty replies, law retrieval accuracy, red-team prompts and planted personal details that must never reach the model.

Web:

cd web
npx tsc --noEmit
npm run build

## Deployment

**Backend on Render.** Docker service with root directory backend, health check GET /health. Set GEMINI_API_KEY and the four model IDs in the Render dashboard. backend/render.yaml is a ready blueprint. Free services sleep when idle, so the first request after a quiet period can take 30 to 60 seconds.

**Web on Vercel.** Root directory web. web/.env.production already points at the hosted API, so no environment variable is needed unless the API address changes.

## Before real use: the VERIFY list

Search for what is still unconfirmed:

grep -rn VERIFY web/src backend/data backend/app backend/config.yaml

What must be reviewed, and by whom:
 | Item | Where | Reviewer |
|---|---|---|
| Emergency numbers | web/src/content/emergency.ts, backend/data/services.json | Confirmed by phone with each owner |
| Law texts and citations | backend/data/laws/ | Legal reviewer |
| Services and shelters | backend/data/services.json, backend/data/towns.json | Each partner, by phone |
| Playbook steps | backend/data/playbooks/ | GBV expert |
| Safety check questions | web/src/components/SafetyCheck.tsx | GBV expert |
| Danger keywords and forbidden phrases | backend/data/rules/ | GBV expert and native speakers |
| All Amharic text | web/src/i18n/am.json, fixed strings in backend/app/ | Native speaker |
| Model prompts | backend/prompts/ | Clinical lead |

The complete checklist with every ID is in [backend/README.md](backend/README.md). Do not fill any of it from memory.

Also still to build before real use: real staff accounts in place of the demo login, and persistent storage for cases and admin edits (they are held in memory today).

## Contributing

- Branch from an up-to-date main: web/<short-name> for web work.
- Small commits, one logical change each, with files staged by name.
- Commit message: type(area): what changed, for example feat(survivor): add quick exit button.
  Types: feat, fix, style, refactor, docs, chore, test.
- Never commit .env files with secrets, node_modules/ or build output.
- Never force push. If a push is rejected, git pull --rebase and push again.
- Open a pull request into main.

## Team

- Eleni Tadese
- Abigiya Mulugeta
- Haymanot Getachew
- Hemen Girma
