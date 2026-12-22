/**
 * Xuất bảng ra file .csv mở thẳng bằng Excel (flow bước 15 "Xuất báo cáo", bước 16 chuyển danh sách cho Pro SM up).
 * UTF-8 có BOM để Excel giữ dấu tiếng Việt · rows = mảng các dòng, mỗi dòng = mảng ô (số để nguyên, 0 vẫn là 0)
 */
export function downloadCsv(name, rows) {
  const cell = (v) => { const s = v == null ? '' : String(v); return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|→·]+/g, ' ').trim().replace(/\s+/g, '_') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
