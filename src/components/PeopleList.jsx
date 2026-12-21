import { useEffect, useMemo, useState } from 'react';
import { Icon, I } from './Icon';
import { ST_NAME, byName, nz } from '../utils/mealStats';

const PAGE = 50;   // số người mỗi trang
/** đơn vị khi cộng lại của từng tab: suất ăn hay lượt đi làm */
const UNIT = { skip: 'suất', walk: 'suất', late: 'suất', wait: 'suất', miss: 'lượt', offReg: 'lượt' };
const CH_NAME = { main: 'Món chính', banh: 'Bánh ngọt' };
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const status = (m) => ({
  ate: <span className="ts-t got">Đã ăn {m.at}</span>, skip: <span className="ts-t skip">{ST_NAME.skip}</span>,
  wait: <span className="ts-t wait">Chưa nhận</span>, walk: <span className="ts-t walk">{ST_NAME.walk} · {m.at}</span>,
  reg: <span className="ts-t got">Đã đăng ký</span>, none: <span className="ts-t off">Chưa đăng ký</span> }[m.st] || null);
/** Trạng thái 1 ngày + ghi chú đăng ký bất thường (đăng ký sau giờ chốt sổ, chỉ Bánh ngọt) */
const statusOf = (m) => <>{status(m)}{m.choice && m.late && <span className="dkbt-at"> · ĐK bất thường lúc {m.late}</span>}</>;
const LATE_TIP = 'Đăng ký bất thường: đăng ký sau giờ chốt sổ, vẫn được ăn nhưng chỉ Bánh ngọt';
/** Ô lịch từng ngày (màn nhóm): lớp màu + tên. Ngày tới đã đăng ký thì tô theo món */
const CAL = { ate: ST_NAME.ate, skip: ST_NAME.skip, wait: ST_NAME.wait, walk: ST_NAME.walk, late: 'Đăng ký bất thường (sau giờ chốt sổ)', main: 'Đã đăng ký · Món chính', banh: 'Đã đăng ký · Bánh ngọt', none: 'Đi làm · chưa đăng ký', off: 'Ngày nghỉ' };
const calOf = (m) => (m.st === 'reg' ? m.choice : m.late && m.st !== 'skip' ? 'late' : m.st);   // đăng ký bất thường (sau giờ chốt sổ) tô riêng

/**
 * Danh sách nhân viên của màn Thống kê toàn công ty / Thống kê nhóm: tab theo loại, tìm tên / MSNV, mỗi trang PAGE người.
 *  persons = [{ code, name, plant, dept, shiftName, a: { ...số đã cộng, list: suất[], meal: suất cuối } }] (đã lọc)
 *  tot = tổng của persons · cmd = { tab, q } lệnh từ ngoài (bấm ô số / bấm dòng bất thường); object mới = làm lại
 *  cal = thêm cột lịch từng ngày (màn nhóm, khi xem nhiều ngày) · onPick(p) = bấm 1 dòng → popup chi tiết nhân viên (PersonDetail)
 */
export default function PeopleList({ persons, tot, future, oneDay, slotOf, day, where, when, cmd, cal = false, onPick }) {
  const [tab, setTab] = useState('all');   // all | skip (đăng ký mà không ăn) | walk (không đăng ký mà ăn) | late (đăng ký bất thường) | wait | miss | offReg (ngày nghỉ theo ca nhưng có lịch đi làm nên đăng ký)
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => { if (cmd) { setTab(cmd.tab); setQ(cmd.q || ''); } }, [cmd]);

  const tabs = useMemo(() => [['all', 'Tất cả'], ...(future ? [] : [['skip', ST_NAME.skip], ['walk', ST_NAME.walk], ['late', ST_NAME.late], ['wait', ST_NAME.wait]]), ['miss', 'Chưa đăng ký'], ['offReg', 'Đi làm ngày nghỉ']]
    // c = số NGƯỜI có ít nhất 1 lần · m = số SUẤT / LƯỢT cộng lại (= số trên các ô số đầu trang)
    .map(([k, n]) => [k, n, k === 'all' ? persons.length : persons.filter((p) => p.a[k] > 0).length, k === 'all' ? 0 : persons.reduce((t, p) => t + p.a[k], 0)])
    .filter(([k, , n]) => !['wait', 'offReg', 'late'].includes(k) || n > 0), [persons, future]);
  const now = tabs.some(([k]) => k === tab) ? tab : 'all';
  const list = useMemo(() => {
    const s = fold(q);
    return persons.filter((p) => (now === 'all' || p.a[now] > 0) && (!s || fold(p.name).includes(s) || p.code.includes(s)))
      .sort((a, b) => (oneDay ? 0 : now === 'all' ? (b.a.skip + b.a.walk) - (a.a.skip + a.a.walk) : b.a[now] - a.a[now])
        || byName(a.plant, b.plant) || byName(a.dept, b.dept) || byName(a.name, b.name));
  }, [persons, now, q, oneDay]);
  useEffect(() => { setPage(0); }, [list]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE)), at = Math.min(page, pages - 1), from = at * PAGE;
  const strip = cal && !oneDay, showDays = !strip && !oneDay && ['skip', 'walk', 'offReg', 'late'].includes(now);
  const calKeys = useMemo(() => (strip ? Object.keys(CAL).filter((k) => persons.some((p) => p.a.list.some((m) => calOf(m) === k))) : []), [strip, persons]);
  return (
    <div className="rcard" id="ov-list">
      <div className="ov-head">
        <h3>Nhân viên<small>{where} · {when}{onPick && ' · bấm 1 dòng để xem chi tiết'}</small></h3>
        <div className="seg" role="group" aria-label="Lọc danh sách">
          {tabs.map(([k, n, c, m]) => <button key={k} aria-pressed={now === k} title={`${c} người${k !== 'all' ? ` · cộng ${m} ${UNIT[k]}` : ''}${k === 'offReg' ? ' · ngày nghỉ theo ca nhưng có lịch đi làm nên đăng ký suất ăn' : k === 'late' ? ' · ' + LATE_TIP : ''}`} onClick={() => setTab(k)}>{n}<i className="n">{c} người</i></button>)}
        </div>
        <label className={'tsearch r' + (q ? ' on' : '')}><Icon d={I.search} size={15} w={2.6} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / MSNV" aria-label="Tìm nhân viên" autoComplete="off" /></label>
        {pages > 1 && <div className="ov-page" role="group" aria-label="Trang">
          <button className="btn sm" disabled={at === 0} onClick={() => setPage(at - 1)}>‹ Trước</button>
          <span><b>{from + 1}–{Math.min(from + PAGE, list.length)}</b> / {list.length} người</span>
          <button className="btn sm" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Sau ›</button>
        </div>}
        {now !== 'all' && (() => { const t = tabs.find(([k]) => k === now); return t && <p className="pl-sum"><b>{t[2]} người</b> · cộng <b>{t[3]} {UNIT[now]}</b> {t[1].toLowerCase()} <small>(số {UNIT[now]} = số trên ô ở đầu trang; 1 người có thể nhiều {UNIT[now]})</small></p>; })()}
        {calKeys.length > 0 && <p className="tm-calkey">Ô lịch:{calKeys.map((k) => <span key={k}><i className={'tm-c-' + k} />{CAL[k]}</span>)}</p>}
      </div>
      <div className="rtw ov-list" key={at}><table className="rtbl grid">
        <thead><tr><th className="l">Nhân viên</th><th className="l">Xưởng</th><th className="l">Tổ / bộ phận</th><th className="l">Ca</th>
          {oneDay ? <><th className="l">Giờ ăn</th><th className="l">Món</th><th className="l">Trạng thái</th></>
            : <><th>Làm theo ca</th><th>Chính</th><th>Bánh</th>{!future && <><th className="dkbt-h" title={LATE_TIP}>ĐK bất thường</th><th>Đã ăn</th><th>ĐK không ăn</th>{tot.wait > 0 && <th>Hôm nay chưa nhận</th>}<th>Không ĐK mà ăn</th></>}<th>Chưa ĐK</th>{tot.offReg > 0 && <th>Làm ngày nghỉ</th>}{showDays && <th className="l">Những ngày đó</th>}{strip && <th className="l">Từng ngày</th>}</>}</tr></thead>
        <tbody>
          {list.slice(from, from + PAGE).map((p) => { const m = p.a.meal; return <tr key={p.code} className={onPick ? 'pick' : undefined} onClick={onPick ? () => onPick(p) : undefined} title={onPick ? 'Bấm để xem chi tiết' : undefined}>
            <td className="l">{onPick ? <button className="ov-pick"><b>{p.name}</b></button> : <b>{p.name}</b>}<small>{p.code}</small></td><td className="l">{p.plant}</td><td className="l">{p.dept}</td><td className="l">{p.shiftName}</td>
            {oneDay ? <><td className="l">{slotOf[m.slot].time}</td><td className="l">{CH_NAME[m.choice] || '–'}</td><td className="l">{statusOf(m)}</td></>
              : <><td>{nz(p.a.working)}</td><td>{nz(p.a.main)}</td><td>{nz(p.a.banh)}</td>
                {!future && <><td className={p.a.late ? 'dkbt-n' : 'z'} title={p.a.late ? `${p.a.late} suất đăng ký sau giờ chốt sổ: ${p.a.list.filter((x) => x.choice && x.late).map((x) => `${day(x.date)} lúc ${x.late}`).join(', ')}` : undefined}>{nz(p.a.late)}</td><td>{nz(p.a.ate)}</td><td className={p.a.skip ? 'w' : 'z'}>{nz(p.a.skip)}</td>{tot.wait > 0 && <td className={p.a.wait ? '' : 'z'}>{nz(p.a.wait)}</td>}<td className={p.a.walk ? 'b' : 'z'}>{nz(p.a.walk)}</td></>}<td className={p.a.miss ? '' : 'z'}>{nz(p.a.miss)}</td>{tot.offReg > 0 && <td className={p.a.offReg ? '' : 'z'}>{nz(p.a.offReg)}</td>}
                {showDays && <td className="l days">{p.a.list.filter((x) => (now === 'offReg' ? !x.works && x.choice : now === 'late' ? x.choice && x.late : x.st === now)).map((x) => day(x.date)).join(', ')}</td>}
                {strip && <td className="l"><span className={'tm-cal' + (p.a.list.length > 14 ? ' sm' : '')}>{p.a.list.map((x) => <i key={x.date} className={'tm-c-' + calOf(x)} title={`${day(x.date)}: ${CAL[calOf(x)]}${x.at ? ' · ' + x.at : ''}`} />)}</span></td>}</>}
          </tr>; })}
          {!list.length && <tr><td colSpan="13" className="l"><div className="empty">Không có nhân viên nào.</div></td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}
