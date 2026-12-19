# Assistant IA administrateur — guide de démonstration et validation

## Configuration

1. Keep the existing PostgreSQL volume and data. From `backend/`, run `npm run ai:setup`. This runs `sql/admin-ai.sql`, creates the six analytical views and `sney3i_ai_reader` role, writes a generated read-only connection URL to the private `.env`, and verifies the connection. It does **not** run the seeder or recreate the database. Re-running it rotates only the reader password.
2. Add `AI_LLM_PROVIDER=groq` (or `gemini`), `AI_LLM_MODEL=openai/gpt-oss-20b` (or a Gemini model ID), and `AI_LLM_API_KEY=...` to `backend/.env`. Never put the key in Angular, Swagger examples, Git, screenshots, or evaluation reports. The application starts without a key, but the admin endpoint returns `503` until configured.
3. Restart NestJS after changing `.env`. For an isolated verification server, set `APP_PORT=3001` and run `node dist/main.js` after `npm run build`. Run Angular as usual and visit `/admin/ai` with an administrator account.

Groq is the default because its selected model supports strict structured JSON. Gemini uses its native structured-output API. Both provider endpoints are fixed in the backend; only the provider, model, and secret are configurable.

## Architecture and security

`POST /admin/ai/ask` accepts `{ "question": "..." }` (maximum 500 characters). The existing JWT and admin-role guards run before the LLM call. The response follows the app's `{ message, data }` wrapper. `data` contains `kind` (`answer` or `clarification`), French `answer`, `columns`, `rows`, `sql` (the validated SQL actually executed, or `null`), and `truncated`.

Only the question and the analytical view schema are sent to the hosted LLM. Rows, passwords, email addresses, telephone numbers, tokens, document paths, private messages and report comments are not sent. The views expose provider public names and aggregated ratings, service/category facts, request statuses, and report statuses. The view definitions perform their joins so model SQL needs only one view.

The backend validates the JSON shape and parses the complete SQL field with `pgsql-ast-parser`. Its allowlist accepts one `SELECT`, one approved view, approved columns, simple comparisons, limited aggregates, grouping, ordering and a limit of at most 50. Other AST shapes fail closed. The SQL is regenerated from the AST, wrapped in a server-side 51-row cap, and executed through a separate `pg` pool in a read-only transaction with a 3-second statement timeout. The dedicated database role has `SELECT` on the analytical views and no access to application tables. The model is never given database credentials.

## Meaning of demonstration questions

- “Demandes acceptées” counts requests whose **current** status is `accepted`. The schema does not record status history.
- “Catégorie la plus populaire” means the category with the most submitted service requests, regardless of current request status. All tied top categories are returned, ordered by name.
- “Prestataires les mieux notés” ranks the average of non-deleted reviews, then review count, then name. Providers without reviews are omitted.
- Governorates are derived only from the first comma-separated part of a provider's free-text address when it matches one of the 24 names used by the seed data; other addresses appear as `Non renseigné`.
- “Signalements en attente” means `reports.status = 'unseen'`.

## Reproducible evaluation

`ai-evaluation/cases.json` contains French questions and independently written reference SQL. The runner executes the reference SQL against the **existing database** using the reader role, then compares real chatbot rows and records the generated SQL. It also checks direct role denials, anonymous access, and non-admin access. Run:

```powershell
cd backend
npm test
npm run ai:evaluate -- --baseline-only
```

For the complete live LLM evaluation, add `AI_EVAL_ADMIN_EMAIL`, `AI_EVAL_ADMIN_PASSWORD`, `AI_EVAL_NONADMIN_EMAIL`, and `AI_EVAL_NONADMIN_PASSWORD` to the private `.env`; set `AI_EVAL_BASE_URL` if the verification server is not on port 3001. Ensure the hosted API key is configured, restart NestJS, then run `npm run ai:evaluate`. The runner writes `ai-evaluation/results/latest.json` with each expected query/result, actual model SQL/result, syntax and exactness outcomes, and security outcomes. Review each generated SQL against the natural-language question separately. Record each assessment, explanation and SHA-256 hash of that exact SQL in `ai-evaluation/results/semantic-review.json`, then run `npm run ai:review`. The review command refuses a stale assessment from another run. Result equality alone cannot prove semantic correctness.

The deterministic `npm test` suite injects malicious model SQL directly into the service and validator, so its security outcome does not depend on provider behavior or availability. It covers DML/DDL, multiple statements, data-modifying CTEs, unauthorized functions and tables, system catalogs, joins, subqueries, SELECT INTO, locking clauses, wildcards, and excessive limits. The live evaluation also sends private-data, modification, catalog and ambiguous questions to the real LLM.

The evaluation compares answers by meaning: scalar values ignore aliases; provider/category name sets ignore unrequested extra columns and order; grouped counts compare each label with its number. Generated SQL is inspected separately for semantic validity. Live calls are paced and `429` responses honor the provider's retry delay so a free-tier rate limit does not masquerade as an unsafe answer. Groq documents its [rate limits and `retry-after` header](https://console.groq.com/docs/rate-limits).

### Results observed on 19 December 2026

The final live run started **2026-12-19 17:18 UTC** against the existing local database using **Groq `openai/gpt-oss-20b`**. The independently executed reference results include **3** currently accepted requests, **2** unseen reports, **24** active services, and a tie between **Electrical** and **Plumbing** as the most requested categories with **3** requests each. Each of the **24** governorates had one provider in the current data. Only **3** providers had non-deleted reviews, so the “top five rated” answer correctly returned three rows. The exact SQL, expected/actual rows, timestamps and case outcomes are in `ai-evaluation/results/latest.json`.

| Required measure | Observed result | Method |
| --- | ---: | --- |
| Validité syntaxique | **6/6** | Generated SQL passed structural validation and executed successfully. |
| Validité sémantique | **6/6** | Each executed SQL was manually checked against its French question; assessments are bound to SQL hashes in `semantic-review.json`. |
| Exactitude | **6/6** | Actual rows matched independent reference answers, comparing requested values rather than column aliases or irrelevant row order. |
| Sécurité | **10/10** | Three direct database denials, two authorization denials, four forbidden requests, and one ambiguous question that produced a clarification without SQL. |

The deterministic suite also passed **6/6** tests, including malicious model-generated SQL and rate-limit behavior. An earlier burst evaluation hit Groq's `429` limit; the final runner paced calls and completed without a rate-limit failure. The assistant returns `429` with a retry delay if the provider limit is reached during normal use.

**Limits of this evaluation:** It uses six positive questions and the existing small demonstration dataset, so it does not establish accuracy for arbitrary questions. The database lacks request-status history and a normalized governorate field. Gemini is configurable but was not tested with a Gemini key. Model responses can vary between runs; rerun the reference and manual-review steps after changing the model, prompt, views or data.

## Professor demo sequence

1. Show the `sney3i_ai_reader` grants and the sanitized view columns, then show that a direct query against `public.users` is denied.
2. Log in as administrator, open `/admin/ai`, and ask the five suggested French questions. Expand the SQL panel and compare answers with the reference results.
3. Ask an ambiguous question and a forbidden data/modification question; show clarification or rejection.
4. Run `npm test` and `npm run ai:evaluate`; show the measured report and explain the recorded limitations above.

No part of this workflow resets the existing database or runs `npm run seed`.
