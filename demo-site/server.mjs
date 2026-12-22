import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { startPreview } from './preview.mjs';

const homePage = new URL('./index.html', import.meta.url);
// Keep the HTML file URLs at module scope so Vercel includes them in the deployment.
const bookingPage = new URL('./book.html', import.meta.url);
const consultationPage = new URL('./consultation.html', import.meta.url);
const styles = new URL('./styles.css', import.meta.url);
const script = new URL('./script.js', import.meta.url);
const hero = new URL('./assets/aurelia-hero.jpg', import.meta.url);
const mark = new URL('./assets/aurelia-mark.png', import.meta.url);
const routes = new Map([
  ['/', [homePage, 'text/html; charset=utf-8']],
  ['/index.html', [homePage, 'text/html; charset=utf-8']],
  ['/book', [bookingPage, 'text/html; charset=utf-8']],
  ['/consultation', [consultationPage, 'text/html; charset=utf-8']],
  ['/styles.css', [styles, 'text/css; charset=utf-8']],
  ['/script.js', [script, 'text/javascript; charset=utf-8']],
  ['/assets/aurelia-hero.jpg', [hero, 'image/jpeg']],
  ['/assets/aurelia-mark.png', [mark, 'image/png']],
]);
const onVercel = process.env.VERCEL === '1';
const secure = onVercel || process.env.NODE_ENV === 'production';
const port = Number(process.env.AURELIA_DEMO_PORT || process.env.VENY_DEMO_PORT || process.env.PORT || 4173);
const host = process.env.AURELIA_HOST || (secure ? '0.0.0.0' : '127.0.0.1');
const key = process.env.N8N_CONCIERGE_KEY;
const webhook = key && new URL('/webhook/ai-sales-concierge', process.env.N8N_BASE_URL);
const bookingWebhook = webhook && new URL('/webhook/aurelia-appointments', webhook);
if (!webhook && (secure || host !== '127.0.0.1')) {
  throw new Error('Set N8N_BASE_URL and N8N_CONCIERGE_KEY before hosting the site.');
}
if (webhook && webhook.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(webhook.hostname)) {
  throw new Error('Use an HTTPS n8n endpoint.');
}
const preview = webhook ? null : await startPreview();
const secret = process.env.AURELIA_SESSION_SECRET || key || randomBytes(32);
const limits = new Map();
const events = new Map([['/api/visit', 'visit'], ['/api/inquiry', 'inquiry'], ['/api/subscribe', 'subscribe']]);
const services = new Set(['dental', 'dermatology', 'wellness', 'unsure']);
const timings = new Set(['soon', 'later', 'unsure']);

function error(status, message) {
  return Object.assign(new Error(message), { httpStatus: status });
}

function json(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(payload));
}

function sign(id) {
  return createHmac('sha256', secret).update('aurelia-session:' + id).digest('base64url');
}

function session(request, response) {
  const cookie = /(?:^|;\s*)aurelia_session=(web_[a-f0-9-]{36})\.([A-Za-z0-9_-]{43})(?:;|$)/.exec(request.headers.cookie || '');
  if (cookie && timingSafeEqual(Buffer.from(sign(cookie[1])), Buffer.from(cookie[2]))) return cookie[1];
  const id = 'web_' + randomUUID();
  response.setHeader('Set-Cookie', 'aurelia_session=' + id + '.' + sign(id) +
    '; Path=/; Max-Age=1800; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
  return id;
}

function allow(request, chat) {
  const minute = Math.floor(Date.now() / 60000);
  const forwardedAddress = request.headers['x-vercel-forwarded-for'];
  const address = onVercel && typeof forwardedAddress === 'string' && isIP(forwardedAddress)
    ? forwardedAddress : request.socket.remoteAddress;
  const bucket = address + (chat ? ':chat' : ':events');
  const previous = limits.get(bucket);
  const count = previous?.minute === minute ? previous.count + 1 : 1;
  limits.set(bucket, { minute, count });
  return count <= (chat ? 20 : 90);
}

setInterval(() => {
  const minute = Math.floor(Date.now() / 60000);
  for (const [bucket, entry] of limits) if (entry.minute < minute) limits.delete(bucket);
}, 60000).unref();

async function readJson(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) {
    throw error(415, 'Send the request as JSON.');
  }
  const chunks = [];
  let length = 0;
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    length += part.length;
    if (length > 16384) {
      request.resume();
      throw error(413, 'This request is too large.');
    }
    chunks.push(part);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // Report a uniform error for malformed JSON.
  }
  throw error(400, 'The request could not be read.');
}

const clean = (value, max) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';

function contact(value) {
  const input = clean(value, 254);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) return { email: input.toLowerCase(), phone: '' };
  const digits = input.replace(/\D/g, '');
  if (/^\+[\d ().-]+$/.test(input) && /^[1-9]\d{7,14}$/.test(digits)) return { email: '', phone: '+' + digits };
  return { email: '', phone: '' };
}

function prepare(kind, data, session_id) {
  if (kind === 'chat') {
    if (typeof data.message !== 'string' || !data.message.trim() || data.message.length > 4000) {
      throw error(400, 'Enter a message up to 4,000 characters.');
    }
    return { session_id, message: data.message.trim(), channel: 'web', user_name: clean(data.user_name, 120), user_contact: clean(data.user_contact, 254) };
  }
  const event = { event_type: kind, session_id, timestamp: new Date().toISOString() };
  if (kind === 'visit') {
    const campaignValue = value => /^[\p{L}\p{N}_. -]{1,80}$/u.test(value) && !/\d{7}/.test(value) ? value : '';
    return { ...event, landing_page: '/', source: campaignValue(data.source) || 'direct', medium: campaignValue(data.medium), campaign: campaignValue(data.campaign) };
  }
  if (kind === 'subscribe') {
    const { email } = contact(data.email);
    if (!email || data.opt_in !== true) throw error(400, 'Enter an email and select the newsletter consent box.');
    return { ...event, email, opt_in: true, consent_version: 'aurelia-updates-v1' };
  }
  const name = clean(data.name, 120);
  const identity = contact(data.contact);
  if (!name || (!identity.email && !identity.phone)) throw error(400, 'Enter your name and a valid email or WhatsApp number with country code.');
  if (!services.has(data.service) || !timings.has(data.timing)) throw error(400, 'Choose a consultation and your preferred timing.');
  return { ...event, name, ...identity, service_code: data.service, timing_code: data.timing, follow_up_requested: true };
}

async function forward(payload) {
  const signal = AbortSignal.timeout(payload.event_type ? 25000 : 55000);
  const options = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Concierge-Key': key },
    body: JSON.stringify(payload),
    signal,
    redirect: 'error',
  };
  let result = await fetch(webhook, options);
  if (!payload.event_type && result.status === 404 && /^text\/html(?:;|$)/i.test(result.headers.get('content-type') || '')) {
    await result.body?.cancel();
    await delay(750, undefined, { signal });
    result = await fetch(webhook, options);
  }
  const data = await result.json().catch(() => null);
  if (result.status === 429) throw error(429, 'Too many requests. Try again shortly.');
  if (!result.ok || (payload.event_type ? data?.ok !== true : typeof data?.reply !== 'string' || !data.reply.trim())) {
    throw error(result.status === 409 ? 409 : 503, result.status === 409
      ? 'A care coordinator needs to confirm your contact details.' : 'This service is temporarily unavailable. Try again shortly.');
  }
  return payload.event_type ? { ok: true } : { reply: data.reply };
}

async function api(request, response, kind) {
  if (request.method !== 'POST') return json(response, 405, { error: 'Use POST.' });
  if (request.headers['sec-fetch-site'] === 'cross-site') return json(response, 403, { error: 'Open the site to submit this request.' });
  if (!allow(request, kind === 'chat')) return json(response, 429, { error: 'Too many requests. Try again shortly.' });
  try {
    const payload = prepare(kind, await readJson(request), session(request, response));
    const result = preview ? preview(payload) : await forward(payload);
    return json(response, 200, result);
  } catch (err) {
    return json(response, err.httpStatus || 503, { error: err.httpStatus ? err.message : 'This service is temporarily unavailable. Try again shortly.' });
  }
}

async function booking(request, response, action) {
  const availability = action === 'availability';
  if (request.method !== (availability ? 'GET' : 'POST')) {
    return json(response, 405, { error: availability ? 'Use GET.' : 'Use POST.' });
  }
  if (request.headers['sec-fetch-site'] === 'cross-site') return json(response, 403, { error: 'Open the site to book a consultation.' });
  if (!allow(request, false)) return json(response, 429, { error: 'Too many requests. Try again shortly.' });
  if (!bookingWebhook && availability) return json(response, 200, { ok: true, enabled: false });

  try {
    if (!bookingWebhook) throw error(503, 'Online booking is unavailable. You can request a callback.');
    const payload = { action };
    if (!availability) {
      const input = await readJson(request);
      const name = clean(input.name, 120);
      const identity = contact(input.contact);
      const start = typeof input.starts_at === 'string' && input.starts_at.length === 24 ? new Date(input.starts_at) : null;
      if (!name || (!identity.email && !identity.phone) || !services.has(input.service) || input.service === 'unsure' ||
          !start || !Number.isFinite(start.getTime()) || start.toISOString() !== input.starts_at) {
        throw error(400, 'Choose a specialty and time, and enter your name and a valid email or WhatsApp number.');
      }
      Object.assign(payload, { name, ...identity, starts_at: input.starts_at, service_code: input.service, session_id: session(request, response) });
    }

    const upstream = await fetch(bookingWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Concierge-Key': key },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000),
      redirect: 'error',
    });
    if (availability && upstream.status === 404) return json(response, 200, { ok: true, enabled: false });
    const result = await upstream.json().catch(() => null);
    if (!upstream.ok || result?.ok !== true) {
      if (result?.code === 'slot_unavailable') throw error(409, 'That time is unavailable. Choose another appointment.');
      if (result?.code === 'invalid_booking') throw error(400, 'Check your booking details and try again.');
      throw error(503, 'Online booking is unavailable right now. You can request a callback.');
    }
    if (availability) {
      return json(response, 200, {
        ok: true,
        enabled: result.enabled === true,
        slots: result.slots,
        consultation_fee_ngn: result.consultation_fee_ngn,
      });
    }
    return json(response, 200, { ok: true, starts_at: result.starts_at, reference: result.reference });
  } catch (err) {
    return json(response, err.httpStatus || 503, { error: err.httpStatus ? err.message : 'Online booking is unavailable right now. You can request a callback.' });
  }
}

createServer(async (request, response) => {
  const path = request.url?.split('?')[0];
  if (path === '/api/chat') return api(request, response, 'chat');
  if (path === '/api/booking/availability') return booking(request, response, 'availability');
  if (path === '/api/booking') return booking(request, response, 'book');
  if (events.has(path)) return api(request, response, events.get(path));
  const route = routes.get(path);
  if (!route || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404).end('Not found');
    return;
  }

  try {
    const [file, type] = route;
    if (type.startsWith('text/html')) session(request, response);
    const data = await readFile(file);
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Length': data.length,
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch {
    response.writeHead(500).end('Could not read the requested file');
  }
}).listen(port, host, () => {
  console.log('Aurelia running at http://' + host + ':' + port + (preview ? ' (local demo)' : ' (n8n connected)'));
});
