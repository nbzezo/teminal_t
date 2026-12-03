# R03 — Kiểm tra picker native đang chờ

**Hoàn tất2026-11-25:** B1–B9/L1–L6 đã kiểm trên normal isolated followup-85a6b048; xem handoffs/R03.md và test-artifacts/r03-picker-checkpoint.json. Quy trình/trạng thái chờ bên dưới là lịch sử, không mô tả kết quả hiện tại. Auth/security settings/shell output do user, Windows picker do Sky; dữ liệu đối chứng độc lập, app đã đóng.

Trạng thái: **WAITING**, chưa có ca picker nào được thực hiện trong phiên 2026-11-22. Checklist này là quy trình, không phải report pass. Cần người dùng thao tác Windows hoặc phiên có `node_repl` và `@oai/sky` theo skill Computer Use.

## Hồ sơ thử riêng đã chuẩn bị

Tauri 2.12.7 hỗ trợ `app.appDirectoriesOverride`; bản build R03 dùng cấu hình riêng trong `test-artifacts/r03-picker/manual-current.json`, identifier riêng và toàn bộ app-data/WebView mặc định dưới thư mục `manual-*/app-data` trong workspace. Không dùng biến môi trường giả định. Chỉ mở executable đã build bằng cấu hình đó và được hash trong report; không mở executable mặc định sau một build khác. Đây là lựa chọn thay cho VM/tài khoản thử riêng khi đã xác minh cấu hình được nhúng.

## Môi trường và dữ liệu

- Dùng VM hoặc tài khoản Windows thử riêng, build từ nguồn hiện tại bằng `npm.cmd run dev` trong `Teminal_rust/`, không bật `native-smoke`. Không chạy executable release cũ để thử schema 3. Không mở bản thường trong tài khoản chứa kho thật: app dùng app-data theo identifier `com.local.teminal-rust`, không có tùy chọn đổi vault qua biến môi trường trong bản thường.
- Không cài/gỡ ứng dụng, không dùng SSH hay known_hosts thật. Không cần kết nối mạng cho backup/restore; log dùng terminal local. Ghi phiên bản Windows/WebView2, thời gian, hash executable và nguồn dùng để build.
- Bộ dữ liệu đã tạo trong `test-artifacts/r03-picker/`: `hỏng.enc` (file sai định dạng), `quá-cỡ.enc` (4 MiB + 1 byte), `ghi-đè.enc` (sentinel phải giữ nếu hủy), `log-mẫu.txt` (UTF-8 tiếng Việt/emoji), `manifest.json` (size/hash). Đây không phải backup hợp lệ hay bằng chứng picker.
- Tạo kho thử bằng mật khẩu thử >=12 ký tự. Thêm A: tên `R03 Tiếng Việt 🚀`, host `r03-a.invalid`, user `fixture`, port 22, ghi chú `bản gốc`; thêm snippet `R03 mẫu` với lệnh `echo R03`. Không bấm kết nối host này. Tất cả mật khẩu dùng cho kiểm tra là dữ liệu giả; không đưa mật khẩu vào report.
- Tạo backup hợp lệ bằng chính picker ở ca B1, không sinh file mã hóa bằng helper rồi coi là ca native. Giữ bản sao của backup này cho các ca lỗi. Mỗi ca ghi PASS/FAIL/NOT RUN, thao tác, kết quả UI, đường dẫn thử, hash trước/sau và ảnh hộp thoại khi phù hợp.

## Backup và restore — F09

| Ca | Thao tác thật | Điều kiện đạt |
|---|---|---|
| B1 | Backup / Khôi phục → nhập mật khẩu riêng → lưu backup vào thư mục có dấu/emoji, tên `sao-lưu 🚀.enc` | Hộp Windows xuất hiện; file có header TEMINAL_V1, không có tên/ghi chú/secret dạng plaintext; có SHA-256 và thời gian |
| B2 | Mở lưu backup rồi Cancel | UI báo hủy, không tạo/thay file, kho không đổi |
| B3 | Chọn `ghi-đè.enc`, từ chối xác nhận overwrite; làm lại rồi đồng ý | Hộp Windows hỏi ghi đè; từ chối giữ nguyên sentinel/hash; đồng ý tạo backup giải mã được |
| B4 | Sau B1 sửa A thành `bản địa phương`, xóa snippet mẫu, thêm B host `r03-b.invalid`; mở backup bằng picker | A giữ sửa địa phương, B còn, snippet được thêm lại; restore lần hai thêm 0; settings hiện tại được giữ |
| B5 | Mở backup B1 với mật khẩu sai | Báo lỗi, hash kho không đổi, danh sách/snippet/settings không đổi |
| B6 | Mở `hỏng.enc`, rồi `quá-cỡ.enc` | Báo lỗi đúng, kho không đổi; file quá cỡ bị chặn |
| B7 | Mở picker restore rồi Cancel | Báo hủy, kho không đổi |
| B8 | Lưu backup vào đường dẫn vault.enc của **kho thử đang dùng** | Bị từ chối; không được mất khả năng khóa/mở lại bằng mật khẩu kho thử |
| B9 | Đặt idle=1 phút, mở picker lưu backup/mở restore, không thao tác tới khi tự khóa, rồi chọn file | Bị chặn do kho khóa, không ghi/merge. Kiểm riêng cả lưu và mở; mở lại kho xác minh dữ liệu |

Đối chứng độc lập B1/B4: đóng app; chép backup sang tài khoản/VM thử thứ hai, đặt tên `vault.enc` trong app-data thử của cùng identifier rồi mở bằng mật khẩu backup. Kiểm A/snippet/settings theo thời điểm B1 và không có saved credential; không ghi đè kho nào của người dùng. Khi không có môi trường thứ hai, ghi ca đối chứng NOT RUN. Hash file đơn thuần không chứng minh giải mã hoặc merge đúng.

## Output log — F28

| Ca | Thao tác thật | Điều kiện đạt |
|---|---|---|
| L1 | Mở terminal local, tạo output trước khi bấm Ghi log | Không có file plaintext tự sinh; output cũ không được đưa vào lần ghi mới |
| L2 | Ghi log → chấp nhận cảnh báo → xuất nội dung `log-mẫu.txt` bằng shell local → Dừng log → xuất thêm marker `SAU_KHI_DUNG_R03` | Chỉ output khi đang ghi được giữ; không thu marker sau dừng; không ghi riêng keystroke. Shell echo có thể xuất hiện trong output |
| L3 | Lưu log… → chấp nhận cảnh báo → lưu tên có dấu/emoji | Hộp Windows thật; dùng trình đọc UTF-8 độc lập xác minh `Tiếng Việt 🚀`, không có U+FFFD; ghi SHA-256/size. Không đòi hash bằng log-mẫu vì terminal có prompt/CRLF/ANSI |
| L4 | Lưu log → Cancel; thử file tồn tại và từ chối/đồng ý overwrite | UI đúng trạng thái; cancel/từ chối giữ file cũ; đồng ý thay file có xác nhận native |
| L5 | Bắt đầu lần ghi mới, tạo >4 MiB output local (ví dụ PowerShell: `[Console]::Write(('X' * (4 * 1024 * 1024 + 1024)))`) | Tự dừng, UI báo giới hạn 4 MiB; file export <=4 MiB, không tự ghi xuống đĩa. Không dùng dữ liệu nhạy cảm |
| L6 | Mở picker lưu log rồi chờ idle=1 phút tự khóa, sau đó chọn file | Báo kho khóa; không tạo/thay file, log không tự được lưu |

## Ghi nhận và kết thúc

- Đọc file độc lập: PowerShell `Get-FileHash -Algorithm SHA256 -LiteralPath '<đường dẫn thử>'`, `(Get-Item -LiteralPath '<đường dẫn thử>').Length`; đọc log bằng UTF-8 strict để phát hiện lỗi byte. Chụp hash kho thử trước/sau ca lỗi; nhớ rằng restore thành công có thể mã hóa lại nên không đòi hash giữ nguyên.
- Đóng cửa sổ thử, xác minh process do mình mở đã dừng. Giữ bộ chứng cứ trong workspace; không dọn app-data thật. Ghi PID nếu còn job.
- Cập nhật `docs/handoffs/R03.md`, ROADMAP, HANDOFF và PROGRESS từ kết quả thật. R03 chỉ DONE khi các ca bắt buộc và đối chứng dữ liệu đã đạt. Tiếp tục R03 nếu còn WAITING; chưa chuyển R04/R05.
