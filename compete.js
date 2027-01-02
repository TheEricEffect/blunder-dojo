import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js';

const box = document.createElement('details');
box.innerHTML = '<summary>Weekly match and leaderboard</summary><p role="status"></p><div></div>';
document.getElementById('load-form').before(box);
const [, msg, body] = box.children;
const add = (parent, tag, text = '') => parent.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
const button = (parent, text, onclick) => Object.assign(add(parent, 'button', text), { type: 'button', onclick });
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const check = ({ data, error }) => { if (error) throw error; return data; };
const safely = (task) => async () => { try { await task(); } catch (e) { msg.textContent = e.message; } };
// Dates in Irish time, and the Monday of this week
const day = (ago = 0) => new Date(Date.now() - ago * 864e5).toLocaleDateString('en-CA', { timeZone: 'Europe/Dublin' });
const monday = () => { const d = new Date(day() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
let db, me;

// A habit's share of all your mistakes, as a percentage
const share = (games, habit) => {
  const mistakes = games.flatMap(g => g.graded).filter(m => m.habit);
  return mistakes.length ? Math.round(100 * mistakes.filter(m => m.habit === habit).length / mistakes.length) : 0;
};

function track() {
  const saved = read('blunder-dojo');
  const name = saved?.username?.toLowerCase();
  const games = (saved?.games || []).filter(g => saved.results[g.url]).map(g => ({ end: g.end_time, graded: saved.results[g.url].graded })).sort((a, b) => a.end - b.end);
  const store = read('blunder-dojo-fixed') || {};
  const mine = name ? (store[name] ||= {}) : {};
  for (const habit of read('blunder-dojo-drill')?.[name] || []) {
    if (!mine[habit] && games.length) mine[habit] = { share: share(games, habit), after: games.at(-1).end };
  }
  const lines = Object.entries(mine).map(([habit, base]) => {
    // Compare with the next 20 games played after the drill was passed
    const next = games.filter(g => g.end > base.after).slice(0, 20);
    if (next.length === 20 && share(next, habit) < base.share) base.fixed = true;
    return habit + (base.fixed ? ': Fixed' : next.length < 20 ? ': ' + next.length + ' of 20 new games graded' : ': not fixed yet');
  });
  // Add ?fixtest=1 to the link to compare your older games with your newer ones
  if (new URLSearchParams(location.search).get('fixtest') === '1') {
    const half = Math.floor(games.length / 2);
    for (const habit of ['Time trouble', 'Opening', 'Endgame', 'Tactics']) {
      const before = share(games.slice(0, half), habit), after = share(games.slice(half), habit);
      lines.push('Test, ' + habit + ': ' + before + '% then ' + after + '%, ' + (after < before ? 'Fixed' : 'not fixed'));
    }
  }
  localStorage.setItem('blunder-dojo-fixed', JSON.stringify(store));
  const days = new Set(read('blunder-dojo-days')?.[name] || []);
  const start = days.has(day()) ? 0 : 1;
  let streak = 0;
  while (days.has(day(start + streak))) streak++;
  return { name, lines, fixed: Object.keys(mine).filter(h => mine[h].fixed), streak, last: [...days].sort().at(-1) || null };
}

// Note the date each time a drill is passed
const drillMessage = document.getElementById('d-msg');
if (drillMessage) new MutationObserver(() => {
  const name = read('blunder-dojo')?.username?.toLowerCase();
  if (drillMessage.textContent !== 'Drill passed' || !name) return;
  const days = read('blunder-dojo-days') || {};
  days[name] = [...new Set([...(days[name] || []), day()])];
  localStorage.setItem('blunder-dojo-days', JSON.stringify(days));
  track();
}).observe(drillMessage, { childList: true });

function playMatch(area, positions, finish) {
  let index = 0, score = 0;
  const show = () => {
    const position = positions[index];
    const chess = new Chess(position.fen);
    const flip = chess.turn() === 'b';
    let from, done = false;
    area.replaceChildren();
    add(area, 'p', 'Position ' + (index + 1) + ' of ' + positions.length + ', ' + (flip ? 'Black' : 'White') + ' to move. One try.');
    const board = add(area, 'div');
    board.className = 'f-board';
    const result = add(area, 'p');
    const draw = () => {
      board.replaceChildren();
      for (let i = 0; i < 64; i++) {
        const n = flip ? 63 - i : i;
        const square = 'abcdefgh'[n % 8] + (8 - Math.floor(n / 8));
        const piece = chess.get(square);
        const cell = add(board, 'div', piece ? { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }[piece.type] + '\uFE0E' : '');
        cell.className = [(Math.floor(n / 8) + n % 8) % 2 ? 'd' : '', piece?.color || '', square === from ? 's' : ''].join(' ');
        cell.onclick = () => tap(square);
      }
    };
    const tap = (square) => {
      if (done) return;
      if (chess.get(square)?.color === chess.turn()) { from = square; return draw(); }
      const options = chess.moves({ verbose: true }).filter(m => m.from === from && m.to === square);
      if (!options.length) return;
      const move = options.find(m => m.lan === position.best) || options[0];
      done = true; from = null;
      chess.move(move);
      draw();
      if (move.lan === position.best) score++;
      result.textContent = move.lan === position.best ? "That's the engine's move." : 'Not the engine move.';
      const last = index === positions.length - 1;
      button(area, last ? 'See scores' : 'Next', safely(async () => { if (last) return finish(score); index++; show(); }));
    };
    draw();
  };
  show();
}

async function match(area, friend) {
  const [low, high] = [me, friend.friend].sort();
  const week = monday();
  const find = async () => check(await db.from('matches').select().eq('low', low).eq('high', high).eq('week', week).maybeSingle());
  let found = await find();
  if (!found) {
    const shares = check(await db.from('shares').select().in('user_id', [low, high]));
    const pool = [...new Map(shares.flatMap(s => s.positions).map(p => [p.fen, p])).values()];
    if (pool.length < 5) { msg.textContent = 'You need 5 positions between you. Both of you should grade games and open Friends.'; return; }
    const positions = pool.sort(() => Math.random() - 0.5).slice(0, 5);
    check(await db.from('matches').upsert({ low, high, week, positions }, { onConflict: 'low,high,week', ignoreDuplicates: true }));
    found = await find();
  }
  const show = async () => {
    const scores = check(await db.from('scores').select().eq('low', low).eq('high', high).eq('week', week));
    const mine = scores.find(s => s.player === me), theirs = scores.find(s => s.player === friend.friend);
    if (!mine) return playMatch(area, found.positions, async (score) => {
      check(await db.from('scores').insert({ low, high, week, score }));
      await show();
    });
    area.replaceChildren();
    add(area, 'p', 'You: ' + mine.score + ' of 5. ' + friend.name + ': ' + (theirs ? theirs.score + ' of 5' : "hasn't played yet"));
  };
  await show();
}

const render = safely(async () => {
  if (!db) return;
  body.replaceChildren();
  msg.textContent = '';
  const { data: { session } } = await db.auth.getSession();
  if (!session) { msg.textContent = 'Log in under Account first'; return; }
  me = session.user.id;
  const info = track();
  check(await db.from('board').upsert({ user_id: me, fixed: info.fixed, streak: info.streak, last_day: info.last }));
  button(body, 'Refresh', render);
  add(body, 'h3', 'Your habits');
  (info.lines.length ? info.lines : ['Pass a drill to start tracking a habit']).forEach(line => add(body, 'p', line));
  const friends = check(await db.rpc('my_friends')).filter(f => f.accepted);
  const boards = check(await db.from('board').select());
  add(body, 'h3', 'Friends leaderboard');
  const table = add(body, 'table');
  const row = (tag, ...cells) => { const tr = add(table, 'tr'); cells.forEach(c => add(tr, tag, String(c))); };
  row('th', 'Who', 'Fixed', 'Streak');
  [{ friend: me, name: 'You' }, ...friends]
    .map(f => {
      const b = boards.find(b => b.user_id === f.friend);
      return { name: f.name, fixed: b?.fixed || [], streak: b?.last_day >= day(1) ? b.streak : 0 };
    })
    .sort((a, b) => b.fixed.length - a.fixed.length || b.streak - a.streak)
    .forEach(p => row('td', p.name, p.fixed.join(', ') || 'None', p.streak));
  add(body, 'h3', 'This week');
  for (const friend of friends) {
    const area = document.createElement('div');
    button(body, 'Play ' + friend.name, safely(() => match(area, friend)));
    body.append(area);
  }
});

box.addEventListener('toggle', () => box.open && render());
const wait = setInterval(() => {
  if (!window.supabase) return;
  clearInterval(wait);
  db = window.supabase.createClient('https://ehzduipsvlarbjpqnvch.supabase.co', 'sb_publishable_mfBSZCbBV7C-vkHi8DgJtQ_11P_A81O', { auth: { autoRefreshToken: false, detectSessionInUrl: false } });
  if (box.open) render();
}, 200);
