// Only looks at what is on the page: highlights cables, zooms the drawing and turns the rack. It loads nothing from elsewhere.
document.documentElement.classList.add('ready');

const drawing = document.getElementById('drawing');
const buttons = [...document.querySelectorAll('[data-shows]')];
let kept = null;

function show(button) {
  const wanted = button ? new Set(button.dataset.shows.split(' ')) : null;
  drawing.classList.toggle('showing', wanted !== null);
  for (const cable of drawing.querySelectorAll('[data-cable]')) cable.classList.toggle('on', wanted?.has(cable.dataset.cable) ?? false);
  for (const other of buttons) other.setAttribute('aria-pressed', String(other === kept));
}
for (const button of buttons) {
  button.addEventListener('click', () => { kept = kept === button ? null : button; show(kept); });
  button.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') show(button); });
  button.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') show(kept); });
}

const whole = drawing.viewBox.baseVal, all = { x: whole.x, y: whole.y, width: whole.width, height: whole.height };
let seen = { ...all };
function look(next) {
  const width = Math.min(all.width, Math.max(all.width / 8, next.width)), height = width * all.height / all.width;
  seen = { width, height, x: Math.min(all.x + all.width - width, Math.max(all.x, next.x)), y: Math.min(all.y + all.height - height, Math.max(all.y, next.y)) };
  drawing.setAttribute('viewBox', `${seen.x} ${seen.y} ${seen.width} ${seen.height}`);
  drawing.style.touchAction = width < all.width ? 'none' : 'pan-y';
}
function zoom(factor, at = { x: seen.x + seen.width / 2, y: seen.y + seen.height / 2 }) {
  const width = Math.min(all.width, Math.max(all.width / 8, seen.width * factor)), scale = width / seen.width;
  look({ width, x: at.x - (at.x - seen.x) * scale, y: at.y - (at.y - seen.y) * scale });
}
const placeOf = ({ clientX, clientY }) => new DOMPoint(clientX, clientY).matrixTransform(drawing.getScreenCTM().inverse());
document.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.zoom === 'all') look(all); else zoom(button.dataset.zoom === 'in' ? 1 / 1.6 : 1.6);
}));
// Pinching on a trackpad arrives as a wheel with Ctrl. An ordinary wheel keeps scrolling the page.
drawing.addEventListener('wheel', event => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); zoom(Math.exp(event.deltaY * 0.01), placeOf(event)); } }, { passive: false });
drawing.addEventListener('dblclick', event => { if (seen.width < all.width) look(all); else zoom(1 / 3, placeOf(event)); });
// Safari on a Mac reports a pinch as gesture events instead, and zooms the page unless they are taken.
let pinched = 1;
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) drawing.addEventListener(type, event => {
  if (navigator.maxTouchPoints) return;
  event.preventDefault();
  if (type === 'gesturestart') pinched = 1;
  zoom(pinched / event.scale, placeOf(event));
  pinched = event.scale;
});

const fingers = new Map();
drawing.addEventListener('pointerdown', event => { fingers.set(event.pointerId, event); drawing.setPointerCapture(event.pointerId); });
drawing.addEventListener('pointermove', event => {
  const before = fingers.get(event.pointerId);
  if (!before) return;
  const scale = seen.width / drawing.getBoundingClientRect().width;
  if (fingers.size === 1) look({ ...seen, x: seen.x - (event.clientX - before.clientX) * scale, y: seen.y - (event.clientY - before.clientY) * scale });
  else {
    const other = [...fingers.values()].find(({ pointerId }) => pointerId !== event.pointerId);
    const apart = finger => Math.hypot(finger.clientX - other.clientX, finger.clientY - other.clientY);
    zoom(apart(before) / Math.max(1, apart(event)), placeOf({ clientX: (event.clientX + other.clientX) / 2, clientY: (event.clientY + other.clientY) / 2 }));
  }
  fingers.set(event.pointerId, event);
});
for (const end of ['pointerup', 'pointercancel']) drawing.addEventListener(end, event => fingers.delete(event.pointerId));

// The pictures for looking around are only loaded once somebody wants to.
const turn = document.getElementById('turn');
turn?.querySelector('button').addEventListener('click', async event => {
  const button = event.currentTarget, picture = turn.querySelector('img'), hint = turn.querySelector('p'), count = Number(turn.dataset.count);
  button.disabled = true;
  button.textContent = 'Loading…';
  const pictures = await Promise.all(Array.from({ length: count }, async (_, index) => { const image = new Image(); image.src = `turn/${index + 1}.jpg`; await image.decode(); return image; }));
  turn.classList.add('live');
  turn.tabIndex = 0;
  hint.hidden = false;
  let at = 0;
  const face = next => { at = Math.min(count - 1, Math.max(0, next)); picture.src = pictures[Math.round(at)].src; };
  let from = null;
  turn.addEventListener('pointerdown', press => { from = press.clientX; turn.setPointerCapture(press.pointerId); });
  turn.addEventListener('pointermove', move => {
    if (from === null) return;
    face(at + (move.clientX - from) / turn.clientWidth * count * 1.2);
    from = move.clientX;
    hint.style.opacity = '0';
  });
  for (const end of ['pointerup', 'pointercancel']) turn.addEventListener(end, () => { from = null; });
  turn.addEventListener('keydown', key => { const by = { ArrowLeft: -1, ArrowRight: 1 }[key.key]; if (by) { key.preventDefault(); face(at + by); } });
  face((count - 1) / 2);
  turn.focus({ preventScroll: true });
});
