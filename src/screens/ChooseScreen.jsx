import { Icon, I } from '../components/Icon';

/**
 * Màn chọn chức năng cho IT (Group EM / PE IT) từ Band 5 trở lên:
 *  - Đăng ký suất ăn cho nhân viên của mình (màn nhóm)
 *  - Vào trang quản lý Meal Manager (thực đơn, bếp…)
 */
export default function ChooseScreen({ user, onPick }) {
  return (
    <section className="choose">
      <h1>Xin chào {user.name}</h1>
      <p>Bạn muốn làm gì hôm nay?</p>
      <div className="choose-grid">
        <button className="choose-card" onClick={() => onPick('team')} autoFocus>
          <span className="ic"><Icon d={I.team} size={34} /></span>
          <b>Đăng ký suất ăn cho nhân viên</b>
          <span>Chọn Món chính / Bánh mì 14 ngày tới cho nhóm của bạn</span>
        </button>
        <button className="choose-card" onClick={() => onPick('admin')}>
          <span className="ic"><Icon d={I.menu} size={34} /></span>
          <b>Vào trang quản lý</b>
          <span>Meal Manager: thực đơn, màn bếp, màn nhân viên</span>
        </button>
      </div>
    </section>
  );
}
