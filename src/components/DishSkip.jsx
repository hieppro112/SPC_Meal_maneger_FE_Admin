import { ODD, pct1, pctText, tail } from '../utils/mealStats';

/** Món nào bị bỏ nhiều hơn → { k, text }. k = món bị bỏ nhiều hơn RÕ RỆT: chênh từ ODD.times lần và khó có thể do ngẫu nhiên (dưới 5%) */
function verdict(rows) {
  const [hi, lo] = rows.filter((r) => r.of).sort((a, b) => b.n / b.of - a.n / a.of);
  if (!lo) return {};
  const p = (hi.n + lo.n) / (hi.of + lo.of);
  if (!p || hi.n / hi.of < (lo.n / lo.of) * ODD.times) return { text: 'Hai món bị bỏ gần như nhau' };
  return hi.n >= ODD.min && tail(hi.n, hi.of, p) <= 0.05 ? { k: hi.k, text: `${hi.name} bị bỏ nhiều hơn` } : { text: 'Số còn ít, chưa đủ để kết luận' };
}

/**
 * MÓN NÀO BỊ BỎ NHIỀU HƠN: mỗi món 1 ô, số to = TỈ LỆ bỏ (không so số suất, vì món chính luôn được đăng ký nhiều hơn).
 * Ô nào bị bỏ nhiều hơn rõ rệt thì tô cam. Dòng cuối = trung bình công ty để đối chiếu.
 *  rows = [{ k: 'main' | 'banh', name, n (suất bỏ), of (suất đã qua giờ ăn) }] · avg = { n, of } của cả công ty
 *  onOpen(k) = bấm 1 ô → thống kê từng món
 */
export default function DishSkip({ rows, avg, onOpen }) {
  const { k, text } = verdict(rows), any = rows.some((r) => r.of);
  return <figure className="pie pie-by">
    <figcaption>Món nào bị bỏ nhiều hơn?{text && <small className={k ? 'up' : ''}>{text}</small>}</figcaption>
    {!any ? <div className="empty">Chưa có suất nào qua giờ ăn</div> : <>
      <div className="pie-two">{rows.map((r) => <button key={r.k} className={r.k === k ? 'hot' : ''} disabled={!r.of} onClick={() => onOpen(r.k)}>
        <span><i className="k" style={{ background: `var(--c-${r.k})` }} />{r.name}</span>
        <b>{r.of ? pctText(pct1(r.n, r.of)) : '–'}</b>
        <small>{r.of ? `bỏ ${r.n} trong ${r.of} suất` : 'không có suất nào'}</small>{r.of > 0 && <em>{r.k === 'main' ? 'Xem từng món' : 'Xem chi tiết'} ›</em>}</button>)}</div>
      <p>Trung bình công ty <b>{pctText(pct1(avg.n, avg.of))}</b></p></>}
  </figure>;
}
