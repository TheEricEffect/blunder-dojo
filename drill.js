import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js';

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const ABOUT = {
  'Time trouble': 'mistakes you made with under 30 seconds left',
  Opening: 'mistakes from moves 5 to 10',
  Endgame: 'winning endgames you let slip',
  Tactics: 'pieces you left to be taken, or material you missed winning'
};
const timedTest = new URLSearchParams(location.search).get('timer') === '1';

const style = document.createElement('style');
style.textContent = `
  #d-board { display: grid; grid-template-columns: repeat(8, 1fr); max-width: 480px; touch-action: manipulation; }
  #d-board div { aspect-ratio: 1; display: flex; align-items: center; justify-content: center; font-size: min(9vw, 42px); line-height: 1; cursor: pointer; }
  #d-board .light { background: #eeeed2; } #d-board .dark { background: #769656; }
  #d-board .w { color: #fff; text-shadow: 0 0 2px #000, 0 0 2px #000; } #d-board .b { color: #000; }
  #d-board .lit { box-shadow: inset 0 0 0 4px #f5c400; } #d-board .dot { box-shadow: inset 0 0 0 3px #1d4ed8; }`;
document.head.append(style);

const box = document.createElement('section');
box.innerHTML = `<h2>Drill</h2><p id="d-passed"></p><button id="d-start" type="button">Drill my habit</button><p id="d-note"></p>
  <div id="d-play" hidden><h3 id="d-info"></h3><p id="d-about"></p><div id="d-board"></div><p id="d-msg" role="status"></p>
  <button id="d-hint" type="button">Hint</button><button id="d-show" type="button">Show answer</button><button id="d-next" type="button">Next puzzle</button></div>`;
document.getElementById('games').before(box);
const $ = (id) => document.getElementById(id);

let puzzles, habit, user, index, score, chess, selected, hints, locked, left, clock, engine, onLine;

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

function showPassed() {
  const name = read('blunder-dojo')?.username?.toLowerCase();
  const done = read('blunder-dojo-drill')?.[name] || [];
  $('d-passed').textContent = done.length ? 'Drill passed: ' + done.join(', ') : '';
}

function findPuzzles() {
  const data = read('blunder-dojo');
  const all = [];
  for (const game of data?.games || []) {
    const result = data.results[game.url];
    if (!result) continue;
    const colour = game.white.username.toLowerCase() === data.username.toLowerCase() ? 'w' : 'b';
    const opponent = (colour === 'w' ? game.black : game.white).username;
    const full = new Chess();
    full.loadPgn(game.pgn);
    const history = full.history({ verbose: true });
    for (const move of result.graded.filter(m => m.habit && m.habit !== 'Other')) {
      const number = Number(move.name.split(' ')[1]);
      const fen = history[(number - 1) * 2 + (colour === 'b' ? 1 : 0)]?.before;
      const san = move.note.split('best was ')[1];
      try { all.push({ opponent, number, played: move.name.split(' ')[2], habit: move.habit, loss: move.loss, colour, fen, best: new Chess(fen).move(san).lan }); } catch {}
    }
  }
  const total = (h) => all.filter(p => p.habit === h).reduce((sum, p) => sum + p.loss, 0);
  const main = [...new Set(all.map(p => p.habit))].sort((a, b) => total(b) - total(a))[0];
  return { main, username: data?.username, list: all.filter(p => p.habit === main).sort((a, b) => b.loss - a.loss) };
}

const puzzle = () => puzzles[index % puzzles.length];
const bestMove = () => new Chess(puzzle().fen).moves({ verbose: true }).find(m => m.lan === puzzle().best);
const timed = () => habit === 'Time trouble' || timedTest;

function info() {
  $('d-info').textContent = 'Drilling ' + habit + ': ' + score + ' of 5' + (timed() ? ', ' + left + 's left' : '');
}

function render() {
  const flip = puzzle().colour === 'b';
  const dots = selected ? chess.moves({ square: selected, verbose: true }).map(m => m.to) : [];
  const answer = hints >= 2 && !locked ? bestMove() : null;
  const lit = [selected, answer?.from, hints >= 3 ? answer?.to : null];
  const cells = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const file = flip ? 7 - col : col;
      const rank = flip ? row + 1 : 8 - row;
      const square = 'abcdefgh'[file] + rank;
      const piece = chess.get(square);
      const cell = document.createElement('div');
      cell.dataset.sq = square;
      cell.className = ((file + rank) % 2 ? 'dark' : 'light') + (piece ? ' ' + piece.color : '') + (lit.includes(square) ? ' lit' : dots.includes(square) ? ' dot' : '');
      cell.textContent = piece ? GLYPH[piece.type] + '\uFE0E' : '';
      cell.onclick = () => tap(square);
      cells.push(cell);
    }
  }
  $('d-board').replaceChildren(...cells);
  info();
}

function load() {
  clearInterval(clock);
  chess = new Chess(puzzle().fen);
  selected = null; hints = 0; locked = false; left = 20;
  $('d-msg').textContent = (chess.turn() === 'w' ? 'White' : 'Black') + ' to move. Find the best move.';
  const p = puzzle();
  $('d-about').textContent = habit + ' means ' + ABOUT[habit] + '. This one is from your game vs ' + p.opponent + ', move ' + p.number + ', where you played ' + p.played + '. Any good move counts.';
  $('d-next').hidden = true;
  $('d-hint').hidden = $('d-show').hidden = false;
  render();
  if (timed()) clock = setInterval(() => {
    left--;
    info();
    if (left <= 0) { score = 0; end('Out of time. Back to 0.'); }
  }, 1000);
}

function end(message) {
  clearInterval(clock);
  locked = true;
  $('d-msg').textContent = message;
  $('d-next').hidden = false;
  $('d-hint').hidden = $('d-show').hidden = true;
  info();
}

function tap(square) {
  if (locked) return;
  if (chess.get(square)?.color === chess.turn()) { selected = square; render(); return; }
  if (!selected) return;
  const options = chess.moves({ square: selected, verbose: true }).filter(m => m.to === square);
  if (options.length) play(options.find(m => m.lan === puzzle().best) || options.find(m => m.promotion === 'q') || options[0]);
}

function search(fen) {
  return new Promise((resolve, reject) => {
    if (!engine) {
      engine = new Worker('stockfish.js');
      engine.onmessage = (e) => onLine?.(String(e.data));
      engine.postMessage('uci');
    }
    const timeout = setTimeout(() => reject(new Error('timeout')), 60000);
    let cp = 0;
    onLine = (line) => {
      const m = line.match(/ score (cp|mate) (-?\d+)/);
      if (m && !line.includes('bound')) cp = m[1] === 'cp' ? Number(m[2]) : (m[2] > 0 ? 10000 : -10000);
      if (line.startsWith('bestmove')) { clearTimeout(timeout); resolve(cp); }
    };
    engine.postMessage('position fen ' + fen);
    engine.postMessage('go depth 12');
  });
}

const winPercent = (cp) => Math.abs(cp) >= 10000 ? (cp > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

// Best or Good: loses less than 5 points of win chance
async function judge(move) {
  if (move.lan === puzzle().best) return { good: true };
  const before = await search(move.before);
  const position = new Chess(move.after);
  const after = position.isCheckmate() ? 10000 : position.isDraw() ? 0 : -(await search(move.after));
  const from = Math.round(winPercent(before)), to = Math.round(winPercent(after));
  return { good: winPercent(before) - winPercent(after) < 5, from, to };
}

async function play(move) {
  clearInterval(clock);
  locked = true; selected = null;
  chess.move(move);
  render();
  $('d-msg').textContent = 'Checking...';
  let verdict;
  try { verdict = await judge(move); } catch { engine = null; return end("Couldn't check that move. Try the next one."); }
  if (!verdict.good) { score = 0; return end('Wrong. Your win chance went from ' + verdict.from + ' to ' + verdict.to + '. Back to 0.'); }
  const right = move.lan === puzzle().best ? "Right. That was the engine's first choice." : "Right, that's a good move too. The engine's first choice was " + bestMove().san + '.';
  if (hints) return end(right + " You had help, so it doesn't count.");
  score++;
  if (score < 5) return end(right);
  const store = read('blunder-dojo-drill') || {};
  const name = user.toLowerCase();
  store[name] = [...new Set([...(store[name] || []), habit])];
  try { localStorage.setItem('blunder-dojo-drill', JSON.stringify(store)); } catch {}
  showPassed();
  end('Drill passed');
  $('d-next').hidden = true;
}

$('d-start').onclick = () => {
  const found = findPuzzles();
  $('d-play').hidden = found.list.length < 5;
  $('d-note').textContent = found.list.length < 5 ? 'Not enough data to drill yet. Grade your games, then you need 5 mistakes in one habit.' : '';
  if (found.list.length < 5) return;
  ({ main: habit, username: user } = found);
  puzzles = found.list.slice(0, 5);
  index = 0; score = 0;
  load();
};
$('d-next').onclick = () => { index++; load(); };
$('d-hint').onclick = () => {
  const move = bestMove();
  hints = Math.min(3, hints + 1);
  const idea = move.san.includes('+') ? 'Look for a check.' : move.captured ? 'Look for a capture.'
    : chess.isAttacked(move.from, chess.turn() === 'w' ? 'b' : 'w') ? 'One of your pieces is under attack.' : "Check what your opponent is threatening.";
  $('d-msg').textContent = [idea, 'Move the piece that is lit.', 'Move it to the lit square.'][hints - 1];
  render();
};
$('d-show').onclick = () => {
  const move = bestMove();
  hints = 3; selected = null;
  chess.move(move);
  end('The engine picked ' + move.san + '. Other good moves count too.');
  render();
};

showPassed();
