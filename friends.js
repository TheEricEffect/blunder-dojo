import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js';

const box = document.createElement('details');
box.innerHTML = '<summary>Friends</summary><p role="status"></p><div></div>';
document.getElementById('load-form').before(box);
const [, msg, body] = box.children;
const style = document.createElement('style');
style.textContent = '.f-board{display:grid;grid-template-columns:repeat(8,1fr);max-width:480px}.f-board div{aspect-ratio:1;display:flex;align-items:center;justify-content:center;font-size:min(9vw,42px);background:#eeeed2;color:#000}.f-board .d{background:#769656}.f-board .w{color:#fff;text-shadow:0 0 2px #000,0 0 2px #000}.f-board .s{box-shadow:inset 0 0 0 4px #f5c400}td,th{padding:4px 12px 4px 0;text-align:left}';
document.head.append(style);

let db, me;
const add = (parent, tag, text = '') => parent.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
const button = (parent, text, onclick) => Object.assign(add(parent, 'button', text), { type: 'button', onclick });
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const check = ({ data, error }) => { if (error) throw error; return data; };
const safely = (task) => async () => { try { await task(); } catch (e) { msg.textContent = e.message; } };

// Only this summary and up to 5 positions are shared, never the game list
function mine() {
  const saved = read('blunder-dojo');
  const moves = [], scores = [];
  for (const game of saved?.games || []) {
    const result = saved.results[game.url];
    if (!result) continue;
    if (result.accuracy !== null) scores.push(result.accuracy);
    const black = game.black.username.toLowerCase() === saved.username.toLowerCase();
    const full = new Chess();
    full.loadPgn(game.pgn);
    const history = full.history({ verbose: true });
    for (const m of result.graded.filter(m => m.habit)) {
      const fen = history[(Number(m.name.split(' ')[1]) - 1) * 2 + (black ? 1 : 0)]?.before;
      try { moves.push({ habit: m.habit, loss: m.loss, fen, best: new Chess(fen).move(m.note.split('best was ')[1]).lan }); } catch {}
    }
  }
  if (!scores.length) return null;
  const total = (h) => moves.filter(m => m.habit === h);
  const [main] = ['Time trouble', 'Opening', 'Endgame', 'Tactics']
    .sort((a, b) => total(b).reduce((s, m) => s + m.loss, 0) - total(a).reduce((s, m) => s + m.loss, 0));
  return {
    name: saved.username,
    summary: {
      habit: total(main).length >= 5 ? main : 'Not enough data',
      accuracy: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      drills: read('blunder-dojo-drill')?.[saved.username.toLowerCase()] || []
    },
    positions: moves.sort((a, b) => b.loss - a.loss).slice(0, 5).map(({ fen, best }) => ({ fen, best }))
  };
}

async function publish() {
  const data = mine();
  if (data) check(await db.from('shares').upsert({ user_id: me, ...data }));
  return data;
}

function play(area, friend, position) {
  const chess = new Chess(position.fen);
  const flip = chess.turn() === 'b';
  area.replaceChildren();
  add(area, 'p', (flip ? 'Black' : 'White') + ' to move. Find the best move.');
  const board = add(area, 'div');
  board.className = 'f-board';
  const result = add(area, 'p');
  let from, done = false;
  const draw = () => {
    board.replaceChildren();
    for (let i = 0; i < 64; i++) {
      const n = flip ? 63 - i : i;
      const square = 'abcdefgh'[n % 8] + (8 - Math.floor(n / 8));
      const piece = chess.get(square);
      const cell = add(board, 'div', piece ? { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }[piece.type] + '\uFE0E' : '');
      cell.className = [(Math.floor(n / 8) + n % 8) % 2 ? 'd' : '', piece?.color || '', square === from ? 's' : ''].join(' ');
      cell.onclick = safely(() => tap(square));
    }
  };
  async function tap(square) {
    if (done) return;
    if (chess.get(square)?.color === chess.turn()) { from = square; return draw(); }
    const options = chess.moves({ verbose: true }).filter(m => m.from === from && m.to === square);
    if (!options.length) return;
    const move = options.find(m => m.lan === position.best) || options[0];
    const answer = new Chess(position.fen).moves({ verbose: true }).find(m => m.lan === position.best);
    done = true; from = null;
    chess.move(move);
    draw();
    const correct = move.lan === position.best;
    result.textContent = correct ? "That's the engine's move." : 'The engine preferred ' + answer?.san + '.';
    check(await db.from('tries').upsert({ player: me, owner: friend, fen: position.fen, correct }));
  }
  draw();
}

const render = safely(async () => {
  if (!db) return;
  body.replaceChildren();
  msg.textContent = '';
  const { data: { session } } = await db.auth.getSession();
  if (!session) { msg.textContent = 'Log in under Account first'; return; }
  me = session.user.id;
  const code = check(await db.from('friend_codes').select('code').maybeSingle())?.code;
  if (!code) {
    add(body, 'p', 'Friends you accept see your habit, accuracy, drill results and up to 5 positions you got wrong.');
    button(body, 'Turn on friends', safely(async () => {
      if (!await publish()) { msg.textContent = 'Grade your games first'; return; }
      check(await db.from('friend_codes').insert({}));
      render();
    }));
    return;
  }
  const own = await publish();
  button(body, 'Refresh', render);
  add(body, 'p', 'Your friend code: ' + code).style.overflowWrap = 'anywhere';
  const input = add(body, 'input');
  input.placeholder = "Friend's code";
  button(body, 'Send request', safely(async () => {
    check(await db.rpc('add_friend', { friend_code: input.value }));
    await render();
    msg.textContent = 'Request sent';
  }));
  const friends = check(await db.rpc('my_friends'));
  const shares = check(await db.from('shares').select());
  const tries = check(await db.from('tries').select());
  for (const f of friends) {
    add(body, 'h3', f.name || 'Waiting for them to accept');
    if (!f.accepted) {
      if (f.incoming) button(body, 'Accept', safely(async () => {
        check(await db.from('friendships').update({ accepted: true }).eq('requester', f.friend));
        render();
      }));
    } else {
      const theirs = shares.find(s => s.user_id === f.friend);
      const table = add(body, 'table');
      const row = (tag, ...cells) => { const tr = add(table, 'tr'); cells.forEach(c => add(tr, tag, String(c ?? '-'))); };
      row('th', '', 'You', f.name);
      row('td', 'Habit', own?.summary.habit, theirs?.summary.habit);
      row('td', 'Accuracy', own?.summary.accuracy, theirs?.summary.accuracy);
      row('td', 'Drills passed', own?.summary.drills.join(', ') || 'None', theirs?.summary.drills?.join(', ') || 'None');
      const theirTries = tries.filter(t => t.player === f.friend && t.owner === me);
      add(body, 'p', f.name + ' tried ' + theirTries.length + ' of your positions and got ' + theirTries.filter(t => t.correct).length + ' right.');
      const area = document.createElement('div');
      (theirs?.positions || []).forEach((position, i) => {
        const tried = tries.some(t => t.player === me && t.owner === f.friend && t.fen === position.fen);
        button(body, 'Try their position ' + (i + 1) + (tried ? ' (tried)' : ''), () => play(area, f.friend, position));
      });
      body.append(area);
    }
    button(body, f.accepted ? 'Remove friend' : 'Cancel request', safely(async () => {
      if (!confirm('Remove this?')) return;
      check(await db.from('friendships').delete().or('requester.eq.' + f.friend + ',addressee.eq.' + f.friend));
      render();
    }));
  }
});

box.addEventListener('toggle', () => box.open && render());
const wait = setInterval(() => {
  if (!window.supabase) return;
  clearInterval(wait);
  db = window.supabase.createClient('https://ehzduipsvlarbjpqnvch.supabase.co', 'sb_publishable_mfBSZCbBV7C-vkHi8DgJtQ_11P_A81O', { auth: { autoRefreshToken: false, detectSessionInUrl: false } });
  if (box.open) render();
}, 200);
