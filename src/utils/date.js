export const pad = (n) => String(n).padStart(2, '0');
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Khóa ngày dạng yyyy-mm-dd (dùng làm key và gửi lên API) */
export const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const ddmm = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
export const hhmm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const mod = (a, n) => ((a % n) + n) % n;
export const today = () => addDays(new Date(), 0);

export const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const WDL = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
export const dayLabel = (d) => `${WDL[d.getDay()]} ${ddmm(d)}`;
