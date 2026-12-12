(() => {
  const { PDFDocument } = PDFLib;
  const el = id => document.getElementById(id);

  function savePdf(bytes, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    a.download = name;
    a.click();
  }

  async function copyPages(out, file, pick) {
    const src = await PDFDocument.load(await file.arrayBuffer());
    const idx = pick ? pick(src.getPageCount()) : src.getPageIndices();
    (await out.copyPages(src, idx)).forEach(p => out.addPage(p));
  }

  // "1-3,5" menjadi [0,1,2,4]
  function parse(text, total) {
    const list = [];
    for (const part of text.split(',')) {
      const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      const a = m && +m[1], b = m && +(m[2] || m[1]);
      if (!m || a < 1 || b < a || b > total) throw new Error(`Halaman tidak valid. File ini punya ${total} halaman.`);
      for (let i = a; i <= b; i++) list.push(i - 1);
    }
    return list;
  }

  function handle(id, work) {
    el(id).onchange = async () => {
      const files = [...el(id).files];
      if (!files.length) return;
      try { await work(files); }
      catch (e) { console.error(e); alert(e.message || 'Gagal memproses file.'); }
      finally { el(id).value = ''; }
    };
  }

  handle('merge', async files => {
    if (files.length < 2) throw new Error('Pilih minimal 2 file PDF sekaligus.');
    const out = await PDFDocument.create();
    for (const f of files) await copyPages(out, f);
    savePdf(await out.save(), 'gabungan.pdf');
  });

  handle('split', async ([file]) => {
    const text = prompt('Halaman yang diambil (contoh: 1-3,5):');
    if (!text) return;
    const out = await PDFDocument.create();
    await copyPages(out, file, total => parse(text, total));
    savePdf(await out.save(), 'halaman.pdf');
  });

  handle('photos', async files => {
    const out = await PDFDocument.create();
    for (const f of files) {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const img = await out.embedJpg(c.toDataURL('image/jpeg', 0.9));
      const page = out.addPage([595, 842]); // A4
      const size = img.scaleToFit(555, 802);
      page.drawImage(img, { x: (595 - size.width) / 2, y: (842 - size.height) / 2, ...size });
    }
    savePdf(await out.save(), 'foto.pdf');
  });
})();
