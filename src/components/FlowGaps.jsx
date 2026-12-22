import { BUFFER } from '../utils/mealStats';

/**
 * CHÊNH LỆCH theo flow bước 16 — 4 nhóm EM phân loại rồi chuyển cho Pro SM up: Đăng ký sai · Không nhận · Cấp phát lỗi · Thiếu suất
 * (+ ô Dự phòng theo bước 10–11, chỉ ở báo cáo công ty). Nhóm chưa có dữ liệu thì ghi "Chờ dữ liệu" và lý do.
 * Props: g = flowGaps(meals) · spare = hiện ô dự phòng · scope = chữ phạm vi ("toàn công ty" / "trong nhóm") · onSkip() = xem tên người không nhận
 */
const PCT = Math.round(BUFFER * 100);
export default function FlowGaps({ g, spare = false, scope, onSkip }) {
  const skip = g.main.skip + g.banh.skip;
  return (
    <section className="rcard fg" aria-label="Chênh lệch theo 4 nhóm của quy trình">
      <h3 className="fg-h">Chênh lệch<small>4 nhóm theo quy trình (bước 16) · {scope} · {g.days} ngày đã qua</small></h3>
      <div className={'fg-row' + (spare ? ' n5' : '')}>
        <div className="fg-t na" title="Quy trình bước 16 có nhóm 'Đăng ký sai' nhưng chưa định nghĩa là trường hợp nào → chưa đếm được">
          <small>Đăng ký sai</small><b>Chờ dữ liệu</b><span>quy trình chưa định nghĩa</span></div>
        <button className={'fg-t' + (skip ? ' warn' : '')} onClick={onSkip} disabled={!skip} title="Đăng ký mà không đến nhận (bếp đã nấu) · bấm để xem tên">
          <small>Không nhận</small><b>{skip}<i>suất</i></b><span>Chính {g.main.skip} · Bánh {g.banh.skip}{skip > 0 && <em> · Xem tên ›</em>}</span></button>
        <div className="fg-t na" title="Cần BE ghi lại món thực nhận khi quét barcode (bước 12–14), vd. đăng ký món chính nhưng phải chuyển sang quầy bánh/sữa">
          <small>Cấp phát lỗi</small><b>Chờ dữ liệu</b><span>cần ghi món thực nhận khi quét</span></div>
        <div className={'fg-t' + (g.banh.short ? ' bad' : '')}
          title={`Người không ĐK mà ăn (${g.banh.walk}) nhận bánh/sữa từ: bánh đăng ký mà không ăn + dự phòng ${PCT}% + bánh còn từ hôm trước. Không đủ = thiếu. Giả định bếp nấu = đăng ký + ${PCT}%`}>
          <small>Thiếu suất</small><b>{g.banh.short ? <>{g.banh.short}<i>bánh</i></> : 'Không thiếu'}</b>
          <span>{g.banh.short ? `${g.banh.shortDays}/${g.days} ngày không đủ bánh` : `đủ cho ${g.banh.walk} người không ĐK mà ăn`}</span></div>
        {spare && <div className={'fg-t sp' + (g.need != null && g.need > PCT ? ' bad' : '')}
          title={`Quy trình bước 10–11: dự phòng ${PCT}% tổng thể, đánh giá trong tháng thử nghiệm. Tính theo số đăng ký từng ngày, làm tròn lên. Người không ĐK chỉ được phát bánh/sữa nên dự phòng món chính không ai dùng`}>
          <small>Dự phòng {PCT}%</small>
          <b>{g.need == null ? '–' : <>cần {g.need}%</>}</b>
          <span>{g.need == null ? 'chưa đủ số liệu' : g.need > PCT ? `${PCT}% chưa đủ bánh` : g.need < PCT ? `bánh: ${PCT}% dư` : `bánh: ${PCT}% vừa đủ`} · Chính {g.main.spare} suất không dùng</span></div>}
      </div>
    </section>
  );
}
