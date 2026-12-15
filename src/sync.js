/* ---------- sign in on every device ----------
   Your data is encrypted here, on the device, before it is sent. The server keeps an account and one
   scrambled block of text it cannot read. The password you type is never sent: it is stretched into two
   separate keys, one that proves who you are to the server and one that locks the data. */
const SYNC_CONFIG = { url:'https://fyrwaajbafvfvrzahwfm.supabase.co', key:'sb_publishable_WF6H7P28X8mkk8TCpd9Ngg_UjtjqHSh' };   /* this project's address and public key (safe to share: the table's row rules protect the data) */
const enc8 = s => new TextEncoder().encode(s);
function syncCfg(){
  let c = {}; try { c = JSON.parse(localStorage.getItem('liftlog.sync') || '{}'); } catch (e) {}
  return { url:(c.url || SYNC_CONFIG.url || '').trim().replace(/\/+$/, ''), key:(c.key || SYNC_CONFIG.key || '').trim() };
}
const syncReady = () => { const c = syncCfg(); return !!(c.url && c.key); };
function keepCfg(url, key){ if (url) try { localStorage.setItem('liftlog.sync', JSON.stringify({ url:url.trim(), key:key.trim() })); } catch (e) {} }

async function sb(path, { method = 'GET', body, token, prefer } = {}){
  const c = syncCfg();
  const res = await fetch(c.url + path, { method, body:body ? JSON.stringify(body) : undefined,
    headers:{ apikey:c.key, ...(token || c.key.startsWith('eyJ') ? { Authorization:'Bearer ' + (token || c.key) } : {}), 'Content-Type':'application/json', ...(prefer ? { Prefer:prefer } : {}) } });   /* the newer public keys are not tokens, so they go in apikey only */
  let data = null; try { data = await res.json(); } catch (e) {}
  if (!res.ok){ const err = new Error((data && (data.msg || data.error_description || data.message)) || res.statusText); err.status = res.status; err.data = data; throw err; }
  return data;
}
/* One password makes two keys. The email is mixed in so the same password gives different keys for different people. */
async function syncKeys(email, pass){
  const base = await crypto.subtle.importKey('raw', enc8(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name:'PBKDF2', salt:enc8('liftlog-sync-v1:' + email.trim().toLowerCase()), iterations:600000, hash:'SHA-256' }, base, 512));
  return { auth:b64(bits.slice(0, 32)), enc:b64(bits.slice(32)) };
}
const dataKey = raw => crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function sealSync(state, raw){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, await dataKey(raw), enc8(JSON.stringify(state)));
  return JSON.stringify({ app:'liftlog-sync', v:1, iv:b64(iv), ct:b64(ct) });
}
async function unsealSync(text, raw){
  const env = JSON.parse(text);
  if (env.app !== 'liftlog-sync') throw new Error('not synced data');
  const pt = await crypto.subtle.decrypt({ name:'AES-GCM', iv:unb64(env.iv) }, await dataKey(raw), unb64(env.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
function takeTokens(sy, d){
  sy.token = d.access_token; sy.refresh = d.refresh_token; sy.exp = Date.now() + ((d.expires_in || 3600) - 60) * 1000;
  if (d.user && d.user.id) sy.uid = d.user.id;
}
async function syncLogin(sy){ takeTokens(sy, await sb('/auth/v1/token?grant_type=password', { method:'POST', body:{ email:sy.email, password:sy.auth } })); }
async function syncToken(sy){
  if (sy.token && Date.now() < sy.exp) return sy.token;
  try { takeTokens(sy, await sb('/auth/v1/token?grant_type=refresh_token', { method:'POST', body:{ refresh_token:sy.refresh } })); }
  catch (e) { await syncLogin(sy); }
  return sy.token;
}
const stripSync = state => { const o = { ...state }; delete o.sync; o.active = null; return o; };

const remoteGet = async (sy, token) => (await sb(`/rest/v1/lift_data?select=blob,rev&user_id=eq.${sy.uid}`, { token }))[0] || null;
/* Saves only if nobody else saved first. Returns the new revision, or null if someone did. */
async function remotePut(sy, token, blob, rev){
  if (rev == null){
    try { const r = await sb('/rest/v1/lift_data', { method:'POST', token, prefer:'return=representation', body:{ user_id:sy.uid, blob, rev:1 } }); return r[0].rev; }
    catch (e) { if (e.status === 409) return null; throw e; }
  }
  const r = await sb(`/rest/v1/lift_data?user_id=eq.${sy.uid}&rev=eq.${rev}`, { method:'PATCH', token, prefer:'return=representation', body:{ blob, rev:rev + 1, updated_at:new Date().toISOString() } });
  return r.length ? r[0].rev : null;
}

let syncing = false, syncTimer = null, syncMsg = '';
const syncStatus = msg => { syncMsg = msg; const el = document.getElementById('syncmsg'); if (el) el.textContent = msg; };
function syncSoon(){ if (!S || !S.sync) return; clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(true), 4000); }
/* Pull what the other device did, merge it with this one, and send the result back if it changed. */
async function syncNow(quiet){
  const sy = S && S.sync;
  if (!sy || syncing || !syncReady()) return;
  if (navigator.onLine === false) return syncStatus('Offline. It will sync when you are back online.');
  syncing = true; syncStatus('Syncing…');
  try {
    const token = await syncToken(sy);
    for (let tries = 0; tries < 4; tries++){
      const remote = await remoteGet(sy, token);
      const theirs = remote ? await unsealSync(remote.blob, sy.enc) : null;
      const merged = theirs ? mergeStates(S, theirs, sy.base) : S;
      const mine = JSON.stringify(stripSync(merged));
      let rev = remote ? remote.rev : null;
      if (!theirs || mine !== JSON.stringify(stripSync(theirs))){
        rev = await remotePut(sy, token, await sealSync(stripSync(merged), sy.enc), rev);
        if (rev == null) continue;                                /* someone saved in between: look again */
      }
      const changed = mine !== JSON.stringify(stripSync(S));
      Object.assign(S, merged); sy.rev = rev; sy.at = Date.now(); sy.base = syncBase(S);
      await flush(); if (changed) afterPull();
      return syncStatus('Synced ' + new Date(sy.at).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' }));
    }
    syncStatus('Could not finish syncing. Try again.');
  } catch (e) {
    syncStatus(e.status === 400 || e.status === 401 ? 'Sign in to sync again from Settings.' : 'Could not sync. It will try again.');
    if (!quiet) toast(syncMsg);
  } finally { syncing = false; }
}
/* New data arrived from the other device. Redraw unless something is being typed. */
function afterPull(){
  cache = new Map();
  if (document.querySelector('#sheet .sheet') || ['live', 'workout', 'blockedit', 'occedit'].includes(view.name)) return;
  render();
}

const emailOk = s => /^\S+@\S+\.\S+$/.test(s.trim());
/* A username is the login. The account service wants an email address, so a username account gets a made-up one on the
   app's own domain (nothing is ever sent to it). Accounts made earlier with a real email can still type that email in the username box. */
const USER_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
const USER_RULE = 'Use 3 to 30 letters, numbers, dots, dashes or underscores for the username.';
const userKey = s => String(s || '').trim().toLowerCase();
const accountId = user => user + '@barpath.io';
const isMadeUp = email => /@barpath\.io$/.test(email || '');
function loginOf(text){ const t = userKey(text); return emailOk(t) ? { email:t, username:'' } : USER_RE.test(t) ? { email:accountId(t), username:t } : null; }
/* Set up on a device that already has data (Settings). */
async function syncSetup(mode){
  const who = loginOf($('#se').value), pass = $('#sp').value, out = $('#serr');
  if (mode === 'signup' && !(who && who.username)) return out.textContent = USER_RULE;
  if (!who) return out.textContent = 'Enter your username.';
  if (pass.length < 8) return out.textContent = 'Use at least 8 characters.';
  if ($('#surl')) { if (!$('#surl').value.trim() || !$('#skey').value.trim()) return out.textContent = 'Paste the project address and public key.'; keepCfg($('#surl').value, $('#skey').value); }
  out.textContent = mode === 'signup' ? 'Creating your account…' : 'Signing in…';
  try {
    const k = await syncKeys(who.email, pass), sy = { email:who.email, username:who.username, auth:k.auth, enc:k.enc, rev:null, base:null, at:0 };
    if (mode === 'signup'){
      const d = await sb('/auth/v1/signup', { method:'POST', body:{ email:sy.email, password:sy.auth, data:{ username:sy.username } } });
      if (!d || !d.access_token) return out.textContent = 'The server wants the email confirmed, which a username cannot do. Turn off "Confirm email" in Supabase, then try again.';
      takeTokens(sy, d);
    } else await syncLogin(sy);
    if (!sy.username) sy.username = await syncUsername(sy);
    if (sy.username) S.settings.username = userKey(sy.username);
    S.sync = sy; save(); closeSheet(); render();
    await syncNow();
  } catch (e) {
    out.textContent = e.status === 400 || e.status === 401 ? 'That username and password did not work.' : /already|registered/i.test(e.message) ? 'That username is taken. Choose another, or sign in.' : 'Could not reach the server. Check the address and your connection.';
  }
}
const syncUsername = async sy => { try { const u = await sb('/auth/v1/user', { token:sy.token }); return (u.user_metadata && u.user_metadata.username) || ''; } catch (e) { return ''; } };
/* Sign in on a new device: fetch the data and make it this device's log, locked by the same password. */
async function syncJoin(){
  const who = loginOf($('#se').value), pass = $('#sp').value, out = $('#err');
  if (!who) return out.textContent = 'Enter your username.';
  if (pass.length < 8) return out.textContent = 'Use at least 8 characters.';
  if (!window.crypto || !crypto.subtle) return out.textContent = 'Open the app over https so it can encrypt your data.';
  if ($('#surl')) { if (!$('#surl').value.trim() || !$('#skey').value.trim()) return out.textContent = 'Paste the project address and public key.'; keepCfg($('#surl').value, $('#skey').value); }
  out.textContent = 'Signing in…';
  try {
    const k = await syncKeys(who.email, pass), sy = { email:who.email, auth:k.auth, enc:k.enc, rev:null, base:null, at:0 };
    await syncLogin(sy);
    const remote = await remoteGet(sy, sy.token);
    if (!remote) return out.textContent = 'This account has no data yet. Set up sync on your other device first, then sign in here.';
    const state = await unsealSync(remote.blob, sy.enc);
    SALT = crypto.getRandomValues(new Uint8Array(16)); ITER = 600000; KEY = await derive(pass, SALT, ITER);
    adopt(state); S.sync = { ...sy, username:who.username || (state.settings && state.settings.username) || (sy.token ? await syncUsername(sy) : ''), rev:remote.rev, at:Date.now(), base:syncBase(S) };
    await flush();
    try { navigator.storage && navigator.storage.persist(); } catch (e) {}
    tab('train');
  } catch (e) {
    out.textContent = e.status === 400 || e.status === 401 ? 'That username and password did not work.' : 'Could not reach the server. Check the address and your connection.';
  }
}
const syncFields = () => syncReady() ? '' : `<label class="field"><span>Project address</span><input id="surl" inputmode="url" autocapitalize="off" placeholder="https://xxxx.supabase.co"></label><label class="field"><span>Public key</span><input id="skey" autocapitalize="off" placeholder="the anon public key"></label>`;
/* Making an account from the first screen: the account, this device's lock, and the first copy of the data. */
async function syncCreate(){
  const user = userKey($('#au').value), a = $('#ap').value, out = $('#err');
  if (!USER_RE.test(user)) return out.textContent = USER_RULE;
  if (a.length < 8) return out.textContent = 'Use at least 8 characters.';
  if (a !== $('#ap2').value) return out.textContent = 'The two passwords do not match.';
  if (!window.crypto || !crypto.subtle) return out.textContent = 'Open the app over https so it can encrypt your data.';
  out.textContent = 'Creating your account…';
  try {
    const k = await syncKeys(accountId(user), a), sy = { email:accountId(user), username:user, auth:k.auth, enc:k.enc, rev:null, base:null, at:0 };
    const d = await sb('/auth/v1/signup', { method:'POST', body:{ email:sy.email, password:sy.auth, data:{ username:user } } });
    if (!d || !d.access_token) return out.textContent = 'The server wants the email confirmed, which a username cannot do. Turn off "Confirm email" in Supabase, then try again.';
    takeTokens(sy, d);
    SALT = crypto.getRandomValues(new Uint8Array(16)); ITER = 600000; KEY = await derive(a, SALT, ITER);
    adopt(fresh($('#unit').value)); S.settings.username = user; S.sync = sy; S.modified = Date.now();
    await flush();
    try { navigator.storage && navigator.storage.persist(); } catch (e) {}
    tab('train'); syncNow(true);
  } catch (e) {
    out.textContent = /already|registered/i.test(e.message) ? 'That username is taken. Choose another, or sign in.' : e.status ? 'Could not create the account: ' + e.message : 'Could not reach the server. Check your connection.';
  }
}
function gateAccount(){
  $('#app').innerHTML = `<div class="gate">${gateArt}<h1>Lift log</h1><p class="mute">Choose a username and password. One login works on your phone and laptop, and your data is kept in your account, locked with your password so nobody else can read it.</p>
    <form id="acctform"><label class="field"><span>Username</span><input id="au" autocomplete="username" autocapitalize="off" spellcheck="false" required></label>
    <label class="field"><span>Password, at least 8 characters</span><input id="ap" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="field"><span>Type it again</span><input id="ap2" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="field"><span>Weight unit</span><select id="unit">${options([['lb','Pounds'],['kg','Kilograms']], 'lb')}</select></label>
    <button class="btn pri wide">Create account</button><div class="err" id="err" role="alert"></div></form>
    <button class="link" data-act="gatesync" style="margin-top:18px">I already have an account. Sign in</button>
    <button class="link" data-act="gatelocal">Use on this device only, with no account</button></div>`;
}
/* The sign-in page for a device with nothing on it yet. */
function gateJoin(){
  $('#app').innerHTML = `<div class="gate">${gateArt}<h1>Lift log</h1><p class="mute">Sign in with your username and password. Your data comes down to this device and is locked with the same password.</p>
    <form id="joinform">${syncFields()}<label class="field"><span>Username</span><input id="se" autocomplete="username" autocapitalize="off" spellcheck="false" required></label>
    <label class="field"><span>Password</span><input id="sp" type="password" autocomplete="current-password" required></label>
    <button class="btn pri wide">Sign in</button><div class="err" id="err" role="alert"></div></form><button class="link" data-act="gatenew">Create a new account instead</button></div>`;
}
function syncCard(){
  const sy = S.sync;
  if (!sy) return `<div class="card"><h3>Sign in on every device</h3><p class="mute">Use the same username and password on your phone and laptop and they share one log. Your data is locked with your password before it leaves the device, so the server only holds scrambled text.</p><button class="btn wide" data-act="syncsetup">Set up sync</button></div>`;
  return `<div class="card"><h3>Sync</h3><p class="mute">Signed in as ${esc(sy.username || sy.email)}${sy.username && !isMadeUp(sy.email) ? ' (' + esc(sy.email) + ')' : ''}. Changes on one device show up on the others within a few seconds of opening the app.</p><p id="syncmsg" class="mute">${esc(syncMsg || (sy.at ? 'Last synced ' + new Date(sy.at).toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' }) : 'Not synced yet'))}</p>
    <button class="btn pri wide" data-act="syncnow">Sync now</button><button class="btn wide" data-act="syncout">Sign out of sync</button></div>`;
}
Object.assign(ACT, {
  syncsetup(){
    sheet(`<h2>Set up sync</h2><p class="mute">Choose a password you will remember: it locks your data, and nobody can reset it for you. Use the same one on every device.</p>
      <form id="syncform">${syncFields()}<label class="field"><span>Username</span><input id="se" autocomplete="username" autocapitalize="off" spellcheck="false" required></label>
      <label class="field"><span>Password, at least 8 characters</span><input id="sp" type="password" autocomplete="new-password" minlength="8" required></label>
      <button class="btn pri wide" data-act="syncmake" type="button">Create account</button><button class="btn wide" data-act="syncin" type="button">I already have an account, sign in</button><div class="err" id="serr" role="alert"></div></form><button class="btn wide" data-act="close">Cancel</button>`);
  },
  syncmake(){ syncSetup('signup'); },
  syncin(){ syncSetup('login'); },
  syncnow(){ syncNow(false); },
  syncout(){ ask('Sign out of sync?', 'This device keeps its data but stops sharing it. Your other devices and the account are not affected.', 'Sign out', () => { delete S.sync; syncMsg = ''; save(); render(); }); },
  gatesync(){ gateJoin(); },
  gatenew(){ gate(); },
  gatelocal(){ gateLocal(); }
});
FORMS.joinform = syncJoin;
FORMS.acctform = syncCreate;
FORMS.syncform = () => syncSetup('login');
addEventListener('online', () => syncNow(true));
