# AspectIQ 3.0 — Context-Aware, Explainable & Adaptive Opinion Intelligence Platform

AspectIQ 3.0 is a full-stack, domain-independent Natural Language Processing and Aspect-Based Sentiment Intelligence platform built with React, TypeScript, Vite, Tailwind CSS, Express, SQLite (`node:sqlite`), and `@google/genai`.

## Core Capabilities

1. **Evidence-Based Explainable NLP (`/workspace/statement-analyzer`, `/workspace/explainability-explorer`)**
   - Extracts explicit and implicit aspects, opinion expressions, emotions, tones, communication intent, sarcasm/irony, and discourse markers (`negation`, `double_negative`, `intensifier`, `contrast`, `sarcasm`, `conditional`, `implicit_target`).
   - Enforces verbatim substring grounding (`evidencePhrase` + character offsets) in `server/nlp/explainabilityEngine.ts` and suppresses hallucinated/ungrounded aspects.
   - Interactive phrase highlighting links each aspect row directly to its supporting evidence span.

2. **Uncertainty-Aware Analysis & Calibration Discipline**
   - Strictly separates **Evidence Strength** (`Strong | Moderate | Weak | Insufficient`) from **Model Confidence** (`calibrated_softmax` for local classical models vs. `heuristic_evidence_estimate` for LLM inference).
   - Flags low-confidence predictions, ambiguous aspects, and abstains (`abstained: true`) when textual evidence is insufficient.

3. **Adaptive Aspect Discovery (`/workspace/aspect-discovery`)**
   - Embeds extracted opinion spans or custom statement collections using `gemini-embedding-2`.
   - Automatically selects cluster count *k* via cosine silhouette maximization (or accepts manual *k*), synthesizes cluster themes, and persists interactive cluster curation (**Rename, Merge, Split, Reject, Restore**) in SQLite.

4. **Temporal Aspect Intelligence (`/workspace/temporal-intelligence`)**
   - Strictly parses real record timestamps (never fabricates dates; audits missing/invalid counts).
   - Groups statements into day, week, or month buckets, detects **Improving**, **Deteriorating**, and **Emerging Negative** aspects, identifies z-score complaint spikes with verbatim quotes, and displays explicit correlation-vs-causation caveats.

5. **Comparative Intelligence (`/workspace/comparative-intelligence`)**
   - Side-by-side comparison across two **Batch Datasets**, two **Entities/Products**, two **Time Periods**, or **Inference Configurations** (`Gemini API Engine` vs. deterministic `Local Clause-Scoped NB + Lexicon`).

6. **Batch & Conversation Intelligence (`/workspace/batch-intelligence`, `/workspace/conversation-analyzer`)**
   - Progressive CSV and multi-line batch processing with column auto-detection (`statement`, `speaker`, `timestamp`, `entity`), per-row validation, error exports, and multi-turn conversation tone/topic tracking.

7. **Human Feedback & Adaptive Improvement (`/workspace/analysis-history`, `/workspace/model-comparison`)**
   - Persists structured aspect, opinion, extraction, and sentiment corrections in SQLite, aggregates **Feedback Analytics**, and runs strict zero-leakage **Before vs. After** held-out evaluation on the local `TF-IDF + Logistic Regression` classifier. (Hosted Gemini API weights are never modified.)

8. **Research Evaluation Lab (`/workspace/model-comparison`) & System Diagnostics (`/workspace/diagnostics`)**
   - Evaluates local `TF-IDF + Logistic Regression`, `Local Clause-Scoped NB + Lexicon`, and an optional capped live Gemini API held-out slice (`<= 20` rows) on annotated corpora or uploaded labeled CSVs.
   - Computes Accuracy, Macro & Per-Class Precision/Recall/F1, Aspect Extraction F1, Aspect-Sentiment Pair F1 (or explicit `N/A`), Confusion Matrices, and Misclassification Examples, with CSV/JSON report export.
   - Live System Diagnostics surfaces active runtime details, SQLite table counts, and upstream API latency/token logs.

## Architecture Overview

- **Active Full-Stack Runtime (`server.ts`)**: Express + Vite middleware serving the React SPA and `/api/*` endpoints on port `3000`, backed by SQLite (`.data/aspectiq.db`).
- **Secondary Reference Module (`/backend`)**: Legacy Python FastAPI reference files retained in the repository; inactive during the active Node/Express runtime.
- **Zero Fabricated Metrics Policy**: No hardcoded accuracy benchmarks, synthetic dates, or mock analysis results. Deep-learning PyTorch baselines (`Bi-LSTM`, `ATAE-LSTM`, `BERT-Base`) remain unpopulated (`--`) until executed in a Python GPU runtime.

## Environment Variables

Configure via `.env` (for local development, copied from `.env.example`) or Google AI Studio **Settings > Secrets** (never exposed to browser code):

- `GEMINI_API_KEY`: Server-side Gemini API key used by `server/services/geminiNlpProvider.ts`, `server/services/conversationService.ts`, and `server/services/semanticService.ts`.
- `GEMINI_MODEL`: Optional Gemini text/multimodal model override (defaults to `gemini-3.1-flash-lite` when unset).
- `APP_URL`: Optional hosted application URL.

```powershell
# Local Windows PowerShell setup:
Copy-Item .env.example .env
# Edit .env to set GEMINI_API_KEY=<your-key>
```

## Commands

```bash
npm install
npm run dev       # Start full-stack Express + Vite server on port 3000
npm run build     # Production Vite build
npm run lint      # TypeScript check (tsc --noEmit)
npx tsx --test server/tests/deterministic.test.ts  # Run deterministic NLP & evaluation test suite
```
