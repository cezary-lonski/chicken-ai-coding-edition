'use strict';
// własne okienka zamiast alert() i confirm() z przeglądarki
(() => {
function open(message, buttons) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'), img = document.createElement('img'), text = document.createElement('p'), row = document.createElement('div');
    d.className = 'small ask'; img.src = 'img/avatar_t.png'; img.alt = ''; text.textContent = message; row.className = 'ask-row';
    for (const [label, value, cls] of buttons) {
      const b = document.createElement('button');
      b.textContent = label; b.className = cls; b.autofocus = value;
      b.onclick = () => d.close(value === true ? 'tak' : value || '');
      row.append(b);
    }
    d.append(img, text, row);
    d.onclose = () => { resolve(d.returnValue === 'zawsze' ? 'zawsze' : d.returnValue === 'tak'); d.remove(); };  // Esc = nie
    document.body.append(d);
    d.showModal();
  });
}
window.tell = message => open(message, [['OK', true, 'primary']]);
// z „always” dochodzi trzeci przycisk, a odpowiedzią może być 'zawsze'
window.ask = (message, ok = 'Tak', always) => open(message, [['Anuluj', false, ''], ...(always ? [[always, 'zawsze', '']] : []), [ok, true, 'primary']]);
})();
