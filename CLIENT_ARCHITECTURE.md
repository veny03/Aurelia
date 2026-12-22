# Aurelia website and lead concierge

The website runs as a small Node.js server and sends authenticated requests to workflow 04. The workflow exports use Neon PostgreSQL for storage. Earlier deployments used n8n Data Tables and need the migration below.

## Run the website

From the demo-site directory, run npm run dev with Node.js 22.13 or later. Open http://127.0.0.1:4173. The command reads N8N_BASE_URL and N8N_CONCIERGE_KEY from the workspace .env file. The n8n public API key is for administration. The separate concierge key stays on the website server.

For an offline preview, run npm run preview without N8N_CONCIERGE_KEY in the shell. The preview serves only on the loopback address and saves sample visits, inquiries, and signup requests in demo-site/.demo-data/aurelia.sqlite. AURELIA_DATA_DIR can point to a separate test folder. Preview chat uses a short built-in reply.

For Render, create a Node Web Service with `demo-site` as the root directory, `npm install` as the build command, and `npm start` as the start command. Use Node.js 22.13 or later and set `NODE_ENV=production`, `N8N_BASE_URL`, and `N8N_CONCIERGE_KEY` in the service environment. Keep the concierge key in Render's secret settings. The server listens on Render's `PORT` and issues secure session cookies in production. [Render web services](https://render.com/docs/web-services)

For Vercel, set the Root Directory to `demo-site` and use the Node.js runtime with the default build and output settings. Add `N8N_BASE_URL` and `N8N_CONCIERGE_KEY` as server-side environment variables, then redeploy after changing them. Vercel runs the website server, which forwards requests to n8n. The n8n workflows hold the Neon database connection. [Vercel Node deployments](https://vercel.com/changelog/deploy-node-servers-with-zero-configuration) · [Vercel environment variables](https://vercel.com/docs/environment-variables)

## Workflows

| Workflow | Role |
| --- | --- |
| [01 · Error Watchdog](01-error-watchdog.json) | Records execution failures in `aurelia.error_logs`. Operations Telegram and SMTP alerts are optional. |
| [02 · Knowledge Base](02-knowledge-base-tool.json) | Looks up published rows in `aurelia.knowledge_base`. Populate it with approved public facts for the clinic. |
| [03 · CRM and Booking](03-crm-booking-engine.json) | Captures contactable inquiries, applies qualification rules, records website visits and email signup requests, and provides a Warm follow-up branch for a configured contact service. |
| [04 · Website Concierge](04-inbound-sales-concierge.json) | Receives authenticated website submissions, routes activity to 03, and handles chat using 02 and 03 as tools. |
| [05 · Website Appointment Booking](05-website-appointment-booking.json) | Lists live appointment slots and confirms reservations against Neon, using the existing website webhook authentication. |

The site serves /api/chat, /api/visit, /api/inquiry, and /api/subscribe. These route through one n8n webhook. The website assigns a signed, short-lived session ID and sets the web channel. The browser sends campaign fields and a referring host. The visit record uses the session ID and excludes contact fields.

## Where the records go

- **`aurelia.website_visits`** holds one row per recorded browsing session. The session ID can be joined to the first or last website session on a lead.
- **`aurelia.leads`** holds inquiries deduplicated by email or phone. For the demo, dental care, dermatology, and wellness are covered. A covered specialty and stated readiness within 30 days produce Hot. A covered specialty and a stated later timeframe produce Warm. Missing fit or timing produces New Inquiry. An uncovered service produces Out of scope. Configure the real client’s service coverage in CRM Client Settings. Use `booking_confirmed_at` for confirmations from the appointment provider or the sales team.
- **`aurelia.marketing_subscribers`** holds explicit email signup requests as `pending_confirmation`. Connect the approved email provider and its confirmation and unsubscribe flow before enrolling contacts in promotional campaigns. Consultation contact permission is stored separately in `aurelia.leads`. Existing signup rows preserve their subscription status on repeat submissions.
- **`aurelia.knowledge_base`** holds approved FAQ, package, price, and policy rows. Set `active` to true to make a row available to chat.
- **`aurelia.error_logs`** holds sanitized failure summaries for operational review.

The consultation form requests a callback from the care team. For a booking link, configure the real HTTPS scheduling URL in CRM Client Settings. To enable automated Warm follow-ups, configure the delivery service and its auth credential, then enable both the dispatch node and 15-minute trigger. The service must verify current permission and deduplicate by the workflow's Idempotency-Key. Keep marketing sends with the email provider.

## Website appointment booking

Apply [the booking migration](database/003_aurelia_appointment_booking.sql) after the initial Aurelia schema. Workflow 05 uses the same header credential as workflow 04 and the same restricted Postgres credential as workflows 01–03. The website reads availability and submits reservations through workflow 05. A reservation stores the fee and time, shows a reference, and updates the matching CRM lead. One shared slot can be confirmed at a time. Visitors can still use the consultation request form for a callback.

The schedule uses West Africa Time, Monday to Friday from 9 a.m. to 5 p.m., with 30-minute consultations. Online reservations open 24 hours ahead and show up to 30 days of availability. The initial fee is NGN 15,000, payable at the clinic. Store clinic closure dates in `aurelia.booking_closures` and review existing reservations before closing a date. For changes, find the appointment by reference and mark the cancelled appointment `cancelled` before reserving a new slot.

The migration starts with `aurelia.booking_settings.enabled` set to `false`. [The clinic contact migration](database/005_aurelia_clinic_contact.sql) publishes the Ikeja GRA, Lagos planning area, the care team email, and the planned consultation hours to the concierge. The website shows the same details. Confirm the street address and directions before opening the booking calendar. Update the location and hours entries with the confirmed details, activate the remaining [owner policy entries](database/004_aurelia_owner_policies.sql), and set `aurelia.booking_settings.enabled` to `true` to show available times.

## Verify a client deployment

Use synthetic identities for the first run. Open the site with a campaign parameter and verify one visit row. Submit a consultation request and check that its session ID links to the visit. Retest the same contact to verify a single CRM row. Try soon, later, and undecided timelines, and verify the resulting lead stages. Submit the separate updates form and check pending_confirmation. Ask the chat about a published fact and verify it offers to confirm unknown prices. Once confirmation data comes back from the booking provider, report visits, inquiries, qualified inquiries, and confirmed bookings by acquisition source.

## Connect Neon to n8n

1. Create or select a client-owned Neon project. In the Neon SQL Editor, select the intended branch and database, then run [the Aurelia schema](database/001_aurelia.sql) as the database owner. It creates the five tables and the `aurelia_n8n` permissions role. [Neon SQL Editor](https://neon.com/docs/get-started/query-with-neon-sql-editor)
2. Follow Neon’s restricted-role password setup with `psql` to create a dedicated login named `aurelia_app`. Run `GRANT aurelia_n8n TO aurelia_app;` as the database owner. Enter the password generated by Neon in n8n credentials. [Neon restricted role setup](https://neon.com/docs/manage/roles#create-a-restricted-role-without-exposing-its-password)
3. In n8n, create a **Postgres** credential named **Aurelia Neon**. Use the pooled hostname from Neon’s **Connect** dialog, the database name, user `aurelia_app`, port `5432`, SSL **Require**, and **Ignore SSL Issues** off. In a Postgres node, run `SELECT current_database(), current_user, to_regclass('aurelia.leads');` and verify that it returns the intended database, `aurelia_app`, and `aurelia.leads`. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) · [n8n Postgres credentials](https://docs.n8n.io/integrations/builtin/credentials/postgres)
4. Import workflows 01–04 in a test n8n instance. Workflows 01–03 use Postgres node version 2.6. Select **Aurelia Neon** in their Postgres nodes and update workflow 04’s two tools and website-event routing to reference the imported 02 and 03. Set the imported 01 as the error workflow where applicable. To exercise the full website, set its `N8N_BASE_URL` and `N8N_CONCIERGE_KEY` for the test instance. To test copies in an existing n8n instance, give the copied concierge a unique webhook path and post synthetic test events to it directly.
5. Populate `aurelia.knowledge_base` with approved rows before testing chat. If an earlier n8n deployment already has data, import its Data Tables into the five corresponding PostgreSQL tables. Keep lead and session IDs, timestamps, contact permissions, and subscription status. Map any knowledge row without a `knowledge_id` to a stable ID, convert old text booleans to PostgreSQL booleans, and convert blank email, phone, unique follow-up keys, and optional timestamps to SQL `NULL`. Check row counts and resolve identity conflicts before switching over.
6. Run the deployment checks above with synthetic data. For an existing installation, pause writes, import any rows added since the test copy, and switch the website to the verified concierge webhook.

Link the booking provider’s confirmed appointment event to the lead. For promotional email, verify the sending domain and connect the current signup form to the provider’s confirmation process. [Brevo confirmation flow for an existing form](https://help.brevo.com/hc/en-us/articles/27353832123026-Set-up-a-double-opt-in-process-for-a-sign-up-form-created-outside-of-Brevo)

## Website imagery

The hero asset at demo-site/assets/aurelia-hero.jpg was generated with the built-in ImageGen tool and encoded as a web-ready JPEG.

<details>
<summary>ImageGen prompt</summary>

> Use case: ads-marketing. Generate a polished, photorealistic editorial hero photograph for the fictional Aurelia Specialist Clinic website. Wide landscape 3:2 image, used as the large right half of a modern clinic homepage, also cropped to a slightly square composition on phones. A poised Black woman specialist in her early 40s with a neat natural hairstyle and finely tailored pale blue-green clinical coat sits in an unhurried consultation with an adult Black woman patient. Capture the specialist listening with full attention and the patient in three-quarter profile from the near side, both candid and at eye level. Keep their faces and meaningful interaction inside the middle 65% of the image. Contemporary consultation room, strong clean lines, beautiful dark teal millwork, pale honed stone, unbleached linen and a large softly sunlit window. Warm skin tones and rich green-blue shadow against restrained neutral cabinetry. Medium-wide architectural portrait at 45mm, natural light, tightly art-directed color and depth, authentic anatomical details, premium editorial healthcare photography, grounded and quietly confident. No text, branding, watermark, medical procedure, exaggerated stock-photo smile, or lens flare.

</details>
