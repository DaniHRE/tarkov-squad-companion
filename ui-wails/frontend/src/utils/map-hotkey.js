const textControlSelector = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]';

export function shouldToggleMapOnKeyDown(event) {
  if (event.repeat || event.key.toLowerCase() !== 'm') return false;
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
  const target = event.target;
  return !(target && typeof target.closest === 'function' && target.closest(textControlSelector));
}
