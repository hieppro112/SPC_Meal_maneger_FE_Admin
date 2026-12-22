import { Icon } from './Icon';
import { CUTOFF } from '../data/mockData';

/* Ô số chính, dùng chung cho Báo cáo công ty và Thống kê nhóm */
/** 1 ô số chính, mọi ô cùng khuôn: tên → số (+ đơn vị) → 1 dòng chi tiết → chân (so kỳ trước · xem tên) */
/** Số chính của ô = 2 số Món chính · Bánh (không cần số tổng: bếp nấu theo từng món) */
/*  main = null: chỉ có cột Bánh (không ĐK mà ăn chỉ được phát Bánh ngọt) · banh = null: chỉ có cột Món chính (nấu dư) · late: thêm cột ĐK bất thường (nằm trong Bánh) */
export const MainBanh = ({ main, banh, late }) => <span className={'ck-mb' + (late != null ? ' three' : '')}>{main != null && <span className="m"><small><i className="k main" />Món chính</small>{main}</span>}{banh != null && <span className="b"><small><i className="k banh" />Bánh</small>{banh}</span>}
  {late != null && <span className="lt" title={`Đăng ký sau giờ chốt sổ (${CUTOFF} ngày hôm trước): chỉ được Bánh ngọt · đã tính trong số Bánh`}><small><i className="k late" />Bất thường</small>{late}</span>}</span>;

export const Kpi = ({ as: Tag = 'div', cls = '', ic, t, n, unit, c, foot, ...rest }) => <Tag className={'rkpi ck ' + cls} {...rest}>
  <small className="ck-t">{ic && <Icon d={ic} size={16} />}{t}</small><b className="ck-n">{n}{unit && <i>{unit}</i>}</b><span className="ck-c">{c}</span><span className="ck-f">{foot}</span>
</Tag>;
