import { useEffect, useState } from 'react';
import { onActivity } from '../api';

const SHOW_AFTER = 250;   // yêu cầu nhanh hơn mức này → không hiện gì (tránh nháy)
const SLOW_AFTER = 8000;  // lâu hơn mức này → báo máy chủ đang chậm

/**
 * Thanh chạy mỏng trên cùng màn hình khi đang chờ máy chủ (mọi lần gọi BE, tự động qua lớp api).
 * Chờ quá 8 giây → thêm ô nhỏ "Máy chủ đang phản hồi chậm…" để người dùng biết không bị đứng.
 */
export default function TopProgress() {
  const [act, setAct] = useState({ pending: 0, since: 0 });
  const [, tick] = useState(0);
  useEffect(() => onActivity(setAct), []);
  // cập nhật lại mỗi 250 ms khi đang chờ để biết đã qua mốc hiện / chậm chưa
  useEffect(() => {
    if (!act.pending) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [act.pending]);

  const wait = act.pending ? Date.now() - act.since : 0;
  const on = wait >= SHOW_AFTER;
  return <>
    <div className={'topprog' + (on ? ' on' : '')} role="progressbar" aria-hidden={!on} aria-label="Đang tải"><i /></div>
    {act.pending > 0 && wait >= SLOW_AFTER && <div className="slowpill" role="status">
      <span className="dotspin" />Máy chủ đang phản hồi chậm, vui lòng chờ…</div>}
  </>;
}
