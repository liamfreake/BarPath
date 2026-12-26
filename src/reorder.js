/* Dragging exercises into a new order, in a workout in progress and in the workout builder.
   Take a card or row from anywhere that is not a control and drop it above or below another one (see grabbable below).
   The blocks on the Plan tab are dragged too (further down). */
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
  cancelAnimationFrame(reorder.frame); reorder.ghost.remove(); reorder.cards.forEach(c => c.classList.remove('dragging')); markDrop(null);
  document.body.classList.remove('reordering');
  reorder = null; lastReorder = Date.now();
}
function beginReorder(card, kind, x, y, id, capture){
  stopReorder();
  const ghost = document.createElement('div'); ghost.className = 'ghost'; const list = listFor(kind) || [], i0 = +card.dataset.ritem, [g0, g1] = itemGroup(list, i0);
  ghost.textContent = list.slice(g0, g1 + 1).map(x => exOf(x.exId).name).join(' + ');          /* a superset moves as one */
  rowSwipe = null;
  const cards = [...document.querySelectorAll('.dragany[data-ritem]')].filter(c => (c.dataset.rkind || 'edit') === kind && +c.dataset.ritem >= g0 && +c.dataset.ritem <= g1);
  document.body.appendChild(ghost); cards.forEach(c => c.classList.add('dragging')); document.body.classList.add('reordering');
  reorder = { g:capture, card, cards, ghost, kind, from:+card.dataset.ritem, to:null, id, x, y };
  if (capture && typeof id === 'number'){ try { capture.setPointerCapture(id); } catch (e) {} }
  ghost.style.left = x + 'px'; ghost.style.top = y + 'px';
  reorder.frame = requestAnimationFrame(scrollWhileHeld);
}
function moveReorder(x, y){
  reorder.x = x; reorder.y = y;
  reorder.ghost.style.left = x + 'px'; reorder.ghost.style.top = y + 'px';
  aim(x, y);
}
let lastReorder = 0;
function endReorder(){
  const { kind, from, to } = reorder, list = listFor(kind);
  stopReorder();
  if (list && to != null){ dropItem(list, from, to); save(); render(); if (kind === 'live' && sheetCtx && sheetCtx.redraw) sheetCtx.redraw(); }
}
function scrollWhileHeld(){
  if (!reorder) return;
  const edge = reorder.y < 90 ? -10 : reorder.y > innerHeight - 110 ? 10 : 0;     /* scroll while held near an edge */
  if (edge){ nudgeY(edge); aim(reorder.x, reorder.y); }
  reorder.frame = requestAnimationFrame(scrollWhileHeld);
}
document.addEventListener('pointermove', ev => {
  if (!reorder || ev.pointerId !== reorder.id) return;
  ev.preventDefault();
  moveReorder(ev.clientX, ev.clientY);
});
document.addEventListener('pointerup', ev => {
  if (!reorder || ev.pointerId !== reorder.id) return;
  endReorder();
});
document.addEventListener('pointercancel', stopReorder);

/* In the planner a card can be taken by any part that is not a control. A mouse drags after a few pixels of movement; a finger has to hold
   for a moment first, so that swiping still scrolls the page. */
const grabbable = ev => {
  const t = ev.target;
  if (!t || !t.closest) return null;
  if (!t.closest('[data-dragok]') && t.closest('input,select,textarea,button,a,label,[data-act]:not(.mshade)')) return null;     /* the pop-up's own backdrop is not a control; a row's own tap target (data-dragok) can be dragged */
  const card = t.closest('[data-ritem].dragany');
  return card || null;
};
let cpress = null, tpress = null;
document.addEventListener('pointerdown', ev => {
  cpress = null;
  if (!S || reorder || ev.pointerType === 'touch' || ev.button !== 0) return;
  const sw = ev.target.closest && ev.target.closest('.swrow'); if (sw && !sw.matches('.dragany')) return;       /* a mouse drag along a set swipes it away instead */
  const card = grabbable(ev); if (card) cpress = { card, x:ev.clientX, y:ev.clientY, id:ev.pointerId };
});
document.addEventListener('pointermove', ev => {
  if (!cpress || ev.pointerId !== cpress.id) return;
  if (ev.buttons === 0){ cpress = null; return; }
  if (Math.hypot(ev.clientX - cpress.x, ev.clientY - cpress.y) < 6) return;
  const card = cpress.card, across = Math.abs(ev.clientX - cpress.x) > Math.abs(ev.clientY - cpress.y); cpress = null;
  if (across && card.matches('.swrow')) return;          /* a row that can be swiped: sideways is a swipe, up or down moves it */
  const sel = getSelection(); if (sel) sel.removeAllRanges();
  beginReorder(card, card.dataset.rkind || 'edit', ev.clientX, ev.clientY, ev.pointerId, card);
});
document.addEventListener('pointerup', () => { cpress = null; });
document.addEventListener('touchstart', ev => {
  if (tpress){ clearTimeout(tpress.timer); tpress = null; }
  if (!S || reorder || ev.touches.length !== 1) return;
  const card = grabbable(ev); if (!card) return;
  const t = ev.touches[0], press = { card, x:t.clientX, y:t.clientY, held:false };
  press.timer = setTimeout(() => {
    if (tpress !== press) return;
    press.held = true; beginReorder(card, card.dataset.rkind || 'edit', press.x, press.y, 'touch', null);
    if (navigator.vibrate) navigator.vibrate(10);
  }, 300);
  tpress = press;
}, { passive:true });
document.addEventListener('touchmove', ev => {
  if (!tpress) return;
  const t = ev.touches[0];
  if (!tpress.held){ if (Math.hypot(t.clientX - tpress.x, t.clientY - tpress.y) > 8){ clearTimeout(tpress.timer); tpress = null; } return; }
  if (reorder && reorder.id === 'touch'){ ev.preventDefault(); moveReorder(t.clientX, t.clientY); }
}, { passive:false });
const touchDone = drop => () => {
  if (!tpress) return;
  const held = tpress.held; clearTimeout(tpress.timer); tpress = null;
  if (held && reorder && reorder.id === 'touch') drop ? endReorder() : stopReorder();
};
document.addEventListener('touchend', touchDone(true));
document.addEventListener('touchcancel', touchDone(false));
document.addEventListener('contextmenu', ev => { if (tpress) ev.preventDefault(); });

/* The same move from the keyboard: Shift and the up or down arrow on a planner exercise's name. */
document.addEventListener('keydown', ev => {
  if (!S || !ev.shiftKey || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
  const b = ev.target.closest && ev.target.closest('.dragany .exname'); if (!b) return;
  const i = +b.closest('[data-ritem]').dataset.ritem, list = listFor('edit'), up = ev.key === 'ArrowUp';
  if (!list || (up ? i < 1 : i > list.length - 2)) return;
  ev.preventDefault(); const it = list[i]; dropItem(list, i, up ? i - 1 : i + 2); save(); render();
  const again = document.querySelector(`[data-ritem="${list.indexOf(it)}"].dragany .exname`); if (again) again.focus();
});

/* The same move from the keyboard: Shift and the up or down arrow on an exercise in the workout options (workout in progress). */
document.addEventListener('keydown', ev => {
  const g = ev.target.closest && ev.target.closest('[data-rkind="live"] [data-dragok]');
  if (!g || !S || !ev.shiftKey || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
  ev.preventDefault();
  const list = listFor('live'), i = +g.closest('[data-ritem]').dataset.ritem, up = ev.key === 'ArrowUp';
  if (!list || (up ? i < 1 : i > list.length - 2)) return;
  const it = list[i]; dropItem(list, i, up ? i - 1 : i + 2); save(); render(); if (sheetCtx && sheetCtx.redraw) sheetCtx.redraw();
  const again = document.querySelector(`[data-rkind="live"][data-ritem="${list.indexOf(it)}"] [data-dragok]`);
  if (again) again.focus();
});
/* A drag that ends on a row's tap target does not also tap it. */
document.addEventListener('click', ev => { if (Date.now() - lastReorder < 350 && ev.target.closest && ev.target.closest('[data-dragok]')){ ev.stopPropagation(); ev.preventDefault(); } }, true);

/* ---------- blocks on the Plan tab ----------
   The blocks sit in one row that scrolls sideways. Drag a block to a gap between two others. A mouse drags straight away; a finger
   has to hold first, so that swiping still scrolls the row. Held near either end of the row, it scrolls on its own. Built on pointer
   and touch events because the browser's own drag and drop does not work by touch. */
let bdrag = null, bpress = null, bswallow = false;
const blockTiles = () => [...document.querySelectorAll('.blocks > .blk')];
const tileAt = t => S && view.name === 'build' && t.closest && blockTiles().length > 1 ? t.closest('.blocks > .blk') : null;
function markBlock(tile, after){
  document.querySelectorAll('.drop-bx,.drop-ax').forEach(e => e.classList.remove('drop-bx', 'drop-ax'));
  if (tile) tile.classList.add(after ? 'drop-ax' : 'drop-bx');
}
/* Which gap the pointer is over: before or after the nearest tile, as long as it is near the row. */
function aimBlock(x, y){
  const strip = document.querySelector('.blocks'); if (!strip) return;
  const box = strip.getBoundingClientRect();
  bdrag.to = null; markBlock(null);
  if (y < box.top - 60 || y > box.bottom + 60) return;
  let best = null, gap = Infinity;
  blockTiles().forEach(t => {
    const r = t.getBoundingClientRect(), d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    if (d < gap){ gap = d; best = { t, r }; }
  });
  if (!best) return;
  const after = x > best.r.left + best.r.width / 2, i = +best.t.dataset.bi, to = i + (after ? 1 : 0);
  if ((to > bdrag.from ? to - 1 : to) === bdrag.from) return;                  /* that would leave it where it is */
  bdrag.to = to; markBlock(best.t, after);
}
function beginBlockDrag(el, x, y){
  if (!el.isConnected) return;
  const ghost = document.createElement('div'); ghost.className = 'ghost blockghost'; ghost.textContent = el.querySelector('b').textContent;
  document.body.appendChild(ghost); el.classList.add('dragging');
  bdrag = { el, ghost, from:+el.dataset.bi, to:null, x0:x, y0:y, x, y, far:false };
  moveBlockDrag(x, y);
  bdrag.frame = requestAnimationFrame(blockFrame);
}
function moveBlockDrag(x, y){
  bdrag.x = x; bdrag.y = y; bdrag.far = bdrag.far || Math.hypot(x - bdrag.x0, y - bdrag.y0) > 8;
  const half = bdrag.ghost.offsetWidth / 2;                                      /* keep the label on screen at the edges */
  bdrag.ghost.style.left = Math.min(Math.max(x, half + 8), innerWidth - half - 8) + 'px'; bdrag.ghost.style.top = y + 'px';
  aimBlock(x, y);
}
function blockFrame(){
  if (!bdrag) return;
  const strip = document.querySelector('.blocks');
  if (strip && bdrag.far){
    const r = strip.getBoundingClientRect(), near = bdrag.y > r.top - 60 && bdrag.y < r.bottom + 60;
    const dx = !near ? 0 : bdrag.x < r.left + 56 ? -12 : bdrag.x > r.right - 56 ? 12 : 0;     /* scroll along the row while held near an end */
    if (dx){ strip.scrollLeft += dx; aimBlock(bdrag.x, bdrag.y); }
  }
  bdrag.frame = requestAnimationFrame(blockFrame);
}
function endBlockDrag(){
  if (bpress){ clearTimeout(bpress.timer); bpress = null; }
  if (!bdrag) return;
  cancelAnimationFrame(bdrag.frame); bdrag.ghost.remove(); bdrag.el.classList.remove('dragging'); markBlock(null); bdrag = null;
}
function dropBlock(){
  const { from, to } = bdrag;
  endBlockDrag();
  bswallow = true; setTimeout(() => bswallow = false, 50);
  if (to != null) moveBlockTo(from, to);
}
document.addEventListener('click', ev => { if (bswallow){ ev.stopPropagation(); ev.preventDefault(); } }, true);

document.addEventListener('pointerdown', ev => {
  const el = ev.pointerType === 'mouse' && ev.button === 0 && tileAt(ev.target);
  if (el) bpress = { el, x:ev.clientX, y:ev.clientY };
});
document.addEventListener('pointermove', ev => {
  if (ev.pointerType !== 'mouse') return;
  if (bdrag) return ev.buttons ? moveBlockDrag(ev.clientX, ev.clientY) : endBlockDrag();    /* the button was let go outside the window */
  if (bpress && Math.hypot(ev.clientX - bpress.x, ev.clientY - bpress.y) > 6){ const el = bpress.el; bpress = null; beginBlockDrag(el, ev.clientX, ev.clientY); }
});
document.addEventListener('pointerup', ev => {
  if (ev.pointerType !== 'mouse') return;
  if (bdrag) dropBlock(); else bpress = null;
});

document.addEventListener('touchstart', ev => {
  endBlockDrag();
  const el = ev.touches.length === 1 && tileAt(ev.target); if (!el) return;
  const t = ev.touches[0];
  bpress = { el, x:t.clientX, y:t.clientY, timer:setTimeout(() => { const s = bpress; bpress = null; beginBlockDrag(s.el, s.x, s.y); if (navigator.vibrate) navigator.vibrate(10); }, 300) };
}, { passive:true });
document.addEventListener('touchmove', ev => {
  const t = ev.touches[0];
  if (bdrag){ ev.preventDefault(); return moveBlockDrag(t.clientX, t.clientY); }
  if (bpress && Math.hypot(t.clientX - bpress.x, t.clientY - bpress.y) > 10) endBlockDrag();   /* it is a scroll */
}, { passive:false });
document.addEventListener('touchend', ev => {
  if (!bdrag) return endBlockDrag();
  ev.preventDefault();
  if (bdrag.far) return dropBlock();
  const el = bdrag.el; endBlockDrag(); el.querySelector('[data-act=block]').click();            /* held but not moved: same as a tap */
}, { passive:false });
document.addEventListener('touchcancel', endBlockDrag);
window.addEventListener('blur', endBlockDrag);
document.addEventListener('contextmenu', ev => { if (ev.target.closest && ev.target.closest('.blocks')) ev.preventDefault(); });

/* The same move from the keyboard: shift and an arrow key on a focused block. */
document.addEventListener('keydown', ev => {
  const tile = ev.target.closest && ev.target.closest('.blocks > .blk');
  if (!tile || !S || !ev.shiftKey || !['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(ev.key)) return;
  ev.preventDefault();
  const i = +tile.dataset.bi, earlier = ev.key === 'ArrowLeft' || ev.key === 'ArrowUp';
  if (earlier ? i < 1 : i > blockTiles().length - 2) return;
  if (!moveBlockTo(i, earlier ? i - 1 : i + 2)) return;
  const again = document.querySelector(`.blocks > .blk[data-bi="${earlier ? i - 1 : i + 1}"] button`);
  if (again) again.focus();
});

/* A folded exercise card opens when it is tapped anywhere, and an open one folds when its name row is tapped (the other open card
   folds as it opens). A drag that ends on it does not count, nor does a tap on a box or button in it. */
document.addEventListener('click', ev => {
  const t = ev.target, c = t.closest && t.closest('.card.dragany[data-ritem]');
  if (!c || reorder || Date.now() - lastReorder < 300) return;
  const ctl = t.closest('[data-act],input,select,textarea,label'); if (ctl && c.contains(ctl)) return;     /* the pop-up's backdrop is outside the card */
  if (c.classList.contains('shut') || t.closest('.exhead')) ACT.fold({ i:c.dataset.ritem });
});
document.addEventListener('keydown', ev => {
  const h = ev.target.closest && ev.target.closest('.dragany .exname');
  if (!h || ev.shiftKey || (ev.key !== 'Enter' && ev.key !== ' ')) return;
  ev.preventDefault(); ACT.fold({ i:h.closest('[data-ritem]').dataset.ritem });
});
