// Thư viện dùng chung để sinh các file Word (docx-js)
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const D = require('docx');
const { Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, ShadingType,
  ImageRun, PageBreak, LevelFormat, BorderStyle, Footer, PageNumber, TableOfContents } = D;

const ROOT = path.resolve(__dirname, '..', '..');
const FONT = 'Times New Roman';
const INK = '0F2747', BLUE = '1F3A8A';
const CONTENT_W = 9360; // A4, lề 2,5 cm trái 3 cm -> ~ 16 cm ≈ 9070; dùng 9360 cho Letter-ish; đặt lề phù hợp bên dưới

const styles = {
  default: { document: { run: { font: FONT, size: 26 } } },
  paragraphStyles: [
    { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
      run: { size: 32, bold: true, font: FONT, color: BLUE }, paragraph: { spacing: { before: 360, after: 200 }, outlineLevel: 0 } },
    { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
      run: { size: 28, bold: true, font: FONT, color: INK }, paragraph: { spacing: { before: 240, after: 120 }, outlineLevel: 1 } },
    { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
      run: { size: 26, bold: true, italics: true, font: FONT, color: INK }, paragraph: { spacing: { before: 180, after: 80 }, outlineLevel: 2 } }
  ]
};
const numbering = {
  config: [
    { reference: 'bul', levels: [
      { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
      { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } }] },
    { reference: 'num', levels: [
      { level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }
  ]
};

// "**đậm**" và "`mã`" trong chuỗi -> TextRun
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const s = m[0];
    if (s.startsWith('**')) out.push(new TextRun({ text: s.slice(2, -2), bold: true, ...base }));
    else out.push(new TextRun({ text: s.slice(1, -1), font: 'Consolas', size: 22, color: '7A1E1E', ...base }));
    last = m.index + s.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}
const P = (t, o = {}) => new Paragraph({ children: runs(t, o.run || {}), alignment: o.align || AlignmentType.JUSTIFIED,
  spacing: { after: 120, line: 312 }, indent: o.indent ? { firstLine: 567 } : undefined });
const H1 = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)], pageBreakBefore: true });
const H1n = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const H2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const H3 = t => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });
const B = (t, lvl = 0) => new Paragraph({ numbering: { reference: 'bul', level: lvl }, children: runs(t), spacing: { after: 60, line: 300 } });
const N = t => new Paragraph({ numbering: { reference: 'num', level: 0 }, children: runs(t), spacing: { after: 60, line: 300 } });
const BR = () => new Paragraph({ children: [new PageBreak()] });
const center = (t, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: o.after ?? 80 },
  children: [new TextRun({ text: t, bold: !!o.bold, size: o.size || 26, color: o.color || '000000', italics: !!o.italics })] });

const figs = [], tabs = [];
function caption(kind, text) {
  const list = kind === 'Hình' ? figs : tabs;
  list.push(text);
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 200 },
    children: [new TextRun({ text: `${kind} ${list.length}. `, bold: true, italics: true, size: 24 }), new TextRun({ text, italics: true, size: 24 })] });
}

async function IMG(rel, captionText, maxW = 600, maxH = 760) {
  const file = path.join(ROOT, rel);
  const buf = fs.readFileSync(file);
  const meta = await sharp(buf).metadata();
  let w = maxW, h = Math.round(meta.height * maxW / meta.width);
  if (h > maxH) { h = maxH; w = Math.round(meta.width * maxH / meta.height); }
  const type = rel.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
  return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120 },
    children: [new ImageRun({ type, data: buf, transformation: { width: w, height: h },
      altText: { title: captionText, description: captionText, name: path.basename(rel) } })] }),
    caption('Hình', captionText)];
}

const border = { style: BorderStyle.SINGLE, size: 4, color: 'B8C4D6' };
const borders = { top: border, bottom: border, left: border, right: border };
// rows: mảng mảng chuỗi; rows[0] là tiêu đề. widths: tỉ lệ cột
function TABLE(rows, widths, captionText, opts = {}) {
  const total = opts.total || 9000;
  const sum = widths.reduce((a, b) => a + b, 0);
  const cw = widths.map(x => Math.floor(x / sum * total));
  cw[cw.length - 1] += total - cw.reduce((a, b) => a + b, 0);
  const size = opts.size || 22;
  const t = new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: cw,
    rows: rows.map((r, i) => new TableRow({ tableHeader: i === 0, children: r.map((c, j) => new TableCell({
      borders, width: { size: cw[j], type: WidthType.DXA },
      shading: i === 0 ? { fill: 'DCE5F3', type: ShadingType.CLEAR, color: 'auto' } : (opts.zebra && i % 2 === 0 ? { fill: 'F5F8FC', type: ShadingType.CLEAR, color: 'auto' } : undefined),
      margins: { top: 50, bottom: 50, left: 90, right: 90 },
      children: String(c).split('\n').map(line => new Paragraph({ spacing: { after: 20 }, children: runs(line, { size, bold: i === 0 || undefined }) }))
    })) }))
  });
  const out = [];
  if (captionText) out.push(caption('Bảng', captionText));
  out.push(t, new Paragraph({ spacing: { after: 120 }, children: [] }));
  return out;
}
const CODE = lines => lines.split('\n').map(l => new Paragraph({ spacing: { after: 0, line: 260 }, shading: { fill: 'F3F5F8', type: ShadingType.CLEAR, color: 'auto' },
  children: [new TextRun({ text: l || ' ', font: 'Consolas', size: 19 })] }));

function footer() {
  return { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
    children: [new TextRun({ children: [PageNumber.CURRENT], size: 22 })] })] }) };
}
const page = { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1701, right: 1134 } };

async function save(doc, rel) {
  const buf = await D.Packer.toBuffer(doc);
  const out = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buf);
  console.log('wrote', rel, (buf.length / 1024).toFixed(0), 'KB');
}
module.exports = { D, ROOT, styles, numbering, runs, P, H1, H1n, H2, H3, B, N, BR, center, caption, IMG, TABLE, CODE, footer, page, save, figs, tabs, TableOfContents };
