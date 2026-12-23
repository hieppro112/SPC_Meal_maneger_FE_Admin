import { useMemo } from 'react';
import { ODD, unitOf } from '../utils/mealStats';
import { countWhen, peaks } from './SkipWhen';

/**
 * HAY BỎ VÀO LÚC NÀO (màn Thống kê nhóm): 1 hàng gọn dưới biểu đồ — ô tổng + 3 ô ngày (hoặc thứ) / giờ ăn / ca bỏ nhiều nhất.
 * Chỉ vài ô dù nhóm đông bao nhiêu; ai bỏ thì xem ở bảng nhân viên. Cùng cách tính với hộp SkipWhen (countWhen / peaks).
 *  meals = [{ p, m }] suất của nhóm trong phạm vi đang xem · kind = 'skip' | 'miss' (ngày tới: chưa đăng ký)
 *  slots = api.getReport().slots · day(k) = ngày dạng ngắn · onOpen(init) = mở hộp SkipWhen, init = ô đã bấm (null = tất cả)
 */
export default function WhenPeak({ meals, kind, slots, day, onOpen }) {
  const week = useMemo(() => new Set(meals.map((x) => x.m.date)).size > 7, [meals]);   // nhiều ngày: gộp theo thứ, giống SkipWhen
  const c = useMemo(() => countWhen(meals, kind, slots, week), [meals, kind, slots, week]);
  const { cards, even } = peaks(c, slots, week, day);
  const unit = unitOf(kind), verb = kind === 'skip' ? 'bỏ' : 'chưa ĐK';
  const note = c.all.n < ODD.min ? 'số còn ít, chưa đủ để kết luận' : even ? 'khá đều, không lúc nào cao hơn hẳn' : '';
  return <figure className="tm-when">
    <figcaption><b>{kind === 'skip' ? 'Hay bỏ suất vào lúc nào?' : 'Hay chưa đăng ký vào lúc nào?'}</b>{c.all.n > 0 && note && <small>{note}</small>}</figcaption>
    {!c.all.n ? <p className="tm-wp-none">{kind === 'skip' ? 'Chưa có suất nào bị bỏ' : 'Mọi người có OT đều đã đăng ký ăn'}</p>
      : <div className="tm-wp">
        {/* bấm ô tổng = mở bảng đầy đủ; bấm 1 ô = mở với ô đó chọn sẵn */}
        <button className="tm-wp-all" onClick={() => onOpen(null)} title="Bấm để xem đủ theo ngày, giờ ăn, ca">
          <small>{kind === 'skip' ? 'Tổng suất bỏ' : 'Tổng chưa ĐK'}</small><span><b>{c.all.n}</b><i>/ {c.all.of} {unit}</i><u>Xem ›</u></span></button>
        {cards.map((x) => <button key={x.dim} disabled={!x.x.n} onClick={() => onOpen({ [x.dim]: x.k })} title={`${x.more ? x.more + ' · ' : ''}bấm để xem những ai`}>
          <small>{x.label} {verb} nhiều nhất</small><span><b>{x.text}</b><em className={x.x.n ? '' : 'zero'}>{x.x.n} {unit}</em></span></button>)}
      </div>}
  </figure>;
}
