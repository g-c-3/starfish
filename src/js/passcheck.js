// passcheck.js — advisory strength check for the three credentials (Decision 170). Pure: no storage, no DOM, nothing logged.
// The words come from the string table (Decision 628): one whole sentence per credential, never a name slotted into a sentence.
// It never blocks. The caller shows the message and lets the person keep the secret or change it.

import { t, tn } from './i18n.js';

const MIN = { password: 8, pin: 6, passkey: 10 };        // characters
// Whole keys, written out so the table check can see that each is used.
const TITLE = { password: 'js.passcheck.title.password', pin: 'js.passcheck.title.pin', passkey: 'js.passcheck.title.passkey' };
const SHORT = { password: 'js.passcheck.short.password', pin: 'js.passcheck.short.pin', passkey: 'js.passcheck.short.passkey' };

// -> { title, text } when the secret is weak, null when it passes (or is empty: nothing is being set).
function weakness(kind, secret) {
  if (!MIN[kind]) return null;
  const chars = Array.from(String(secret || ''));
  if (!chars.length) return null;
  const title = t(TITLE[kind]);
  if (chars.length < MIN[kind]) return { title, text: tn(SHORT[kind], chars.length, { min: MIN[kind] }) };
  if (new Set(chars).size === 1) return { title, text: t('js.passcheck.repeat') };
  return null;
}

export { MIN, weakness };
