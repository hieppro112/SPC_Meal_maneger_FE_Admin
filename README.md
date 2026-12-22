# Meal Manager FE · Admin — Quản lý đăng ký suất ăn cho nhân viên

Bản dành cho **quản lý Band 4 trở lên**: quản lý danh sách nhân viên của mình và đăng ký Món chính / Bánh ngọt cho từng ngày.
Giao diện dùng chung phong cách với `MealManeger_FE`. Hiện dùng **dữ liệu mẫu hard-code**, chưa nối backend.

## Chạy

```powershell
npm install
npm run dev        # cổng 5174 (nếu bận Vite tự chọn cổng khác)
npm run build
```

**Mở trên tablet:** dùng bản build thay vì `npm run dev`. Chế độ dev tải hàng chục file JS rời + React bản dev nên tablet mở chậm hơn nhiều.

```powershell
npm run build
npm run preview    # mở http://<IP-máy>:4173 trên tablet
```

Mã demo: `2111` quản lý Band 4 (vào được) · `7241` admin (vào màn đăng ký như quản lý, có sẵn 15 nhân viên GA mẫu; nút **Thống kê** xem được toàn công ty) · `23004` nhân viên thường (bị từ chối) · `99999` mã sai.
Nút **Đặt lại demo** ở màn quét thẻ đưa danh sách nhân viên + đăng ký demo về ban đầu.

## Ảnh món ăn

Ảnh lấy từ thư mục dùng chung `\\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img`. Mỗi món một thư mục `NN_Tên món`, đúng thứ tự `DISHES` trong `src/data/mockData.js`:

```
00_Bánh ngọt                    (phần Bánh, dùng mọi ngày — tên khớp BANH)
01_Cơm gà xối mỡ   02_Bún bò Huế        03_Cơm sườn nướng    04_Phở bò tái
05_Cơm cá kho tộ   06_Hủ tiếu Nam Vang  07_Cơm thịt kho trứng 08_Mì xào hải sản
09_Cơm chiên Dương Châu  10_Bún thịt nướng  11_Cơm bò lúc lắc  12_Bánh canh cua
13_Cơm tấm bì chả  14_Miến gà
```

- Bỏ 1 ảnh `.jpg` / `.jpeg` / `.png` / `.webp` vào thư mục của món (tên file tùy ý). Có nhiều ảnh thì lấy ảnh **mới sửa gần nhất**.
- Thư mục trống, ảnh hỏng, hoặc không vào được server → dùng ảnh minh họa có sẵn như cũ.
- Ảnh mới hiện sau khoảng 15 giây khi tải lại trang. Nên dùng ảnh ngang, khoảng 600×400 px, dưới 300 KB cho tablet tải nhanh.
- Ghép ảnh theo **tên món** sau số thứ tự, nên tên thư mục phải khớp đúng tên món (kể cả dấu).
- Máy chạy `npm run dev` / `npm run preview` phải vào được thư mục này. Đổi thư mục bằng biến môi trường `MEAL_IMG_DIR`.
- Máy chủ Vite đọc ảnh qua `vite-plugin-meal-img.js`: `GET /meal-img/index.json` (danh sách tên món → URL ảnh) và `GET /meal-img/<thư mục>/<ảnh>`. Backend .NET sau này chỉ cần làm 2 endpoint giống vậy.

### Demo nhanh: ảnh nằm sẵn trong `dist` (không cần ổ mạng)

`npm run build` tự chép ảnh hiện có trong thư mục ảnh vào `dist/meal-img/` (`00.webp`, `01.jpg`… + `index.json`). Copy `dist` sang server và chạy bằng **bất kỳ máy chủ tĩnh nào** (công cụ static đang dùng, `npx serve`, IIS…) là thấy ảnh, server không cần vào được .2.

- Máy build phải mở được thư mục ảnh; không mở được thì build vẫn xong, cảnh báo và dùng ảnh minh họa.
- Đổi ảnh trên .2 → build + copy lại `dist`. Không muốn chép ảnh: `$env:MEAL_IMG_SNAPSHOT="0"; npm run build`.
- Chạy bằng `node serve.mjs` thì ảnh vẫn lấy trực tiếp từ thư mục ảnh (mới nhất), bản chép trong dist bị bỏ qua.

### Chạy bản build trên server (khuyên dùng): `node serve.mjs`

`npm run build` copy sẵn `serve.mjs` vào `dist`. Máy chủ này phục vụ app **và** ảnh từ `\\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img`. Server chỉ cần cài Node, không cần `npm install`.

```powershell
cd D:\Hiep\MealManeger\<thư mục dist>
node serve.mjs --port 4173        # đổi cổng tùy ý; --img <thư mục> để đổi nơi lấy ảnh
```

Khi khởi động, cửa sổ in ra kết quả đọc thư mục ảnh:
- `Có ảnh cho 15 món: …` → OK.
- `!! KHÔNG đọc được thư mục ảnh` → tài khoản đang chạy lệnh không vào được share. Hay gặp khi chạy bằng dịch vụ Windows/Task Scheduler dưới tài khoản SYSTEM: đổi sang tài khoản domain có quyền đọc share.

Các trình phục vụ file tĩnh khác (`npx serve`, `http-server`, Python…) **không** có phần ảnh. Kiểu đó `/meal-img/index.json` trả về 404 và app chỉ hiện ảnh minh họa.

### Chạy trên IIS (copy `dist`)

IIS chỉ phục vụ file tĩnh, không có plugin Vite, nên cần tạo **thư mục ảo** để IIS tự lấy ảnh từ server ảnh:

1. `npm run build`, copy **toàn bộ** `dist` lên site, kể cả `web.config` (cho phép liệt kê thư mục `meal-img`, ảnh `.webp`, dấu `+` nếu có trong tên thư mục).
2. IIS Manager → chuột phải site → **Add Virtual Directory**:
   - Alias: `meal-img`
   - Physical path: `\\192.168.122.2\Soft F2\Application\HIEPTEST\meal_img`
   - **Connect as… → Specific user**: tài khoản domain có quyền **đọc** share này. Tài khoản mặc định của AppPool không vào được ổ mạng.
3. Server phải cài role **Web Server → Common HTTP Features → Directory Browsing**.
4. Kiểm tra: mở `http://<server>/meal-img/` → thấy danh sách 15 thư mục là xong. App tự đọc danh sách này, bỏ ảnh vào là hiện, không cần chạy script.

Ảnh không hiện thì mở thẳng các địa chỉ sau trên trình duyệt để biết lỗi ở đâu:

| Mở địa chỉ | Lỗi thường gặp |
|---|---|
| `http://<server>/meal-img/` → 404 | Chưa tạo thư mục ảo, hoặc chưa cài Directory Browsing |
| → 401 / 500 / "Cannot read configuration" | Sai tài khoản Connect as, hoặc tài khoản không có quyền đọc share |
| → 403.14 | Directory Browsing chưa bật (thiếu `web.config` trong `dist`) |
| `http://<server>/meal-img/00_.../` → 404.11 | Thiếu `web.config` (IIS chặn dấu `+`) |

## Luồng

> Màn đăng ký cho nhóm có tài liệu riêng, mới hơn các bước 1–6 bên dưới: [docs/man-hinh-dang-ky.md](docs/man-hinh-dang-ky.md).

1. **Quét thẻ quản lý** — chỉ mã 2111 (sau này BE kiểm tra Band ≥ 4) → vào thẳng **danh sách nhân viên**. Không đếm ngược.
2. **Phạm vi** — mặc định **Mọi ngày làm** (nút góc trái tiêu đề bảng). Bấm 1 ngày (tiêu đề ngày hoặc thực đơn bên phải) = **chỉ ngày đó** (cả cột sáng lên); bấm lại ngày đó hoặc nút "Mọi ngày làm" = trở về mọi ngày.
3. **Bảng nhân viên** — mỗi dòng: tên/MSNV/ca · lịch 14 ô · nút **Chính | Bánh**.
   - **Cả nhóm · Chính/Bánh/✕** ở tiêu đề: đăng ký cho **tất cả nhân viên đi làm** theo phạm vi. Mỗi nút kèm **số suất** đang có. Chưa chọn gì → 2 nút nhạt màu, nhún nhảy để gợi ý bấm trước; món nào đang được dùng thì nút đó sáng đậm (dùng cả 2 → cả 2 sáng). Còn suất trống → khung nút nhấp nháy.
   - Nút **Chính | Bánh** trên 1 dòng: đổi cho người đó theo phạm vi; bấm lại để bỏ. Ở phạm vi "Mọi ngày làm" mỗi nút hiện **số ngày** Chính / Bánh của người đó, nút sáng khi có ≥ 1 ngày. Nền sọc = các ngày đang chọn khác nhau.
   - **Chọn nhiều** (cọ tô, tùy chọn, thanh công cụ): chọn **Chính / Bánh / Xóa**, rồi **bấm** 1 ô hoặc **kéo** qua nhiều ô (ngang = nhiều ngày, dọc = nhiều người, chéo = cả khối). **Bấm lại cọ đang chọn = về chuột thường.** Khi kéo, ô ngày nghỉ được bỏ qua; muốn đăng ký ngày nghỉ thì bấm riêng ô đó (có xác nhận). Hôm nay đã chốt.
   - **Bấm 1 ô** (không cầm cọ): món nhảy lần lượt trống → Chính → Bánh → trống; chỉ ô đó sáng viền vàng, không đổi ngày đang chọn.
   - **Hôm nay đã chốt**: ô và tiêu đề ngày hôm nay có ổ khóa; bấm vào thì ổ khóa rung kèm thông báo "Hôm nay đã chốt, không thay đổi được".
   - **Tìm nhân viên**: ô tìm ở đầu cột tên, gõ tên (có dấu hay không dấu đều được) hoặc MSNV. Đang lọc thì nút **Chọn tất cả** chỉ áp cho những người đang hiện; quét thêm người mới tự bỏ lọc.
   - Ô hiện ảnh món đã chọn; xám sọc = nghỉ; viền cam = đi làm chưa chọn.
   - Dữ liệu demo bắt đầu **trống** (chưa ai được đăng ký sẵn).
4. **Thực đơn 14 ngày** bên phải: món chính từng ngày + số suất Chính / Bánh / còn trống; bấm để xem ngày đó.
5. **Thêm nhân viên**: quét thẻ hoặc gõ MSNV + Enter. Danh sách được **lưu lại cho lần sau**; ✕ để xóa khỏi danh sách.
6. Mọi thay đổi **lưu ngay** khi bấm, ghi đè lựa chọn cũ của nhân viên.
7. **Thống kê** — một nút trên thanh tiêu đề, hai phạm vi:

   | | Nhóm của tôi (quản lý nhân viên) | Toàn công ty (quản lý bếp: admin, IT quản lý) |
   |---|---|---|
   | Câu hỏi | Ai trong nhóm quên đăng ký, ai không đến nhận? | Cần bao nhiêu suất, cho xưởng / bộ phận nào, giờ nào? Dư hay thiếu ở đâu? |
   | Phạm vi | Nhân viên trong danh sách của mình | Toàn bộ nhân viên (trừ tổ bếp) |
   | Thời gian | 7 / 14 / 30 ngày qua | 30 / 7 ngày qua (không gồm hôm nay), hôm nay, ngày mai, 7 / 13 ngày tới |

   - **Cần chú ý** (đầu màn): tối đa 3 câu về xưởng / tổ / người bất thường nhất, bấm mở **trang chi tiết**: diễn biến 4 tuần so với mức chung, ngày nào, những ai, nên làm gì.
   - **Toàn công ty**: các số chính kèm **tăng / giảm so với kỳ trước** (7 hoặc 30 ngày liền trước) và ô **Ngày mai cần nấu**: **bếp cần nấu** = số đăng ký (ngày đã qua ghi là "đã đăng ký"), đã ăn, **đăng ký mà không ăn**, **không đăng ký mà ăn**, **nấu dư / thiếu** nếu nấu đúng số đăng ký; biểu đồ **theo ngày** và **theo giờ ăn** (bấm cột để lọc; chuyển được giữa **Tình trạng ăn** và **Món chính / Bánh**), bảng tổng hợp theo xưởng / bộ phận / ca / giờ ăn / ngày, danh sách tên. Lọc được theo xưởng, bộ phận, ca, giờ ăn; có nút **In**.
   - **Biểu đồ suất bỏ** dưới bảng tổng hợp: suất đăng ký mà không ăn là của xưởng / tổ / ca / giờ ăn nào (theo mục đang chọn ở bảng, quá 6 phần thì gộp "Khác", cạnh đó ghi số bỏ / số đăng ký, tỉ lệ, hơn kém **trung bình công ty** bao nhiêu suất; dòng cuối là số của cả công ty để đối chiếu); bấm 1 dòng mở bảng **ngày × giờ ăn và ca** của nơi đó, bấm ô để xem những ai bỏ; và **món nào bị bỏ nhiều hơn** (so tỉ lệ bỏ của món chính với bánh; bấm vào mở **thống kê từng món**: đăng ký, suất bỏ, tỉ lệ bỏ, so với trung bình công ty).
   - **Điểm bất thường**: mỗi xưởng / tổ / nhân viên 1 dòng, hiện trước 8 dòng đáng xem nhất (vượt mức chung nhiều nhất), lọc được theo loại: đăng ký mà không ăn, không đăng ký mà ăn, đi làm không đăng ký. "Đi làm ngày nghỉ" (ngày nghỉ theo ca nhưng có lịch đi làm nên đăng ký) là bình thường, không tính. Mở ra ở mục **Nặng nhất** (gộp mọi mức). Bấm dòng mở trang chi tiết, từ đó đi tiếp xưởng → tổ → nhân viên → danh sách tên. Nút **phóng to** ở góc bảng mở toàn màn hình.
   - Một dòng chỉ được báo khi cao hơn hẳn mức chung toàn công ty và khó có thể do ngẫu nhiên (phân phối nhị thức, chia theo số phép so), nên ngưỡng tự chặt hơn khi đông người / nhiều ngày. Chỉnh ở `ODD` trong `src/utils/mealStats.js`.
   - Danh sách nhân viên chia trang, mỗi trang 50 người.
   - Nhân sự mẫu: **1.000 người, 50 tổ / bộ phận** (không tính tổ bếp). Đổi quy mô ở `BULK_PEOPLE`, `BULK_TEAMS`; các tổ cố ý cho lệch ở `HABIT` trong `src/data/mockData.js`.
   - Hôm nay: quá giờ ăn 60 phút chưa nhận thì tính là "đăng ký mà không ăn" (`NO_SHOW_AFTER` trong `src/api/index.js`), trước đó là "chưa nhận".
   - Bản demo: lịch sử các ngày đã qua, số "không đăng ký mà ăn" và tên xưởng là **dữ liệu mẫu**.

## Hợp đồng API cho backend (`src/api/index.js`)

| Hàm FE | Endpoint dự kiến | Ghi chú |
|---|---|---|
| `login(code)` | `POST /api/manager/login` | Trả `role`: `manager` / `admin` (admin = màn đăng ký + thống kê toàn công ty). Lỗi `NOT_FOUND` / `FORBIDDEN` (không đủ Band 4) |
| `getMenuDays()` | `GET /api/menu?days=14` | Thực đơn hôm nay + 13 ngày |
| `getMenu(days)` | `GET /api/menu?from=&days=62` | Màn Thực đơn: tối đa 62 ngày tới, ngày chưa lên món có `main`/`banh` = null |
| `setMenuDish(dates, opt, dishIds)` | `PUT /api/menu/{opt}` | Chọn món cho nhiều ngày; nhiều món → xếp xoay vòng theo thứ tự ngày |
| `getTeam(manager)` | `GET /api/managers/{code}/team?days=14` | Nhân viên + 14 ngày `{date, isOff, choice}` mỗi người |
| `findEmployee(code)` | `GET /api/employees/{code}/schedule` | Dùng khi thêm nhân viên (trả kèm 14 ngày) |
| `saveMembers(manager, codes)` | `PUT /api/managers/{code}/members` | Gọi mỗi lần thêm/xóa |
| `saveRegistrations(manager, changes)` | `PUT /api/managers/{code}/registrations` | `changes=[{code,date,choice}]`, `choice=null` để bỏ; từ chối hôm nay (`LOCKED`) |
| `getReport(manager, from, to)` | `GET /api/reports/meals?from=&to=` | Toàn bộ nhân viên: `days[]`, `slots[]` (đợt ăn), `people[]` kèm `dept`, `plant` (xưởng) và `meals[]` `{date, works, choice, slot, st, at}`; `st` = `ate` / `skip` / `wait` / `walk` / `reg` / `none` / `off` |
| `resetDemo()` | — | Chỉ có ở bản mock |

Lưu ý: bản demo lưu dữ liệu trên trình duyệt riêng cho từng ứng dụng, nên đăng ký do quản lý tạo **chưa hiện** bên app nhân viên/bếp. Khi có backend chung thì hai bên sẽ thấy cùng dữ liệu.
