# Aurelia

Aurelia is a demo website for a fictional specialist clinic. Visitors can explore dental, dermatology, and wellness services, ask the concierge a question, request a consultation, or sign up for updates. The n8n backend answers questions from a knowledge base, qualifies inquiries, and shares a booking link when one is configured.

## Run the demo locally

With Node.js 22.13 or later installed, run these commands from the repository root.

```sh
cd demo-site
node server.mjs
```

Open <http://127.0.0.1:4173>. Try the **Ask a question** button or submit a consultation request with fictional details. On a fresh setup, the preview runs without an n8n account or API keys. It uses a built-in chat reply and saves sample visits, inquiries, and signups in a local SQLite database.

## How the workflows fit together

| Workflow | What it does |
| --- | --- |
| [01 · Error Watchdog](01-error-watchdog.json) | Records workflow failures for review. |
| [02 · Knowledge Base](02-knowledge-base-tool.json) | Looks up published information about services and clinic policies. |
| [03 · CRM and Booking](03-crm-booking-engine.json) | Records visits and signups, deduplicates inquiries, and qualifies leads for follow-up. |
| [04 · Website Concierge](04-inbound-sales-concierge.json) | Receives website events and uses the knowledge base and CRM to respond to chat. |

## Connect your own n8n instance

1. Apply the [PostgreSQL schema](database/001_aurelia.sql) in Neon. Import the four workflow JSON files into n8n, select your Postgres credential in workflows 01–03, and update the workflow references to use your imported copies. Follow the [Neon setup guide](CLIENT_ARCHITECTURE.md#connect-neon-to-n8n) to configure access and seed the knowledge base.
2. Add `N8N_BASE_URL` and `N8N_CONCIERGE_KEY` to a `.env` file in the repository root. Use your n8n instance URL and the key configured for the concierge webhook. Git ignores `.env`.
3. Activate the workflows and start the site from `demo-site` with `node --env-file-if-exists=../.env server.mjs`.

See the [architecture guide](CLIENT_ARCHITECTURE.md) for the storage tables, booking and follow-up setup, and deployment checks.
