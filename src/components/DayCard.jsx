import FoodArt from './FoodArt';
import { Icon, I } from './Icon';
import { WD, ddmm, fromKey } from '../utils/date';

/**
 * Thẻ 1 ngày trong lịch 14 ngày.
 * day: { date, isToday, isOff, choice, otHours, mealTime, menu:{main,banh} }
 */
export default function DayCard({ day, onChoose, onCancel }) {
  const d = fromKey(day.date);
  const st = day.isToday ? 'today' : day.choice ? 'reg' : day.isOff ? 'off' : 'open';
  const item = day.menu[day.choice || 'main'];
  return (
    <article className={'dcard ' + st}>
      <header className="dh">
        <b>{WD[d.getDay()]}</b><span>{ddmm(d)}</span>
        {day.isToday ? <em className="tag-today">Hôm nay</em>
          : day.isOff ? <em className="tag-off"><Icon d={I.moon} size={11} />Nghỉ</em> : null}
      </header>
      <div className="dimg">
        <FoodArt key={day.choice || 'main'} item={item} fit />
        {(!day.isOff || day.choice) && <span className="otpill"><Icon d={I.fork} size={13} />{day.mealTime} · OT {day.otHours}h</span>}
      </div>
      <div className="dbody">
        <div className="dlabel">
          {day.isToday ? <><Icon d={I.lock} size={13} />Đã chốt</>
            : day.choice ? <><Icon d={I.check} size={14} w={3} />Đã gửi</>
              : day.isOff ? 'Nghỉ · vẫn đăng ký' : 'Chưa đăng ký'}
        </div>
        {day.choice || day.isToday ? <>
          <div className={'chosenbox' + (day.choice ? '' : ' none')}>
            {day.choice
              ? <><Icon d={I.check} size={18} w={3} /><span className="one">{day.choice === 'banh' ? 'Bánh mì + sữa' : item.name}</span></>
              : <span className="one">Không đăng ký</span>}
          </div>
          {day.isToday
            ? <div className="locknote"><Icon d={I.lock} size={13} />Không đổi được trong ngày</div>
            : <div className="acts2">
              <button className="btn outline" onClick={() => onChoose(day, day.choice === 'main' ? 'banh' : 'main')}>Đổi món</button>
              <button className="btn danger" onClick={() => onCancel(day)}>Hủy</button>
            </div>}
        </> : <>
          <button className="optbtn main" onClick={() => onChoose(day, 'main')}><span className="one">{day.menu.main.name}</span><Icon d={I.right} size={18} /></button>
          <button className="optbtn banh" onClick={() => onChoose(day, 'banh')}><span className="one">Bánh mì + sữa</span><Icon d={I.right} size={18} /></button>
        </>}
      </div>
    </article>
  );
}
