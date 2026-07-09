# MedConnect CRM — AI-First HCP Interaction Module

A pharma-focused CRM module that lets field representatives log Healthcare Professional (HCP) interactions with the help of an AI Assistant powered by **LangGraph**. Built end-to-end per the Naukri technical assignment.

- **Frontend**: React 19 + Redux Toolkit + Tailwind + shadcn/ui
- **Backend**: FastAPI (async) + SQLAlchemy 2 + MySQL
- **AI Framework**: LangGraph (StateGraph with 5 tools)
- **LLM**: Gemini 2.5 Pro (default) — swappable to GPT-5 via `.env`
- **Font**: Google Inter (per spec)

---

## Quick Look

```
┌────────────────────────────────────────────────────────────────────────┐
│  MedConnect CRM · HCP Interaction Module           LangGraph · Gemini │
├──────────────────────────────────────────────┬─────────────────────────┤
│  Log HCP Interaction                         │  AI Assistant           │
│  ├ HCP Name  ├ Type  ├ Date  ├ Time          │  ─────────────────────  │
│  ├ Attendees (tag input)                     │  (streaming chat)       │
│  ├ Topics    (tag input)                     │                         │
│  ├ Voice-to-text (Web Speech API + consent)  │  Tool: summarize        │
│  ├ Materials Shared  · Samples Distributed   │  Tool: analyze_sent…    │
│  ├ Sentiment (Positive / Neutral / Negative) │  Tool: suggest_follow…  │
│  ├ Key Outcomes  · Follow-up Actions         │                         │
│  └ [Log Interaction] button                  │  [ describe interaction ]│
│                                              │  [Send]                 │
│  Recent Interactions list (edit / delete)    │                         │
└──────────────────────────────────────────────┴─────────────────────────┘
```

---

## LangGraph — The 5 CRM Tools

The agent lives in `backend/agent.py`. It is a `StateGraph` with three nodes:

```
START → classify → tool → respond → END
```

`classify` asks the LLM to pick the best tool (or `chat`). `tool` executes it. `respond` composes the user-facing reply. Every event (`tool_call`, `tool_result`, `final`) is streamed to the frontend as **Server-Sent Events**.

| # | Tool                    | What it does                                                                                          | Deep-dive                          |
|---|-------------------------|-------------------------------------------------------------------------------------------------------|------------------------------------|
| 1 | `log_interaction`       | Persists a **new** interaction row in MySQL. Auto-creates the HCP if not found.                       | **See details below** (mandatory)  |
| 2 | `edit_interaction`      | Updates any field of an existing interaction by `interaction_id`.                                     | **See details below** (mandatory)  |
| 3 | `summarize_interaction` | LLM produces a JSON summary + entity extraction (topics, attendees, materials, samples, outcomes).    | Auto-populates the form.           |
| 4 | `analyze_sentiment`     | LLM classifies HCP sentiment → `Positive` / `Neutral` / `Negative` + rationale + confidence.          | Sets the sentiment picker.         |
| 5 | `suggest_follow_up`     | LLM proposes 3–5 short imperative next-steps + a suggested date + priority.                           | Fills the Follow-up Actions field. |

### Tool 1 — `log_interaction` (detailed)

```python
async def tool_log_interaction(args, ctx):
    # 1. Resolve HCP (either by id, or create one by name)
    # 2. Build Interaction ORM row from args (with sensible defaults)
    # 3. Commit + refresh + return {"ok": True, "interaction_id": ...}
```

**Inputs (any subset):** `hcp_name`, `hcp_id`, `interaction_type`, `date`, `time`, `attendees[]`, `topics[]`, `materials_shared[]`, `samples_distributed[]`, `sentiment`, `key_outcomes`, `follow_up_actions`, `ai_summary`, `voice_transcript`.
**Output:** `{"ok": true, "interaction_id": "...", "hcp_id": "...", "hcp_name": "..."}`.

Called end-to-end from natural language such as *"Log a call with Dr. Priya on Jan 15 — positive, shared the Cardio-X brochure."* The agent's `classify` node routes the request here, and the `respond` node writes the confirmation the user sees.

### Tool 2 — `edit_interaction` (detailed)

```python
async def tool_edit_interaction(args, ctx):
    # 1. Read interaction_id (either from args, or from ctx = the row currently open in the UI)
    # 2. For every provided field in `args`, setattr(row, field, value)
    # 3. commit + return {"ok": True, "updated_fields": [...]}
```

**Inputs:** `interaction_id` (required, unless the user is currently editing a row — the frontend passes it as `context_interaction_id`), plus any of the field names updatable in `Interaction`.
**Output:** `{"ok": true, "interaction_id": "...", "updated_fields": ["sentiment", "follow_up_actions"]}`.

Called from prompts like *"Change the sentiment to Negative and add 'send published trial data' to follow-ups."*

### Tools 3–5 (LLM-only)

Each of these wraps an `llm_complete(system, user)` call with a strict JSON contract, parses the reply, and returns a structured dict. The frontend applies the result directly to the current form draft (`patchDraft`) so the AI can *drive the UI*, not just chat about it.

---

## Repository Layout

```
.
├── backend/
│   ├── server.py         # FastAPI app + routes + SSE stream
│   ├── agent.py          # LangGraph StateGraph + 5 tools
│   ├── llm.py            # LLM wrapper (Gemini / OpenAI via emergentintegrations)
│   ├── db.py             # Async SQLAlchemy engine + init_db()
│   ├── models.py         # ORM models: HCP, Interaction, Material, Sample, ChatMessage
│   ├── schemas.py        # Pydantic request/response schemas
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── package.json      # React + Redux Toolkit + shadcn/ui
    ├── src/
    │   ├── App.js
    │   ├── pages/LogInteractionScreen.jsx
    │   ├── components/
    │   │   ├── Header.jsx
    │   │   ├── LogInteractionForm.jsx
    │   │   ├── InteractionList.jsx
    │   │   └── AiAssistantPanel.jsx      # SSE consumer
    │   ├── store/                        # Redux slices: hcps / interactions / catalog / chat
    │   ├── hooks/useVoiceRecognition.js  # Web Speech API wrapper
    │   └── lib/api.js
    └── .env.example
```

---

## Running Locally

### 1. Prerequisites
- Python 3.11+
- Node 18+ and Yarn
- MySQL 8+ (or MariaDB) running locally

### 2. Database

```sql
CREATE DATABASE hcp_crm CHARACTER SET utf8mb4;
CREATE USER 'hcpuser'@'localhost' IDENTIFIED BY 'hcppass';
GRANT ALL ON hcp_crm.* TO 'hcpuser'@'localhost';
FLUSH PRIVILEGES;
```

Tables are created automatically on backend startup (SQLAlchemy `create_all`). The DB is seeded with 5 sample HCPs, 4 materials, and 3 sample kits so the reviewer can start clicking immediately.

### 3. Backend

```bash
cd backend
cp .env.example .env       # then edit values (see below)
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

Backend runs at `http://localhost:8001` — all routes are under `/api`.

### 4. Frontend

```bash
cd frontend
cp .env.example .env       # set REACT_APP_BACKEND_URL=http://localhost:8001
yarn install
yarn start
```

Frontend runs at `http://localhost:3000`.

### 5. Environment variables

**`backend/.env`**

```env
DATABASE_URL="mysql+aiomysql://hcpuser:hcppass@127.0.0.1:3306/hcp_crm"

# LLM provider: "gemini" or "openai"
LLM_PROVIDER="gemini"
LLM_MODEL="gemini-2.5-pro"      # or "gpt-5.4" / "gpt-5.2"

# Universal LLM key (Emergent) works for BOTH Gemini and OpenAI models.
# Replace with your own Gemini or OpenAI key when running standalone.
EMERGENT_LLM_KEY="sk-emergent-xxxx"
```

**`frontend/.env`**

```env
REACT_APP_BACKEND_URL=http://localhost:8001
```

---

## API Reference (all under `/api`)

| Method | Path                              | Purpose                              |
|--------|-----------------------------------|--------------------------------------|
| GET    | `/`                               | Health + which LLM is configured     |
| GET    | `/hcps`                           | List HCPs                            |
| POST   | `/hcps`                           | Create HCP                           |
| GET    | `/materials`                      | List marketing materials             |
| GET    | `/samples`                        | List drug samples                    |
| GET    | `/interactions`                   | List interactions (newest first)     |
| POST   | `/interactions`                   | Create interaction (structured form) |
| GET    | `/interactions/{id}`              | Get one                              |
| PATCH  | `/interactions/{id}`              | Partial update                       |
| DELETE | `/interactions/{id}`              | Delete                               |
| POST   | `/agent/chat`                     | Talk to the LangGraph agent (SSE)    |
| GET    | `/agent/history/{session_id}`     | Get persisted chat history           |

### Agent SSE payload

```json
POST /api/agent/chat
{
  "session_id": "s-abc",
  "message": "Log a positive call with Dr. Priya about Cardio-X on Jan 15.",
  "context_hcp_id": null,
  "context_interaction_id": null
}
```

Response is a stream of `data: {...}\n\n` events with `type` ∈ `tool_call | tool_result | final | error`. See `AiAssistantPanel.jsx` for the consumer implementation.

---

## Switching to OpenAI GPT-5

Just edit `backend/.env`:

```env
LLM_PROVIDER="openai"
LLM_MODEL="gpt-5.4"
```

No code change is required — `llm.py` uses the provider/model pair with the universal key.

---

## Notes on the Assignment

- **LangGraph is mandatory** — `agent.py` uses `langgraph.graph.StateGraph` with nodes wired `classify → tool → respond → END`. This is not a wrapper around a single LLM call — the graph is what makes the tool choice, calls the tool, and hands back to the LLM to compose a user-visible reply.
- **5 tools** are implemented and demoable — see the table above.
- **Frontend uses React + Redux** (Redux Toolkit) with slices for `hcps`, `interactions`, `catalog`, and `chat`. The AI panel dispatches `patchDraft` when tool results arrive, so the AI can pre-fill the form.
- **Voice Node** uses the browser's Web Speech API (`webkitSpeechRecognition`) with an explicit consent checkbox. No external service, no key needed.
- **Google Inter** is loaded from Google Fonts in `index.css` and set as the default `sans` family in Tailwind.
- The DB is MySQL (per assignment). Switching to PostgreSQL requires only changing `DATABASE_URL` (SQLAlchemy handles the dialect).

---

## Demo Script (10–15 min video)

1. **Open the app** → point out the split view (form on the left, AI Assistant on the right).
2. **Log an interaction manually** — pick Dr. Priya, add topic tags, tick materials/samples, choose Positive, click *Log Interaction*.
3. **Show the AI Assistant using each tool** by sending these prompts:
   - *"Summarize this note: met Dr. Mehta about Insulex, he had concerns about cost."* → **summarize_interaction** (fills the form).
   - *"What is the sentiment of that conversation?"* → **analyze_sentiment**.
   - *"Suggest 4 follow-up actions."* → **suggest_follow_up**.
   - *"Now log this as an interaction for Dr. Arjun Mehta on Jan 20."* → **log_interaction**.
   - *"Actually change the sentiment to Neutral."* → **edit_interaction** (with `context_interaction_id`).
4. **Walk through the code**: `agent.py` (the graph + tools), `AiAssistantPanel.jsx` (the SSE consumer), the Redux store.
5. **Recap** what the assignment asked for and how each requirement is met.

Enjoy 🎯
