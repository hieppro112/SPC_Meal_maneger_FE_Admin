import FoodArt from './FoodArt';
import { Icon, I } from './Icon';
import { WD, ddmm, fromKey } from '../utils/date';
import { CUTOFF } from '../data/mockData';

/**
 * Thẻ 1 ngày trong lịch 14 ngày.
 * day: { date, isToday, isOff, choice, late, otHours, mealTime, menu:{main,banh} }   late = giờ đăng ký bất thường | null
 * lock = ngày này đã chốt sổ (suất ngày D chốt lúc CUTOFF ngày D-1: hôm nay luôn chốt, ngày mai chốt từ 14:00 hôm nay):
 *        khóa suất đã có; chưa có thì vẫn hiện 2 nút như thường nhưng Món chính bị khóa, chỉ bấm được Bánh ngọt (= đăng ký bất thường).
 * tomorrow = thẻ ngày mai (chưa chốt → nhắc "chốt sổ 14:00 hôm nay")
 */
export default function DayCard({ day, lock, tomorrow, onChoose, onCancel }) {
  const d = fromKey(day.date);
  const cut = `${CUTOFF} ${day.isToday ? 'hôm qua' : 'hôm nay'}`;   // giờ chốt sổ của thẻ này (chỉ dùng cho hôm nay / ngày mai)
  const soon = !lock && tomorrow;                                    // ngày mai chưa chốt: nhắc hạn
  const st = lock ? 'today' : day.choice ? 'reg' : day.isOff ? 'off' : 'open';
  const item = day.menu[day.choice || (lock ? 'banh' : 'main')];   // sau chốt sổ chưa có suất → ảnh Bánh ngọt (món duy nhất còn nhận)
  return (
    <article className={'dcard ' + st}>
      <header className="dh">
        <b>{WD[d.getDay()]}</b><span>{ddmm(d)}</span>
        {day.isToday ? <em className="tag-today">Hôm nay</em>
          : day.isOff ? <em className="tag-off"><Icon d={I.moon} size={11} />Không OT</em> : null}
      </header>
      <div className="dimg">
        <FoodArt key={day.choice || 'main'} item={item} fit />
        {(!day.isOff || day.choice) && <span className="otpill"><Icon d={I.fork} size={13} />{day.mealTime}{day.mealEnd && `–${day.mealEnd}`} · OT {day.otHours}h</span>}
      </div>
      <div className="dbody">
        <div className="dlabel">
          {lock ? (day.late ? <><Icon d={I.clock} size={13} />Đăng ký bất thường · {day.late}</>
            : day.choice ? <><Icon d={I.lock} size={13} />Đã chốt sổ {cut}</> : <><Icon d={I.clock} size={13} />Đã chốt sổ · chỉ còn Bánh ngọt</>)
            : day.choice ? <><Icon d={I.check} size={14} w={3} />Đã gửi{soon && ` · chốt sổ ${cut}`}</>
              : day.isOff ? 'Không OT · vẫn đăng ký' : soon ? `Chưa đăng ký · chốt sổ ${cut}` : 'Chưa đăng ký'}
        </div>
        {day.choice ? <>
          <div className="chosenbox">
            <Icon d={I.check} size={18} w={3} /><span className="one">{day.choice === 'banh' ? 'Bánh ngọt' : item.name}</span>
          </div>
          {lock
            ? <div className="locknote"><Icon d={I.lock} size={13} />{day.late ? 'Chỉ Bánh ngọt · không đổi được' : 'Không đổi được nữa'}</div>
            : <div className="acts2">
              <button className="btn outline" onClick={() => onChoose(day, day.choice === 'main' ? 'banh' : 'main')}>Đổi món</button>
              <button className="btn danger" onClick={() => onCancel(day)}>Hủy</button>
            </div>}
        </> : lock ? <>
          {/* đã chốt sổ, chưa có suất: giao diện như thường nhưng Món chính khóa, chỉ còn Bánh ngọt (đăng ký bất thường) */}
          <button className="optbtn main shut" disabled title={`Đã chốt sổ lúc ${cut}: hết nhận món chính ngày này`}>
            <span className="one">{day.menu.main.name}</span><Icon d={I.lock} size={16} /></button>
          <button className="optbtn banh" onClick={() => onChoose(day, 'banh')} title={`Đã chốt sổ lúc ${cut}: vẫn đăng ký được nhưng chỉ Bánh ngọt (đăng ký bất thường)`}>
            <span className="one">Bánh ngọt</span><Icon d={I.right} size={18} /></button>
        </> : <>
          <button className="optbtn main" onClick={() => onChoose(day, 'main')}><span className="one">{day.menu.main.name}</span><Icon d={I.right} size={18} /></button>
          <button className="optbtn banh" onClick={() => onChoose(day, 'banh')}><span className="one">Bánh ngọt</span><Icon d={I.right} size={18} /></button>
        </>}
      </div>
    </article>
  );
}
