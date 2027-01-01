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
    <button type="submit">Email me a login link</button>
  </form>
  <button id="a-logout" type="button" hidden>Log out</button>`;
document.getElementById('load-form').before(box);
const $ = (id) => document.getElementById(id);
const say = (words) => { $('a-state').textContent = words; box.open = true; };

// An old or used link comes back with the reason in the address
const linkError = new URLSearchParams(location.hash.slice(1)).get('error_description');

const script = document.createElement('script');
script.src = LIBRARY;
script.onerror = () => say("Couldn't load login. Check your connection.");
script.onload = () => {
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  db.auth.onAuthStateChange((event, session) => {
    $('a-form').hidden = Boolean(session);
    $('a-logout').hidden = !session;
    if (session) say('Signed in as ' + session.user.email);
    else if (event === 'SIGNED_OUT') say('Signed out');
    else if (linkError) say(linkError);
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

  $('a-logout').onclick = () => db.auth.signOut();
};
document.head.append(script);
