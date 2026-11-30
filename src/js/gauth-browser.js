// gauth-browser.js — second way to connect Google Drive: sign in in the phone's browser (Decision 601). The account is not added
// to Android's account list. Authorization code flow with PKCE, redirected back to the app on a custom address.
//
// The refresh token this flow returns is kept on the phone only: encrypted with a non-extractable AES-GCM key held in IndexedDB.
// Nothing is sent anywhere except Google's token endpoints. Disconnect revokes the token and deletes both.
// The plugin path in gdrive.js (Decision 30: no token of our own) is unchanged.

import { App } from '@capacitor/app';
import { CapacitorHttp } from '@capacitor/core';
import { BROWSER_CLIENT_ID } from './gdrive-browser-config.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPES = 'openid email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata';
const PENDING_MS = 10 * 60 * 1000;
const REDIRECT_SCHEME = 'com.googleusercontent.apps.' + BROWSER_CLIENT_ID.replace(/\.apps\.googleusercontent\.com$/, '');
const REDIRECT_URI = `${REDIRECT_SCHEME}:/oauth2redirect`;
const ENC = new TextEncoder();
const DEC = new TextDecoder();

const browserAuthAvailable = () => !!BROWSER_CLIENT_ID;

// ---------------------------------------------------------------------------
// IndexedDB: key, sealed token record, and the one pending sign-in (verifier and state)
// ---------------------------------------------------------------------------
function openIdb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('arkly-gauth', 1);
    r.onupgradeneeded = () => { for (const s of ['k', 'rt', 'pending']) r.result.createObjectStore(s); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idb(store, mode, fn) {
  const d = await openIdb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = d.transaction(store, mode);
      const rq = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(rq ? rq.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { d.close(); }
}
const idbGet = (s, k) => idb(s, 'readonly', (o) => o.get(k));
const idbPut = (s, k, v) => idb(s, 'readwrite', (o) => o.put(v, k));
const idbDel = (s, k) => idb(s, 'readwrite', (o) => o.delete(k));

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

async function sealKey() {
  let k = await idbGet('k', 'main');
  if (!k) { k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await idbPut('k', 'main', k); }
  return k;
}
async function saveRecord(obj) {
  const iv = rand(12);
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(), ENC.encode(JSON.stringify(obj)));
  await idbPut('rt', 'main', { iv, c: new Uint8Array(c) });
}
async function loadRecord() {
  const rec = await idbGet('rt', 'main');
  const k = await idbGet('k', 'main');
  if (!rec || !k) return null;
  try { return JSON.parse(DEC.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, k, rec.c))); }
  catch { return null; }
}
async function clearAll() { await idbDel('rt', 'main'); await idbDel('k', 'main'); await idbDel('pending', 'p'); cached = { token: null, exp: 0 }; }

// ---------------------------------------------------------------------------
// Google's token endpoints, through Capacitor's own HTTP (no WebView cross-origin rules)
// ---------------------------------------------------------------------------
async function post(url, body) {
  const res = await CapacitorHttp.post({ url, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: body, connectTimeout: 15000, readTimeout: 15000 }); // a stalled network ends here, not never (Decision 608)
  const data = typeof res.data === 'string' ? (() => { try { return JSON.parse(res.data); } catch { return {}; } })() : (res.data || {});
  if (res.status !== 200) { const e = new Error(data.error || `HTTP ${res.status}`); e.code = data.error; throw e; }
  return data;
}

function emailFromIdToken(idToken) {
  try {
    const p = String(idToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(p + '='.repeat((4 - (p.length % 4)) % 4))).email || '';
  } catch { return ''; }
}

// ---------------------------------------------------------------------------
// Sign in: open the browser, then finish when Google redirects back
// ---------------------------------------------------------------------------
const emit = (detail) => window.dispatchEvent(new CustomEvent('arkly-gauth-done', { detail }));

async function startBrowserSignIn() {
  if (!browserAuthAvailable()) throw new Error('Browser sign-in isn\'t set up in this build — see android-notes/native-setup.md §11.');
  const verifier = b64url(rand(48)); // one-time secret: only the app that made it can swap the code for tokens
  const state = b64url(rand(16));
  await idbPut('pending', 'p', { verifier, state, at: Date.now() });
  const challenge = b64url(await crypto.subtle.digest('SHA-256', ENC.encode(verifier)));
  const q = new URLSearchParams({
    client_id: BROWSER_CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: 'code', scope: SCOPES,
    code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'select_account consent'
  });
  window.location.assign(`${AUTH_URL}?${q.toString()}`); // the app's WebView hands an outside address to the phone's browser (Decision 77)
}

// Resolves { ok, email } or { ok:false, reason } when the redirect arrives (or after ten minutes).
function browserSignIn() {
  return new Promise((resolve) => {
    let t = null;
    const done = (r) => { clearTimeout(t); window.removeEventListener('arkly-gauth-done', on); resolve(r); };
    const on = (e) => done(e.detail);
    window.addEventListener('arkly-gauth-done', on);
    t = setTimeout(() => done({ ok: false, reason: 'timeout' }), PENDING_MS);
    startBrowserSignIn().catch((err) => done({ ok: false, reason: err.message }));
  });
}

let cached = { token: null, exp: 0 };

async function completeFromUrl(url) {
  const u = String(url || '');
  if (!browserAuthAvailable() || !u.startsWith(REDIRECT_URI)) return false;
  const qs = new URLSearchParams(u.split('?')[1] || '');
  const pending = await idbGet('pending', 'p').catch(() => null);
  await idbDel('pending', 'p').catch(() => {});
  if (!pending || Date.now() - pending.at > PENDING_MS || pending.state !== qs.get('state')) { emit({ ok: false, reason: 'invalid_state' }); return true; }
  if (qs.get('error') || !qs.get('code')) { emit({ ok: false, reason: qs.get('error') || 'no_code' }); return true; }
  try {
    const t = await post(TOKEN_URL, {
      grant_type: 'authorization_code', code: qs.get('code'), code_verifier: pending.verifier, redirect_uri: REDIRECT_URI, client_id: BROWSER_CLIENT_ID
    });
    if (!t.refresh_token) { emit({ ok: false, reason: 'no_refresh_token' }); return true; }
    const email = emailFromIdToken(t.id_token);
    await saveRecord({ refresh: t.refresh_token, email });
    cached = { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000, email };
    emit({ ok: true, email });
  } catch (err) { emit({ ok: false, reason: err.code || err.message }); }
  return true;
}

// Called once at start-up: the redirect can arrive while the app is open, or start it from cold.
async function initBrowserAuth() {
  if (!browserAuthAvailable()) return;
  App.addListener('appUrlOpen', ({ url }) => { completeFromUrl(url); });
  try { const launch = await App.getLaunchUrl(); if (launch && launch.url) await completeFromUrl(launch.url); } catch { /* no launch link */ }
}

// ---------------------------------------------------------------------------
// Use and end the session
// ---------------------------------------------------------------------------
const hasBrowserSession = async () => !!(await loadRecord());

// { accessToken, email } or null (no session, offline, or Google no longer accepts the token: then it is cleared).
async function browserAccessToken() {
  if (cached.token && Date.now() < cached.exp - 60000) return { accessToken: cached.token, email: cached.email };
  const rec = await loadRecord();
  if (!rec) return null;
  try {
    const t = await post(TOKEN_URL, { grant_type: 'refresh_token', refresh_token: rec.refresh, client_id: BROWSER_CLIENT_ID });
    cached = { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000, email: rec.email };
    return { accessToken: cached.token, email: rec.email };
  } catch (err) {
    if (err.code === 'invalid_grant') await clearAll(); // revoked or expired on Google's side
    return null;
  }
}

async function browserSignOut() {
  const rec = await loadRecord();
  if (rec) await post(REVOKE_URL, { token: rec.refresh }).catch(() => {}); // best effort; the local copy goes either way
  await clearAll();
}

export { browserAuthAvailable, browserSignIn, initBrowserAuth, hasBrowserSession, browserAccessToken, browserSignOut, completeFromUrl, REDIRECT_URI };
