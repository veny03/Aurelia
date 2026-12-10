import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function startPreview() {
  const { DatabaseSync } = await import('node:sqlite');
  const directory = process.env.AURELIA_DATA_DIR || fileURLToPath(new URL('./.demo-data/', import.meta.url));
  await mkdir(directory, { recursive: true });
  const database = new DatabaseSync(join(directory, 'aurelia.sqlite'));
  database.exec(`
    CREATE TABLE IF NOT EXISTS website_visits (
      session_id TEXT PRIMARY KEY, visited_at TEXT, landing_page TEXT, source TEXT, medium TEXT, campaign TEXT
    );
    CREATE TABLE IF NOT EXISTS inquiries (
      contact_key TEXT PRIMARY KEY, created_at TEXT, updated_at TEXT, first_session_id TEXT, last_session_id TEXT,
      name TEXT, email TEXT, phone TEXT, service TEXT, timing TEXT, status TEXT, follow_up_requested INTEGER
    );
    CREATE TABLE IF NOT EXISTS marketing_subscribers (
      email TEXT PRIMARY KEY, session_id TEXT, requested_at TEXT, consent_version TEXT, subscription_status TEXT
    );
  `);
  const logVisit = database.prepare('INSERT OR IGNORE INTO website_visits VALUES (?, ?, ?, ?, ?, ?)');
  const logSignup = database.prepare('INSERT OR IGNORE INTO marketing_subscribers VALUES (?, ?, ?, ?, ?)');
  const readInquiry = database.prepare('SELECT * FROM inquiries WHERE contact_key = ?');
  const saveInquiry = database.prepare(`
    INSERT INTO inquiries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(contact_key) DO UPDATE SET updated_at = excluded.updated_at,
    last_session_id = excluded.last_session_id, name = excluded.name, service = excluded.service,
    timing = excluded.timing, status = excluded.status, follow_up_requested = excluded.follow_up_requested
  `);

  return event => {
    if (event.event_type === 'visit') {
      logVisit.run(event.session_id, event.timestamp, event.landing_page, event.source, event.medium, event.campaign);
    } else if (event.event_type === 'subscribe') {
      logSignup.run(event.email, event.session_id, event.timestamp, event.consent_version, 'pending_confirmation');
    } else if (event.event_type === 'inquiry') {
      const key = event.email || event.phone;
      const prior = readInquiry.get(key);
      const service = event.service_code === 'unsure' && prior ? prior.service : event.service_code;
      const timing = event.timing_code === 'unsure' && prior ? prior.timing : event.timing_code;
      const status = service === 'unsure' || timing === 'unsure' ? 'New Inquiry' : timing === 'soon' ? 'Hot' : 'Warm';
      saveInquiry.run(key, event.timestamp, event.timestamp, event.session_id, event.session_id, event.name,
        event.email, event.phone, service, timing, status, 1);
    } else {
      return { reply: 'Aurelia offers dental, dermatology and wellness consultations. Use Request a consultation to share your preferred specialty and timing with the care team.' };
    }
    return { ok: true, preview: true };
  };
}
