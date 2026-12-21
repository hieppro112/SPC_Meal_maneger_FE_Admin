import { Icon, I } from './Icon';
import { oddRows, sayOdd } from '../utils/mealStats';

const MAX = 3, PER_LEVEL = 2;   // tối đa 3 việc, mỗi mức (xưởng / tổ / người) tối đa 2 để không toàn 1 loại

/** Các việc nặng nhất trong kết quả findOdd, gộp mọi mức */
export function topOdd(odd) {
  const used = {};
  return oddRows([...odd.plant, ...odd.dept, ...odd.person])
    .filter((x) => { used[x.dim] = (used[x.dim] || 0) + 1; return used[x.dim] <= PER_LEVEL; }).slice(0, MAX);
}

/**
 * Khung CẦN CHÚ Ý ở đầu màn Thống kê toàn công ty: mỗi ô 1 nơi, "có bao nhiêu, tỉ lệ mấy %, trung bình công ty mấy %", nặng nhất đứng đầu.
 *  odd = kết quả findOdd · day(k) = ngày dạng ngắn · period = tên khoảng đang xem · onOpen(x) = mở trang chi tiết
 *  early = hôm nay chưa tới giờ ăn, chưa có số để xét
 *  list = (tùy chọn) danh sách đã chọn sẵn thay cho topOdd(odd) — màn nhóm: 3 người nặng nhất · none = câu khi không có gì
 *  refName = tên mốc so sánh (mặc định trung bình công ty; null = không ghi mốc, màn nhóm)
 */
export default function Attention({ odd, list: given, none = 'Không có điểm bất thường trong phạm vi đang xem', refName, day, period, early, onOpen }) {
  const list = given || topOdd(odd);
  return <section className={'ov-att' + (list.length ? '' : early ? ' wait' : ' ok')} aria-label="Cần chú ý">
    <h3><Icon d={list.length ? I.alert : early ? I.clock || I.alert : I.check} size={16} w={2.6} />{list.length ? <span>Cần chú ý<small>{period}</small></span> : early ? 'Hôm nay chưa có ai nhận suất, chưa có gì để xét' : none}</h3>
    {list.map((x) => { const a = x.items[0], [main, compare] = sayOdd(a, day, refName); return <button key={x.dim + x.id} className={a.high || a.danger ? 'hi' : ''} onClick={() => onOpen(x)} title="Bấm để xem chi tiết">
      <span><b>{x.who}</b>{x.dim === 'person' && x.team && ` (${x.team})`}: <b className="n">{main}</b><small>{compare}</small></span><em>Xem ›</em>
    </button>; })}
  </section>;
}
