import { useEffect, useMemo, useState } from 'react';
import { Icon, I } from './Icon';
import { ST_NAME, byName } from '../utils/mealStats';

const PAGE = 50;   // số người mỗi trang
const CH_NAME = { main: 'Món chính', banh: 'Bánh ngọt' };
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const status = (m) => ({
  ate: <span className="ts-t got">Đã ăn {m.at}</span>, skip: <span className="ts-t skip">{ST_NAME.skip}</span>,
  wait: <span className="ts-t wait">Chưa nhận</span>, walk: <span className="ts-t walk">{ST_NAME.walk} · {m.at}</span>,
  reg: <span className="ts-t got">Đã đăng ký</span>, none: <span className="ts-t off">Chưa đăng ký</span> }[m.st] || null);

/**
 * Danh sách nhân viên của màn Thống kê toàn công ty: tab theo loại, tìm tên / MSNV, mỗi trang PAGE người.
 *  persons = [{ code, name, plant, dept, shiftName, a: { ...số đã cộng, list: suất[], meal: suất cuối } }] (đã lọc)
 *  tot = tổng của persons · cmd = { tab, q } lệnh từ ngoài (bấm ô số / bấm dòng bất thường); object mới = làm lại
 */
export default function PeopleList({ persons, tot, future, oneDay, slotOf, day, where, when, cmd }) {
  const [tab, setTab] = useState('all');   // all | skip (đăng ký mà không ăn) | walk (không đăng ký mà ăn) | wait | miss | offReg (ngày nghỉ theo ca nhưng có lịch đi làm nên đăng ký)
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => { if (cmd) { setTab(cmd.tab); setQ(cmd.q || ''); } }, [cmd]);

  const tabs = useMemo(() => [['all', 'Tất cả'], ...(future ? [] : [['skip', ST_NAME.skip], ['walk', ST_NAME.walk], ['wait', ST_NAME.wait]]), ['miss', 'Chưa đăng ký'], ['offReg', 'Đi làm ngày nghỉ']]
    .map(([k, n]) => [k, n, k === 'all' ? persons.length : persons.filter((p) => p.a[k] > 0).length])
    .filter(([k, , n]) => (k !== 'wait' && k !== 'offReg') || n > 0), [persons, future]);
  const now = tabs.some(([k]) => k === tab) ? tab : 'all';
  const list = useMemo(() => {
    const s = fold(q);
    return persons.filter((p) => (now === 'all' || p.a[now] > 0) && (!s || fold(p.name).includes(s) || p.code.includes(s)))
      .sort((a, b) => (oneDay ? 0 : now === 'all' ? (b.a.skip + b.a.walk) - (a.a.skip + a.a.walk) : b.a[now] - a.a[now])
        || byName(a.plant, b.plant) || byName(a.dept, b.dept) || byName(a.name, b.name));
  }, [persons, now, q, oneDay]);
  useEffect(() => { setPage(0); }, [list]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE)), at = Math.min(page, pages - 1), from = at * PAGE;
  const showDays = !oneDay && ['skip', 'walk', 'offReg'].includes(now);
  return (
    <div className="rcard" id="ov-list">
      <div className="ov-head">
        <h3>Nhân viên<small>{where} · {when}</small></h3>
        <div className="seg" role="group" aria-label="Lọc danh sách">
          {tabs.map(([k, n, c]) => <button key={k} aria-pressed={now === k} title={k === 'offReg' ? 'Ngày nghỉ theo ca nhưng có lịch đi làm nên đăng ký suất ăn' : undefined} onClick={() => setTab(k)}>{n}<i className="n">{c}</i></button>)}
        </div>
        <label className={'tsearch r' + (q ? ' on' : '')}><Icon d={I.search} size={15} w={2.6} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / MSNV" aria-label="Tìm nhân viên" autoComplete="off" /></label>
        {pages > 1 && <div className="ov-page" role="group" aria-label="Trang">
          <button className="btn sm" disabled={at === 0} onClick={() => setPage(at - 1)}>‹ Trước</button>
          <span><b>{from + 1}–{Math.min(from + PAGE, list.length)}</b> / {list.length} người</span>
          <button className="btn sm" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Sau ›</button>
        </div>}
      </div>
      <div className="rtw ov-list" key={at}><table className="rtbl grid">
        <thead><tr><th className="l">Nhân viên</th><th className="l">Xưởng</th><th className="l">Tổ / bộ phận</th><th className="l">Ca</th>
          {oneDay ? <><th className="l">Giờ ăn</th><th className="l">Món</th><th className="l">Trạng thái</th></>
            : <><th>Làm theo ca</th><th>Chính</th><th>Bánh</th>{!future && <><th>Đã ăn</th><th>ĐK không ăn</th>{tot.wait > 0 && <th>Hôm nay chưa nhận</th>}<th>Không ĐK mà ăn</th></>}<th>Chưa ĐK</th>{tot.offReg > 0 && <th>Làm ngày nghỉ</th>}{showDays && <th className="l">Những ngày đó</th>}</>}</tr></thead>
        <tbody>
          {list.slice(from, from + PAGE).map((p) => { const m = p.a.meal; return <tr key={p.code}>
            <td className="l"><b>{p.name}</b><small>{p.code}</small></td><td className="l">{p.plant}</td><td className="l">{p.dept}</td><td className="l">{p.shiftName}</td>
            {oneDay ? <><td className="l">{slotOf[m.slot].time}</td><td className="l">{CH_NAME[m.choice] || '–'}</td><td className="l">{status(m)}</td></>
              : <><td>{p.a.working}</td><td>{p.a.main}</td><td>{p.a.banh}</td>
                {!future && <><td>{p.a.ate}</td><td className={p.a.skip ? 'w' : 'z'}>{p.a.skip}</td>{tot.wait > 0 && <td className={p.a.wait ? '' : 'z'}>{p.a.wait}</td>}<td className={p.a.walk ? 'b' : 'z'}>{p.a.walk}</td></>}<td className={p.a.miss ? '' : 'z'}>{p.a.miss}</td>{tot.offReg > 0 && <td className={p.a.offReg ? '' : 'z'}>{p.a.offReg}</td>}
                {showDays && <td className="l days">{p.a.list.filter((x) => (now === 'offReg' ? !x.works && x.choice : x.st === now)).map((x) => day(x.date)).join(', ')}</td>}</>}
          </tr>; })}
          {!list.length && <tr><td colSpan="13" className="l"><div className="empty">Không có nhân viên nào.</div></td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}
