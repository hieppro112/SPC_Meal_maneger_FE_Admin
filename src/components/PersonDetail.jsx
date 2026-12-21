import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { useDialog } from '../utils/useDialog';
import { ODD, ODD_KINDS, blank, addMeal, nz, pct1, pctText, timesText } from '../utils/mealStats';
import { WD, ddmm, fromKey, addDays, keyOf } from '../utils/date';

/** Tên ngắn từng loại + việc nên làm (1 câu) */
const NAME = { skip: 'Đăng ký mà không ăn', walk: 'Không đăng ký mà ăn', miss: 'Đi làm mà chưa đăng ký' };
const SHORT = { skip: 'Không ăn', walk: 'Không ĐK mà ăn', miss: 'Chưa ĐK' };
const DO = { skip: 'Nhắc hủy đăng ký từ hôm trước nếu không ăn — suất đã đăng ký bếp vẫn nấu.', walk: 'Nhắc đăng ký trước — không đăng ký thì chỉ nhận Bánh ngọt, và bếp nấu theo số đăng ký nên dễ thiếu bánh.', miss: 'Hỏi lý do (quên hay không ăn ở công ty), đăng ký giúp các ngày tới.' };
/** Trạng thái 1 ngày: tên ngắn (ô lịch, chú thích); ngày tới đã đăng ký thì theo món */
const CAL = { ate: 'Đã ăn', skip: 'Không ăn', wait: 'Chưa nhận', walk: 'Không ĐK mà ăn', late: 'ĐK bất thường', main: 'ĐK món chính', banh: 'ĐK bánh ngọt', none: 'Chưa ĐK', off: 'Nghỉ' };
const BAD_DAY = new Set(['skip', 'walk', 'none', 'late']);
const DISH = { main: 'Món chính', banh: 'Bánh ngọt' };
const calOf = (m) => (m.st === 'reg' ? m.choice : m.late && m.st !== 'skip' ? 'late' : m.st);   // đăng ký bất thường (sau giờ chốt sổ) tô riêng
const WEEKS = 4, DAYS_TOP = 8;
const WD_MON = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
/** Đếm theo nhãn → [[nhãn, số lần]] nhiều nhất trước */
const countBy = (list, key) => [...list.reduce((g, m) => g.set(key(m), (g.get(key(m)) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
/** Thứ 2 của tuần chứa ngày k */
const mondayOf = (k) => { const d = fromKey(k); return addDays(d, -((d.getDay() + 6) % 7)); };

/** Thanh tỉ lệ có vạch mốc: v, mark = % · good = 'up' (càng cao càng tốt) | 'down' */
function Meter({ v, mark, good, bad }) {
  const top = good === 'up' ? 100 : Math.max(10, v, mark) * 1.25;
  return <span className={'pd-meter' + (bad ? ' bad' : '')}><i style={{ width: Math.min(100, (v / top) * 100) + '%' }} /><u style={{ left: Math.min(100, (mark / top) * 100) + '%' }} /></span>;
}

/**
 * CHI TIẾT 1 NHÂN VIÊN (bấm 1 dòng ở bảng nhân viên) — kiểu hồ sơ: đầu trang + 4 ô chỉ số, rồi 2 cột:
 *  trái  = CẦN XỬ LÝ (mỗi vấn đề 1 thẻ: số lần, tỉ lệ so với mốc, hay vào lúc nào, 4 tuần qua, đề xuất) + bảng NGÀY CÓ VẤN ĐỀ
 *  phải  = LỊCH theo tuần (ngày có vấn đề viền cam) · 13 NGÀY TỚI · 4 TUẦN GẦN NHẤT
 * Props:
 *  p = { code, name, dept, shiftName, a: { ...số đã cộng, list: suất[] } } (theo bộ lọc đang xem) · when = tên khoảng đó
 *  judge(kind, a) = so với mốc → dạng facts() { kind, n, of, unit, rate, avg, ratio } · refShort = tên mốc của loại xấu ("mức tối đa" / "TB công ty")
 *  refGood = tên mốc của tỉ lệ tốt — đăng ký, đã ăn = 100% − mốc loại xấu ("mục tiêu" / "TB công ty")
 *  over = gấp bao nhiêu lần mốc mới tính là vấn đề (màn nhóm: 1 = vượt mục tiêu · màn công ty: ODD.times)
 *  hist = api.getReport 28 ngày đã qua (null = đang tải) · keep(p, m, true) = suất thuộc ca / giờ ăn đang lọc
 *  next = suất 13 ngày tới của người này (null = không có số liệu) · slotOf = { key: { time } } · day(k) = ngày ngắn
 */
export default function PersonDetail({ p, when, future, judge, refShort, refGood = refShort, over, hist, keep, next, slotOf, day, onClose }) {
  const box = useRef(null);
  useDialog(box, onClose);
  const [allDays, setAllDays] = useState(false);
  const a = p.a, kinds = future ? ['miss'] : ['skip', 'walk', 'miss'];
  const time = (k) => slotOf[k]?.time || '';

  /* vấn đề: từ ODD.min lần, cao hơn mốc (và gấp `over` lần) — không ĐK mà ăn trước (dễ làm thiếu suất), rồi nặng → nhẹ */
  const f = Object.fromEntries(['skip', 'walk', 'miss'].map((k) => [k, judge(k, a)]));
  const bad = kinds.map((k) => f[k]).filter((x) => x.n >= ODD.min && x.rate > x.avg && x.ratio >= over).sort((x, y) => (y.kind === 'walk') - (x.kind === 'walk') || y.ratio - x.ratio);
  const isBad = new Set(bad.map((x) => x.kind));

  /* 4 tuần gần nhất (28 ngày đã xong, cùng ca / giờ ăn đang lọc) */
  const weeks = useMemo(() => {
    const h = hist?.people.find((x) => x.code === p.code);
    if (!hist || !h) return null;
    return Array.from({ length: WEEKS }, (_, i) => {
      const part = hist.days.slice(i * 7, i * 7 + 7).map((d) => d.date), w = blank();
      h.meals.forEach((m) => { if (m.date >= part[0] && m.date <= part[part.length - 1] && keep(h, m, true)) addMeal(w, h, m); });
      return { from: part[0], to: part[part.length - 1], a: w };
    });
  }, [hist, p.code, keep]);
  const trendOf = (k) => {
    if (!weeks) return null;
    const n = weeks.map((w) => w.a[k]), early = n[0] + n[1], late = n[2] + n[3], max = Math.max(1, ...n);
    return <span className="pd-spark" title={weeks.map((w) => `${ddmm(fromKey(w.from))}: ${w.a[k]}`).join(' · ')}>
      <span>{n.map((v, i) => <i key={i} style={{ height: 3 + (v / max) * 15 }} className={v ? '' : 'z'} />)}</span>
      {n.join(' · ')}<b className={late > early ? 'up' : late < early ? 'down' : ''}>{late > early ? '↑ tăng' : late < early ? '↓ giảm' : '→ đều'}</b></span>;
  };
  /* hay vào thứ / giờ nào: thứ trùng từ 2 lần · giờ ăn nhiều nhất (chỉ khi người này có hơn 1 giờ ăn, vd. tăng ca) */
  const manyTimes = new Set(a.list.filter((m) => m.works || m.choice).map((m) => m.slot)).size > 1;
  const habitOf = (k) => {
    const hit = a.list.filter(ODD_KINDS[k][3]), wd = countBy(hit, (m) => WD[fromKey(m.date).getDay()]).filter(([, n]) => n >= 2), sl = countBy(hit, (m) => m.slot);
    return [wd.slice(0, 3).map(([d, n]) => `${d} (${n} lần)`).join(', '), manyTimes && sl.length ? `giờ ăn ${time(sl[0][0])} (${sl[0][1]} lần)` : ''].filter(Boolean).join(' · ') || 'Rải rác, không trùng thứ nào';
  };

  /* lịch theo tuần: thứ 2 → chủ nhật, ô ngoài khoảng để trống */
  const cal = useMemo(() => {
    if (!a.list.length) return [];
    const by = new Map(a.list.map((m) => [m.date, m])), start = mondayOf(a.list[0].date), end = fromKey(a.list[a.list.length - 1].date), rows = [];
    for (let d = start; d <= end; d = addDays(d, 7)) rows.push(Array.from({ length: 7 }, (_, i) => { const k = keyOf(addDays(d, i)); return { k, m: by.get(k) }; }));
    return rows;
  }, [a.list]);
  const calCount = countBy(a.list, calOf);
  const badDays = a.list.filter((m) => BAD_DAY.has(calOf(m)));

  const nextWork = next ? next.filter((m) => m.works) : [], nextMiss = nextWork.filter((m) => !m.choice);
  const regRate = pct1(a.working - a.miss, a.working), ateRate = pct1(a.ate, a.ate + a.skip);
  const initials = p.name.split(' ').slice(-1)[0][0];

  return createPortal(<div className="ov-zoombg od-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="od pd" role="dialog" aria-modal="true" aria-label={`Chi tiết ${p.name}`} tabIndex={-1}>
      {/* đầu trang */}
      <header className="pd-head">
        <span className="pd-av" aria-hidden="true">{initials}</span>
        <div><h2>{p.name}<em className={bad.length ? 'bad' : 'ok'}>{bad.length ? `Cần nhắc · ${bad.length} vấn đề` : 'Ổn định'}</em></h2>
          <p><span>MSNV <b>{p.code}</b></span><span>{p.dept}</span><span>{p.shiftName}</span><span>{when}</span></p></div>
        <button className="ov-zoom" onClick={onClose} title="Đóng (Esc)"><Icon d={I.x} size={14} w={3} />Đóng</button>
      </header>

      <div className="pd-body">
        {/* 4 ô chỉ số */}
        <div className="pd-kpis">
          <div className="pd-k"><small>Đi làm theo ca</small><b>{a.working}<i>lượt</i></b><span>{a.offReg > 0 ? `+ ${a.offReg} ngày nghỉ có đăng ký` : 'trong khoảng đang xem'}</span></div>
          <div className={'pd-k' + (isBad.has('miss') ? ' bad' : '')}><small>Đăng ký</small><b>{a.working ? pctText(regRate) : '–'}<i>{a.reg} suất</i></b>
            {a.working > 0 && <Meter v={regRate} mark={100 - f.miss.avg} good="up" bad={isBad.has('miss')} />}<span>Chính {a.main} · Bánh {a.banh}{a.late > 0 && ` · bất thường ${a.late}`} · {refGood} {pctText(100 - f.miss.avg)}</span></div>
          {!future && <div className={'pd-k' + (isBad.has('skip') ? ' bad' : '')}><small>Đã ăn / đã đăng ký</small><b>{a.ate + a.skip ? pctText(ateRate) : '–'}<i>{a.ate}/{a.ate + a.skip} suất</i></b>
            {a.ate + a.skip > 0 && <Meter v={ateRate} mark={100 - f.skip.avg} good="up" bad={isBad.has('skip')} />}<span>{a.skip} suất bỏ{a.wait > 0 && ` · ${a.wait} chưa nhận`} · {refGood} {pctText(100 - f.skip.avg)}</span></div>}
          {!future ? <div className={'pd-k' + (isBad.has('walk') ? ' bad' : '')}><small>Không đăng ký mà ăn</small><b>{a.walk}<i>lần</i></b>
            {a.working > 0 && <Meter v={f.walk.rate} mark={f.walk.avg} good="down" bad={isBad.has('walk')} />}<span>{pctText(f.walk.rate)} lượt làm · {refShort} {pctText(f.walk.avg)}</span></div>
            : <div className={'pd-k' + (isBad.has('miss') ? ' bad' : '')}><small>Đi làm · chưa đăng ký</small><b>{a.miss}<i>ngày</i></b><span>{pctText(f.miss.rate)} lượt làm · {refShort} {pctText(f.miss.avg)}</span></div>}
        </div>

        <div className="pd-cols">
          <div>
            {/* cần xử lý */}
            <h3 className="pd-h">Cần xử lý</h3>
            {!bad.length ? <div className="pd-fine"><Icon d={I.check} size={18} w={3} /><div><b>Không có vấn đề cần nhắc</b><span>
              {kinds.some((k) => a[k]) ? `Có ${kinds.filter((k) => a[k]).map((k) => `${a[k]} lần ${SHORT[k].toLowerCase()}`).join(', ')} — còn ít, chưa vượt mốc.` : 'Đăng ký và ăn đều đặn trong khoảng này.'}</span></div></div>
              : bad.map((x) => <article key={x.kind} className={'pd-issue' + (x.ratio >= over * ODD.timesHigh ? ' high' : '')}>
                <header><h4>{NAME[x.kind]}</h4>{x.ratio >= over * ODD.timesHigh && <em>Mức cao</em>}</header>
                <div className="pd-num"><b>{x.n}</b><span>/ {x.of} {x.unit}</span><strong>{pctText(x.rate)}</strong>
                  <Meter v={x.rate} mark={x.avg} good="down" bad /><small>gấp {timesText(x.ratio)} lần {refShort} {pctText(x.avg)}</small></div>
                <dl>
                  <dt>Hay vào</dt><dd>{habitOf(x.kind)}</dd>
                  <dt>4 tuần qua</dt><dd>{trendOf(x.kind) || 'Đang tải…'}</dd>
                </dl>
                <p className="pd-do"><Icon d={I.check} size={14} w={3} />{DO[x.kind]}</p>
              </article>)}

            {/* ngày có vấn đề */}
            {badDays.length > 0 && <>
              <h3 className="pd-h">Ngày có vấn đề<small>{badDays.length} ngày</small></h3>
              <table className="pd-tbl">
                <thead><tr><th>Ngày</th><th>Tình trạng</th><th>Giờ ăn</th><th>Đăng ký</th><th>Nhận lúc</th></tr></thead>
                <tbody>{(allDays ? badDays : badDays.slice(0, DAYS_TOP)).map((m) => { const c = calOf(m); return <tr key={m.date}>
                  <td>{day(m.date)}</td><td><span className={'pd-st tm-c-' + c}>{CAL[c]}</span></td><td>{time(m.slot) || '–'}</td><td>{DISH[m.choice] || '–'}{m.late && <small className="dkbt-at"> lúc {m.late}</small>}</td><td>{m.at || '–'}</td></tr>; })}</tbody>
              </table>
              {badDays.length > DAYS_TOP && <button className="pd-more" onClick={() => setAllDays(!allDays)}>{allDays ? 'Thu gọn' : `Xem thêm ${badDays.length - DAYS_TOP} ngày`}</button>}
            </>}
          </div>

          <div>
            {/* lịch theo tuần */}
            <h3 className="pd-h">Lịch từng ngày</h3>
            <div className="pd-cal" role="table" aria-label="Lịch từng ngày">
              <div className="pd-cal-h" role="row">{WD_MON.map((d) => <span key={d} role="columnheader">{d}</span>)}</div>
              {cal.map((row) => <div key={row[0].k} role="row">{row.map(({ k, m }) => { const c = m && calOf(m); return <span key={k} role="cell"
                className={!m ? 'out' : BAD_DAY.has(c) ? 'bad' : ''} title={m ? `${day(k)} · ${CAL[c]}${m.late ? ` (đăng ký lúc ${m.late})` : ''}${m.works || m.choice ? ` · giờ ăn ${time(m.slot)}` : ''}${m.at ? ` · nhận ${m.at}` : ''}` : undefined}>
                <b>{Number(k.slice(8))}</b>{m && <i className={'tm-c-' + c} />}</span>; })}</div>)}
            </div>
            <p className="pd-key">{calCount.map(([k, n]) => <span key={k} className={BAD_DAY.has(k) ? 'bad' : ''}><i className={'tm-c-' + k} />{CAL[k]}<b>{n}</b></span>)}</p>

            {/* 13 ngày tới */}
            {next && <>
              <h3 className="pd-h">13 ngày tới</h3>
              {nextMiss.length ? <div className="pd-next bad"><b>{nextMiss.length}<small>/{nextWork.length}</small></b><div><span>ngày đi làm chưa đăng ký</span>
                <p>{nextMiss.map((m) => <em key={m.date}>{day(m.date)}</em>)}</p></div></div>
                : <div className="pd-next"><Icon d={I.check} size={16} w={3} /><span>Đã đăng ký đủ {nextWork.length} ngày đi làm</span></div>}
            </>}

            {/* 4 tuần gần nhất */}
            <h3 className="pd-h">4 tuần gần nhất</h3>
            {!weeks ? <div className="empty">Đang tải…</div> : <table className="pd-tbl pd-wk">
              <thead><tr><th />{weeks.map((w) => <th key={w.from}>{ddmm(fromKey(w.from))}</th>)}</tr></thead>
              <tbody>{['skip', 'walk', 'miss'].map((k) => <tr key={k} className={isBad.has(k) ? 'bad' : ''}><th>{SHORT[k]}</th>
                {weeks.map((w) => <td key={w.from} className={w.a[k] >= 2 ? 'hi' : w.a[k] ? '' : 'z'} title={`${w.a[k]} trong ${ODD_KINDS[k][1](w.a)} ${ODD_KINDS[k][2]}`}>{nz(w.a[k])}</td>)}</tr>)}</tbody>
            </table>}
          </div>
        </div>
      </div>
    </div>
  </div>, document.body);
}
