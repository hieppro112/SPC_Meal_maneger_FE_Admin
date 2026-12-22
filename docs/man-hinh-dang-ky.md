# Màn hình đăng ký suất ăn cho nhóm

Quản lý dùng màn này để đăng ký **Món chính** hoặc **Bánh ngọt** cho bản thân và nhân viên trong nhóm, từ hôm nay đến 13 ngày tới.

| | |
|---|---|
| Đường dẫn | `#/nhom` |
| File chính | [`src/screens/TeamScreen.jsx`](../src/screens/TeamScreen.jsx) |
| Màn liên quan | Nhân viên tự đăng ký: [`EmpScreen.jsx`](../src/screens/EmpScreen.jsx), đường dẫn `#/nhan-vien` (xem [mục 10](#10-màn-nhân-viên-tự-đăng-ký)) |

**Ba điều cần nhớ**

1. **Bấm là lưu ngay** lên máy chủ. Nút **Xong** chỉ để xác nhận và xem tổng kết, không phải nút lưu.
2. **Hôm nay chốt sổ lúc 10:00.** Sau giờ đó, suất đã có bị khóa; người chưa có suất chỉ đăng ký được Bánh ngọt và bị tính là **đăng ký bất thường**.
3. **Đổi món hoặc hủy suất đã đăng ký thì app hỏi lại.** Đăng ký mới vào ô trống thì không hỏi, trừ ngày không có lịch tăng ca.

## 1. Ai vào được

Sau khi đăng nhập bằng tài khoản S-Patrol, app chọn màn theo vai trò và Band (`src/utils/route.js`). Band số càng nhỏ, cấp càng cao.

| Người dùng | Màn đầu tiên |
|---|---|
| Quản lý Band 1–5 | Màn này |
| IT / Admin Band 1–5 | Màn này, có thêm nút **Bếp & Thực đơn** |
| IT / Admin Band 6 trở lên | Meal Manager (Bếp, Thực đơn) |
| Nhân viên Band 6 trở lên | Màn nhân viên tự đăng ký |
| Tổ bếp | Màn Bếp |

## 2. Bố cục

```
┌ Thanh đầu trang ─────────────────────────────────────────────────────────────┐
│ Người đăng nhập │ Số nhân viên │ Suất còn trống │ Đã lưu │ Thống kê … Thoát │
├ Thanh công cụ ───────────────────────────────────────────────────────────────┤
│ Quét thêm NV │ Hoàn tác │ Đăng ký bất thường │ Chọn nhiều: Chính Bánh Xóa    │
├ Bảng ────────────────────────────────────────────────────────────────────────┤
│ Tìm tên / MSNV │ 14 ngày: ảnh món, tên món, số suất       │ Chọn tất cả │ ✕ │
│ Nhân viên      │ 14 ô đăng ký                             │ Chính/Bánh  │   │
├ Chú thích ───────────────────────────────────────────────────────────────────┤
│ Ý nghĩa từng loại ô, giờ ăn theo ca                                          │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Thanh đầu trang

| Thành phần | Ý nghĩa |
|---|---|
| **N nhân viên** | Số người trong danh sách, không tính bạn |
| **N suất còn trống** (cam) | Số ô có lịch tăng ca mà chưa đăng ký. Bấm để chỉ xem người còn trống, bấm lại để xem tất cả |
| **Đã đủ suất** (xanh) | Hiện thay cho ô cam khi không còn ô trống |
| **Đã lưu HH:MM** | Lần lưu gần nhất từ lúc mở màn |
| **Thống kê nhóm** / **Thống kê** | Quản lý xem nhóm của mình; IT / Admin xem toàn công ty |
| **Bếp & Thực đơn** | Chỉ IT / Admin Band 1–5 |
| **Thoát** | Đăng xuất, luôn hỏi lại |
| **Xong** | Chỉ hiện khi có ô vừa đổi, kèm số ô chờ xác nhận |

### Tiêu đề mỗi ngày

Gồm thứ, ngày, ảnh và tên món chính, số suất Chính (xanh đậm) và Bánh (xanh lá) của nhóm. Số cam ở góc ảnh là số suất còn trống. Bấm vào để xem ảnh lớn, dùng phím ← → để sang ngày khác, Esc để đóng.

## 3. Trạng thái của ô

| Ô hiển thị | Ý nghĩa | Khi bấm |
|---|---|---|
| Xanh đậm, **✓ Chính** | Đã đăng ký món chính | Hỏi đổi sang Bánh |
| Xanh lá, **✓ Bánh** | Đã đăng ký bánh ngọt | Hỏi hủy suất |
| Trắng, viền đứt cam, **Chưa ĐK** | Có lịch tăng ca, chưa đăng ký | Đăng ký món chính |
| Sọc xám, **Không tăng ca** | Chưa có lịch tăng ca | Hỏi, đồng ý thì đăng ký món chính |
| Nền nhạt, viền đứt, chấm cam | Vừa đổi, chưa bấm Xong | Như ô cùng món |
| Viền đứt đỏ, ~~Đã hủy~~ | Vừa hủy, chưa bấm Xong | Đăng ký món chính |

Riêng **cột hôm nay, từ 10:00**:

| Ô hiển thị | Ý nghĩa | Khi bấm |
|---|---|---|
| Sọc xám, ổ khóa | Đã đăng ký đúng giờ, đã chốt | Báo đã khóa |
| Xanh lá, **✓ Bánh** + nhãn **Bất thường** | Đã đăng ký bất thường | Báo đã khóa |
| Viền đứt xanh, **+ ĐK bất thường** | Chưa có suất | Hỏi, đồng ý thì đăng ký Bánh ngọt |

Rê chuột vào ô để xem ngày, món, giờ ăn, số giờ OT và giờ đăng ký bất thường (nếu có).

## 4. Các cách đăng ký

| Cách | Thao tác | Phạm vi |
|---|---|---|
| **Từng ô** | Bấm lần lượt: trống → Chính → Bánh → trống | 1 người, 1 ngày |
| **Cả dòng** | Nút Chính / Bánh ở cuối dòng. Bấm lại món đang chọn cho mọi ngày thì hủy | 1 người, mọi ngày có lịch tăng ca |
| **Cả nhóm** | Nút Chính / Bánh ở **Chọn tất cả** | Mọi người đang hiện, mọi ngày có lịch tăng ca |
| **Chọn nhiều** | Chọn Chính, Bánh hoặc Xóa, rồi kéo qua các ô. Bấm lại nút đang chọn để thôi | Vùng vừa kéo |
| **Hủy tất cả** | Nút ✕ ở góc phải tiêu đề | Mọi suất của những người đang hiện, kể cả ngày không tăng ca |
| **Bất thường nhiều người** | Nút **Đăng ký bất thường**, chỉ có từ 10:00 | Người được chọn, hôm nay, chỉ Bánh ngọt |

- **Đang tìm kiếm hoặc lọc** thì Chọn tất cả và ✕ chỉ áp dụng cho những người đang hiện.
- **"Mọi ngày"** gồm cả hôm nay nếu chưa tới 10:00; sau đó tính từ ngày mai.
- **Kéo chọn nhiều** bỏ qua ngày không tăng ca và hôm nay nếu đã chốt. Muốn đăng ký ngày không tăng ca thì bấm riêng ô đó.
- **Người không có lịch tăng ca ngày nào** vẫn dùng được nút cả dòng: app hỏi trước rồi đăng ký cho mọi ngày.

### Hoàn tác

Bấm **Hoàn tác** hoặc `Ctrl+Z` để quay lại từng bước, tối đa 30 bước. Lịch sử mất khi tải lại trang hoặc chuyển sang màn khác.

## 5. Khi nào app hỏi lại

| Tình huống | Hộp thoại |
|---|---|
| Đăng ký ô trống có lịch tăng ca | Không hỏi |
| Đăng ký ngày không có lịch tăng ca | Ngày này chưa có lịch tăng ca |
| Đổi Chính ↔ Bánh ở 1 ô | Đổi món? |
| Hủy 1 suất | Hủy suất đã đăng ký? |
| Thao tác nhiều ô có đụng suất đã đăng ký | Đổi suất đã đăng ký? (hỏi 1 lần, ghi rõ số suất đổi, số suất hủy) |
| Nút ✕ | Hủy tất cả suất đã đăng ký? |
| Bấm ô hôm nay sau 10:00 khi chưa có suất | Đăng ký bất thường? |
| Hoàn tác | Không hỏi |
| Thoát, không còn ô chờ | Đăng xuất? |
| Thoát, còn ô chờ | Còn N thay đổi chưa xác nhận |

Trong hộp thoại, Esc hoặc bấm ra ngoài là **không đồng ý**. Enter là **đồng ý**, vì nút đồng ý được chọn sẵn.

## 6. Nút Xong

1. Đổi ô nào thì ô đó chuyển sang trạng thái chờ, nút **Xong** hiện số ô đang chờ.
2. Đổi lại đúng như ban đầu, hoặc hoàn tác, thì ô tự hết chờ. Hết ô chờ thì nút Xong ẩn.
3. Bấm **Xong**: các ô chuyển sang đã xác nhận, bảng xếp lại thứ tự, hiện popup tổng kết (số người, số Món chính, số Bánh ngọt, số suất còn trống).
4. Trong popup: **Đóng** để ở lại màn đăng ký, hoặc **Xem N suất còn trống** để lọc người còn thiếu.

> Trạng thái chờ chỉ nằm trên trình duyệt, máy chủ không biết. Thoát mà chưa bấm Xong thì đăng ký vẫn còn nguyên.

## 7. Danh sách nhân viên

- **Thêm người:** quét thẻ, hoặc gõ MSNV vào ô **Quét thêm NV** rồi Enter. Danh sách được lưu lại cho lần sau.
- **Xóa người:** hiện không có trên giao diện.
- **Tìm kiếm:** theo tên (có dấu hay không dấu đều được) hoặc MSNV.
- **Thứ tự dòng:**
  1. Bạn
  2. Người còn ô trống, trống nhiều lên trước
  3. Người đã đủ suất
  4. Người không có lịch tăng ca ngày nào

  Cùng nhóm thì xếp theo ca, rồi theo tên. Thứ tự chỉ tính lại khi mở màn, thêm người hoặc bấm Xong, để dòng không nhảy trong lúc đang bấm.

## 8. Giờ ăn

Giờ ăn phụ thuộc ca và số giờ OT, khai báo ở `MEAL_SLOTS` trong `src/data/mockData.js`.

| Ca | OT | Giờ ăn | |
|---|---|---|---|
| B1 | 1,25h | 16:50–17:20 | Sau ca |
| B1 | 2,25h | 17:50–18:20 | Sau ca |
| A1 | 2h | 17:00–17:30 | Sau ca |
| A1 | 3h | 18:00–18:30 | Sau ca |
| HC | 1h, 2h | 18:00–18:30 | Sau ca |
| B2 | 2,25h | 17:30–18:05 | Trước ca |
| B2 | 1,25h | 18:30–19:00 | Trước ca |

Bảng này dùng cho dòng chú thích dưới bảng. Giờ ăn của từng ô (`mealTime`) do máy chủ trả về, nên khi đổi giờ phải sửa cả hai nơi.

## 9. Dành cho lập trình viên

### API

Các hàm nằm ở `src/api/index.js`. Địa chỉ máy chủ lấy từ `VITE_API_URL`.

| Khi nào | Hàm | Endpoint |
|---|---|---|
| Mở màn | `getMenuDays()` | `GET /api/Menu?days=14` |
| Mở màn | `getTeam(manager)` | `GET /api/Managers/{manager}/Team` |
| Mở màn (quản lý thường) | `getTeamStats(manager, 7)` | `GET /api/Managers/{manager}/TeamStats?days=7` |
| Đăng ký, đổi, hủy, hoàn tác | `saveRegistrations(manager, changes)` | `PUT /api/Managers/{manager}/Registrations` |
| Thêm người: tra MSNV | `findEmployee(code, manager)` | `GET /api/Managers/{manager}/Find/{code}` |
| Thêm người: lưu danh sách | `saveMembers(manager, codes)` | `PUT /api/Managers/{manager}/Members` |

```js
// saveRegistrations: 1 ô lỗi thì cả lượt không lưu
[{ code: '<MSNV>', date: '2026-12-23', choice: 'main' }]   // 'main' | 'banh' | null (hủy)

// 1 ngày trong member.days (days[0] = hôm nay)
{ date, isOff, choice, late, mealTime, otHours }
// isOff = không có lịch tăng ca · late = giờ đăng ký bất thường 'HH:MM', chỉ có ở hôm nay
```

### Luồng xử lý khi bấm 1 ô

```mermaid
flowchart TD
  A[Bấm ô] --> B{Hôm nay và đã qua 10:00?}
  B -- Có --> C{Đã có suất?}
  C -- Có --> D[locked: rung + báo đã chốt]
  C -- Chưa --> E[lateOne: hỏi đăng ký bất thường]
  B -- Không --> F{Trống và không có lịch tăng ca?}
  F -- Có --> G[confirmOff: hỏi]
  F -- Không --> H[save]
  G -- Đồng ý --> H
  H --> I{Đụng suất đã đăng ký?}
  I -- Có --> J[Hỏi đổi / hủy]
  I -- Không --> K[commit]
  J -- Đồng ý --> K
  E -- Đồng ý --> K
  K --> L[Cập nhật giao diện ngay, gọi API]
  L -- Lỗi --> M[Trả lại như cũ + báo lỗi]
```

### Hàm chính

| Hàm | Việc |
|---|---|
| `commit` | Nơi **duy nhất** gọi API lưu đăng ký. Cập nhật giao diện trước, ghi lịch sử hoàn tác và ô chờ, lỗi thì trả lại |
| `save` | Hỏi lại nếu đụng suất đã đăng ký, rồi gọi `commit` |
| `cycle` / `paintOne` | Bấm 1 ô khi không chọn / đang chọn cọ Chọn nhiều |
| `finishRef` | Kết thúc kéo, áp dụng cho cả vùng |
| `pickRow` / `pickAll` / `clearAll` | Cả dòng / cả nhóm / hủy tất cả |
| `lateOne` / `lateMany` | Đăng ký bất thường 1 người / nhiều người |
| `live(i)` | Ngày `i` còn đăng ký bình thường được không. Mọi chỗ đếm suất đều dùng hàm này |

Thêm cách đăng ký mới thì gọi `save`, không gọi thẳng `saveRegistrations`, để giữ đủ hỏi lại, hoàn tác và trạng thái chờ.

### State quan trọng

| State | Nội dung |
|---|---|
| `team` | Danh sách người kèm `days` |
| `pend` | Ô chờ xác nhận: `'mã\|ngày'` → món ban đầu |
| `hist` | Lịch sử hoàn tác |
| `brush`, `drag` | Cọ đang chọn, vùng đang kéo |
| `onlyMiss`, `q` | Lọc người còn trống, từ khóa tìm kiếm |
| `orderRef` | Thứ tự dòng đã chốt; đặt `null` để xếp lại |

### Thành phần dùng chung

| File | Dùng cho |
|---|---|
| `components/LateReg.jsx` | Hộp đăng ký bất thường nhiều người |
| `components/Celebrate.jsx` | Popup sau khi bấm Xong |
| `components/MealTimes.jsx` | Dòng giờ ăn theo ca |
| `components/Modal.jsx` | Hộp hỏi lại (prop `ask`) |
| `hooks/useScanner.js` | Nhận mã từ máy quét thẻ |

CSS của bảng nằm ở `src/styles.css`, các lớp bắt đầu bằng `tl-` và `dkbt-`.

### Đổi giờ chốt sổ

Sửa `CUTOFF` trong `src/data/mockData.js` **và** cấu hình phía máy chủ. Giao diện dùng giờ của máy người dùng để hiển thị; máy chủ kiểm tra lại bằng giờ của nó.

## 10. Màn nhân viên tự đăng ký

Dành cho nhân viên Band 6 trở lên, mỗi ngày là một thẻ. Quy tắc chốt sổ và đăng ký bất thường giống màn nhóm. Khác biệt:

| | Màn nhóm | Màn nhân viên |
|---|---|---|
| Nút **Xong** | Xác nhận, ở lại màn | Đăng xuất |
| Tự đăng xuất | Không | Sau 90 giây không thao tác |
| **Thoát** | Hỏi lại | Thoát luôn |
| Đổi Chính ↔ Bánh | Hỏi lại | Đổi luôn |
| Hoàn tác | Có | Không |

## 11. Hạn chế hiện tại

| Hạn chế | Ảnh hưởng |
|---|---|
| Quy trình ghi món chính chốt **14:00 hôm trước**, app đang chốt cả hai món lúc **10:00 trong ngày** | Cần thống nhất với bếp và máy chủ |
| Chưa có bước EM duyệt đăng ký bất thường | Đăng ký là có hiệu lực ngay |
| Mở **Thống kê** hoặc **Bếp & Thực đơn** không hỏi lại dù còn ô chờ | Mất dấu ô chờ và lịch sử hoàn tác; đăng ký đã lưu vẫn còn |
| Tải thực đơn hoặc danh sách nhóm bị lỗi thì màn vẫn ở trạng thái đang tải | Phải tải lại trang |
| Thêm người mà bước lưu danh sách bị lỗi thì không có thông báo | Người đó biến mất ở lần mở sau |
| Mở sẵn màn qua mốc 10:00 mà không thao tác thì ô chưa tự khóa | Thao tác đầu tiên có thể bị máy chủ từ chối |
| Một số chỗ ghi "13 ngày tới" dù trước 10:00 có tính cả hôm nay | Chỉ sai chữ, số đếm đúng |
| Code còn phần "chỉ áp dụng cho 1 ngày" (`sel`) nhưng không có nút nào bật | Code thừa; tiêu đề ngày giờ chỉ để xem ảnh |

**Cần kiểm tra với máy chủ:** sau 10:00, hoàn tác một thay đổi của hôm nay có được chấp nhận không. Giao diện không chặn trường hợp này.

## 12. Kiểm tra trước khi phát hành

- [ ] Bấm ô trống → lưu ngay, nút Xong hiện số 1; tải lại trang vẫn còn suất
- [ ] Đổi Chính → Bánh → hiện hộp hỏi; chọn Không thì giữ nguyên
- [ ] Hoàn tác → ô về như cũ, nút Xong ẩn
- [ ] Kéo chọn nhiều qua ngày không tăng ca → ngày đó được bỏ qua
- [ ] Tìm 1 người rồi bấm Chọn tất cả → chỉ người đó đổi
- [ ] Nút ✕ → đúng số suất trong hộp hỏi, hoàn tác lấy lại được
- [ ] Trước 10:00: hôm nay được tính vào số suất và suất còn trống
- [ ] Sau 10:00: suất cũ bị khóa, người chưa có suất chỉ đăng ký được Bánh ngọt, có nhãn Bất thường
- [ ] Ngắt mạng rồi bấm ô → ô trở lại như cũ, có báo lỗi
- [ ] Bấm Thoát khi còn ô chờ và khi không còn → hai hộp hỏi khác nhau
