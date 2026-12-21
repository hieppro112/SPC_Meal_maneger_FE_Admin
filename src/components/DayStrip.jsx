import { pct1, pctText } from '../utils/mealStats';
import { WD, fromKey, ddmm } from '../utils/date';

/**
 * DẢI 15 NGÀY: 7 ngày qua · hôm nay · 7 ngày tới, luôn hiện dù đang xem khoảng nào.
 * Mỗi ô 4 tầng: ngày → 1 số chính → vạch mức → chỉ ghi khi có chuyện (không có thì để trống cho đỡ rối)
 *  - ngày đã qua: % đã ăn · vạch xanh (đạt mục tiêu) / cam (chưa đạt) · "bỏ N", "+N không ĐK"
 *  - hôm nay:     số suất đã đăng ký · "đã ăn x/y"
 *  - ngày tới:    số suất đã đăng ký · vạch = đã ĐK / lượt đi làm · "N chưa ĐK"
 * days = [{ date, isPast, isToday }] · stat = { [date]: số đã cộng (addMeal) } · goal = mục tiêu tỉ lệ ăn (%)
 * inView = ngày thuộc khoảng đang xem · sel = ngày đang lọc · onPick(day) = xem riêng ngày đó
 */
export default function DayStrip({ days, stat, goal, inView, sel, onPick }) {
  const iToday = days.findIndex((d) => d.isToday);
  return (
    <div className="rcard ds" role="group" aria-label="7 ngày qua và 7 ngày tới · bấm 1 ngày để xem riêng">
      <div className="ds-grid">
        {iToday > 0 && <span className="ds-cap" style={{ gridColumn: `1 / ${iToday + 1}` }}><b>‹ {iToday} ngày qua</b>% đã ăn</span>}
        {iToday >= 0 && iToday < days.length - 1 && <span className="ds-cap r" style={{ gridColumn: `${iToday + 2} / ${days.length + 1}` }}><b>{days.length - iToday - 1} ngày tới ›</b>suất đã đăng ký</span>}
        {days.map((d) => {
          const a = stat[d.date], dt = fromKey(d.date);
          if (!a) return <span key={d.date} />;
          const off = !a.working && !a.reg, done = a.ate + a.skip, rate = done ? pct1(a.ate, done) : null;
          let num, unit = '', bar = null, tone = '', note = null, tip;
          if (off) { num = '–'; tip = 'không ai đi làm theo ca, không có suất'; note = <span className="ds-q">nghỉ</span>; }
          else if (d.isPast) {
            num = rate == null ? '–' : rate >= 100 ? '100' : Math.floor(rate); unit = rate == null ? '' : '%';
            bar = rate; tone = rate != null && rate < goal ? ' lo' : '';
            note = <>{a.skip > 0 && <span className="ds-s">bỏ {a.skip}</span>}{a.walk > 0 && <span className="ds-w">+{a.walk} {a.skip ? 'ko ĐK' : 'không ĐK'}</span>}</>;
            tip = `đã ăn ${a.ate}/${done} suất (${rate == null ? '–' : pctText(rate)}, mục tiêu ${goal}%) · bỏ ${a.skip} · không ĐK mà ăn ${a.walk}`;
          } else {
            num = a.reg; unit = ' suất';
            bar = a.working ? Math.min(100, pct1(a.working - a.miss, a.working)) : 100; tone = a.miss ? ' lo' : ' fut';
            note = a.miss ? <span className="ds-m">{a.miss} chưa ĐK</span> : d.isToday ? <span className="ds-q">đã ăn {a.ate}/{a.reg}</span> : null;
            tip = `${a.reg} suất đã đăng ký · ${a.working} lượt đi làm theo ca · ${a.miss} chưa đăng ký${d.isToday ? ` · đã ăn ${a.ate}` : ''}`;
          }
          const on = sel === d.date;
          return <button key={d.date} className={'ds-d ' + (d.isPast ? 'ds-past' : d.isToday ? 'ds-today' : 'ds-fut') + (off ? ' ds-off' : '') + (inView.has(d.date) ? ' ds-in' : '')}
            aria-pressed={on} onClick={() => onPick(d)} title={`${WD[dt.getDay()]} ${ddmm(dt)}${d.isToday ? ' (hôm nay)' : ''} · ${tip} · bấm để ${on ? 'bỏ chọn' : 'xem riêng ngày này'}`}>
            <span className="ds-t">{d.isToday ? <b>Hôm nay</b> : <><b>{WD[dt.getDay()]}</b>{ddmm(dt)}</>}</span>
            <span className="ds-n">{num}{unit && <small>{unit}</small>}</span>
            <span className={'ds-bar' + tone}>{bar != null && <i style={{ width: `${bar}%` }} />}</span>
            <span className="ds-l">{note}</span>
          </button>;
        })}
      </div>
    </div>
  );
}
