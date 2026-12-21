/**
 * Đọc / tạo file Excel thực đơn (dùng exceljs — chỉ tải thư viện khi cần, không làm nặng trang lúc mở).
 *
 * File nhận: 1 dòng = 1 ngày. Cột nhận diện theo tiêu đề (không phân biệt hoa thường, có dấu hay không):
 *   Ngày (Date) · Món chính (Menu / Món / Tên món) · Bánh ngọt (tùy chọn) · Hình ảnh (tùy chọn)
 *   Không có dòng tiêu đề → cột A = ngày, cột B = món chính.
 * Ảnh: ảnh đặt nổi trên ô (Insert → Pictures). Ảnh thuộc dòng chứa góc trên-trái của nó
 *   (rơi vào dòng trống thì gắn cho dòng có dữ liệu gần nhất phía trên). Ảnh nằm ở cột Bánh ngọt → ảnh bánh, còn lại → ảnh món chính.
 */
import { keyOf } from './date';

const IMG_MAX = 640;      // cạnh dài tối đa sau khi nén (px)
const IMG_QUALITY = 0.8;

async function loadExcel() {
  const mod = await import('exceljs/dist/exceljs.min.js');
  return mod.default || mod.ExcelJS || mod || window.ExcelJS;
}

/** bỏ dấu tiếng Việt + khoảng trắng thừa + chữ thường */
export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/\s+/g, ' ').trim().toLowerCase();
/** Khóa so trùng tên món: giống BE (MenuService.NameKey) — không phân biệt hoa thường / khoảng trắng thừa */
export const nameKey = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

const HEADS = {
  date: ['ngay', 'date', 'ngay an', 'thu ngay'],
  main: ['mon chinh', 'menu', 'mon', 'ten mon', 'thuc don', 'mon an'],
  banh: ['banh', 'banh ngot', 'dessert', 'trang mieng'],
  img: ['hinh', 'anh', 'hinh anh', 'image', 'picture', 'photo'],
};
const which = (text) => {
  const t = plain(text);
  if (!t) return null;
  for (const [k, list] of Object.entries(HEADS)) if (list.includes(t)) return k;
  if (t.includes('banh')) return 'banh';
  if (t.includes('hinh') || t.includes('anh')) return 'img';
  if (t.includes('ngay') || t.includes('date')) return 'date';
  if (t.includes('mon') || t.includes('menu')) return 'main';
  return null;
};

/** Giá trị ô → chữ (bỏ định dạng, công thức lấy kết quả) */
const cellText = (cell) => {
  const v = cell?.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return v.result == null ? '' : String(v.result);
    if (v.text) return String(v.text);
    if (v instanceof Date) return '';
  }
  return String(v);
};

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** Ngày không ghi năm → lấy lần gần nhất sắp tới (đã qua quá 30 ngày thì sang năm sau) */
const guessYear = (m, d, today) => {
  const y = today.getFullYear();
  const a = new Date(y, m - 1, d);
  return (today - a) / 864e5 > 30 ? y + 1 : y;
};
const valid = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d ? x : null; };

/** Ô ngày → Date (giờ địa phương) | null */
export function parseDate(cell, today = new Date()) {
  let v = cell?.value;
  if (v && typeof v === 'object' && 'result' in v) v = v.result;
  if (v instanceof Date) return valid(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());   // ô kiểu ngày của Excel (có năm)
  if (typeof v === 'number' && v > 20000 && v < 80000) {                                        // số serial của Excel
    const x = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5);
    return valid(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
  }
  const s = plain(cellText(cell)).replace(/^(thu|t)\s*\w+[,\s]+/, '');   // bỏ "Thứ 2, " ở đầu
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return valid(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-/. ]([a-z]{3})[a-z]*(?:[-/. ,]+(\d{2,4}))?/)) && MONTHS[m[2]]) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : guessYear(MONTHS[m[2]], +m[1], today);
    return valid(y, MONTHS[m[2]], +m[1]);
  }
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : guessYear(+m[2], +m[1], today);
    return valid(y, +m[2], +m[1]);
  }
  return null;
}

/** Ảnh trong file → data URL JPEG đã thu nhỏ (null nếu trình duyệt không đọc được, vd ảnh EMF) */
async function compress(media) {
  try {
    const ext = (media.extension || 'png').toLowerCase();
    const blob = new Blob([media.buffer], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` });
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, IMG_MAX / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // ảnh PNG nền trong → nền trắng
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    return c.toDataURL('image/jpeg', IMG_QUALITY);
  } catch { return null; }
}

/**
 * Đọc file → { sheet, rows: [{ row, rawDate, date: 'yyyy-mm-dd' | null, main: { name, img } | null, banh: {...} | null }], imgCount }
 */
export async function readMenuExcel(file, onStep) {
  const ExcelJS = await loadExcel();
  onStep?.('Đang đọc file…');
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf.slice(0));   // bản sao: buf còn dùng để đọc ảnh đặt trong ô
  const ws = wb.worksheets.find((w) => w.actualRowCount > 0) || wb.worksheets[0];
  if (!ws) throw new Error('File không có trang tính nào');

  // tìm dòng tiêu đề trong 10 dòng đầu
  let head = 0;
  const col = { date: 1, main: 2, banh: 0, img: 0 };
  for (let r = 1; r <= Math.min(10, ws.rowCount) && !head; r++) {
    const found = {};
    ws.getRow(r).eachCell((cell, c) => { const k = which(cellText(cell)); if (k && !found[k]) found[k] = c; });
    if (found.date && (found.main || found.banh)) { head = r; Object.assign(col, { main: 0 }, found); }
  }

  const today = new Date();
  const rows = [];
  for (let r = head + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const dCell = row.getCell(col.date);
    const rawDate = cellText(dCell) || (dCell.value instanceof Date ? '' : '');
    const d = parseDate(dCell, today);
    const main = col.main ? cellText(row.getCell(col.main)).replace(/\s+/g, ' ').trim() : '';
    const banh = col.banh ? cellText(row.getCell(col.banh)).replace(/\s+/g, ' ').trim() : '';
    if (!d && !main && !banh && !rawDate) continue;   // dòng trống
    rows.push({ row: r, rawDate: d ? '' : rawDate, date: d ? keyOf(d) : null, main: { name: main, img: null }, banh: col.banh ? { name: banh, img: null } : null });
  }

  // ảnh → dòng: (1) ảnh nổi trên ô (Insert → Pictures)  (2) ảnh "Đặt trong ô" (Place in Cell — Excel 365)
  const found = [];
  for (const im of ws.getImages()) {
    const media = wb.getImage(Number(im.imageId));
    if (media?.buffer) found.push({
      r: Math.floor(im.range?.tl?.nativeRow ?? im.range?.tl?.row ?? -1) + 1,
      c: Math.floor(im.range?.tl?.nativeCol ?? im.range?.tl?.col ?? -1) + 1, media });
  }
  try { found.push(...await inCellImages(buf, ws.name, wb.worksheets.indexOf(ws))); }
  catch (e) { console.warn('Không đọc được ảnh đặt trong ô', e); }

  onStep?.(`Đang xử lý ${found.length} ảnh…`);
  let imgCount = 0;
  for (const { r, c, media } of found) {
    if (r <= head) continue;
    const target = rows.find((x) => x.row === r) || [...rows].reverse().find((x) => x.row <= r);
    if (!target) continue;
    const slot = col.banh && c === col.banh && target.banh ? target.banh : target.main;
    if (slot.img) continue;   // 1 ô 1 ảnh (ảnh đầu tiên)
    slot.img = await compress(media);
    if (slot.img) imgCount++;
  }
  return { sheet: ws.name, rows, imgCount, hasHeader: !!head, hasBanh: !!col.banh };
}

/* ---------- Ảnh "Đặt trong ô" (Place in Cell) của Excel 365 ----------
 * exceljs không đọc được loại này: ô chứa giá trị lỗi #VALUE! kèm vm="n" trỏ tới ảnh qua chuỗi
 * vm → metadata.xml (valueMetadata → futureMetadata XLRICHVALUE) → richData/rdrichvalue.xml
 * → richValueRel.xml (+ .rels) → xl/media/imageN.png. Tự mở file zip và lần theo chuỗi đó. */
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const blocks = (xml, name) => xml.match(new RegExp(`<${name}\\b[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`, 'g')) || [];
const colNum = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const resolve = (base, target) => {   // "xl/richData/" + "../media/a.png" → "xl/media/a.png"
  if (target.startsWith('/')) return target.slice(1);
  const out = base.split('/').filter(Boolean);
  for (const p of target.split('/')) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
  return out.join('/');
};
const relsOf = async (zip, path) => {
  const i = path.lastIndexOf('/');
  const f = zip.file(`${path.slice(0, i)}/_rels/${path.slice(i + 1)}.rels`);
  if (!f) return {};
  return Object.fromEntries(blocks(await f.async('string'), 'Relationship').map((t) => {
    const a = attrs(t); return [a.Id, resolve(path.slice(0, i), a.Target)];
  }));
};

async function inCellImages(buf, sheetName, sheetIndex) {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(buf.slice(0));
  const text = async (p) => (zip.file(p) ? zip.file(p).async('string') : '');
  const rvXml = await text('xl/richData/rdrichvalue.xml');
  if (!rvXml) return [];

  // trang tính đang đọc
  const sheets = blocks(await text('xl/workbook.xml'), 'sheet').map(attrs);
  const wbRels = await relsOf(zip, 'xl/workbook.xml');
  const unxml = (s) => String(s ?? '').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const sh = sheets.find((s) => unxml(s.name) === sheetName) || sheets[Math.max(0, sheetIndex)];
  const sheetPath = wbRels[sh?.['r:id']];
  if (!sheetPath) return [];

  // vm (1-based) → chỉ số rich value
  const meta = await text('xl/metadata.xml');
  const future = (blocks(meta, 'futureMetadata').find((f) => /name="XLRICHVALUE"/.test(f)) || '');
  const futureRv = blocks(future, 'bk').map((b) => +(attrs(b.match(/<xlrd:rvb\b[^>]*>/)?.[0] || '').i ?? -1));
  const valueMeta = blocks(blocks(meta, 'valueMetadata')[0] || '', 'bk').map((b) => +attrs(b.match(/<rc\b[^>]*>/)?.[0] || '').v);
  const rvOfVm = (vm) => (valueMeta.length ? futureRv[valueMeta[vm - 1]] : futureRv[vm - 1] ?? vm - 1);

  // rich value → chỉ số ảnh (khóa _rvRel:LocalImageIdentifier trong cấu trúc của nó)
  const structs = blocks(await text('xl/richData/rdrichvaluestructure.xml'), 's')
    .map((s) => blocks(s, 'k').map((k) => attrs(k).n).indexOf('_rvRel:LocalImageIdentifier'));
  const rvs = blocks(rvXml, 'rv').map((rv) => {
    const vals = [...rv.matchAll(/<v>([^<]*)<\/v>/g)].map((m) => m[1]);
    const k = structs[+(attrs(rv.match(/<rv\b[^>]*>/)[0]).s || 0)];
    return k >= 0 ? +vals[k] : -1;
  });

  // chỉ số ảnh → file trong xl/media
  const relIds = blocks(await text('xl/richData/richValueRel.xml'), 'rel').map((t) => attrs(t)['r:id']);
  const relPaths = await relsOf(zip, 'xl/richData/richValueRel.xml');

  const out = [];
  const cache = new Map();
  for (const c of (await text(sheetPath)).match(/<c\b[^>]*\bvm="\d+"[^>]*>/g) || []) {
    const a = attrs(c);
    const ref = a.r?.match(/^([A-Z]+)(\d+)$/);
    if (!ref) continue;
    const path = relPaths[relIds[rvs[rvOfVm(+a.vm)]]];
    if (!path || !zip.file(path)) continue;
    if (!cache.has(path)) cache.set(path, await zip.file(path).async('uint8array'));
    out.push({ r: +ref[2], c: colNum(ref[1]), media: { buffer: cache.get(path), extension: path.split('.').pop() } });
  }
  return out;
}

/** Tạo + tải file mẫu: Ngày | Món chính | Bánh ngọt | Hình ảnh */
export async function downloadTemplate() {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Thực đơn');
  ws.columns = [
    { header: 'Ngày', key: 'd', width: 14, style: { numFmt: 'dd/mm/yyyy' } },
    { header: 'Món chính', key: 'm', width: 26 },
    { header: 'Bánh ngọt', key: 'b', width: 22 },
    { header: 'Hình ảnh', key: 'i', width: 22 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D3A8F' } };
  head.height = 22;
  const t = new Date();
  const names = ['Phở bò', 'Bún bò', 'Bún riêu', 'Miến gà', 'Cơm gà'];
  for (let i = 0, n = 0; n < names.length; i++) {
    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1 + i);
    if (d.getDay() === 0) continue;   // bỏ Chủ nhật
    const r = ws.addRow({ d: new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), m: names[n], b: n === 0 ? 'Bánh bông lan' : '', i: '' });
    r.height = 80;
    r.alignment = { vertical: 'top' };
    n++;
  }
  ws.addRow([]);
  ws.addRow(['Ghi chú: 1 dòng = 1 ngày · Bánh ngọt để trống = giữ bánh mặc định · chèn ảnh (Insert → Pictures) đặt nằm trong ô Hình ảnh của đúng dòng']).font = { italic: true, color: { argb: 'FF5D6B82' } };
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'mau-thuc-don.xlsx';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
