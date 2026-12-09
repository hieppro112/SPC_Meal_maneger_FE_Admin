/**
 * Giữ ít nhất 2 chữ ở dòng cuối khi chữ xuống dòng: nối 2 chữ cuối bằng khoảng trắng không ngắt (U+00A0).
 * Chỉ áp cho chuỗi từ 3 chữ trở lên (chuỗi 1–2 chữ để trình duyệt tự xử lý).
 */
export const keep2 = (s) => {
  if (typeof s !== 'string') return s;
  const t = s.trim();
  const i = t.lastIndexOf(' ');
  return i > 0 && t.indexOf(' ') < i ? t.slice(0, i) + '\u00A0' + t.slice(i + 1) : t;
};
