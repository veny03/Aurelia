'use strict';

const webhookUrl = '/api/chat';
const chatPanel = document.querySelector('#chat-panel');
const chatTitle = document.querySelector('#chat-title');
const launcher = document.querySelector('#chat-launcher');
const chatForm = document.querySelector('#chat-form');
const chatBody = document.querySelector('#chat-body');
const chatLog = document.querySelector('#chat-log');
const chatProfile = document.querySelector('.chat-profile');
const chatMessage = document.querySelector('#chat-message');
const chatName = document.querySelector('#chat-name');
const chatContact = document.querySelector('#chat-contact');
const chatTyping = document.querySelector('#chat-typing');
const chatError = document.querySelector('#chat-error');
const chatErrorText = document.querySelector('#chat-error-text');
const sendButton = document.querySelector('#send-chat');
const retryButton = document.querySelector('#retry-chat');
const starters = document.querySelector('#chat-starters');
const starterButtons = [...(starters?.querySelectorAll('button') ?? [])];
const chatTriggers = [...document.querySelectorAll('[data-open-chat]')];
let returnFocus = launcher;
let sending = false;
let failedPayload = null;
let suggestedDraft = '';

function syncChatViewport() {
  if (!chatPanel || chatPanel.hidden) return;
  const { clientWidth, clientHeight } = document.documentElement;
  const viewport = window.visualViewport;
  const width = Math.min(viewport?.width ?? clientWidth, clientWidth);
  const height = Math.min(viewport?.height ?? clientHeight, clientHeight);
  const right = Math.max(0, clientWidth - width - (viewport?.offsetLeft ?? 0));
  const bottom = Math.max(0, clientHeight - height - (viewport?.offsetTop ?? 0));
  chatPanel.style.setProperty('--chat-visible-width', width + 'px');
  chatPanel.style.setProperty('--chat-visible-height', height + 'px');
  chatPanel.style.setProperty('--chat-hidden-right', right + 'px');
  chatPanel.style.setProperty('--chat-hidden-bottom', bottom + 'px');
  chatPanel.classList.toggle('is-compact', width <= 760 || height <= 560);
}

function scrollChatToLatest() {
  chatBody.scrollTop = chatBody.scrollHeight;
}

function openChat(trigger) {
  returnFocus = trigger;
  chatPanel.hidden = false;
  chatTriggers.forEach(button => button.setAttribute('aria-expanded', 'true'));
  launcher.setAttribute('aria-label', 'Close patient concierge');
  if (trigger.dataset.starter && !sending && (!chatMessage.value || chatMessage.value === suggestedDraft)) {
    suggestedDraft = trigger.dataset.starter;
    chatMessage.value = suggestedDraft;
  }
  syncChatViewport();
  if (chatLog.querySelector('.chat-message-user')) scrollChatToLatest();
  chatTitle.focus({ preventScroll: true });
}

function closeChat(restoreFocus = true) {
  chatPanel.hidden = true;
  chatTriggers.forEach(button => button.setAttribute('aria-expanded', 'false'));
  launcher.setAttribute('aria-label', 'Open patient concierge');
  if (restoreFocus) returnFocus.focus({ preventScroll: true });
}

window.addEventListener('resize', syncChatViewport);
window.visualViewport?.addEventListener('resize', syncChatViewport);
window.visualViewport?.addEventListener('scroll', syncChatViewport);
chatProfile?.addEventListener('toggle', () => {
  if (chatProfile.open && !chatPanel.hidden) scrollChatToLatest();
});
chatTriggers.forEach(trigger => {
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'chat-panel');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', () => {
    if (trigger === launcher && !chatPanel.hidden) closeChat();
    else openChat(trigger);
  });
});
document.querySelector('#close-chat')?.addEventListener('click', () => closeChat());
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && chatPanel && !chatPanel.hidden) closeChat();
});

function appendAgentText(element, text) {
  const links = /\[([^\]\n]+)\]\((https:\/\/[^\s()<>]+)\)|(https:\/\/[^\s()<>]+)/gi;
  let cursor = 0;
  for (const match of text.matchAll(links)) {
    const raw = match[2] || match[3];
    const url = raw.replace(/[.,;!?]+$/, '');
    element.append(text.slice(cursor, match.index));
    try {
      const target = new URL(url);
      if (target.protocol !== 'https:') throw new Error('Unsupported link protocol');
      const link = document.createElement('a');
      link.href = target.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = match[1] || url;
      element.append(link, raw.slice(url.length));
    } catch {
      element.append(match[0]);
    }
    cursor = match.index + match[0].length;
  }
  element.append(text.slice(cursor));
}

function appendMessage(role, text) {
  const message = document.createElement('div');
  message.classList.add('chat-message', 'chat-message-' + role);
  if (role === 'agent') appendAgentText(message, text);
  else message.textContent = text;
  chatLog.append(message);
  scrollChatToLatest();
}

function setSending(active) {
  sending = active;
  chatTyping.hidden = !active;
  sendButton.disabled = active;
  retryButton.disabled = active;
  starterButtons.forEach(button => { button.disabled = active; });
}

async function sendMessage(payload, showMessage = true) {
  if (sending) return;
  failedPayload = null;
  chatError.hidden = true;
  if (showMessage) {
    starters.hidden = true;
    chatProfile.open = false;
    appendMessage('user', payload.message);
  }
  setSending(true);
  scrollChatToLatest();

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 58000);
  try {
    const result = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (result.status === 429) {
      throw new Error('Too many messages right now. Give it a moment and retry.');
    }
    if (!result.ok) {
      throw new Error('The concierge is unavailable right now. Your message is ready to retry.');
    }
    const response = await result.json().catch(() => null);
    if (typeof response?.reply !== 'string' || !response.reply.trim()) {
      throw new Error('The concierge returned an empty reply. Try sending your message again.');
    }
    appendMessage('agent', response.reply);
  } catch (error) {
    failedPayload = payload;
    if (!navigator.onLine) {
      chatErrorText.textContent = 'Your connection is offline. Reconnect and retry your message.';
    } else if (controller.signal.aborted || error instanceof TypeError) {
      chatErrorText.textContent = 'Chat is taking longer than expected. You can retry your message or send a consultation request.';
    } else {
      chatErrorText.textContent = error.message;
    }
    chatError.hidden = false;
  } finally {
    window.clearTimeout(timeout);
    setSending(false);
    scrollChatToLatest();
  }
}

function submitMessage(value) {
  const message = value.trim();
  if (!message || sending) return;
  sendMessage({
    message,
    user_name: chatName.value.trim(),
    user_contact: chatContact.value.trim(),
  });
  if (chatMessage.value === value || chatMessage.value === suggestedDraft) chatMessage.value = '';
  suggestedDraft = '';
}

chatForm?.addEventListener('submit', event => {
  event.preventDefault();
  submitMessage(chatMessage.value);
});
chatMessage?.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});
starterButtons.forEach(button => {
  button.addEventListener('click', () => submitMessage(button.dataset.chatMessage));
});
retryButton?.addEventListener('click', () => {
  if (failedPayload) sendMessage(failedPayload, false);
});

async function postToSite(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(28_000),
  });
  const result = await response.json();
  if (!response.ok || result.ok !== true) {
    throw Object.assign(new Error(result.error || 'Please try again in a moment.'), { status: response.status });
  }
  return result;
}

function trackVisit() {
  const campaign = new URLSearchParams(window.location.search);
  const referrer = document.referrer ? new URL(document.referrer) : null;
  return postToSite('/api/visit', {
    source: campaign.get('utm_source') || (referrer?.origin !== location.origin ? referrer?.hostname : ''),
    medium: campaign.get('utm_medium'),
    campaign: campaign.get('utm_campaign'),
  });
}

trackVisit().catch(() => {});

function submitForm(id, statusId, path, makePayload, confirmation, previewConfirmation) {
  const form = document.getElementById(id);
  if (!form) return;
  const status = document.getElementById(statusId);
  const button = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    status.hidden = false;
    status.dataset.state = 'sending';
    status.textContent = 'Sending…';
    try {
      const result = await postToSite(path, makePayload(new FormData(form)));
      status.dataset.state = 'success';
      status.textContent = result.preview ? previewConfirmation : confirmation;
      form.reset();
    } catch (error) {
      status.dataset.state = 'error';
      status.textContent = error instanceof TypeError || error.name === 'TimeoutError'
        ? 'The connection dropped. Try submitting again.'
        : error.message;
    } finally {
      button.disabled = false;
    }
  });
}

submitForm('inquiry-form', 'inquiry-status', '/api/inquiry', data => Object.fromEntries(data),
  'Your consultation request was received. The care team will contact you about availability.',
  'Your sample request was saved in this demo.');
submitForm('updates-form', 'updates-status', '/api/subscribe',
  data => ({ email: data.get('email'), opt_in: data.has('opt_in') }),
  'Your signup request was received.',
  'Your sample signup was saved in this demo.');

const bookingAvailabilityStatus = document.getElementById('booking-availability-status');
const retryAvailability = document.getElementById('retry-availability');
const bookingInstructions = document.getElementById('booking-instructions');
const bookingFee = document.getElementById('booking-fee');
const bookingEmpty = document.getElementById('booking-empty');
const bookingForm = document.getElementById('booking-form');
const bookingDate = document.getElementById('booking-date');
const bookingTime = document.getElementById('booking-time');
const bookingStatus = document.getElementById('booking-status');
const bookingButton = bookingForm?.querySelector('button[type="submit"]');
const clinicTimeZone = 'Africa/Lagos';
const bookingDayLabel = new Intl.DateTimeFormat('en-NG', { timeZone: clinicTimeZone, weekday: 'long', day: 'numeric', month: 'short' });
const bookingTimeLabel = new Intl.DateTimeFormat('en-NG', { timeZone: clinicTimeZone, hour: 'numeric', minute: '2-digit' });
const naira = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const slotsByDay = new Map();

function updateBookingTimes() {
  bookingTime.replaceChildren(new Option('Choose a time', ''));
  for (const slot of slotsByDay.get(bookingDate.value) || []) {
    bookingTime.add(new Option(bookingTimeLabel.format(new Date(slot)), slot));
  }
  bookingTime.disabled = !bookingDate.value;
}

async function loadBooking() {
  bookingAvailabilityStatus.textContent = 'Checking available appointment times…';
  bookingAvailabilityStatus.hidden = false;
  retryAvailability.hidden = true;
  bookingInstructions.hidden = true;
  bookingFee.hidden = true;
  bookingEmpty.hidden = true;
  bookingForm.hidden = true;

  let result;
  try {
    const response = await fetch('/api/booking/availability', { signal: AbortSignal.timeout(28_000) });
    if (!response.ok) throw new Error('Booking availability request failed');
    result = await response.json();
    if (result?.enabled !== false && (result?.enabled !== true || !Array.isArray(result.slots))) {
      throw new Error('Invalid booking availability response');
    }
  } catch {
    bookingAvailabilityStatus.textContent = 'We couldn’t load appointment times.';
    retryAvailability.hidden = false;
    return;
  }

  if (result.enabled === false) {
    bookingAvailabilityStatus.textContent = 'Online booking is currently closed.';
    return;
  }

  const selectedDay = bookingDate.value;
  slotsByDay.clear();
  for (const timestamp of result.slots) {
    const slot = new Date(timestamp);
    const day = bookingDayLabel.format(slot);
    if (!slotsByDay.has(day)) slotsByDay.set(day, []);
    slotsByDay.get(day).push(slot.toISOString());
  }
  bookingDate.replaceChildren(new Option('Choose a day', ''));
  for (const day of slotsByDay.keys()) bookingDate.add(new Option(day, day));
  if (slotsByDay.has(selectedDay)) bookingDate.value = selectedDay;
  updateBookingTimes();

  bookingFee.textContent = `Consultation fee ${naira.format(result.consultation_fee_ngn)}, payable at the clinic.`;
  bookingAvailabilityStatus.hidden = true;
  bookingInstructions.hidden = slotsByDay.size === 0;
  bookingFee.hidden = false;
  bookingEmpty.hidden = slotsByDay.size > 0;
  bookingForm.hidden = slotsByDay.size === 0;
}

bookingDate?.addEventListener('change', updateBookingTimes);
bookingForm?.addEventListener('submit', async event => {
  event.preventDefault();
  if (bookingButton.disabled) return;
  bookingButton.disabled = true;
  bookingStatus.hidden = false;
  bookingStatus.dataset.state = 'sending';
  bookingStatus.textContent = 'Confirming your appointment…';
  try {
    const result = await postToSite('/api/booking', Object.fromEntries(new FormData(bookingForm)));
    const time = new Date(result.starts_at);
    bookingStatus.dataset.state = 'success';
    bookingStatus.textContent = `Confirmed for ${bookingDayLabel.format(time)} at ${bookingTimeLabel.format(time)} WAT.`;
    bookingForm.reset();
    await loadBooking();
  } catch (error) {
    bookingStatus.dataset.state = 'error';
    bookingStatus.textContent = error instanceof TypeError || error.name === 'TimeoutError'
      ? 'The connection dropped. Try the same appointment again to check your booking.'
      : error.message;
    if (error.status === 409) {
      await loadBooking();
    }
  } finally {
    bookingButton.disabled = false;
  }
});
retryAvailability?.addEventListener('click', loadBooking);
if (bookingForm) loadBooking();

const inquiryService = document.getElementById('inquiry-service');
const requestedService = new URLSearchParams(location.search).get('service');
if (inquiryService && [...inquiryService.options].some(option => option.value === requestedService)) {
  inquiryService.value = requestedService;
}
