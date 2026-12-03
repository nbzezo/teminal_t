# UI/UX sau triển khai — 2026-11-26

**IMPLEMENTED_WITH_KNOWN_LIMIT**. Tám finding baseline đã có thay đổi tương ứng; kiểm visual và runtime mới tại [báo cáo triển khai](UI_UX_UPDATE.md). Native full-tmux vẫn FAIL với lỗi DA WinSSH9.5; không gọi toàn bộ regression đạt.

| Finding baseline | Cách đóng phần UI |
|---|---|
| Sidebar lặp theo pane | Một sidebar workspace; pane-mode ẩn controller cũ |
| Toolbar2215px/430px | Header icon chung + overflow, không cuộn toolbar |
| Tạo/mở kho lẫn nhau | status/create/open-existing + confirmation/no-clobber |
| Form trải trong sidebar | Connection dialog core/advanced, CAS guards |
| Navy/teal và font khác | Yaru/Ubuntu Sans/Mono/Aubergine/Tango, license đầy đủ |
| Cài đặt rải rác |5tab chung, chỉ tính năng đang có |
| Thiếu snippet bar | Bar chung + group/search/biến/preview |
| Tự mở Local | Empty workspace; restore pending không tự nối |

Header47px/sidebar280px (900px:240px) được assert≤2CSSpx;31ảnh/12contrast và4kích thước. Không là pixel-perfect hoặc chứng nhận WCAG. Khác biệt chủ ý: native window, primary đậm hơn cho contrast và phạm vi chức năng Rust.

## Audit baseline lịch sử — không phải trạng thái UI hiện tại

# Đối chiếu UI/UX với bản Electron gốc

Ngày2026-11-25. **Kết luận: CHƯA ĐẠT tương đồng UI/UX.** R01–R13 nghiệm thu chức năng trong phạm vi/disposition đã chốt không phải chứng nhận giao diện giống bản gốc. Đợt kiểm này là audit, chưa triển khai lại layout hoặc thay release.

Đối chiếu trực tiếp source Electron tại root và production DOM của Rust, chụp dark/light,1400×900 và900×600; màn khóa/tạo kho, workspace, Local, chia đôi, form kết nối gốc và settings gốc. Electron gốc chạy trên userData/vault fixture riêng, Local PTY thật; Rust chạy DOM thật trong Electron với IPC mock, không phải native WebView acceptance. Không dùng kho thật, không SSH ngoài, không cài/gỡ hoặc kiểm lại IME vật lý đã hoãn. Hai app cùng một máy/theme/kích thước content, không chấm phần window decoration native khác runtime.

## Findings theo ưu tiên

| Mức | Khác biệt có bằng chứng | Hệ quả | Cách đạt tương đồng |
|---|---|---|---|
| P1 | Gốc dùng sidebar máy chủ chung280px; Rust mỗi iframe có aside270px. Hai pane1400px có hai sidebar540px, vùng terminal còn430px/pane. | Mất diện tích terminal, lặp form và trạng thái tìm kiếm khi chia pane. Hai terminal tổng860px so với khoảng1120px khi sidebar chung, chưa trừ divider/padding. | Chuyển danh sách/tìm máy chủ và action tạo kết nối lên workspace chung; iframe/pane chỉ chứa terminal/status. Action dùng activeId/lifetime hiện có, không tự reconnect. |
| P1 | Toolbar pane Rust18nút, nội dung2215px trong viewport430px; nav cấp workspace cũng cuộn ngang. | SFTP/tmux/log/search và các nút khác nằm ngoài vùng nhìn, khó khám phá;900×600 càng hẹp. | Một header action chung như gốc, icon có tên truy cập/tooltip; overflow menu cho thao tác phụ. Chuyển font/theme/security/backup vào Cài đặt có nhóm; search chỉ mở khi gọi. |
| P1 | Gốc phân biệt Tạo kho/Mở kho, có xác nhận mật khẩu mới, reveal, Caps Lock và cảnh báo mất mật khẩu. Rust dùng một input và câu “lần đầu sẽ tạo kho mới”. | Người dùng dễ gõ nhầm mật khẩu lúc tạo và không thấy đủ hướng dẫn phục hồi. Đây là thiếu sót UX, không bằng chứng crypto bị lỗi. | Backend cung cấp trạng thái kho có/không một cách rõ ràng, không đưa secret ra IPC; UI hai mode, confirm chỉ ở tạo, cảnh báo/reveal/Caps Lock. Kiểm không đổi kho khi hai mật khẩu lệch. |
| P2 | Gốc tạo/sửa kết nối bằng dialog; sidebar ưu tiên danh sách/tìm máy chủ. Rust luôn trải form dài trong aside, nhiều trường trước host/user/port. | Đọc/scroll nhiều trước thao tác chính; thêm pane lặp form. | Dialog tạo/sửa có trường chính và nhóm nâng cao; sidebar chỉ danh sách/tìm, trạng thái rỗng có chỉ dẫn. Giữ nguyên credential/endpoint/CAS guards. |
| P2 | Gốc Yaru/Adwaita: accent#e95420, nền dark#242424/#303030, Ubuntu Sans/Mono, terminal#300a24/Tango. Rust navy/teal#11151d/#256d60, system-ui/Consolas, terminal tối navy mặc định. | Nhận diện và phân cấp thị giác khác rõ ở cả light/dark. | Dùng cùng design tokens, font có license đóng gói và terminal palette mặc định; giữ lựa chọn font/theme đã lưu của user. Không chỉ đổi nền CSS vì xterm palette được đặt trong JS. |
| P2 | Gốc có Cài đặt tab Chung/Terminal/Bảo mật/Backup/Giới thiệu; Rust rải setting trên nav và toolbar. | Không có điểm vào/thứ tự thao tác tương ứng; nav bị kéo dài. | Dialog setting chung có điều hướng bàn phím, label/hint, restore focus và scroll nội dung khi thấp. Không tự thay setting bảo mật để so sánh. |
| P2 | Gốc có snippet bar thường trực dưới terminal; Rust mở Lệnh nhanh qua dialog trên toolbar dài. | Một thao tác thường dùng cần tìm nút và mở dialog, khác muscle memory. | Thanh snippet chung/search ở đáy, quản lý/biến/preview bằng dialog; vẫn giữ xác nhận và stale pane guard. |
| P2 | Gốc khởi đầu workspace rỗng hướng dẫn chọn máy chủ; Rust tự mở Local khi chưa có layout. | Luồng mở ứng dụng khác; UI báo “Công việc1” thay tên phiên nguồn. | Trạng thái rỗng và nút tạo rõ ràng, tab/status theo phiên như gốc; layout restore vẫn pending, không tự SSH/startup. |

Không phát hiện console error ở các capture hợp lệ. Điều này không chứng minh tất cả luồng không lỗi. Chưa audit screenshot các trạng thái SSH connected/disconnected, SFTP/tmux/tunnel/transfer/metrics/snippet populated hoặc error loading; chức năng của chúng có evidence R04–R10 riêng, không thay visual acceptance. Chưa đo toàn bộ contrast/WCAG hoặc dùng screen reader; không nhận accessibility PASS. Chưa kiểm font/IME/clipboard/browser vật lý, nhiều màn/DPI.

## Ảnh đối chứng

| Trạng thái | Electron gốc | Rust renderer fixture |
|---|---|---|
| Tạo kho | [gốc](../test-artifacts/ui-parity/original-lock.png) | [Rust](../test-artifacts/ui-parity/rust-lock.png) |
| Local1400×900 | [gốc](../test-artifacts/ui-parity/original-local.png) | [Rust](../test-artifacts/ui-parity/rust-local.png) |
| Hai pane | [gốc](../test-artifacts/ui-parity/original-split.png) | [Rust](../test-artifacts/ui-parity/rust-split.png) |
| Light | [gốc](../test-artifacts/ui-parity/original-light.png) | [Rust](../test-artifacts/ui-parity/rust-light.png) |
|900×600 | [gốc](../test-artifacts/ui-parity/original-small.png) | [Rust](../test-artifacts/ui-parity/rust-small.png) |
| Form/settings | [kết nối](../test-artifacts/ui-parity/original-connection.png), [cài đặt](../test-artifacts/ui-parity/original-settings.png) | Hiện rải trong sidebar/nav/toolbar, xem Local/split |

Capture data: [gốc](../test-artifacts/ui-parity/original-capture.json), [Rust](../test-artifacts/ui-parity/rust-capture.json). [Harness](../test-artifacts/ui-parity-capture.cjs), [manifest](../test-artifacts/ui-parity-checkpoint.json). Source anchors: [workspace](../ui/workspace.js), [pane](../ui/app.js), [style](../ui/style.css), [appearance](../ui/appearance.css); gốc src/renderer/index.html,styles.css,lock.js,settings.js,sessions.js. Không có phần trăm “giống” suy đoán từ số lượng test PASS.

## Điều kiện đóng yêu cầu parity mới

1. Một sidebar/header/settings/snippet bar chung, tương ứng luồng gốc; pane terminal không lặp form.
2. Đúng nhận diện Yaru/light/dark/font/palette; giữ preference đã lưu, giới hạn không parity được công bố cụ thể.
3. Tạo/mở kho rõ mode và kiểm xác nhận mật khẩu; không mất/bỏ qua crypto/CAS/trust/lifetime/lock guards.
4. Đối chứng các trạng thái đã nêu ở hai kích thước, thêm populated/error/SSH/tool dialogs; không cuộn ngang toàn bộ toolbar để tìm thao tác chính.
5. Regression renderer/IPC/fixtures và native WebView thật đạt sau thay layout; test chọn đúng pane/cancel/stale/close/lock. Build lại release không native-smoke rồi cập nhật hash/source manifest; không dùng release hiện tại làm bằng chứng cho UI mới.

Thứ tự sửa: layout chung → điều hướng/dialog/settings/snippet → khóa/tạo kho → tokens/font/palette → regression/visual/native/build. Không bỏ guard để đạt hình giống. Audit này chưa sửa runtime nên checksum release R10 và70source R13 giữ nguyên; parity UI vẫn OPEN.
