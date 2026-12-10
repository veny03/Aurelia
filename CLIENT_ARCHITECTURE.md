# Aurelia website and lead concierge

The website runs as a small Node.js server. It sends authenticated requests to workflow 04. The four workflows use n8n Data Tables for this installation.

## Run the website

From the demo-site directory, run npm run dev with Node.js 22.13 or later. Open http://127.0.0.1:4173. The command reads N8N_BASE_URL and N8N_CONCIERGE_KEY from the workspace .env file. The n8n public API key is for administration. The separate concierge key stays on the website server.

For an offline preview, run npm run preview without N8N_CONCIERGE_KEY in the shell. The preview serves only on the loopback address and saves sample visits, inquiries, and signup requests in demo-site/.demo-data/aurelia.sqlite. AURELIA_DATA_DIR can point to a separate test folder. Preview chat uses a short built-in reply. For hosted use, set NODE_ENV=production, keep the key in the host's secret settings, select AURELIA_HOST, and put the site behind HTTPS.

## Workflows

| Workflow | Role |
| --- | --- |
| [01 · Error Watchdog] | Records execution failures in Aurelia Errors. Operations Telegram and SMTP alerts are optional. |
| [02 · Knowledge Base] | Looks up published rows in Aurelia Knowledge. The supplied rows describe the fictional demo clinic. Update the table with approved public business facts for a real deployment. |
| [03 · CRM and Booking] | Captures contactable inquiries, applies qualification rules, records website visits and email signup requests, and provides a Warm follow-up branch for a configured contact service. |
| [04 · Website Concierge] | Receives authenticated website submissions, routes activity to 03, and handles chat using 02 and 03 as tools. |

The site serves /api/chat, /api/visit, /api/inquiry, and /api/subscribe. These route through one n8n webhook. The website assigns a signed, short-lived session ID and sets the web channel. The browser sends campaign fields and a referring host. The visit record uses the session ID and excludes contact fields.

## Where the records go

- **Aurelia Website Visits** holds one row per recorded browsing session. The session ID can be joined to the first or last website session on a lead.
- **Aurelia Leads** holds inquiries deduplicated by email or phone. For the demo, dental care, dermatology, and wellness are covered. A covered specialty and stated readiness within 30 days produce Hot. A covered specialty and a stated later timeframe produce Warm. Missing fit or timing produces New Inquiry. An uncovered service produces Out of scope. Configure the real client’s service coverage in CRM Client Settings. Use booking_confirmed_at for confirmations from the appointment provider or the sales team.
- **Aurelia Subscribers** holds explicit email signup requests as pending_confirmation. Connect the approved email provider and its confirmation and unsubscribe flow before enrolling contacts in promotional campaigns. Consultation contact permission is stored separately in Aurelia Leads. Existing signup rows preserve their subscription status on repeat submissions.
- **Aurelia Knowledge** holds approved FAQ, package, price, and policy rows. Set active to true to make a row available to chat.
- **Aurelia Errors** holds sanitized failure summaries for operational review.

The consultation form requests a callback from the care team. For a booking link, configure the real HTTPS scheduling URL in CRM Client Settings. To enable automated Warm follow-ups, configure the delivery service and its auth credential, then enable both the dispatch node and 15-minute trigger. The service must verify current permission and deduplicate by the workflow's Idempotency-Key. Keep marketing sends with the email provider.

## Verify a client deployment

Use synthetic identities for the first run. Open the site with a campaign parameter and verify one visit row. Submit a consultation request and check that its session ID links to the visit. Retest the same contact to verify a single CRM row. Try soon, later, and undecided timelines, and verify the resulting lead stages. Submit the separate updates form and check pending_confirmation. Ask the chat about a published fact and verify it offers to confirm unknown prices. Once confirmation data comes back from the booking provider, report visits, inquiries, qualified inquiries, and confirmed bookings by acquisition source.

## Moving storage to Supabase

The published workflows currently read and write n8n Data Tables. The [prepared Postgres schema](database/001_aurelia.sql) defines a private Aurelia schema for visits, leads, subscribers, approved business facts, and error logs.

1. Create or designate an Aurelia-owned Supabase project. Use the project’s **Connect → Session pooler** details for n8n when connecting through an IPv4 network. [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres)
2. Sign in through the project dashboard to grant setup access. Apply the schema once with the project’s administrative database role. The schema creates the `aurelia_n8n` permission role. Give the automation a dedicated login with those permissions and save it as an SSL-enabled Postgres credential in n8n. Keep the password inside the credentials manager. [n8n Postgres credentials](https://docs.n8n.io/integrations/builtin/credentials/postgres/)
3. Copy the existing Data Table rows, preserving booking timestamps, contact permissions, and subscription status. Normalize blank contact and timestamp values to SQL null before import. Use the unique constraints on email and phone to catch duplicate contacts during the migration. Test the Postgres-backed workflows with synthetic inputs, reconcile row counts, and switch the published workflows after the checks pass.

The site reaches Supabase through n8n. Link a booking provider’s confirmed appointment event to the lead separately. For promotional email, verify the sending domain and connect the current signup form to the provider’s confirmation process. [Brevo confirmation flow for an existing form](https://help.brevo.com/hc/en-us/articles/27353832123026-Set-up-a-double-opt-in-process-for-a-sign-up-form-created-outside-of-Brevo)

## Website imagery

The hero asset at demo-site/assets/aurelia-hero.jpg was generated with the built-in ImageGen tool and encoded as a web-ready JPEG.

<details>
<summary>ImageGen prompt</summary>

> Use case: ads-marketing. Generate a polished, photorealistic editorial hero photograph for the fictional Aurelia Specialist Clinic website. Wide landscape 3:2 image, used as the large right half of a modern clinic homepage, also cropped to a slightly square composition on phones. A poised Black woman specialist in her early 40s with a neat natural hairstyle and finely tailored pale blue-green clinical coat sits in an unhurried consultation with an adult Black woman patient. Capture the specialist listening with full attention and the patient in three-quarter profile from the near side, both candid and at eye level. Keep their faces and meaningful interaction inside the middle 65% of the image. Contemporary consultation room, strong clean lines, beautiful dark teal millwork, pale honed stone, unbleached linen and a large softly sunlit window. Warm skin tones and rich green-blue shadow against restrained neutral cabinetry. Medium-wide architectural portrait at 45mm, natural light, tightly art-directed color and depth, authentic anatomical details, premium editorial healthcare photography, grounded and quietly confident. No text, branding, watermark, medical procedure, exaggerated stock-photo smile, or lens flare.

</details>
