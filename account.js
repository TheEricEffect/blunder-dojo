// The publishable key is safe to be public. Row Level Security protects the data.
const SUPABASE_URL = 'https://ehzduipsvlarbjpqnvch.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mfBSZCbBV7C-vkHi8DgJtQ_11P_A81O';
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';

const box = document.createElement('details');
box.innerHTML = `<summary>Account (optional)</summary>
  <p id="a-state" role="status"></p>
  <form id="a-form">
    <label for="a-email">Email</label>
    <input id="a-email" type="email" autocomplete="email" required>
    <label><input type="checkbox" required style="width:auto;min-height:0;margin-right:8px">I'm 16 or older</label>
    <p><a href="privacy.html">What we store</a></p>
    <button type="submit">Email me a login link</button>
  </form>
  <div id="a-in" hidden>
    <button id="a-download" type="button">Download my data</button>
    <p><a id="a-file" hidden>Tap here to save your data</a></p>
    <button id="a-logout" type="button">Log out</button>
    <button id="a-delete" type="button">Delete my account</button>
  </div>`;
document.getElementById('load-form').before(box);
const privacy = document.createElement('a');
privacy.href = 'privacy.html';
privacy.textContent = 'Privacy';
document.querySelector('footer')?.append(' ', privacy);

const $ = (id) => document.getElementById(id);
const say = (words) => { $('a-state').textContent = words; box.open = true; };
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const local = () => ({ saved: read('blunder-dojo'), drills: read('blunder-dojo-drill') || {} });
// The same data always gives the same text, whatever order its keys are in
const same = (data) => JSON.stringify(data, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);

function merge(mine, theirs, lastSynced) {
  if (!theirs?.saved) return mine;
  // Nothing new on this device, so take the account's copy
  if (!mine.saved?.games?.length || same(mine) === lastSynced) return theirs;
  const drills = { ...theirs.drills };
  for (const [name, habits] of Object.entries(mine.drills)) drills[name] = [...new Set([...(drills[name] || []), ...habits])].sort();
  const a = mine.saved, b = theirs.saved;
  if (a.username.toLowerCase() !== b.username.toLowerCase()) return { saved: a, drills };
  const newest = (s) => Math.max(0, ...s.games.map(g => g.end_time));
  const games = newest(b) > newest(a) ? b.games : a.games;
  return { saved: { username: a.username, games, results: { ...b.results, ...a.results } }, drills };
}

function report(email) {
  const { saved, drills } = local();
  const results = (saved?.games || []).map(g => saved.results[g.url]).filter(Boolean);
  const moves = results.flatMap(r => r.graded);
  const [main] = ['Time trouble', 'Opening', 'Endgame', 'Tactics'].map(habit => {
    const hits = moves.filter(m => m.habit === habit);
    return { habit, count: hits.length, loss: hits.reduce((sum, m) => sum + m.loss, 0) };
  }).sort((a, b) => b.loss - a.loss);
  const scores = results.map(r => r.accuracy).filter(a => a !== null);
  return {
    email,
    chessUsername: saved?.username ?? null,
    mainHabit: main.count >= 5 ? main.habit : 'Not enough data',
    accuracy: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    drillsPassed: drills[saved?.username?.toLowerCase()] || [],
    games: (saved?.games || []).map(g => ({ url: g.url, white: g.white.username, black: g.black.username, pgn: g.pgn, grades: saved.results[g.url] ?? null }))
  };
}

// An old or used link comes back with the reason in the address
const linkError = new URLSearchParams(location.hash.slice(1)).get('error_description');

const script = document.createElement('script');
script.src = LIBRARY;
script.onerror = () => say("Couldn't load login. Check your connection.");
script.onload = () => {
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  let user = null, ready = false;

  async function push(data) {
    const { error } = await db.from('progress').upsert({ user_id: user.id, data, updated_at: new Date().toISOString() });
    if (error) say("Couldn't sync: " + error.message);
    else localStorage.setItem('blunder-dojo-base', same(data));
    return !error;
  }

  async function firstSync() {
    const { data, error } = await db.from('progress').select('data').maybeSingle();
    if (error) return say("Couldn't sync: " + error.message);
    const mine = local();
    const merged = merge(mine, data?.data, localStorage.getItem('blunder-dojo-base'));
    if (!await push(merged)) return;
    ready = true;
    if (same(merged) !== same(mine)) {
      if (merged.saved) write('blunder-dojo', merged.saved);
      write('blunder-dojo-drill', merged.drills);
      location.reload();
    }
  }

  // Send new grades and drill results every few seconds
  setInterval(() => {
    if (ready && same(local()) !== localStorage.getItem('blunder-dojo-base')) push(local());
  }, 5000);

  db.auth.onAuthStateChange((event, session) => {
    $('a-form').hidden = Boolean(session);
    $('a-in').hidden = !session;
    if (session) {
      say('Signed in as ' + session.user.email);
      if (!user) { user = session.user; setTimeout(firstSync, 0); }
    } else {
      user = null;
      ready = false;
      if (event === 'SIGNED_OUT') say('Signed out');
      else if (linkError) say(linkError);
    }
  });

  $('a-form').onsubmit = async (e) => {
    e.preventDefault();
    say('Sending...');
    const { error } = await db.auth.signInWithOtp({
      email: $('a-email').value.trim(),
      options: { emailRedirectTo: location.origin + location.pathname }
    });
    say(error ? "Couldn't send: " + error.message : 'Check your email and tap the link. Look in spam too.');
  };

  $('a-download').onclick = () => {
    const file = new Blob([JSON.stringify(report(user.email), null, 2)], { type: 'application/json' });
    $('a-file').href = URL.createObjectURL(file);
    $('a-file').download = 'blunder-dojo-data.json';
    $('a-file').hidden = false;
  };

  $('a-logout').onclick = () => db.auth.signOut();

  $('a-delete').onclick = async () => {
    if (!confirm('Delete your account and all your saved data? This cannot be undone.')) return;
    ready = false;
    const { error } = await db.rpc('delete_my_account');
    if (error) return say("Couldn't delete: " + error.message);
    ['blunder-dojo', 'blunder-dojo-drill', 'blunder-dojo-base'].forEach(key => localStorage.removeItem(key));
    await db.auth.signOut({ scope: 'local' });
    alert('Your account and data are deleted.');
    location.reload();
  };
};
document.head.append(script);
