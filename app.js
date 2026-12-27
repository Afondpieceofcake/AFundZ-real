// AFundZ prototype. Plain JavaScript, no libraries. Nothing is saved: reload to start over.

const state = { limit: 50000, spent: 18000, role: 'Student', flow: 'OUT', nextLimit: 0, pending: null };

const MOODS = {
  HAPPY: { line: 'Jajanmu aman. Pertahankan!', pill: 'ON TRACK' },
  NEUTRAL: { line: 'Sisa menipis. Pelan-pelan.', pill: 'MENIPIS' },
  SAD: { line: 'Limit jebol. Atur lagi, yuk.', pill: 'LEWAT' }
};
const HELLO = {
  bestie: 'Halo, Regan! Jajan hari ini baru Rp 18.000 di Kopi Kenangan Rawamangun. Santai, masih aman.',
  pelatih: 'Regan, laporan hari ini: Rp 18.000 di Kopi Kenangan Rawamangun. Tahan sampai malam.',
  senpai: 'Yo, Regan. Baru keluar Rp 18.000 buat kopi. Aman, bawa santai aja.'
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const NBSP = '\u00a0'; // keeps "Rp" and its number on one line
const rupiah = (n) => 'Rp' + NBSP + String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const short = (n) => 'Rp' + NBSP + String(Math.round(n / 100) / 10).replace('.', ',') + 'k';
const digits = (text) => Number(text.replace(/\D/g, ''));
const safeToSpend = () => Math.max(0, state.limit - state.spent);

// ---------------------------------------------------------------- numbers and mood
function setMood(mood) {
  $('#pane-pulse').dataset.mood = mood;
  $('.mood-line').textContent = MOODS[mood].line;
  $('.mood-pill').textContent = MOODS[mood].pill;
}
function refreshNumbers() {
  const text = { 'safe-short': short(safeToSpend()), 'limit-short': short(state.limit), limit: rupiah(state.limit), spent: rupiah(state.spent) };
  $$('[data-show]').forEach((el) => { el.textContent = text[el.dataset.show]; });
  setMood(safeToSpend() === 0 ? 'SAD' : safeToSpend() < 15000 ? 'NEUTRAL' : 'HAPPY');
}
$('.vibe-banner').addEventListener('click', () => {
  const names = Object.keys(MOODS);
  setMood(names[(names.indexOf($('#pane-pulse').dataset.mood) + 1) % names.length]);
});

// ---------------------------------------------------------------- navigation
function openPane(id) {
  $$('.pane').forEach((pane) => {
    pane.classList.toggle('is-open', pane.id === id);
    pane.inert = pane.id !== id;
  });
  $$('.dock-tab').forEach((tab, i) => {
    const active = tab.dataset.goto === id;
    if (active) { tab.setAttribute('aria-current', 'page'); $('.dock-rail').style.setProperty('--tab', i); }
    else tab.removeAttribute('aria-current');
  });
  if (id === 'pane-patungan') $('#pane-patungan').dataset.stage = 'setup';
  pick('role', id === 'pane-wali' ? 'Parent' : 'Student');
}
$$('[data-goto]').forEach((el) => el.addEventListener('click', () => openPane(el.dataset.goto)));

// ---------------------------------------------------------------- pill switches
const onPick = {
  role(value) { state.role = value; },
  flow(value) { state.flow = value; },
  feed(value) { $$('.feed-list li').forEach((row) => { row.hidden = value === 'auto' && row.dataset.source === 'MANUAL'; }); },
  persona(value) { $('#coach-hello').textContent = HELLO[value].replace(/Rp /g, 'Rp' + NBSP); },
  split(value) {
    $('.receipt-lines').hidden = value === 'manual';
    $('.split-note').textContent = value === 'manual' ? 'Dibagi rata, isi sendiri' : '3 menu dari struk Kopi Kenangan';
  }
};
function pick(name, value) {
  const box = $(`[data-switch="${name}"]`);
  $$('button', box).forEach((button, i, all) => {
    const active = button.dataset.value === value;
    button.setAttribute('aria-pressed', active);
    if (active) { box.style.setProperty('--at', i); box.style.setProperty('--of', all.length); }
  });
  onPick[name](value);
}
$$('.pill-switch').forEach((box) => box.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) pick(box.dataset.switch, button.dataset.value);
}));

// ---------------------------------------------------------------- human-in-the-loop gates
let openedFrom = null;
function openGate(id) {
  openedFrom = document.activeElement;
  $('.gate-curtain').classList.add('is-open');
  $$('.strip-top, .pane-stage, .dock-rail').forEach((el) => { el.inert = true; });
  const gate = $('#' + id);
  gate.inert = false;
  gate.classList.add('is-open');
  gate.focus({ preventScroll: true });
}
function closeGate() {
  $('.gate-curtain').classList.remove('is-open');
  $$('.gate-drawer').forEach((gate) => { gate.classList.remove('is-open'); gate.inert = true; });
  $$('.strip-top, .pane-stage, .dock-rail').forEach((el) => { el.inert = false; });
  state.pending = null;
  if (openedFrom) openedFrom.focus({ preventScroll: true });
}
$$('[data-gate]').forEach((el) => el.addEventListener('click', () => openGate(el.dataset.gate)));
$$('[data-close]').forEach((el) => el.addEventListener('click', closeGate));
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeGate(); });

// Gate 02: approve the split, then the rows fold into the paid / waiting stack.
$('#approve-qris').addEventListener('click', () => {
  closeGate();
  $('#pane-patungan').dataset.stage = 'active';
  $('#pane-patungan .deck-area').scrollTop = 0;
});

// Gate 03: going over the daily hardcap needs a written reason.
function askOverride(amount, onApprove) {
  $('#over-total').textContent = rupiah(state.spent + amount);
  $('#over-by').textContent = rupiah(state.spent + amount - state.limit);
  $('#over-new').textContent = rupiah(amount);
  $('#reason-input').value = '';
  $('.reason-field').classList.remove('is-missing');
  $('#reason-hint').textContent = 'Wajib diisi';
  openGate('gate-03');
  state.pending = onApprove;
}
$('#test-hardcap').addEventListener('click', () => askOverride(Math.max(45000, safeToSpend() + 13000), null));
$('#gate-03').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!$('#reason-input').value.trim()) {
    $('.reason-field').classList.add('is-missing');
    $('#reason-hint').textContent = 'Tulis alasannya dulu';
    $('#reason-input').focus({ preventScroll: true });
    return;
  }
  const approved = state.pending;
  closeGate();
  if (approved) approved();
});

// Gate 04: only the Parent role can lock a new limit.
$('#limit-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const next = digits($('#limit-input').value);
  const problem = next === state.limit ? 'Ganti angkanya dulu, misalnya Rp 60.000.' : next < 1000 ? 'Isi minimal Rp 1.000.' : '';
  $('#limit-hint').textContent = problem;
  if (problem) { $('#limit-input').focus(); return; }
  state.nextLimit = next;
  const isParent = state.role === 'Parent';
  $('#limit-next').textContent = rupiah(next);
  $('#role-check').textContent = isParent ? 'Peran cocok' : 'Masih Student';
  $('#role-check').className = 'status-pill ' + (isParent ? 'is-green' : 'is-alert');
  $('#approve-limit').disabled = !isParent;
  openGate('gate-04');
});
$('#approve-limit').addEventListener('click', () => {
  state.limit = state.nextLimit;
  $('#limit-input').value = rupiah(state.limit);
  refreshNumbers();
  closeGate();
});

// ---------------------------------------------------------------- tracker: manual entry
function addToFeed(merchant, amount, flow) {
  const row = $('.feed-list li').cloneNode(true);
  const now = new Date();
  row.dataset.source = 'MANUAL';
  row.hidden = false;
  $('p', row).textContent = merchant;
  $('.status-pill', row).textContent = 'MANUAL';
  $('time', row).textContent = 'Hari ini ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const money = $('.feed-amount', row);
  money.textContent = (flow === 'IN' ? '+' : '-') + rupiah(amount);
  money.className = 'feed-amount ' + (flow === 'IN' ? 'is-in' : 'is-out');
  $('.feed-list').prepend(row);
  pick('feed', 'all');
  if (flow === 'OUT') state.spent += amount;
  refreshNumbers();
  $('#manual-entry').reset();
}
$('#manual-entry').addEventListener('submit', (event) => {
  event.preventDefault();
  const merchant = $('#entry-merchant').value.trim(), amount = digits($('#entry-amount').value), flow = state.flow;
  if (!merchant) { $('#entry-merchant').focus(); return; }
  if (!amount) { $('#entry-amount').focus(); return; }
  const save = () => addToFeed(merchant, amount, flow);
  if (flow === 'OUT' && state.spent + amount > state.limit) askOverride(amount, save);
  else save();
});
// Show "15.000" while typing 15000.
['#entry-amount', '#limit-input'].forEach((selector) => $(selector).addEventListener('input', (event) => {
  const n = digits(event.target.value);
  event.target.value = n ? rupiah(n) : '';
}));

// ---------------------------------------------------------------- coach. Replies are canned: there is no AI behind this yet.
$('#ask-bar').addEventListener('submit', (event) => {
  event.preventDefault();
  const question = $('#ask-input').value.trim();
  if (!question) return;
  const say = (who, text) => {
    const bubble = document.createElement('p');
    bubble.className = who;
    bubble.textContent = text;
    $('#chat-feed').append(bubble);
  };
  say('bubble-user', question);
  say('bubble-ai', `Dari catatanmu, sisa aman hari ini ${rupiah(safeToSpend())} dari limit ${rupiah(state.limit)}.`);
  $('#ask-input').value = '';
  $('#chat-feed').scrollTop = $('#chat-feed').scrollHeight;
});

$$('.pill-switch').forEach((box) => pick(box.dataset.switch, $('[aria-pressed="true"]', box).dataset.value));
refreshNumbers();
