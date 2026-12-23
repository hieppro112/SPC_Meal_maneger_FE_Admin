import { useEffect, useState } from 'react';
import { Icon, I } from './Icon';
import { CUTOFF } from '../data/mockData';
import { dayLabel, fromKey } from '../utils/date';

const TICK = 15000;   // cập nhật thời gian còn lại mỗi 15 giây
const SOON = 60;      // còn dưới 60 phút → đổi sang màu đỏ
const [CH, CM] = CUTOFF.split(':').map(Number);
const minsLeft = (now = new Date()) => CH * 60 + CM - (now.getHours() * 60 + now.getMinutes());
const leftText = (m) => [m >= 60 && `${Math.floor(m / 60)} giờ`, m % 60 > 0 && `${m % 60} phút`].filter(Boolean).join(' ');

/**
 * Dải nhắc hạn đăng ký món chính ở đầu màn đăng ký của quản lý: suất ngày mai chốt lúc CUTOFF hôm nay.
 *  - Còn hạn: ghi rõ ngày + giờ + thời gian còn lại · dưới 1 giờ: đỏ
 *  - Hết hạn: báo đã chốt, chỉ còn Bánh ngọt, và hạn của ngày kế tiếp
 * closed: màn đăng ký đang coi ngày mai là đã chốt chưa · onFlip: giờ vừa qua mốc chốt → màn đăng ký vẽ lại để khóa ô
 */
export default function Deadline({ tomorrow, next, closed, onFlip }) {
  const [left, setLeft] = useState(minsLeft);
  useEffect(() => {
    const t = setInterval(() => setLeft(minsLeft()), TICK);
    return () => clearInterval(t);
  }, []);
  const over = left <= 0;
  useEffect(() => { if (over !== closed) onFlip(); }, [over, closed, onFlip]);

  const day = dayLabel(fromKey(tomorrow));
  return <div className={'dline' + (over ? ' over' : left < SOON ? ' soon' : '')} role="status">
    <Icon d={over ? I.lock : I.clock} size={20} w={2.6} />
    {over
      ? <><span>Đã hết hạn đăng ký <b>món chính ngày mai</b> ({day}) · chỉ còn nhận Bánh ngọt</span>
        {next && <em>{dayLabel(fromKey(next))}: hạn {CUTOFF} ngày mai</em>}</>
      : <><span>Đăng ký <b>món chính ngày mai</b> ({day}) <b className="t">trước {CUTOFF} hôm nay</b></span>
        <em>Còn {leftText(left)}</em></>}
  </div>;
}
