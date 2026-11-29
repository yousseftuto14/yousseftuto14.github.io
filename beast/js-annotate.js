/* Outil privé de sélection d'interface — actif uniquement avec ?annotate=1.
   Glissez sur une zone, puis copiez le rapport pour le coller dans OpenCode. */
(function () {
  'use strict';
  if (!new URLSearchParams(location.search).has('annotate')) return;

  const $ = s => document.querySelector(s);
  const box = document.createElement('div');
  box.id = 'annotate-box';
  Object.assign(box.style, {
    position: 'fixed', display: 'none', border: '2px solid #e23b4e',
    background: 'rgba(226,59,78,.12)', zIndex: '9998', pointerEvents: 'none'
  });
  document.body.appendChild(box);

  const btn = document.createElement('button');
  btn.textContent = '⌖ Sélectionner une zone';
  Object.assign(btn.style, {
    position: 'fixed', right: '16px', top: '96px', zIndex: '9999',
    border: '0', borderRadius: '10px', padding: '9px 12px', cursor: 'crosshair',
    background: 'linear-gradient(180deg,#ffdc7d,#d99a09)', color: '#2b1a00',
    fontWeight: '800', fontSize: '11px'
  });
  document.body.appendChild(btn);

  const panel = document.createElement('div');
  Object.assign(panel.style, {
    position: 'fixed', right: '16px', top: '140px', zIndex: '9999', maxWidth: '320px',
    background: '#fff', border: '2px solid #d99a09', borderRadius: '12px',
    padding: '12px', fontSize: '11px', display: 'none', boxShadow: '0 10px 30px rgba(0,0,0,.2)'
  });
  document.body.appendChild(panel);

  let active = false, start = null;
  btn.addEventListener('click', () => {
    active = !active;
    btn.textContent = active ? '⌖ Sélection ACTIVE (glissez)' : '⌖ Sélectionner une zone';
    document.body.style.cursor = active ? 'crosshair' : '';
  });

  document.addEventListener('mousedown', e => {
    if (!active || e.target.closest('#annotate-panel, #annotate-btn')) return;
    start = { x: e.clientX, y: e.clientY };
    box.style.display = 'block';
    Object.assign(box.style, { left: start.x + 'px', top: start.y + 'px', width: '0px', height: '0px' });
  });
  document.addEventListener('mousemove', e => {
    if (!start) return;
    const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
    Object.assign(box.style, {
      left: x + 'px', top: y + 'px',
      width: Math.abs(e.clientX - start.x) + 'px',
      height: Math.abs(e.clientY - start.y) + 'px'
    });
  });
  document.addEventListener('mouseup', e => {
    if (!start) return;
    const rect = { x: Math.round(Math.min(start.x, e.clientX)), y: Math.round(Math.min(start.y, e.clientY)),
                   w: Math.round(Math.abs(e.clientX - start.x)), h: Math.round(Math.abs(e.clientY - start.y)) };
    start = null;
    box.style.display = 'none';
    const el = document.elementFromPoint(rect.x + rect.w / 2, rect.y + rect.h / 2);
    const selector = el ? (el.tagName.toLowerCase() +
      (el.id ? '#' + el.id : '') +
      (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '')) : '—';
    const text = (el && el.innerText || '').trim().slice(0, 160);
    const report = `Zone sélectionnée dans l'application\nSélecteur : ${selector}\nTexte : ${text}\nPosition : x=${rect.x}, y=${rect.y}, largeur=${rect.w}, hauteur=${rect.h}\nMerci d'ajouter/modifier exactement ici.`;
    panel.id = 'annotate-panel';
    try { localStorage.setItem('cr_annotation', JSON.stringify({
      selector, text, rect, report, at: new Date().toISOString(),
      page: location.pathname + location.search
    })); } catch (e) {}
    panel.innerHTML = `<b>The Golden Beast — annotation</b><br><br>${report.replace(/\n/g, '<br>')}<br><br>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button id="copy-annotation" style="border:0;border-radius:8px;padding:7px 10px;background:#d99a09;color:#2b1a00;font-weight:800;cursor:pointer">Copier le rapport</button>
        <button id="send-annotation" style="border:0;border-radius:8px;padding:7px 10px;background:#1e6fd9;color:#fff;font-weight:800;cursor:pointer">✓ Enregistré pour OpenCode</button>
      </div>`;
    panel.style.display = 'block';
    $('#copy-annotation').addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(report).catch(() => {});
      btn.textContent = '✓ Rapport copié';
    });
    $('#send-annotation').addEventListener('click', () => {
      btn.textContent = '✓ Rapport enregistré';
    });
  });
})();
