// Small form dialog on top of <dialog>, so prompts work in a browser and in Electron (which has no window.prompt).
const dlg = () => document.getElementById('dlg');
// fields: [{ name, label, value, type: 'text'|'select', options: [[value,label]], hint }]. Resolves to {name: value} or null.
export function askForm(title, fields, { ok = 'OK' } = {}) {
  const d = dlg(),
    body = document.getElementById('dlg-body');
  document.getElementById('dlg-title').textContent = title;
  document.getElementById('dlg-ok').textContent = ok;
  body.replaceChildren();
  const kv = document.createElement('div');
  kv.className = 'kv';
  body.append(kv);
  for (const f of fields) {
    const label = document.createElement('label');
    label.textContent = f.label;
    label.htmlFor = `f-${f.name}`;
    let input;
    if (f.type === 'select') {
      input = document.createElement('select');
      for (const [v, t] of f.options) {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = t;
        input.append(o);
      }
      input.value = f.value;
    } else if (f.type === 'textarea') {
      input = document.createElement('textarea');
      input.rows = f.rows ?? 6;
      input.value = f.value ?? '';
      input.style.fontFamily = 'monospace';
    } else {
      input = document.createElement('input');
      input.type = 'text';
      input.value = f.value ?? '';
      input.autocomplete = 'off';
    }
    input.id = `f-${f.name}`;
    input.name = f.name;
    kv.append(label, input);
    if (f.hint) {
      const h = document.createElement('small');
      h.className = 'muted';
      h.textContent = f.hint;
      h.style.gridColumn = '2';
      kv.append(h);
    }
  }
  return new Promise((resolve) => {
    d.addEventListener(
      'close',
      () => {
        if (d.returnValue !== 'ok') return resolve(null);
        resolve(Object.fromEntries(fields.map((f) => [f.name, body.querySelector(`[name="${f.name}"]`).value])));
      },
      { once: true },
    );
    d.returnValue = 'cancel';
    d.showModal();
    body.querySelector('input,select')?.focus();
  });
}
// Read-only content dialog (quote, gap report).
export function showInfo(title, node) {
  const d = dlg();
  document.getElementById('dlg-title').textContent = title;
  document.getElementById('dlg-ok').textContent = 'Close';
  const body = document.getElementById('dlg-body');
  body.replaceChildren(node);
  d.returnValue = 'cancel';
  d.showModal();
}
let timer;
export function toast(message, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = message;
  t.className = `show${isError ? ' error' : ''}`;
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      t.className = '';
    },
    isError ? 5000 : 2200,
  );
}
