import { useEffect, useMemo, useState } from 'react';
import { Icon, I } from './Icon';
import { ST_NAME, byName, nz, sumOf } from '../utils/mealStats';
import SortIcon from './SortIcon';
import { downloadCsv } from '../utils/csv';

const PAGE = 50;   // số người mỗi trang
const NO_FLT = { plant: '', section: '', dept: '', shift: '' };
/** đơn vị khi cộng lại của từng tab: suất ăn hay lượt có OT */
const UNIT = { skip: 'suất', walk: 'suất', late: 'suất', wait: 'suất', miss: 'lượt', offReg: 'lượt' };
const CH_NAME = { main: 'Món chính', banh: 'Bánh ngọt' };
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const status = (m) => ({
  ate: <span className="ts-t got">Đã ăn {m.at}</span>, skip: <span className="ts-t skip">{ST_NAME.skip}</span>,
  wait: <span className="ts-t wait">Chưa nhận</span>, walk: <span className="ts-t walk">{ST_NAME.walk} · {m.at}</span>,
  reg: <span className="ts-t got">Đã đăng ký</span>, none: <span className="ts-t off">Chưa đăng ký</span> }[m.st] || null);
/** như statusOf nhưng là chữ thường (để xuất Excel) */
const statusText = (m) => ({ ate: `Đã ăn ${m.at}`, skip: ST_NAME.skip, wait: 'Chưa nhận', walk: `${ST_NAME.walk} · ${m.at}`, reg: 'Đã đăng ký', none: 'Chưa đăng ký', off: 'Không có OT' }[m.st] || '')
  + (m.choice && m.late ? ` · ĐK bất thường lúc ${m.late}` : '');
/** Trạng thái 1 ngày + ghi chú đăng ký bất thường (đăng ký sau giờ chốt sổ, chỉ Bánh ngọt) */
const statusOf = (m) => <>{status(m)}{m.choice && m.late && <span className="dkbt-at"> · ĐK bất thường lúc {m.late}</span>}</>;
const LATE_TIP = 'Đăng ký bất thường: đăng ký sau giờ chốt sổ, vẫn được ăn nhưng chỉ Bánh ngọt';
/** Ô lịch từng ngày (màn nhóm): lớp màu + tên. Ngày tới đã đăng ký thì tô theo món */
const CAL = { ate: ST_NAME.ate, skip: ST_NAME.skip, wait: ST_NAME.wait, walk: ST_NAME.walk, late: 'Đăng ký bất thường (sau giờ chốt sổ)', main: 'Đã đăng ký · Món chính', banh: 'Đã đăng ký · Bánh ngọt', none: 'Có OT · chưa đăng ký ăn', off: 'Không có OT' };
const calOf = (m) => (m.st === 'reg' ? m.choice : m.late && m.st !== 'skip' ? 'late' : m.st);   // đăng ký bất thường (sau giờ chốt sổ) tô riêng

/**
 * Danh sách nhân viên của màn Thống kê toàn công ty / Thống kê nhóm: tab theo loại, tìm tên / MSNV, mỗi trang PAGE người.
 *  persons = [{ code, name, plant, dept, shiftName, a: { ...số đã cộng, list: suất[], meal: suất cuối } }] (đã lọc)
 *  tot = tổng của persons · cmd = { tab, q, flt: { plant, dept }, sort } lệnh từ ngoài (bấm ô số / bấm dòng bất thường); object mới = làm lại
 *  onManual() = người dùng tự đổi tab / lọc cột (bảng tổng hợp bỏ tô ô vừa bấm)
 *  cal = thêm cột lịch từng ngày (màn nhóm, khi xem nhiều ngày) · onPick(p) = bấm 1 dòng → popup chi tiết nhân viên (PersonDetail)
 */
export default function PeopleList({ persons, tot, future, oneDay, slotOf, day, where, when, cmd, cal = false, onPick, onManual }) {
  const [tab, setTab] = useState('all');   // all | skip (đăng ký mà không ăn) | walk (không đăng ký mà ăn) | late (đăng ký bất thường) | wait | miss | offReg (không có OT nhưng vẫn đăng ký ăn)
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [flt, setFlt] = useState(NO_FLT);   // lọc ngay trên tiêu đề bảng: xưởng / tổ / ca
  const [sortBy, setSortBy] = useState(null); // bấm tiêu đề cột số: { k, dir: -1 lớn → nhỏ | 1 nhỏ → lớn } · null = thứ tự mặc định
  /* lệnh mới từ ngoài (bấm ô số bảng tổng hợp…): đặt lại tab, ô tìm, lọc cột, sắp xếp */
  useEffect(() => { if (cmd) { setTab(cmd.tab); setQ(cmd.q || ''); setFlt({ ...NO_FLT, ...cmd.flt }); setSortBy(cmd.sort ? { k: cmd.sort, dir: -1 } : null); } }, [cmd]);
  /* lựa chọn cho từng ô lọc (tổ: chỉ các tổ của xưởng đang chọn) · base = người sau khi lọc cột → tab đếm theo đó */
  const opts = useMemo(() => {
    const of = (get, keep = () => true) => [...new Set(persons.filter(keep).map(get))].sort(byName);
    const inPlant = (p) => !flt.plant || p.plant === flt.plant, inSec = (p) => inPlant(p) && (!flt.section || p.section === flt.section);
    return { plant: of((p) => p.plant), section: of((p) => p.section || '', inPlant).filter(Boolean), dept: of((p) => p.dept, inSec), shift: of((p) => p.shiftName) };
  }, [persons, flt.plant, flt.section]);
  const base = useMemo(() => persons.filter((p) => (!flt.plant || p.plant === flt.plant) && (!flt.section || p.section === flt.section) && (!flt.dept || p.dept === flt.dept) && (!flt.shift || p.shiftName === flt.shift)), [persons, flt]);
  const filtered = flt.plant || flt.section || flt.dept || flt.shift;

  const tabs = useMemo(() => [['all', 'Tất cả'], ...(future ? [] : [['skip', ST_NAME.skip], ['walk', ST_NAME.walk], ['late', ST_NAME.late], ['wait', ST_NAME.wait]]), ['miss', 'Có OT chưa ĐK ăn'], ['offReg', 'Không OT mà ĐK']]
    // c = số NGƯỜI có ít nhất 1 lần · m = số SUẤT / LƯỢT cộng lại (= số trên các ô số đầu trang)
    .map(([k, n]) => [k, n, k === 'all' ? base.length : base.filter((p) => p.a[k] > 0).length, k === 'all' ? 0 : base.reduce((t, p) => t + p.a[k], 0)])
    .filter(([k, , n]) => !['wait', 'offReg', 'late'].includes(k) || n > 0), [base, future]);
  const now = tabs.some(([k]) => k === tab) ? tab : 'all';
  const list = useMemo(() => {
    const s = fold(q);
    return base.filter((p) => (now === 'all' || p.a[now] > 0) && (!s || fold(p.name).includes(s) || p.code.includes(s)))
      .sort((a, b) => (sortBy ? (a.a[sortBy.k] - b.a[sortBy.k]) * sortBy.dir : 0)
        || (oneDay ? 0 : now === 'all' ? (b.a.skip + b.a.walk) - (a.a.skip + a.a.walk) : b.a[now] - a.a[now])
        || byName(a.plant, b.plant) || byName(a.section || '', b.section || '') || byName(a.dept, b.dept) || byName(a.name, b.name));
  }, [base, now, q, oneDay, sortBy]);
  /* dòng Tổng: cộng mọi người đang xem (đúng tab + lọc cột + ô tìm), kể cả các trang khác */
  const sum = useMemo(() => sumOf(list.map((p) => p.a)), [list]);
  /* cột cần xem = cột của tab đang mở (vd. tab Chưa đăng ký → cột Chưa ĐK); tab Tất cả → cột đang sắp xếp · tô nổi cả cột */
  const focus = now !== 'all' ? now : sortBy?.k;
  /* CÁC CỘT SỐ, gom nhóm giống bảng tổng hợp: Tăng ca → Suất đăng ký → Nhận suất → Không ĐK mà ăn. Tiêu đề, dòng, dòng Tổng, Excel đều lấy từ đây
   * k = số trong p.a · xls = tên đầy đủ khi xuất Excel · th = màu tiêu đề · n = màu số khi > 0 · nhóm không có name = 1 cột đứng riêng */
  const groups = [
    { name: 'Tăng ca (OT)', cls: '', tip: 'Chỉ người có OT mới có suất ăn', cols: [{ k: 'working', name: 'Có OT' },
      { k: 'miss', name: 'Chưa ĐK ăn', xls: 'Có OT chưa ĐK ăn', n: 'w', tip: 'Có OT mà chưa đăng ký suất ăn' },
      ...(tot.offReg > 0 ? [{ k: 'offReg', name: 'Không OT mà ĐK', tip: 'Hôm đó chưa có lịch OT nhưng vẫn đăng ký suất ăn' }] : [])] },
    { name: 'Suất đăng ký', cls: 'gl', cols: [{ k: 'main', name: 'Chính', xls: 'ĐK Chính' }, { k: 'banh', name: 'Bánh', xls: 'ĐK Bánh' }, { k: 'reg', name: 'Tổng', xls: 'ĐK Tổng', n: 'b', tip: 'Chính + Bánh' },
      ...(!future ? [{ k: 'late', name: 'ĐK bất thường', th: 'dkbt-h', n: 'dkbt-n', tip: LATE_TIP + ' · đã nằm trong cột Bánh và Tổng' }] : [])] },
    ...(!future ? [
      { name: 'Nhận suất đã đăng ký', cls: '', cols: [{ k: 'ate', name: 'Đã ăn' }, { k: 'skip', name: 'Không ăn', xls: 'ĐK không ăn', th: 'c-skip', n: 'c-skip', tip: 'Đã đăng ký mà không đến ăn' },
        ...(tot.wait > 0 ? [{ k: 'wait', name: 'Chưa nhận', xls: 'Hôm nay chưa nhận', tip: 'Hôm nay chưa đến nhận suất' }] : [])] },
      { cls: '', cols: [{ k: 'walk', name: 'Không ĐK mà ăn', th: 'c-walk', n: 'c-walk' }] }] : []),
  ];
  const cols = groups.flatMap((g) => g.cols);
  const hd = (c, cls) => ({ k: c.k, title: c.tip, className: [cls, c.th].filter(Boolean).join(' '), children: c.name });
  const numCells = (a, lateTip) => groups.flatMap((g) => g.cols.map((c, i) => <td key={c.k} className={fc(c.k, [!i && 'gs', g.cls, a[c.k] ? c.n : 'z'].filter(Boolean).join(' '))} title={c.k === 'late' ? lateTip : undefined}>{nz(a[c.k])}</td>));
  const fc = (k, c = '') => (k === focus ? c + ' pl-on' : c);
  /* tiêu đề cột số bấm được để sắp xếp: lần 1 lớn → nhỏ, lần 2 nhỏ → lớn, lần 3 về mặc định */
  const Sh = ({ k, children, className = '', title, rowSpan }) => {
    const on = sortBy?.k === k;
    return <th rowSpan={rowSpan} className={fc(k, className + ' pl-sh' + (on ? ' on' : ''))} aria-sort={on ? (sortBy.dir < 0 ? 'descending' : 'ascending') : undefined}>
      <button className="tt-sort" onClick={() => setSortBy(!on ? { k, dir: -1 } : sortBy.dir < 0 ? { k, dir: 1 } : null)}
        title={`${title ? title + ' · ' : ''}Bấm để xếp ${!on ? 'lớn → nhỏ' : sortBy.dir < 0 ? 'nhỏ → lớn' : 'về thứ tự mặc định'}`}>
        <span>{children}</span><SortIcon dir={on ? sortBy.dir : 0} /></button></th>;
  };
  /* tiêu đề cột chữ có ô lọc: chọn 1 giá trị để chỉ xem dòng đó */
  const Fh = ({ k, name, cls = '' }) => <th className={'l pl-fh' + cls + (flt[k] ? ' on' : '')}>
    <select value={flt[k]} aria-label={`Lọc theo ${name.toLowerCase()}`} title={`Lọc theo ${name.toLowerCase()}`}
      onChange={(e) => { onManual?.(); setFlt((x) => ({ ...x, [k]: e.target.value, ...(k === 'plant' && { section: '', dept: '' }), ...(k === 'section' && { dept: '' }) })); }}>
      <option value="">{name}: tất cả</option>{opts[k].map((v) => <option key={v} value={v}>{v}</option>)}</select></th>;
  useEffect(() => { setPage(0); }, [list]);
  /* xuất Excel: đúng danh sách đang xem (tab + lọc cột + tìm + sắp xếp), mọi trang, đúng các cột đang hiện */
  const exportCsv = () => {
    const tabName = tabs.find(([k]) => k === now)[1];
    const nums = cols.map((c) => [c.k, c.xls || c.name]);
    const scope = [where, flt.plant, flt.section, flt.dept, flt.shift].filter(Boolean).join(' · ');
    downloadCsv(`Nhân viên ${tabName} ${when}`, [
      [`Nhân viên · ${tabName} · ${scope} · ${when}`], [],
      ['MSNV', 'Họ tên', 'Xưởng', 'Bộ phận', 'Tổ', 'Ca', ...(oneDay ? ['Giờ ăn', 'Món', 'Trạng thái'] : nums.map(([, n]) => n))],
      ...list.map((p) => [p.code, p.name, p.plant, p.section || '', p.dept, p.shiftName,
        ...(oneDay ? [slotOf[p.a.meal.slot]?.time || '', CH_NAME[p.a.meal.choice] || '', statusText(p.a.meal)] : nums.map(([k]) => p.a[k]))]),
      ...(!oneDay && list.length > 1 ? [['', `Tổng ${list.length} người`, '', '', '', '', ...nums.map(([k]) => sum[k])]] : []),
    ]);
  };

  const pages = Math.max(1, Math.ceil(list.length / PAGE)), at = Math.min(page, pages - 1), from = at * PAGE;
  const strip = cal && !oneDay, showDays = !strip && !oneDay && ['skip', 'walk', 'offReg', 'late'].includes(now);
  const calKeys = useMemo(() => (strip ? Object.keys(CAL).filter((k) => persons.some((p) => p.a.list.some((m) => calOf(m) === k))) : []), [strip, persons]);
  return (
    <div className="rcard" id="ov-list">
      <div className="ov-head">
        <h3>Nhân viên<small>{where} · {when}{onPick && ' · bấm 1 dòng để xem chi tiết'}</small></h3>
        <div className="seg" role="group" aria-label="Lọc danh sách">
          {tabs.map(([k, n, c, m]) => <button key={k} aria-pressed={now === k} title={`${c} người${k !== 'all' ? ` · cộng ${m} ${UNIT[k]}` : ''}${k === 'offReg' ? ' · hôm đó chưa có lịch OT nhưng vẫn đăng ký suất ăn' : k === 'late' ? ' · ' + LATE_TIP : ''}`} onClick={() => { setTab(k); onManual?.(); }}>{n}<i className="n">{c} người</i></button>)}
        </div>
        <label className={'tsearch r' + (q ? ' on' : '')}><Icon d={I.search} size={15} w={2.6} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / MSNV" aria-label="Tìm nhân viên" autoComplete="off" /></label>
        <button className="btn sm pl-xls" onClick={exportCsv} disabled={!list.length} title={`Tải ${list.length} người đang xem (mọi trang, đúng tab và bộ lọc) ra file Excel`}><Icon d={I.dl} size={15} w={2.6} />Xuất Excel</button>
        {pages > 1 && <div className="ov-page" role="group" aria-label="Trang">
          <button className="btn sm" disabled={at === 0} onClick={() => setPage(at - 1)}>‹ Trước</button>
          <span><b>{from + 1}–{Math.min(from + PAGE, list.length)}</b> / {list.length} người</span>
          <button className="btn sm" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Sau ›</button>
        </div>}
        {now !== 'all' && (() => { const t = tabs.find(([k]) => k === now); return t && <p className="pl-sum"><b>{t[2]} người</b> · cộng <b>{t[3]} {UNIT[now]}</b> {t[1].toLowerCase()} <small>(số {UNIT[now]} = số trên ô ở đầu trang; 1 người có thể nhiều {UNIT[now]})</small></p>; })()}
        {filtered && <button className="btn sm" onClick={() => { setFlt(NO_FLT); onManual?.(); }}><Icon d={I.x} size={14} w={3} />Bỏ lọc bảng</button>}
        {calKeys.length > 0 && <p className="tm-calkey">Ô lịch:{calKeys.map((k) => <span key={k}><i className={'tm-c-' + k} />{CAL[k]}</span>)}</p>}
      </div>
      <div className="rtw ov-list" key={at}><table className="rtbl grid tt-tbl pl-tbl">
        {/* 2 hàng tiêu đề, cùng nhóm + cùng màu với bảng tổng hợp phía trên */}
        <thead>
          <tr><th rowSpan="2" className="l">Nhân viên</th><th colSpan="4" className="grp gs">Nơi làm việc · chọn để lọc</th>
            {oneDay ? <th colSpan="3" className="grp gs gl">Suất ăn</th>
              : groups.map((g) => (g.name ? <th key={g.name} colSpan={g.cols.length} className={'grp gs ' + g.cls} title={g.tip}>{g.name}</th> : <Sh key={g.cols[0].k} {...hd(g.cols[0], 'gs')} rowSpan="2" />))}
            {!oneDay && showDays && <th rowSpan="2" className="l gs">Những ngày đó</th>}{!oneDay && strip && <th rowSpan="2" className="l gs">Từng ngày</th>}</tr>
          <tr><Fh k="plant" name="Xưởng" cls=" gs" /><Fh k="section" name="Bộ phận" /><Fh k="dept" name="Tổ" /><Fh k="shift" name="Ca" />
            {oneDay ? <><th className="l gs gl">Giờ ăn</th><th className="l gl">Món</th><th className="l gl">Trạng thái</th></>
              : groups.filter((g) => g.name).flatMap((g) => g.cols.map((c, i) => <Sh key={c.k} {...hd(c, (i ? '' : 'gs ') + g.cls)} />))}</tr>
        </thead>
        <tbody>
          {list.slice(from, from + PAGE).map((p) => { const m = p.a.meal; return <tr key={p.code} className={onPick ? 'pick' : undefined} onClick={onPick ? () => onPick(p) : undefined} title={onPick ? 'Bấm để xem chi tiết' : undefined}>
            <td className="l">{onPick ? <button className="ov-pick"><b>{p.name}</b></button> : <b>{p.name}</b>}<small>{p.code}</small></td><td className="l gs">{p.plant}</td><td className="l">{p.section}</td><td className="l">{p.dept}</td><td className="l">{p.shiftName}</td>
            {oneDay ? <><td className="l gs" title={slotOf[m.slot] ? undefined : 'Số giờ OT của người này chưa có trong bảng giờ ăn'}>{slotOf[m.slot]?.time || '–'}</td><td className="l">{CH_NAME[m.choice] || '–'}</td><td className="l">{statusOf(m)}</td></>
              : <>{numCells(p.a, p.a.late ? `${p.a.late} suất đăng ký sau giờ chốt sổ: ${p.a.list.filter((x) => x.choice && x.late).map((x) => `${day(x.date)} lúc ${x.late}`).join(', ')}` : undefined)}
                {showDays && <td className="l days gs">{p.a.list.filter((x) => (now === 'offReg' ? !x.works && x.choice : now === 'late' ? x.choice && x.late : x.st === now)).map((x) => day(x.date)).join(', ')}</td>}
                {strip && <td className="l gs"><span className={'tm-cal' + (p.a.list.length > 14 ? ' sm' : '')}>{p.a.list.map((x) => <i key={x.date} className={'tm-c-' + calOf(x)} title={`${day(x.date)}: ${CAL[calOf(x)]}${x.at ? ' · ' + x.at : ''}`} />)}</span></td>}</>}
          </tr>; })}
          {!list.length && <tr><td colSpan="20" className="l"><div className="empty">Không có nhân viên nào{filtered ? ' khớp bộ lọc của bảng' : ''}.</div></td></tr>}
        </tbody>
        {list.length > 1 && <tfoot><tr><td className="l" colSpan="5">Tổng<small>{pages > 1 ? `cả ${list.length} người, mọi trang` : `${list.length} người`}</small></td>
          {oneDay ? <><td /><td className="l">{sum.main} chính · {sum.banh} bánh</td><td /></>
            : <>{numCells(sum)}{(showDays || strip) && <td />}</>}
        </tr></tfoot>}
      </table></div>
    </div>
  );
}
