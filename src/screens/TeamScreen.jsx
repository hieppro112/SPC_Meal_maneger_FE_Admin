import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import FoodArt from '../components/FoodArt';
import { Icon, I } from '../components/Icon';
import { BANH } from '../data/mockData';
import { WD, ddmm, dayLabel, fromKey } from '../utils/date';
import useScanner from '../hooks/useScanner';

const OPT_NAME = { main: 'Món chính', banh: 'Bánh mì' };
const NEXT = { null: 'main', main: 'banh', banh: null };
const MENU_W_KEY = 'otmeal-admin-menu-w', MENU_W_MIN = 200, MENU_W_MAX = 520, MENU_W_DEF = 300, MAIN_MIN = 520;
const saveMenuW = (w) => { try { localStorage.setItem(MENU_W_KEY, String(w)); } catch { /* không lưu được thì thôi */ } };   // bấm ô (không cầm cọ): trống → Chính → Bánh → trống
const BRUSH_NAME = { main: 'Món chính', banh: 'Bánh mì', clear: 'Xóa' };

/**
 * Màn chính của quản lý (đăng ký nhanh):
 *  - Phạm vi: không chọn ngày (mặc định) = MỌI NGÀY LÀM; bấm 1 ngày = chỉ ngày đó; bấm lại ngày đó = bỏ chọn
 *  - Nút Chính/Bánh trên tiêu đề = cả nhóm, trên mỗi dòng = 1 người, đều theo phạm vi; tiêu đề sáng nhấp nháy khi còn suất trống
 *  - Cọ tô (tùy chọn): chọn Chính / Bánh / Xóa rồi bấm hoặc kéo qua các ô; bấm lại cọ đang chọn = về chuột thường
 *  - Bên phải: thực đơn 14 ngày + số suất từng ngày, bấm để xem ngày đó
 *  - Lưu ngay mỗi lần bấm; danh sách nhân viên giữ lại cho lần sau
 */
export default function TeamScreen({ user, slot, onExit, ask, toast }) {
  const [menuDays, setMenuDays] = useState(null);
  const [team, setTeam] = useState(null);
  const [sel, setSel] = useState(null);             // ngày đang chọn (0..13) · null = mọi ngày làm
  const [menuW, setMenuW] = useState(() => {        // độ rộng cột thực đơn (kéo thanh chia để đổi), nhớ trên máy này
    try { const v = +localStorage.getItem(MENU_W_KEY); return v >= MENU_W_MIN && v <= MENU_W_MAX ? v : MENU_W_DEF; } catch { return MENU_W_DEF; }
  });
  const layRef = useRef(null);
  const [code, setCode] = useState('');
  const [fb, setFb] = useState(null);
  const [fresh, setFresh] = useState(null);
  const [last, setLast] = useState(null);
  const teamRef = useRef(team);
  teamRef.current = team;
  const inp = useRef();
  const [brush, setBrush] = useState(null);          // cọ tô: null (chuột thường) | 'main' | 'banh' | 'clear'
  const [drag, setDrag] = useState(null);            // vùng đang kéo {r0,i0,r1,i1} (chỉ số dòng × ngày)
  const [hit, setHit] = useState(null);              // ô vừa bấm (mã NV + ngày) → chỉ sáng đúng ô đó
  const dragRef = useRef(null);
  const finishRef = useRef(null);                    // gán lại mỗi lần render để luôn dùng dữ liệu mới nhất
  const [hist, setHist] = useState([]);              // lịch sử thao tác để hoàn tác: [{ inv:[{code,i,choice}], label }]
  const undoRef = useRef(null);
  /* Ctrl+Z (⌘Z) = hoàn tác, trừ khi đang gõ trong ô nhập */
  useEffect(() => {
    const h = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      if (e.target.closest?.('input,textarea,[contenteditable=true]')) return;
      e.preventDefault();
      undoRef.current?.();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => {
    api.getMenuDays().then(setMenuDays);
    api.getTeam(user.code).then(setTeam).catch((e) => toast(e.message, 'bad'));
  }, [user.code, toast]);
  /* không tự focus ô MSNV (tablet sẽ bật bàn phím ảo che màn hình); máy quét vẫn thêm được nhân viên nhờ nghe phím nền */
  const addRef = useRef(null);
  useScanner((c) => addRef.current?.(c));

  /* kéo: gắn listener ngay lúc nhấn (kể cả chạm rất nhanh), theo dõi ô dưới ngón tay, thả ra thì tô cả vùng */
  const beginDrag = (d0) => {
    dragRef.current = d0;
    setDrag(d0);
    const move = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cell]');
      const d = dragRef.current;
      if (!el || !d) return;
      const [r, i] = el.dataset.cell.split('-').map(Number);
      if (d.r1 !== r || d.i1 !== i) { dragRef.current = { ...d, r1: r, i1: i }; setDrag(dragRef.current); }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (d) finishRef.current?.(d);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  if (!menuDays || !team) return <div className="empty">Đang tải danh sách nhân viên…</div>;

  const all = sel === null;
  const selD = all ? null : fromKey(menuDays[sel].date);
  const selShort = all ? 'Mọi ngày làm' : `${WD[selD.getDay()]} ${ddmm(selD)}`;
  const selLabel = all ? 'mọi ngày làm' : dayLabel(selD);
  const pickDay = (i) => setSel((s) => (s === i ? null : i));   // bấm lại ngày đang chọn = bỏ chọn
  const toggleBrush = (b) => setBrush((x) => (x === b ? null : b));
  /* các ngày bị tác động khi bấm nút Chính/Bánh của 1 người: không chọn ngày = mọi ngày làm, có chọn = chỉ ngày đó */
  const targets = (m) => (all ? m.days.map((x, i) => i).filter((i) => i > 0 && !m.days[i].isOff) : sel === 0 ? [] : [sel]);
  const rowState = (m) => {
    const ts = targets(m);
    if (!ts.length) return 'none';
    const v = new Set(ts.map((i) => m.days[i].choice));
    return v.size === 1 ? [...v][0] || 'empty' : 'mixed';
  };

  /* lưu ngay: cập nhật giao diện trước, lỗi thì trả lại như cũ.
     Mỗi lần lưu ghi lại giá trị cũ vào lịch sử để nút Hoàn tác / Ctrl+Z trả về được (tối đa 30 bước). */
  const commit = (changes, okMsg, isUndo = false) => {
    if (!changes.length) return;
    const prev = teamRef.current;
    const inv = changes.map((c) => ({ code: c.code, i: c.i, choice: prev.find((m) => m.code === c.code)?.days[c.i]?.choice ?? null }));
    const entry = { inv, label: okMsg || `${changes.length} ô` };
    if (!isUndo) setHist((h) => [...h.slice(-29), entry]);
    const map = new Map(changes.map((c) => [c.code + '|' + c.i, c.choice]));
    setTeam((t) => t.map((m) => ({ ...m, days: m.days.map((x, i) => (map.has(m.code + '|' + i) ? { ...x, choice: map.get(m.code + '|' + i) } : x)) })));
    api.saveRegistrations(user.code, changes.map((c) => ({ code: c.code, date: menuDays[c.i].date, choice: c.choice })))
      .then((r) => { if (r.savedAt) setLast(r.savedAt); if (okMsg) toast(okMsg); })
      .catch((e) => { setTeam(prev); if (!isUndo) setHist((h) => h.filter((x) => x !== entry)); toast(e.message, 'bad'); });
  };
  /* hoàn tác thao tác gần nhất */
  const undo = () => {
    const entry = hist[hist.length - 1];
    if (!entry) return toast('Không còn thao tác nào để hoàn tác');
    setHist((h) => h.slice(0, -1));
    commit(entry.inv, `Đã hoàn tác: ${entry.label}`, true);
  };
  undoRef.current = undo;
  const confirmOff = (m, i, run) => ask({ tone: 'warn', icon: I.moon, title: 'Nhân viên nghỉ ngày này',
    body: `${m.name} nghỉ ${dayLabel(fromKey(menuDays[i].date))} theo ${m.shift.name}. Vẫn đăng ký suất ăn?`, ok: 'Vẫn đăng ký', onOk: run });

  /* tô 1 ô bằng cọ: bấm lại ô đã cùng món = bỏ chọn */
  const paintOne = (r, i) => {
    if (i === 0) return toast('Hôm nay đã chốt, không thay đổi được', 'bad');
    const m = team[r], x = m.days[i];
    setHit(m.code + '|' + i);
    const choice = brush === 'clear' || x.choice === brush ? null : brush;
    if (choice === x.choice) return;
    const run = () => commit([{ code: m.code, i, choice }]);
    if (x.isOff && choice && !x.choice) confirmOff(m, i, run); else run();
  };
  /* tô cả vùng kéo: bỏ qua hôm nay; cọ món bỏ qua ngày nghỉ (tránh đăng ký nhầm) */
  const inRect = (d, r, i) => d && r >= Math.min(d.r0, d.r1) && r <= Math.max(d.r0, d.r1) && i >= Math.min(d.i0, d.i1) && i <= Math.max(d.i0, d.i1);
  finishRef.current = (d) => {
    if (d.r0 === d.r1 && d.i0 === d.i1) return paintOne(d.r0, d.i0);
    const choice = brush === 'clear' ? null : brush;
    const changes = [];
    let off = 0;
    team.forEach((m, r) => m.days.forEach((x, i) => {
      if (i === 0 || !inRect(d, r, i)) return;
      if (choice && x.isOff && !x.choice) { off++; return; }
      if (x.choice !== choice) changes.push({ code: m.code, i, choice });
    }));
    const skip = off ? ` · bỏ qua ${off} ô nghỉ` : '';
    if (!changes.length) return toast(`Không có ô nào cần đổi${skip}`);
    commit(changes, `${choice ? 'Tô ' + OPT_NAME[choice] : 'Đã xóa'} ${changes.length} ô${skip}`);
  };
  /* kéo thanh chia: thực đơn rộng/hẹp trong [MENU_W_MIN, MENU_W_MAX], bảng luôn còn ≥ MAIN_MIN */
  const clampW = (w) => {
    const total = layRef.current?.clientWidth || 1280;
    return Math.round(Math.max(MENU_W_MIN, Math.min(MENU_W_MAX, total - MAIN_MIN, w)));
  };
  const startResize = (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    const x0 = e.clientX, w0 = menuW;
    let w = w0;
    document.body.classList.add('resizing');
    const move = (ev) => { w = clampW(w0 - (ev.clientX - x0)); setMenuW(w); };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing');
      saveMenuW(w);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  /* nhấn ô: có cọ thì bắt đầu tô/kéo, không có cọ thì chọn/bỏ chọn ngày đó */
  const startDrag = (e, r, i) => {
    if (e.button > 0) return;
    if (!brush) return;
    e.preventDefault();
    beginDrag({ r0: r, i0: i, r1: r, i1: i });
  };
  /* bấm ô khi không cầm cọ: nhảy món lần lượt trống → Chính → Bánh → trống, chỉ sáng ô đó (không đổi ngày đang chọn) */
  const cycle = (r, i) => {
    const m = team[r], x = m.days[i];
    setHit(m.code + '|' + i);
    if (i === 0) return toast('Hôm nay đã chốt, không thay đổi được', 'bad');
    const next = NEXT[x.choice];
    const run = () => commit([{ code: m.code, i, choice: next }]);
    if (x.isOff && !x.choice) confirmOff(m, i, run); else run();
  };
  const cellKey = (r, i) => (brush ? paintOne(r, i) : cycle(r, i));
  /* nút Chính/Bánh trên 1 dòng: theo phạm vi; bấm lại khi đã chọn = bỏ */
  const pickRow = (m, opt) => {
    if (!all && sel === 0) return toast('Hôm nay đã chốt, không thay đổi được', 'bad');
    const ts = targets(m);
    if (!ts.length) return toast(`${m.name} không có ngày làm nào trong 13 ngày tới`);
    const choice = rowState(m) === opt ? null : opt;
    const run = () => commit(ts.map((i) => ({ code: m.code, i, choice })),
      all ? (choice ? `${m.name}: ${OPT_NAME[opt]} cho ${ts.length} ngày làm` : `${m.name}: đã bỏ ${ts.length} ngày`) : null);
    if (!all && m.days[sel].isOff && !m.days[sel].choice && choice) confirmOff(m, sel, run); else run();
  };
  /* nút cả nhóm trên tiêu đề: mọi nhân viên đi làm, theo phạm vi (mọi ngày làm / ngày đang chọn) */
  const pickAll = (opt) => {
    if (sel === 0) return toast('Hôm nay đã chốt, không thay đổi được', 'bad');
    const changes = [];
    team.forEach((m) => {
      const ts = all ? targets(m) : m.days[sel].isOff ? [] : [sel];
      ts.forEach((i) => { if (m.days[i].choice !== opt) changes.push({ code: m.code, i, choice: opt }); });
    });
    const where = selLabel;
    if (!changes.length) return toast(opt ? `Cả nhóm đã chọn ${OPT_NAME[opt]} cho ${where}` : 'Không có gì để bỏ chọn');
    const run = () => commit(changes, opt ? `${OPT_NAME[opt]} cho cả nhóm · ${where} (${changes.length} suất)` : `Đã bỏ chọn ${changes.length} suất · ${where}`);
    if (!opt) ask({ tone: 'danger', icon: I.alert, title: 'Bỏ chọn cả nhóm?', body: `Hủy ${changes.length} suất đã đăng ký (${where}).`, ok: 'Bỏ chọn', no: 'Giữ lại', onOk: run });
    else run();
  };

  addRef.current = (c) => add(c);
  const add = async (raw) => {
    const c = raw.trim();
    setCode('');
    if (!c) return;
    if (c === user.code) return setFb({ tone: 'warn', text: 'Đây là mã của bạn' });
    if (team.some((m) => m.code === c)) { setFresh(c); return setFb({ tone: 'warn', text: `${c} đã có trong danh sách` }); }
    try {
      const m = await api.findEmployee(c);
      const list = [m, ...teamRef.current];
      setTeam(list);
      setFresh(c);
      setFb({ tone: 'ok', text: `Đã thêm ${m.name}` });
      api.saveMembers(user.code, list.map((x) => x.code));
    } catch (e) { setFb({ tone: 'bad', text: e.message }); }
  };
  const remove = (m) => ask({ tone: 'danger', icon: I.x, title: 'Xóa khỏi danh sách?',
    body: `${m.code} · ${m.name} sẽ không còn trong danh sách của bạn. Các suất đã đăng ký vẫn giữ nguyên.`, ok: 'Xóa', no: 'Giữ lại',
    onOk: () => { const list = teamRef.current.filter((x) => x.code !== m.code); setTeam(list); api.saveMembers(user.code, list.map((x) => x.code)); toast(`Đã xóa ${m.code}`); } });

  /* thống kê từng ngày cho cột thực đơn */
  const stat = (i) => {
    let main = 0, banh = 0, work = 0;
    team.forEach((m) => { const x = m.days[i]; if (!x.isOff) work++; if (x.choice === 'main') main++; if (x.choice === 'banh') banh++; });
    return { main, banh, work, miss: team.filter((m) => !m.days[i].isOff && !m.days[i].choice).length };
  };
  const totalMiss = menuDays.reduce((s, _, i) => (i > 0 ? s + stat(i).miss : s), 0);
  const miss = all ? totalMiss : sel > 0 ? stat(sel).miss : 0;   // suất trống trong phạm vi → nút tiêu đề nhấp nháy
  /* đếm số suất Chính / Bánh trong phạm vi (mọi ngày từ mai, hoặc ngày đang chọn) */
  const countOf = (m) => {
    const n = { main: 0, banh: 0 };
    m.days.forEach((x, i) => { if ((all ? i > 0 : i === sel) && x.choice) n[x.choice]++; });
    return n;
  };
  const cnt = team.reduce((s, m) => { const n = countOf(m); return { main: s.main + n.main, banh: s.banh + n.banh }; }, { main: 0, banh: 0 });
  const idle = sel !== 0 && team.length > 0 && cnt.main + cnt.banh === 0;   // chưa chọn gì → nút tiêu đề nhạt + nhún để gợi ý bấm trước

  const header = (
    <div className="ehead">
      <div className="eh-mid">
        <div className="eh-who"><div><b>{user.name}</b><span>MSNV {user.code} · {user.band} · Quản lý</span></div></div>
        <div className="sumchip"><b>{team.length} nhân viên</b><span>trong danh sách</span></div>
        <div className={'sumchip ' + (totalMiss ? 'warn' : 'ok')}><b>{totalMiss ? `${totalMiss} suất còn trống` : 'Đã đủ suất'}</b><span>ngày làm · 13 ngày tới</span></div>
        {last && <div className="savedchip"><Icon d={I.check} size={14} w={3} />Đã lưu {last.split(' · ')[0]}</div>}
      </div>
      <button className="btn xong" onClick={onExit}><Icon d={I.check} size={20} w={3} />Xong</button>
    </div>
  );

  return <>
    {slot && createPortal(header, slot)}
    <div className="tlay" ref={layRef} style={{ '--menu-w': menuW + 'px' }}>
      <section className="tmain">
        {/* thanh công cụ */}
        <div className="ttool">
          <form className="tscan" onSubmit={(e) => { e.preventDefault(); add(code); }}>
            <Icon d={I.scan} size={18} />
            <input ref={inp} inputMode="numeric" autoComplete="off" maxLength={10} placeholder="Quét / nhập MSNV để thêm"
              aria-label="Thêm nhân viên bằng MSNV" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </form>
          {fb && <div className={'mfb ' + fb.tone} role="status">{fb.text}</div>}
          <button className="undo" disabled={!hist.length} onClick={undo}
            title={hist.length ? `Hoàn tác: ${hist[hist.length - 1].label} (Ctrl+Z)` : 'Chưa có thao tác để hoàn tác'}>
            <Icon d={I.undo} size={16} w={2.6} />Hoàn tác{hist.length > 0 && <i className="n">{hist.length}</i>}
          </button>
          <div className="brush" role="group" aria-label="Cọ tô">
            <span>Cọ tô</span>
            <button className="b-main" aria-pressed={brush === 'main'} onClick={() => toggleBrush('main')}><i className="circ"><FoodArt item={menuDays[sel || 1].menu.main} /></i>Chính</button>
            <button className="b-banh" aria-pressed={brush === 'banh'} onClick={() => toggleBrush('banh')}><i className="circ"><FoodArt item={BANH} /></i>Bánh</button>
            <button className="b-clear" aria-pressed={brush === 'clear'} onClick={() => toggleBrush('clear')}><Icon d={I.x} size={14} w={3} />Xóa</button>
          </div>
          <div className="thint">
            {brush
              ? <>Cọ <b>{BRUSH_NAME[brush]}</b> · bấm lại để thôi</>
              : all ? <>Áp cho <b>mọi ngày làm</b></>
                : <>Chỉ đổi <b>{selShort}</b><button className="lnk" onClick={() => setSel(null)}>Về mọi ngày</button></>}
          </div>
        </div>

        {/* bảng */}
        <div className={'tbl' + (brush ? ' br-' + brush : '') + (drag ? ' painting' : '')}>
          <div className="tbody">
            <div className="thead">
              <button className={'alldays' + (all ? ' on' : '')} aria-pressed={all} onClick={() => setSel(null)}
                title="Áp nút món cho mọi ngày làm"><Icon d={I.check} size={14} w={3} />Mọi ngày làm</button>
              <div className="tcal th-days">{menuDays.map((x, i) => {
                const d = fromKey(x.date);
                return <button key={x.date} className={'dh2' + (i === sel ? ' cur' : '') + (i === 0 ? ' t0' : '')} onClick={() => pickDay(i)}
                  title={dayLabel(d)}><b>{WD[d.getDay()]}</b><span>{d.getDate()}</span></button>;
              })}</div>
              <div className="allbar">
                <small>Cả nhóm · {selShort}</small>
                <div className={'seg mini' + (idle ? ' idle' : miss > 0 ? ' glow' : '')} title={miss > 0 ? `Còn ${miss} suất chưa chọn` : ''}>
                  <button className={'c-main' + (cnt.main ? ' lit' : '')} onClick={() => pickAll('main')}
                    aria-label={`Chính cho cả nhóm · đang có ${cnt.main} suất`}>Chính<i className="n">{cnt.main}</i></button>
                  <button className={'c-banh' + (cnt.banh ? ' lit' : '')} onClick={() => pickAll('banh')}
                    aria-label={`Bánh cho cả nhóm · đang có ${cnt.banh} suất`}>Bánh<i className="n">{cnt.banh}</i></button>
                  <button className="c-clr" onClick={() => pickAll(null)} aria-label="Bỏ chọn cả nhóm"><Icon d={I.x} size={14} w={3} /></button>
                </div>
              </div>
              <span />
            </div>
              {!team.length ? <div className="empty">Chưa có nhân viên nào. Quét thẻ để thêm vào danh sách của bạn.</div>
              : team.map((m, r) => {
                const st = rowState(m), x = all ? null : m.days[sel], n = countOf(m);
                return (
                  <div key={m.code} className={'trow' + (fresh === m.code ? ' new' : '')}>
                    <div className="tw">
                      <span className="av">{m.name.split(' ').slice(-1)[0][0]}</span>
                      <div><b>{m.name}</b><small>{m.code} · {m.shift.name}</small></div>
                    </div>
                    <div className="tcal">{m.days.map((d, i) => (
                      <button key={d.date} data-cell={`${r}-${i}`}
                        onPointerDown={(e) => startDrag(e, r, i)}
                        onClick={(e) => { if (!brush || e.detail === 0) cellKey(r, i); }}   /* không cọ: nhảy món · có cọ: chỉ bàn phím, chuột/chạm đi qua kéo */
                        className={'sq' + (d.isOff ? ' off' : '') + (d.choice ? ' ' + d.choice : '') + (i === sel ? ' cur' : '') + (hit === m.code + '|' + i ? ' hit' : '') + (i === 0 ? ' t0' : '') + (i > 0 && inRect(drag, r, i) ? ' hov' : '')}
                        title={`${dayLabel(fromKey(d.date))}: ${d.choice ? OPT_NAME[d.choice] : d.isOff ? 'Nghỉ' : 'Chưa chọn'}`}
                        aria-label={`${m.name} ${dayLabel(fromKey(d.date))}`}>
                        {d.choice && <FoodArt item={d.choice === 'main' ? menuDays[i].menu.main : menuDays[i].menu.banh} />}
                      </button>))}
                    </div>
                    <div className={'seg row' + (st === 'mixed' ? ' mixed' : '')} title={all ? 'Áp cho mọi ngày làm của người này' : selLabel}>
                      <button className="c-main" aria-pressed={n.main > 0} onClick={() => pickRow(m, 'main')} title={all ? `Chính ${n.main} ngày` : ''}>Chính{all && <i className="n">{n.main}</i>}</button>
                      <button className="c-banh" aria-pressed={n.banh > 0} onClick={() => pickRow(m, 'banh')} title={all ? `Bánh ${n.banh} ngày` : ''}>Bánh{all && <i className="n">{n.banh}</i>}</button>
                      {x?.isOff && <em>nghỉ</em>}
                    </div>
                    <button className="rm" onClick={() => remove(m)} aria-label={`Xóa ${m.name} khỏi danh sách`}><Icon d={I.x} size={14} /></button>
                  </div>);
              })}
          </div>
          <div className="tfoot">
            <span><i className="sq main"><FoodArt item={menuDays[sel || 1].menu.main} /></i>Món chính</span><span><i className="sq banh"><FoodArt item={BANH} /></i>Bánh mì</span>
            <span><i className="sq" />Đi làm · chưa chọn</span><span><i className="sq off" />Nghỉ</span>
            <span className="hint">Bấm ô = đổi món: trống → Chính → Bánh → trống · Cọ tô: kéo qua nhiều ô</span>
          </div>
        </div>
      </section>

      {/* thanh chia: kéo trái/phải để đổi độ rộng bảng ↔ thực đơn; nhấp đúp = về mặc định; phím ←/→ */}
      <div className="tsplit" role="separator" aria-orientation="vertical" aria-label="Kéo để đổi độ rộng thực đơn"
        aria-valuemin={MENU_W_MIN} aria-valuemax={MENU_W_MAX} aria-valuenow={menuW} tabIndex={0}
        onPointerDown={startResize} onDoubleClick={() => { setMenuW(MENU_W_DEF); saveMenuW(MENU_W_DEF); }}
        onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? 20 : e.key === 'ArrowRight' ? -20 : 0; if (d) { e.preventDefault(); const w = clampW(menuW + d); setMenuW(w); saveMenuW(w); } }}
        title="Kéo để đổi độ rộng · nhấp đúp để về mặc định"><i /></div>

      {/* thực đơn các ngày tới */}
      <aside className="tmenu">
        <h3>Thực đơn 14 ngày</h3>
        <div className="mlist2">{menuDays.map((x, i) => {
          const d = fromKey(x.date), s = stat(i);
          return (
            <button key={x.date} className={'mi' + (i === sel ? ' cur' : '') + (i === 0 ? ' t0' : '')} onClick={() => pickDay(i)}>
              <span className="mi-d"><b>{WD[d.getDay()]}</b>{ddmm(d)}</span>
              <span className="circ"><FoodArt item={x.menu.main} /></span>
              <span className="mi-n"><b>{x.menu.main.name}</b>
                <small>{i === 0 ? <><Icon d={I.lock} size={10} />Đã chốt · </> : null}
                  <i className="dm">{s.main}</i><i className="db">{s.banh}</i>{s.miss > 0 && i > 0 && <i className="dx">{s.miss} trống</i>}</small></span>
            </button>);
        })}</div>
        <div className="mi-banh"><span className="circ"><FoodArt item={BANH} /></span><span>Bánh mì + sữa đậu nành<small>có sẵn mỗi ngày</small></span></div>
      </aside>
    </div>
  </>;
}
