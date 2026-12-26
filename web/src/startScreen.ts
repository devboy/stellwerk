/** The start screen of index.html, which covers the app until there is something to look at. */
const screen = () => document.getElementById('start');

export function startProgress(fraction: number) {
  screen()?.style.setProperty('--progress', String(fraction));
}

export function endStartScreen() {
  const shown = screen();
  // Prototype of variant C: the start screen stays while the welcome asks on it.
  if (document.querySelector('.welcome--c')) return;
  if (!shown || 'gone' in shown.dataset) return;
  shown.dataset.gone = '';
  shown.addEventListener('transitionend', event => {
    if (event.propertyName === 'opacity') shown.remove();
  });
}
