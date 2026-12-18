import { Icon, I } from './Icon';

/**
 * Phạm vi thống kê (chỉ người xem được cả 2: admin / IT quản lý):
 *  - Toàn công ty: góc nhìn của QUẢN LÝ BẾP — cần bao nhiêu suất, cho xưởng / bộ phận nào, giờ nào
 *  - Nhóm của tôi: góc nhìn của QUẢN LÝ NHÂN VIÊN — ai trong nhóm quên đăng ký, ai không đến nhận
 */
const SCOPES = [
  ['report', 'Toàn công ty', I.pot, 'Dành cho quản lý bếp: số suất theo xưởng, bộ phận, ca, giờ ăn'],
  ['teamStats', 'Nhóm của tôi', I.team, 'Dành cho quản lý nhân viên: ai quên đăng ký, ai không nhận suất'],
];
export default function ScopeSwitch({ value, onChange }) {
  return <div className="seg scope" role="group" aria-label="Phạm vi thống kê">
    {SCOPES.map(([k, name, ic, tip]) => <button key={k} aria-pressed={value === k} title={tip} onClick={() => value !== k && onChange(k)}>
      <Icon d={ic} size={16} w={2.6} />{name}</button>)}
  </div>;
}
