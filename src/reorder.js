/* Dragging exercises into a new order, in a workout in progress and in the workout builder.
   Grab the handle on a card and drop it above or below another one. The handle ignores scrolling (touch-action:none),
   so a finger can drag it straight away; the rest of the card still scrolls as usual. */
let reorder = null;
const listFor = kind => kind === 'live' ? (S.active && S.active.items) : curWorkout().items;
const cardAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('[data-ritem]') : null; };
function markDrop(card, after){
  document.querySelectorAll('.drop-before,.drop-after').forEach(e => e.classList.remove('drop-before', 'drop-after'));
  if (card) card.classList.add(after ? 'drop-after' : 'drop-before');
}
function aim(x, y){
  const card = cardAt(x, y);
  if (!card) return;
  const r = card.getBoundingClientRect(), after = y > r.top + r.height / 2;
  reorder.to = +card.dataset.ritem + (after ? 1 : 0);
  markDrop(card, after);
}
function stopReorder(){
  if (!reorder) return;
  cancelAnimationFrame(reorder.frame); reorder.ghost.remove(); reorder.card.classList.remove('dragging'); markDrop(null);
  reorder = null;
}
function scrollWhileHeld(){
  if (!reorder) return;
  const edge = reorder.y < 90 ? -10 : reorder.y > innerHeight - 110 ? 10 : 0;     /* scroll while held near an edge */
  if (edge){ scrollBy(0, edge); aim(reorder.x, reorder.y); }
  reorder.frame = requestAnimationFrame(scrollWhileHeld);
}
document.addEventListener('pointerdown', ev => {
  const g = ev.target.closest && ev.target.closest('.grip[data-grip]');
  if (!g || !S || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const card = g.closest('[data-ritem]'); if (!card) return;
  ev.preventDefault(); stopReorder();
  const ghost = document.createElement('div'); ghost.className = 'ghost'; ghost.textContent = card.querySelector('h3').textContent.replace(/\s*›\s*$/, '');
  document.body.appendChild(ghost); card.classList.add('dragging');
  reorder = { g, card, ghost, kind:g.dataset.grip, from:+card.dataset.ritem, to:null, id:ev.pointerId, x:ev.clientX, y:ev.clientY };
  try { g.setPointerCapture(ev.pointerId); } catch (e) {}
  ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
  reorder.frame = requestAnimationFrame(scrollWhileHeld);
});
document.addEventListener('pointermove', ev => {
  if (!reorder || ev.pointerId !== reorder.id) return;
  ev.preventDefault();
  reorder.x = ev.clientX; reorder.y = ev.clientY;
  reorder.ghost.style.left = ev.clientX + 'px'; reorder.ghost.style.top = ev.clientY + 'px';
  aim(ev.clientX, ev.clientY);
});
document.addEventListener('pointerup', ev => {
  if (!reorder || ev.pointerId !== reorder.id) return;
  const { kind, from, to } = reorder, list = listFor(kind);
  stopReorder();
  if (list && to != null){ dropItem(list, from, to); save(); render(); }
});
document.addEventListener('pointercancel', stopReorder);
document.addEventListener('contextmenu', ev => { if (ev.target.closest && ev.target.closest('.grip')) ev.preventDefault(); });

/* The same move from the keyboard: the arrow keys on a focused handle. */
document.addEventListener('keydown', ev => {
  const g = ev.target.closest && ev.target.closest('.grip[data-grip]');
  if (!g || !S || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
  ev.preventDefault();
  const list = listFor(g.dataset.grip), i = +g.dataset.ri, up = ev.key === 'ArrowUp';
  if (!list || (up ? i < 1 : i > list.length - 2)) return;
  dropItem(list, i, up ? i - 1 : i + 2); save(); render();
  const again = document.querySelector(`.grip[data-grip="${g.dataset.grip}"][data-ri="${up ? i - 1 : i + 1}"]`);
  if (again) again.focus();
});
