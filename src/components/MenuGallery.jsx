import { useState } from 'react';
import { useMealImg } from '../api/mealImg';
/* ảnh món (từ file "Menu OT Meal.xlsx", đã cắt / nén) */
import phoBo from '../assets/menu/pho-bo.jpg';
import bunBo from '../assets/menu/bun-bo.jpg';
import bunRieu from '../assets/menu/bun-rieu.jpg';
import mienGa from '../assets/menu/mien-ga.jpg';
import nuiThitHeo from '../assets/menu/nui-thit-heo.jpg';
import banhUot from '../assets/menu/banh-uot.jpg';
import canhBun from '../assets/menu/canh-bun.jpg';
import bunMoc from '../assets/menu/bun-moc.jpg';
import miXao from '../assets/menu/mi-xao.jpg';
import huTieuBoKho from '../assets/menu/hu-tieu-bo-kho.jpg';
import nuiGa from '../assets/menu/nui-ga.jpg';
import huTieuNamVang from '../assets/menu/hu-tieu-nam-vang.jpg';
import bunThitNuong from '../assets/menu/bun-thit-nuong.jpg';

/** [tên món, ảnh] — thứ tự trên lưới (trái → phải, trên → dưới) */
const DISHES = [
  ['Phở bò', phoBo], ['Bún bò', bunBo], ['Bún riêu', bunRieu], ['Mì xào', miXao],
  ['Canh bún', canhBun], ['Miến gà', mienGa], ['Hủ tiếu bò kho', huTieuBoKho], ['Bún mọc', bunMoc], ['Nui thịt heo', nuiThitHeo],
  ['Bánh ướt', banhUot], ['Nui gà', nuiGa], ['Hủ tiếu Nam Vang', huTieuNamVang], ['Bún thịt nướng', bunThitNuong],
];

/** Ảnh 1 món: thư mục meal_img có ảnh đúng tên món thì dùng (nét hơn), không có / lỗi → ảnh cắt từ file Excel */
function Photo({ name, src, eager }) {
  const shared = useMealImg(name);
  const [bad, setBad] = useState(null);
  return <img src={shared && shared !== bad ? shared : src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => shared && setBad(shared)} />;
}

/**
 * Lưới ảnh thực đơn tăng ca ở màn đăng nhập (bên trái ô đăng nhập): 5 cột × 3 hàng, MỌI Ô VUÔNG BẰNG NHAU —
 * ô đầu = tên thực đơn, 13 ô món, ô cuối = giờ phục vụ. Chỉ để trang trí → aria-hidden.
 */
export default function MenuGallery() {
  return (
    <aside className="lgm" aria-hidden="true">
      <div className="lgm-grid">
        <div className="lgm-t lgm-info first" style={{ '--i': 0 }}>
          <small>Thực đơn</small>
          <b>OT Meal</b>
          <i />
          <span>{DISHES.length} món luân phiên</span>
        </div>
        {DISHES.map(([name, src], i) => (
          <figure key={name} className="lgm-t" style={{ '--i': i + 1 }}>
            <Photo name={name} src={src} eager={i < 8} />
            <figcaption>{name}</figcaption>
          </figure>
        ))}
        <div className="lgm-t lgm-info last" style={{ '--i': DISHES.length + 1 }}>
          <small>Phục vụ</small>
          <b>16:50<em>–</em>19:00</b>
          <i />
          <span>tại căn tin</span>
        </div>
      </div>
    </aside>
  );
}
