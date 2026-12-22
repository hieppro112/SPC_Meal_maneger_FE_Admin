import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import DayCard from '../components/DayCard';
import MealTimes from '../components/MealTimes';
import FoodArt from '../components/FoodArt';
import Ring from '../components/Ring';
import { Icon, I } from '../components/Icon';
import useScanner from '../hooks/useScanner';
import { DISHES, BANH, CUTOFF } from '../data/mockData';
import { dayLabel, fromKey } from '../utils/date';
import { isMealManager } from '../utils/route';
import Loading from '../components/Loading';

const IDLE_SECONDS = 90;   // không thao tác 90 giây → tự đăng xuất

/**
 * Màn nhân viên: lịch 14 ngày, lưu ngay khi bấm.
 * Thông tin nhân viên + tiến độ + nút Xong được đưa lên thanh trên cùng (slot) để tiết kiệm chiều cao.
 */
export default function EmpScreen({ user, slot, onExit, onSwitch, ask, toast }) {
  const code = user.code, sh = user.shift;
  const [days, setDays] = useState(null);
  const [last, setLast] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const daysRef = useRef(days);
  daysRef.current = days;

  /* đếm ngược tự đăng xuất, chạm màn hình là đếm lại */
  const [left, setLeft] = useState(IDLE_SECONDS);
  useEffect(() => {
    setLeft(IDLE_SECONDS);
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    const reset = () => setLeft(IDLE_SECONDS);
    window.addEventListener('pointerdown', reset);
    return () => { clearInterval(t); window.removeEventListener('pointerdown', reset); };
  }, [code]);
  useEffect(() => { if (left <= 0) onExit(); }, [left, onExit]);

  useEffect(() => {
    let on = true;
    setDays(null);
    setLoadErr(null);
    api.getSchedule(code).then((r) => { if (on) { setDays(r.days); setLast(r.lastSavedAt); } })
      .catch((e) => { if (on) setLoadErr(e.message || 'Không tải được lịch suất ăn'); });
    return () => { on = false; };
  }, [code, toast]);

  /* người khác quét thẻ khi đang ở màn này → chuyển sang người đó (IT / admin xem trong Meal Manager thì không) */
  useScanner((c) => { if (user.role !== 'it' && user.role !== 'admin' && c !== code) onSwitch(c); });

  if (loadErr) return (
    <div className="empty">
      <p style={{ color: 'var(--bad)', fontWeight: 700 }}>{loadErr}</p>
      <button className="btn primary" onClick={onExit}><Icon d={I.out} size={18} />Quay lại quét thẻ</button>
    </div>);
  if (!days) return <Loading kind="cards" text="Đang tải lịch suất ăn…" />;

  const t = days[0], future = days.slice(1), work = future.filter((x) => !x.isOff);
  const doneWork = work.filter((x) => x.choice).length;
  const pct = work.length ? Math.round((doneWork / work.length) * 100) : 100;
  const full = doneWork === work.length;
  const label = (x) => dayLabel(fromKey(x.date));
  const closed = api.isClosed();   // đã qua giờ chốt sổ hôm nay

  /* lưu ngay: cập nhật giao diện trước, lỗi thì hoàn tác */
  const save = (dates, choice, okMsg) => {
    const prev = daysRef.current;
    setDays((ds) => ds.map((x) => (dates.includes(x.date) ? { ...x, choice } : x)));
    api.saveChoices(code, dates, choice)
      .then((r) => { setLast(r.savedAt); setDays((ds) => ds.map((x) => (x.isToday && dates.includes(x.date) ? { ...x, late: r.late } : x))); if (okMsg) toast(okMsg); })
      .catch((e) => { setDays(prev); toast(e.message, 'bad'); });
  };

  const choose = (x, opt) => {
    if (x.choice === opt) return;
    /* hôm nay sau giờ chốt sổ: chỉ người chưa đăng ký, chỉ Bánh ngọt, tính là đăng ký bất thường */
    if (x.isToday && closed) {
      if (x.choice) return;
      return ask({ tone: 'warn', icon: I.clock, title: 'Đăng ký bất thường?',
        body: `Hôm nay đã chốt sổ lúc ${CUTOFF}. Bạn vẫn đăng ký được nhưng chỉ có Bánh ngọt, và suất này được tính là đăng ký bất thường.`,
        ok: 'Đăng ký Bánh ngọt', no: 'Thôi', onOk: () => save([x.date], 'banh', `Đã đăng ký bất thường hôm nay: Bánh ngọt · ăn ${x.mealTime}`) });
    }
    const run = () => save([x.date], opt, `${x.choice ? 'Đã đổi' : 'Đã đăng ký'} ${label(x)}: ${x.menu[opt].name} · ăn ${x.mealTime}`);
    if (x.isOff && !x.choice) {
      ask({ tone: 'warn', icon: I.moon, title: 'Ngày này bạn được nghỉ',
        body: `${label(x)} là ngày nghỉ theo ${sh.name}. Bạn vẫn muốn đăng ký suất ăn tăng ca (${x.menu[opt].name})?`,
        ok: 'Vẫn đăng ký', onOk: run });
    } else run();
  };
  const cancel = (x) => ask({ tone: 'danger', icon: I.alert, title: 'Hủy đăng ký?',
    body: `Hủy suất ăn ${x.mealTime} ngày ${label(x)} (${x.menu[x.choice].name}).`, ok: 'Hủy đăng ký', no: 'Giữ lại',
    onOk: () => save([x.date], null, `Đã hủy ${label(x)}`) });
  const bulk = (opt) => {
    const ts = work.filter((x) => x.choice !== opt);
    if (!ts.length) return toast('Các ngày làm đã chọn món này rồi');
    save(ts.map((x) => x.date), opt, `Đã chọn ${opt === 'main' ? 'món chính' : 'Bánh ngọt'} cho ${ts.length} ngày làm`);
  };
  const clearAll = () => {
    const ts = future.filter((x) => x.choice);
    if (!ts.length) return toast('Chưa có ngày nào để bỏ chọn');
    ask({ tone: 'danger', icon: I.alert, title: 'Bỏ chọn tất cả?',
      body: `Hủy đăng ký ${ts.length} ngày từ ngày mai trở đi. Hôm nay giữ nguyên.`, ok: 'Bỏ chọn tất cả', no: 'Giữ lại',
      onOk: () => save(ts.map((x) => x.date), null, `Đã bỏ chọn ${ts.length} ngày`) });
  };

  const tItem = t.choice ? t.menu[t.choice] : null;
  const header = (
    <div className="ehead">
      <div className="eh-mid">
        <div className="eh-who"><div><b>{user.name}</b><span>MSNV {code} · {user.dept} · {sh.name}</span></div></div>
        <div className="eh-next">
          <span className="circ">{tItem ? <FoodArt item={tItem} /> : <Icon d={I.x} size={20} />}</span>
          <div><small><Icon d={closed ? I.lock : I.clock} size={11} />Hôm nay · {closed ? (t.late ? `đăng ký bất thường ${t.late}` : 'đã chốt sổ') : `chốt sổ ${CUTOFF}`} · ăn {t.mealTime}</small>
            <b>{tItem ? (t.choice === 'banh' ? 'Bánh ngọt' : tItem.name) : 'Không đăng ký suất'}</b></div>
        </div>
        <div className="eh-ring"><Ring pct={pct} /><div><b>{doneWork}/{work.length} ngày làm</b>
          <span className={full ? 'ok' : 'warn'}><Icon d={full ? I.check : I.alert} size={13} w={3} />
            {full ? 'Đã gửi đủ' : `Còn ${work.length - doneWork} ngày`}{last && <i>· lưu {last.split(' · ')[0]}</i>}</span></div></div>
      </div>
      {/* trang Meal Manager (IT / admin) đã có nút Thoát ở hàng trên */}
      {!isMealManager(user) && <button className="btn sm tb-exit" onClick={onExit} title="Về màn đăng nhập (đăng xuất) · các lựa chọn đã được lưu" aria-label="Thoát"><Icon d={I.out} size={16} /><span>Thoát</span></button>}
      <button className="btn xong" onClick={onExit}><Icon d={I.check} size={20} w={3} />Xong <small>({left}s)</small></button>
    </div>
  );

  return <>
    {slot && createPortal(header, slot)}
    <div className="etool">
      <h2>Lịch suất ăn · {days.length} ngày tới</h2>
      <div className="legend">
        <span><i style={{ background: 'var(--ok)' }} />Đã gửi</span>
        <span><i style={{ background: 'var(--warn)' }} />Chưa đăng ký</span>
        <span><i style={{ background: '#b4bcc8' }} />Nghỉ ({sh.name}: {sh.desc})</span>
        <span><i style={{ background: 'var(--brand)' }} />Hôm nay · chốt sổ {CUTOFF} (sau đó chỉ Bánh ngọt)</span>
        {/* giờ ăn đổi theo số giờ OT từng ngày (ghi trên mỗi thẻ) → nói rõ quy tắc của ca mình */}
        <MealTimes shift={sh.code} name={sh.name} />
      </div>
      <div className="bulk">
        <button className="chipbtn" onClick={() => bulk('main')}><span className="circ"><FoodArt item={DISHES[0]} /></span>Tất cả món chính</button>
        <button className="chipbtn" onClick={() => bulk('banh')}><span className="circ"><FoodArt item={BANH} /></span>Tất cả Bánh ngọt</button>
        <button className="chipbtn plain" onClick={clearAll}>Bỏ chọn</button>
      </div>
    </div>
    <div className="cards14">{days.map((x) => <DayCard key={x.date} day={x} closed={closed} onChoose={choose} onCancel={cancel} />)}</div>
  </>;
}
