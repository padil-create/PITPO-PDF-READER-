(() => {
  const el = id => document.getElementById(id), paper = el('paper');
  let saved;

  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && paper.contains(s.anchorNode)) saved = s.getRangeAt(0).cloneRange();
  });
  function exec(cmd, val) {
    paper.focus();
    if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); }
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(cmd, false, val);
    paper.oninput();
  }

  el('blk').onchange = e => exec('formatBlock', '<' + e.target.value + '>');
  el('fnt').onchange = e => exec('fontName', e.target.value);
  el('siz').onchange = e => exec('fontSize', e.target.value);
  el('col').onchange = e => exec('foreColor', e.target.value);
  el('hl').onchange = e => exec('hiliteColor', e.target.value);
  el('tbl').onclick = () => exec('insertHTML', '<table>' + ('<tr>' + '<td><br></td>'.repeat(3) + '</tr>').repeat(3) + '</table><p><br></p>');
  el('img').onchange = async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f, {imageOrientation: 'from-image'});
      const k = Math.min(1, 900 / bmp.width), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(bmp, 0, 0, c.width, c.height);
      exec('insertImage', c.toDataURL('image/jpeg', .85));
    } catch { alert('Gambar tidak bisa dibuka.'); }
  };

  // status bar
  const count = () => {
    const t = paper.innerText.trim();
    el('words').textContent = t ? t.split(/\s+/).length : 0;
    el('chars').textContent = t.length;
  };
  new MutationObserver(count).observe(paper, {childList: true, subtree: true, characterData: true});
  el('zoom').oninput = e => paper.style.zoom = e.target.value / 100;
  new MutationObserver(() => document.body.classList.toggle('indoc', el('doc').classList.contains('on')))
    .observe(el('doc'), {attributes: true, attributeFilter: ['class']});

  // beranda
  function renderHome() {
    const box = el('recent');
    const add = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; box.append(b); };
    box.replaceChildren();
    add('+ Dokumen baru', () => { newDoc('Dokumen ' + (data.docs.length + 1), '<p><br></p>'); tab('doc'); });
    data.docs.forEach((d, i) => add('📄 ' + d.n, () => { data.cur = i; save(); showDoc(); tab('doc'); }));
  }
  document.querySelector('[data-tab=home]').addEventListener('click', renderHome);
  el('hDoc').onclick = () => tab('doc');
  el('hSheet').onclick = () => tab('sheet');
  el('hShow').onclick = () => tab('show');
  el('hPdf').onclick = () => tab('pdf');
  count(); renderHome(); tab('home');
})();
