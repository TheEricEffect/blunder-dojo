import './compete.js';
import './friends.js';
import './account.js';

// Delete 2 lines from each habit to keep your 3 favourites
const LINES = {
  'Time trouble': [
    "You don't lose on the board. You lose to the clock.",
    "Calm for 30 moves, then pure panic.",
    "Your best move arrives just after the flag.",
    "Loads of ideas. No time for any of them.",
    "The clock is your toughest opponent.",
  ],
  Opening: [
    "Move 9 and already asking for a rematch.",
    "Your opening prep is mostly vibes.",
    "You speedrun bad positions.",
    "Book knowledge: the front cover.",
    "The game starts and so do your problems.",
  ],
  Endgame: [
    "Winning was going so well. Then you got involved.",
    "You had it won. Had.",
    "Your endgames come with a twist.",
    "The hard part was done. Then came the easy part.",
    "Closing time. Shame you can't close.",
  ],
  Tactics: [
    "Free pieces, no catch. Very generous of you.",
    "You saw the whole plan. Not the knight, though.",
    "Your pieces leave home and never write.",
    "The free piece was right there. You waved at it.",
    "One move ahead would be lovely.",
  ],
};

// The engine test button was only for building
document.getElementById('test')?.remove();
document.getElementById('test-result')?.remove();

const button = document.createElement('button');
button.type = 'button';
button.textContent = 'Download share card';
const note = document.createElement('p');
const preview = document.createElement('img');
preview.alt = 'Your share card';
preview.style.maxWidth = '100%';
preview.hidden = true;
document.getElementById('habit').after(button, note, preview);

function stats() {
  let data;
  try { data = JSON.parse(localStorage.getItem('blunder-dojo')); } catch {}
  const results = (data?.games || []).map(g => data.results[g.url]).filter(Boolean);
  if (!results.length) return null;
  const moves = results.flatMap(r => r.graded);
  const main = Object.keys(LINES).map(habit => {
    const hits = moves.filter(m => m.habit === habit);
    return { habit, count: hits.length, loss: hits.reduce((sum, m) => sum + m.loss, 0) };
  }).sort((a, b) => b.loss - a.loss)[0];
  const scores = results.map(r => r.accuracy).filter(a => a !== null);
  const accuracy = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : '-';
  return { username: data.username, games: results.length, accuracy, habit: main.count >= 5 ? main.habit : null };
}

function draw({ username, games, accuracy, habit }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1080;
  const c = canvas.getContext('2d');
  c.fillStyle = '#121714';
  c.fillRect(0, 0, 1080, 1080);
  c.textAlign = 'center';
  const text = (words, y, size, colour = '#eef3ef', weight = '') => {
    c.fillStyle = colour;
    c.font = weight + ' ' + size + 'px system-ui, sans-serif';
    c.fillText(words, 540, y, 960);
  };
  text('Blunder Dojo', 130, 64, '#eef3ef', 'bold');
  text(username + ', ' + games + (games === 1 ? ' game' : ' games'), 200, 38, '#a5b2aa');
  text('My main habit', 340, 44, '#a5b2aa');
  text(habit || 'Not enough data', 460, habit ? 120 : 80, '#f5c400', 'bold');
  text('Accuracy ' + accuracy, 600, 64);
  if (habit) {
    const options = LINES[habit];
    const words = options[Math.floor(Math.random() * options.length)].split(' ');
    const rows = [''];
    c.font = '48px system-ui, sans-serif';
    for (const word of words) {
      const next = (rows.at(-1) + ' ' + word).trim();
      if (c.measureText(next).width > 880 && rows.at(-1)) rows.push(word);
      else rows[rows.length - 1] = next;
    }
    rows.forEach((row, i) => text(row, 760 + i * 66, 48));
  }
  text('theericeffect.github.io/blunder-dojo', 1010, 32, '#a5b2aa');
  return canvas.toDataURL('image/png');
}

button.onclick = async () => {
  const data = stats();
  preview.hidden = !data;
  if (!data) { note.textContent = 'Grade your games first'; return; }
  const url = draw(data);
  preview.src = url;
  note.textContent = 'To save it, tap Save Image, or press and hold the picture.';
  const bytes = Uint8Array.from(atob(url.split(',')[1]), ch => ch.charCodeAt(0));
  const file = new File([bytes], 'blunder-dojo.png', { type: 'image/png' });
  // iPad and phones save pictures through the share menu
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch {}
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
};
