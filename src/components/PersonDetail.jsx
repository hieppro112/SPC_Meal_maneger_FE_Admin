import { useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, I } from './Icon';
import { useDialog } from '../utils/useDialog';
import { ODD, ODD_KINDS, blank, addMeal, pctText } from '../utils/mealStats';
import { WD, ddmm, fromKey, addDays, keyOf } from '../utils/date';

/** Tên ngắn từng loại + việc nên làm (1 câu) */
const NAME = { skip: 'Đăng ký mà không ăn', walk: 'Không đăng ký mà ăn', miss: 'Có OT mà chưa đăng ký ăn' };
const SHORT = { skip: 'Không ăn', walk: 'Không ĐK mà ăn', miss: 'Chưa ĐK' };
const DO = { skip: 'Nhắc hủy đăng ký từ hôm trước nếu không ăn — suất đã đăng ký bếp vẫn nấu.', walk: 'Nhắc đăng ký trước — không đăng ký thì chỉ nhận Bánh ngọt, và bếp nấu theo số đăng ký nên dễ thiếu bánh.', miss: 'Hỏi lý do (quên hay không ăn ở công ty), đăng ký giúp các ngày tới.' };
/** Trạng thái 1 ngày: tên ngắn (ô lịch, chú thích); ngày tới đã đăng ký thì theo món */
const CAL = { ate: 'Đã ăn', skip: 'Không ăn', wait: 'Chưa nhận', walk: 'Không ĐK mà ăn', late: 'ĐK bất thường', main: 'ĐK món chính', banh: 'ĐK bánh ngọt', none: 'Có OT chưa ĐK', off: 'Không có OT' };
const BAD_DAY = new Set(['skip', 'walk', 'none', 'late']);
const DISH = { main: 'Món chính', banh: 'Bánh ngọt' };
const calOf = (m) => (m.st === 'reg' ? m.choice : m.late && m.st !== 'skip' ? 'late' : m.st);   // đăng ký bất thường (sau giờ chốt sổ) tô riêng
const WEEKS = 4;
const DOT = new Set(['ate', 'skip', 'walk', 'none', 'late', 'wait']);   // ô tóm tắt có chấm màu (cùng màu ô ngày)
const BAD_SUM = new Set(['skip', 'walk', 'none']);
const WD_MON = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
/** Đếm theo nhãn → [[nhãn, số lần]] nhiều nhất trước */
const countBy = (list, key) => [...list.reduce((g, m) => g.set(key(m), (g.get(key(m)) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
/** Thứ 2 của tuần chứa ngày k */
const mondayOf = (k) => { const d = fromKey(k); return addDays(d, -((d.getDay() + 6) % 7)); };

/**
 * CHI TIẾT 1 NHÂN VIÊN (bấm 1 dòng ở bảng nhân viên) — đọc từ trên xuống:
 *  1. TÓM TẮT 1 dòng bằng số đếm (đi làm · có OT · đăng ký · đã ăn · không ăn · không ĐK mà ăn · chưa ĐK)
 *  2. VIỆC CẦN LÀM: mỗi vấn đề 1 khối (số lần, hay vào lúc nào, 4 tuần qua, nên làm gì) + 13 ngày tới còn thiếu đăng ký không
 *  3. TỪNG NGÀY: lịch theo tuần, mỗi ô ghi tình trạng + giờ (ngày có vấn đề nền cam)
 * Props:
 *  p = { code, name, dept, shiftName, a: { ...số đã cộng, list: suất[] } } (theo bộ lọc đang xem) · when = tên khoảng đó
 *  judge(kind, a) = so với mốc → dạng facts() { kind, n, of, unit, rate, avg, ratio } — mốc chỉ dùng để quyết định có phải vấn đề không, không hiện ra (đã bỏ chữ "TB công ty")
 *  over = gấp bao nhiêu lần mốc mới tính là vấn đề (màn nhóm: 1 = vượt mục tiêu · màn công ty: ODD.times)
 *  hist = api.getReport 28 ngày đã qua (null = đang tải) · keep(p, m, true) = suất thuộc ca / giờ ăn đang lọc
 *  next = suất 13 ngày tới của người này (null = không có số liệu) · slotOf = { key: { time } } · day(k) = ngày ngắn
 */
export default function PersonDetail({ p, when, future, judge, over, hist, keep, next, slotOf, day, onClose }) {
  const box = useRef(null);
  useDialog(box, onClose);
  const a = p.a, kinds = future ? ['miss'] : ['skip', 'walk', 'miss'];
  const time = (k) => slotOf[k]?.time || '';

  /* vấn đề: từ ODD.min lần, cao hơn mốc (và gấp `over` lần) — không ĐK mà ăn trước (dễ làm thiếu suất), rồi nặng → nhẹ */
  const f = Object.fromEntries(['skip', 'walk', 'miss'].map((k) => [k, judge(k, a)]));
  const bad = kinds.map((k) => f[k]).filter((x) => x.n >= ODD.min && x.rate > x.avg && x.ratio >= over).sort((x, y) => (y.kind === 'walk') - (x.kind === 'walk') || y.ratio - x.ratio);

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
  const badDays = a.list.filter((m) => BAD_DAY.has(calOf(m)));
  /* 1 dòng chữ phụ của ô ngày: giờ nhận / món / giờ ăn */
  const detail = (m, c) => (c === 'ate' ? `nhận ${m.at}${m.choice === 'banh' ? ' · bánh' : ''}` : c === 'late' ? `ĐK lúc ${m.late}${m.at ? ` · nhận ${m.at}` : ''}`
    : c === 'walk' ? `nhận ${m.at}` : c === 'skip' ? `${DISH[m.choice]} · ${time(m.slot)}` : c === 'off' ? '' : time(m.slot) ? `giờ ăn ${time(m.slot)}` : '');
  /* dòng tóm tắt: [loại, tên, số, chữ phụ] */
  const sumItems = [['duty', 'Đi làm', a.duty, `có OT ${a.working}${a.offReg ? ` · không OT mà ĐK ${a.offReg}` : ''}`], ['reg', 'Đăng ký', a.reg, `Chính ${a.main} · Bánh ${a.banh}`],
    ...(!future ? [['ate', 'Đã ăn', a.ate], ['skip', 'Không ăn', a.skip], ['walk', 'Không ĐK mà ăn', a.walk]] : []), ['none', 'Chưa ĐK', a.miss],
    ...(a.late ? [['late', 'Bất thường', a.late, 'ĐK sau giờ chốt']] : []), ...(a.wait ? [['wait', 'Chưa nhận', a.wait]] : [])];

  const nextWork = next ? next.filter((m) => m.works) : [], nextMiss = nextWork.filter((m) => !m.choice);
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
        {/* 1. tóm tắt: số đếm, không dùng % (vài suất mà ra % dễ hiểu sai) */}
        <div className="pd-sum" aria-label="Tóm tắt">
          <span className="pd-sum-t">{a.list.length} ngày</span>
          {sumItems.map(([k, n, v, sub]) => <span key={k} className={'pd-s' + (BAD_SUM.has(k) && v ? ' bad' : '') + (v ? '' : ' z')}>
            {DOT.has(k) && <i className={'tm-c-' + k} />}{n}<b>{v}</b>{sub && <small>{sub}</small>}</span>)}
        </div>

        {/* 2. việc cần làm: mỗi vấn đề 1 khối (số lần · hay vào lúc nào · 4 tuần qua · nên làm gì) + 13 ngày tới */}
        <h3 className="pd-h">Việc cần làm{bad.length > 0 && <small>{bad.length} vấn đề</small>}</h3>
        {!bad.length ? <div className="pd-fine"><Icon d={I.check} size={18} w={3} /><div><b>Không có vấn đề cần nhắc</b><span>
          {kinds.some((k) => a[k]) ? `Có ${kinds.filter((k) => a[k]).map((k) => `${a[k]} lần ${SHORT[k].toLowerCase()}`).join(', ')} — còn ít, chưa vượt mốc.` : 'Đăng ký và ăn đều đặn trong khoảng này.'}</span></div></div>
          : bad.map((x, i) => { const high = x.ratio >= over * ODD.timesHigh; return <article key={x.kind} className={'pd-issue' + (high ? ' high' : '')}>
            <header><span className="pd-no">{i + 1}</span><h4>{NAME[x.kind]}</h4>{high && <em>Mức cao</em>}
              <b className="pd-n">{x.n}<small>/ {x.of} {x.unit}</small></b><strong>{pctText(x.rate)}</strong></header>
            <p className="pd-why"><span><small>Hay vào</small>{habitOf(x.kind)}</span><span><small>4 tuần qua</small>{trendOf(x.kind) || 'Đang tải…'}</span></p>
            <p className="pd-do"><Icon d={I.check} size={14} w={3} />{DO[x.kind]}</p>
          </article>; })}
        {next && (nextMiss.length ? <div className="pd-next bad"><b>{nextMiss.length}<small>/{nextWork.length}</small></b><div><span>ngày có OT chưa đăng ký ăn trong 13 ngày tới</span>
          <p>{nextMiss.map((m) => <em key={m.date}>{day(m.date)}</em>)}</p></div></div>
          : <div className="pd-next"><Icon d={I.check} size={16} w={3} /><span>13 ngày tới: đã đăng ký đủ {nextWork.length} ngày có OT</span></div>)}

        {/* 3. từng ngày: lịch theo tuần, mỗi ô ghi chữ (tình trạng + giờ) — gộp lịch và bảng "ngày có vấn đề" làm một */}
        <h3 className="pd-h">Từng ngày{badDays.length > 0 && <small>{badDays.length} ngày có vấn đề</small>}</h3>
        <div className="pd-days" role="table" aria-label="Từng ngày">
          <div className="pd-days-h" role="row">{WD_MON.map((d) => <span key={d} role="columnheader">{d}</span>)}</div>
          {cal.map((row) => <div key={row[0].k} role="row">{row.map(({ k, m }) => {
            if (!m) return <span key={k} role="cell" className="pd-d out"><b>{ddmm(fromKey(k))}</b></span>;
            const c = calOf(m);
            return <span key={k} role="cell" className={'pd-d c-' + c + (BAD_DAY.has(c) ? ' bad' : '')}
              title={`${day(k)} · ${CAL[c]}${m.late ? ` (đăng ký lúc ${m.late})` : ''}${m.works || m.choice ? ` · giờ ăn ${time(m.slot)}` : ''}${m.at ? ` · nhận ${m.at}` : ''}`}>
              <i className={'tm-c-' + c} /><b>{ddmm(fromKey(k))}</b><em>{CAL[c]}</em><small>{detail(m, c) || '\u00a0'}</small></span>;
          })}</div>)}
        </div>
      </div>
    </div>
  </div>, document.body);
}
