(() => {
  const SCALE = 1.5, el = id => document.getElementById(id);
  let pages = [], bytes = null, tool = 'edit', undoStack = [];

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
  }

  // ---------- PDF: buka dan beri anotasi ----------
  function redraw(p) {
    const ctx = p.canvas.getContext('2d');
    ctx.drawImage(p.clean, 0, 0);
    for (const a of p.ann) {
      if (a.t === 'text') {
        ctx.font = `${a.size * SCALE}px Helvetica, Arial, sans-serif`;
        ctx.fillStyle = '#000';
        ctx.fillText(a.text, a.x, a.y);
      } else if (a.t === 'edit') {
        const it = a.it;
        ctx.fillStyle = '#fff';
        ctx.fillRect(it.x - 1, it.by - it.size * .85, it.w + 2, it.size * 1.15);
        ctx.font = `${it.size}px Helvetica, Arial, sans-serif`;
        ctx.fillStyle = '#000';
        ctx.fillText(a.text, it.x, it.by);
      } else if (a.t === 'pen') {
        ctx.strokeStyle = '#d62828'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        a.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.stroke();
      } else {
        ctx.fillStyle = a.c === 'hi' ? 'rgba(255,214,10,.4)' : '#fff';
        ctx.fillRect(a.x, a.y, a.w, a.h);
      }
    }
  }

  const hit = (p, [x, y]) => p.items.find(it => x >= it.x - 2 && x <= it.x + it.w + 2 && y >= it.by - it.size && y <= it.by + it.size * .3);

  function attach(p) {
    const c = p.canvas;
    const pos = e => {
      const r = c.getBoundingClientRect();
      return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height];
    };
    let cur = null;
    c.onpointerdown = e => {
      const [x, y] = pos(e);
      if (tool === 'edit') {
        const it = hit(p, [x, y]);
        if (!it) return;
        const last = p.ann.filter(a => a.t === 'edit' && a.it === it).pop();
        const text = prompt('Ubah teks:', last ? last.text : it.str);
        if (text === null) return;
        p.ann.push({t: 'edit', it, text});
        undoStack.push(p); redraw(p);
        return;
      }
      if (tool === 'text') {
        const text = prompt('Teks:');
        if (!text) return;
        p.ann.push({t: 'text', x, y, text, size: 14});
        undoStack.push(p); redraw(p);
        return;
      }
      c.setPointerCapture(e.pointerId);
      cur = tool === 'pen' ? {t: 'pen', pts: [[x, y]]} : {t: 'rect', c: tool, x, y, w: 0, h: 0};
      p.ann.push(cur); undoStack.push(p);
    };
    c.onpointermove = e => {
      if (!cur) { if (tool === 'edit') c.style.cursor = hit(p, pos(e)) ? 'pointer' : 'default'; return; }
      const [x, y] = pos(e);
      if (cur.t === 'pen') cur.pts.push([x, y]); else { cur.w = x - cur.x; cur.h = y - cur.y; }
      redraw(p);
    };
    c.onpointerup = () => {
      if (!cur) return;
      if (cur.t === 'rect') {
        if (cur.w < 0) { cur.x += cur.w; cur.w = -cur.w; }
        if (cur.h < 0) { cur.y += cur.h; cur.h = -cur.h; }
        if (cur.w < 3 || cur.h < 3) { p.ann.pop(); undoStack.pop(); }
      }
      cur = null; redraw(p);
    };
  }

  function setTool(t) {
    tool = t;
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    pages.forEach(p => p.canvas.style.touchAction = t === 'text' || t === 'edit' ? 'auto' : 'none');
  }
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));

  window.openPdf = async buf => {
    bytes = buf.slice(0);
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({data: buf.slice(0), isEvalSupported: false}).promise;
    el('pages').textContent = '';
    pages = []; undoStack = [];
    tab('pdf');
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n), view = page.getViewport({scale: SCALE});
      const clean = document.createElement('canvas'), canvas = document.createElement('canvas');
      clean.width = canvas.width = view.width;
      clean.height = canvas.height = view.height;
      await page.render({canvasContext: clean.getContext('2d'), viewport: view}).promise;
      const items = (await page.getTextContent()).items.flatMap(it => {
        const m = pdfjsLib.Util.transform(view.transform, it.transform), size = Math.hypot(m[0], m[1]);
        if (!it.str.trim() || size < 3 || Math.abs(m[1]) > size * .05) return [];
        return [{str: it.str, x: m[4], by: m[5], w: it.width * SCALE, size}];
      });
      const p = {canvas, clean, ann: [], items};
      pages.push(p); attach(p); redraw(p);
      el('pages').append(canvas);
    }
    setTool(tool);
    if (!pages.some(p => p.items.length)) alert('PDF ini hasil scan atau gambar, teksnya belum bisa dipilih. Tekan "Baca teks (OCR)" dulu.');
  };

  el('pdfOcr').onclick = async () => {
    if (!pages.length) return alert('Buka file PDF dulu.');
    const todo = pages.filter(p => !p.items.length);
    if (!todo.length) return alert('Semua halaman sudah punya teks yang bisa diedit.');
    const btn = el('pdfOcr');
    let worker;
    btn.disabled = true;
    try {
      btn.textContent = 'Memuat bahasa…';
      worker = await Tesseract.createWorker('ind+eng');
      for (let i = 0; i < todo.length; i++) {
        btn.textContent = `Membaca ${i + 1}/${todo.length}…`;
        const {data} = await worker.recognize(todo[i].clean);
        todo[i].items = (data.lines || []).filter(l => l.text.trim() && l.confidence > 30).map(l => {
          const {x0, y0, x1, y1} = l.bbox, h = y1 - y0;
          return {str: l.text.trim(), x: x0, by: y0 + h * .78, w: x1 - x0, size: h * .85};
        });
      }
      alert('Selesai. Klik teks di halaman untuk mengubahnya.');
    } catch (e) {
      console.error(e);
      alert('Gagal membaca teks. Pastikan internet aktif, lalu coba lagi.');
    } finally {
      await worker?.terminate();
      btn.disabled = false; btn.textContent = 'Baca teks (OCR)';
    }
  };

  el('pdfUndo').onclick = () => { const p = undoStack.pop(); if (p) { p.ann.pop(); redraw(p); } };

  el('pdfSave').onclick = async () => {
    if (!bytes) return alert('Buka file PDF dulu lewat tombol pilih file.');
    try {
      const {PDFDocument, StandardFonts, rgb} = PDFLib;
      const doc = await PDFDocument.load(bytes);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      doc.getPages().forEach((pg, i) => {
        const p = pages[i];
        if (!p || !p.ann.length) return;
        if (pg.getRotation().angle) throw new Error(`Halaman ${i + 1} berputar, belum didukung.`);
        const cb = pg.getCropBox();
        const X = x => cb.x + x / SCALE, Y = y => cb.y + cb.height - y / SCALE;
        for (const a of p.ann) {
          if (a.t === 'edit') {
            const it = a.it;
            pg.drawRectangle({x: X(it.x - 1), y: Y(it.by + it.size * .3), width: (it.w + 2) / SCALE, height: it.size * 1.15 / SCALE, color: rgb(1, 1, 1)});
            if (a.text) pg.drawText(a.text, {x: X(it.x), y: Y(it.by), size: it.size / SCALE, font, color: rgb(0, 0, 0)});
          } else if (a.t === 'text') {
            pg.drawText(a.text, {x: X(a.x), y: Y(a.y), size: a.size, font, color: rgb(0, 0, 0)});
          } else if (a.t === 'pen') {
            for (let k = 1; k < a.pts.length; k++) pg.drawLine({
              start: {x: X(a.pts[k-1][0]), y: Y(a.pts[k-1][1])}, end: {x: X(a.pts[k][0]), y: Y(a.pts[k][1])},
              thickness: 2 / SCALE, color: rgb(.84, .16, .16)});
          } else {
            const hi = a.c === 'hi';
            pg.drawRectangle({x: X(a.x), y: Y(a.y + a.h), width: a.w / SCALE, height: a.h / SCALE,
              color: hi ? rgb(1, .84, .04) : rgb(1, 1, 1), opacity: hi ? .4 : 1});
          }
        }
      });
      download(new Blob([await doc.save()], {type: 'application/pdf'}), 'hasil-edit.pdf');
    } catch (e) {
      console.error(e);
      alert(/WinAnsi|encode/i.test(e.message) ? 'Teks memuat karakter yang belum didukung (emoji atau huruf khusus).' : e.message || 'Gagal menyimpan PDF.');
    }
  };

  // ---------- Ekspor Excel dan PowerPoint ----------
  el('xlsx').onclick = () => {
    const aoa = Array.from({length: rows}, (_, i) => cols.map(c => {
      const v = value(c + (i + 1));
      return v !== '' && isFinite(v) ? Number(v) : v;
    }));
    while (aoa.length && aoa[aoa.length - 1].every(v => v === '')) aoa.pop();
    if (!aoa.length) return alert('Lembar masih kosong.');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1');
    download(new Blob([XLSX.write(wb, {type: 'array', bookType: 'xlsx'})]), 'lembar.xlsx');
  };

  el('pptx').onclick = () => {
    const pres = new PptxGenJS();
    data.slides.forEach(s => {
      const sl = pres.addSlide();
      sl.addText(s.t || '', {x: .5, y: .4, w: 9, h: 1, fontSize: 32, bold: true, color: '14213D'});
      sl.addText(s.b || '', {x: .5, y: 1.6, w: 9, h: 3.5, fontSize: 20, valign: 'top'});
    });
    pres.writeFile({fileName: 'presentasi.pptx'});
  };
})();
