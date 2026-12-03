# Bổ sung tương đương Electron — 2026-12-03

**IMPLEMENTED_WITH_KNOWN_LIMIT.** Theo yêu cầu của user sau khi so sánh tính năng với bản Electron gốc. Đây không phải task R01–R13 và không mở task mới. Lỗi tmux/DA với OpenSSH 9.5 trên Windows vẫn **chưa sửa**: không tái hiện được trên máy Linux dùng để làm đợt này, và quy tắc R07 không cho lọc DA hay patch upstream.

## Đã triển khai

| Khoảng trống (ma trận) | Thay đổi | Nơi sửa |
|---|---|---|
| F04 tags/favorite/color | Form có Tags, Màu đánh dấu, Yêu thích. Danh sách hiện ★, viền màu, chip tags. Tìm kiếm khớp cả tags và môi trường | `ui/workspace-shell.js`, `ui/shell.css` |
| F04 thống kê dùng | Lệnh mới `vault_mark_used` ghi `lastUsedAt`/`useCount` sau khi kết nối thành công, chỉ đổi bộ đếm, không qua CAS. Nhân bản thì xóa thống kê | `src-tauri/src/vault.rs`, `main.rs` (đăng ký IPC) |
| Sắp xếp danh sách | Nhóm theo `group` (không nhóm = "Khác", nằm cuối). Trong nhóm: yêu thích → dùng gần nhất → tên, giống `sortConnections` của Electron | `ui/workspace-shell.js` |
| F04 timeout/keepalive theo profile | `connectTimeout` (1–300 giây) và `keepaliveInterval` (0–3600 giây, 0 = tắt) trong phần Nâng cao. Backend đọc từ profile trong kho theo `connectionId`, không tin renderer. Keepalive được ghi đè tại chỗ; ConnectTimeout chèn trước destination và **không** áp khi reconnect, để giữ timeout 5 giây của ngân sách retry | `src-tauri/src/main.rs` `profile_timing` |
| F12 chọn jump host đã lưu | Ô Jump host có datalist gồm các máy đã lưu (`user@host[:port]`, IPv6 có ngoặc), trừ chính profile đang sửa. Vẫn đi qua `validate_jump` | `ui/workspace-shell.js` |
| F21 danh sách bằng bàn phím | Từ ô tìm, ArrowDown vào danh sách. Mũi tên/Home/End di chuyển với roving tabindex. ContextMenu hoặc Shift+F10 mở menu; Esc đóng menu và trả focus | `ui/workspace-shell.js` |
| Pane sang máy chủ khác | Chuột phải/menu bàn phím → **Mở thành pane trong tab này**. Ctrl+Shift+K liệt kê "Pane mới: …" cho máy đã lưu. Giới hạn 4 pane/tab và 32 pane tổng giữ nguyên | `ui/workspace-shell.js`, `ui/snippets.js` |
| F22 copy khi bôi đen | Cài đặt → Terminal. Mặc định tắt, lưu trong localStorage như font/theme. Dùng cùng đường copy (Windows có tự xóa clipboard) | `ui/terminal-ux.js` |
| F24 màu nền terminal | Cài đặt → Terminal: chọn màu hoặc "Theo bảng màu". Áp ngay cho mọi pane đang mở | `ui/app.js`, `ui/workspace-shell.js` |

Tương thích dữ liệu: mọi trường mới là chuỗi hoặc số, nên binary schema 3 cũ vẫn đọc được (validator cũ nhận trường chuỗi/số tùy ý). Không tăng `schemaVersion`. Validator mới chặn giá trị sai: favorite ≠ 0/1, màu không phải `#rrggbb`, tags quá 20 mục/512 byte hoặc có ký tự điều khiển/bidi, timeout/keepalive ngoài khoảng, bộ đếm không phải số nguyên không âm.

## Kiểm tra (máy Linux cloud, không phải Windows)

- `cargo test --locked -- --test-threads=1`: 42 pass, 8 ignored (thêm `profile_metadata_is_validated_and_usage_is_tracked` và `profile_timing_overrides_defaults_before_destination`).
- `cargo clippy --all-targets -D warnings`, có và không có `--features native-smoke`: sạch. `cargo fmt --check`: sạch. `cargo build --release`: thành công.
- Renderer mock IPC mới `test/ui-parity.cjs`: PASS. Ảnh tại `test-artifacts/ui-parity-followup/server-list.png`.
- Regression: `ui-shell`, `ui-vault`, `session-tools`, `snippets`, `session-log`, `diagnostics`, `retry`: PASS.
- `ui.cjs`, `terminal-ux.cjs`, `terminal-layout.cjs` FAIL **cả trên code trước khi sửa**, với cùng thông báo lỗi (môi trường Linux/xvfb: clipboard, font metric). Không phải hồi quy, nhưng cũng chưa được rerun trên Windows.

Để build trên Linux phải tạo tạm `src-tauri/icons/icon.png` từ `icon.ico`, và đã xóa sau khi build. Tauri Linux yêu cầu file PNG; bản Windows dùng `.ico` nên không đổi cấu hình.

## Chưa kiểm / giới hạn

- Chưa chạy native WebView2/Windows, OpenSSH Windows thật, release exe hay installer. Chưa kiểm timeout/keepalive với máy chủ SSH thật; mới có unit test thứ tự argv.
- Shared SSH (russh) chưa áp timeout/keepalive theo profile. Metrics/SFTP/tmux list vẫn dùng timeout cố định như trước.
- `vault_mark_used` làm thay đổi kho. Nếu đúng lúc đó đang mở form sửa của tab khác, lần lưu sẽ báo "đã được sửa ở tab khác" và tải lại, đúng theo CAS hiện có.
- Màu nền và copy khi bôi đen là cài đặt cục bộ của hồ sơ WebView, không nằm trong kho/backup, giống font/theme.
- Tmux/DA WinSSH 9.5, R12 installer, R11 Linux, kiểm vật lý R08 giữ nguyên disposition.
