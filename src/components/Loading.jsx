import { useEffect, useState } from 'react';

/**
 * Khung chờ (skeleton) thay cho chữ "Đang tải…": khối xám nhấp nháy có hình dáng gần giống màn sắp hiện.
 * kind: 'cards' (lịch 14 ngày) | 'table' (danh sách / bảng) | 'stats' (ô số + bảng) | 'kitchen'
 * Quá 12 giây vẫn chưa xong → hiện thêm nút Tải lại.
 */
export default function Loading({ kind = 'table', text = 'Đang tải…' }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 12000); return () => clearTimeout(t); }, []);

  const bar = (w, h = 14, k) => <i key={k} className="sk" style={{ width: w, height: h }} />;
  let body;
  if (kind === 'cards') {
    body = <div className="sk-cards">{Array.from({ length: 8 }, (_, i) => <div key={i} className="sk-card">
      {bar('45%', 12)}{bar('100%', 92)}{bar('70%')}{bar('100%', 34)}</div>)}</div>;
  } else if (kind === 'stats') {
    body = <>
      <div className="sk-tiles">{Array.from({ length: 4 }, (_, i) => <div key={i} className="sk-tile">{bar('50%', 12)}{bar('40%', 26)}</div>)}</div>
      <div className="sk-rows">{Array.from({ length: 7 }, (_, i) => <div key={i} className="sk-row">{bar('22%')}{bar('12%')}{bar('48%')}</div>)}</div>
    </>;
  } else if (kind === 'kitchen') {
    body = <>
      <div className="sk-tile big">{bar('30%', 14)}{bar('55%', 30)}{bar('100%', 10)}</div>
      <div className="sk-rows">{Array.from({ length: 6 }, (_, i) => <div key={i} className="sk-row">{bar('14%', 22)}{bar('36%')}{bar('30%')}</div>)}</div>
    </>;
  } else {
    body = <div className="sk-rows">{Array.from({ length: 9 }, (_, i) => <div key={i} className="sk-row">
      {bar(28, 28)}{bar('20%')}{bar('52%', 22)}</div>)}</div>;
  }
  return <div className="skwrap" role="status" aria-live="polite" aria-busy="true">
    <div className="sk-cap"><span className="dotspin" />{text}</div>
    {body}
    {slow && <div className="sk-slow">Tải lâu hơn bình thường…
      <button type="button" className="btn sm" onClick={() => window.location.reload()}>Tải lại</button></div>}
  </div>;
}
