## Sửa terminal cục bộ — 2026-11-26

Đã sửa cắt dòng cuối TUI khi resize: FitAddon trừ padding trên xterm, không trừ padding của parent; chuyển8px từ host sang xterm, giữ main min-height0. Mở khóa mặc định tạo đúng một Local trước, layout cũ giữ pending/không tự SSH/startup; đọc snapshot layout trước khi tạo Local để tránh tự ghi đè snapshot. Tối đa32pane gồm Local mới. Đây là yêu cầu mới thay hành vi fresh-empty của lượt UI trước.

Regression13nhómJS, TUI footer sau thu/phóng5lượt ở4kích thước và normal WebView2 resize/zoom4ca đạt. Native full khôngtmux đạt nonce489536a7-6639-4df3-815e-486f89f59410, sourceStable/profileRemovedtrue. EXE16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf, unsigned/no-smoke; lối tắt Desktop giữ cùng đích. User đã lưu/đóng app trước khi thay EXE; không kill phiên người dùng.

Lỗi tmux/DA WinSSH9.5 của lượt trước vẫn chưa sửa; không gọi lần native khôngtmux này là full-tmux pass. Không chạy Codex CLI của người dùng để kiểm TUI; dùng ANSI alternate-screen fixture và normal WebView2/ConPTY riêng. Không kho thật/installer/IME vật lý/systemSSH/PATH/tmux.conf. Xem [báo cáo](docs/TERMINAL_LAYOUT_FIX.md) và test-artifacts/terminal-layout/checkpoint.json.


# Teminal_rust — Windows

**UI update2026-11-26:** đã triển khai bố cục/nhận diện/luồng chính theo bản gốc. [Checklist và bằng chứng](docs/UI_UX_UPDATE.md). **Còn lỗi tmux reconnect của OpenSSH Windows9.5 trong ca tổng hợp**; không nhận mọi gate PASS.

Terminal SSH độc lập Tauri2/Rust/xterm.js; runtime không cần Electron hoặc Node. Phiên bản0.1.0, **R13 audit/bàn giao phạm vi Windows đã chốt hoàn tất ngày2026-11-25**. Client Ubuntu/Linux và CI R11 bỏ theo user; bộ cài/cài-gỡ R12 và kiểm vật lý R08 bổ sung để sau. SSH tới Linux, tmux và metrics remote vẫn được giữ; không nhận parity toàn bộ Electron hoặc mọi phần cứng/IME.

[Bàn giao](docs/RELEASE_HANDOFF.md) có artifact/hash; [audit R13](docs/R13_AUDIT.md) đối chiếu34 yêu cầu và disposition. R03/R07/F30/R10 đã đóng, R13 đã đối chiếu70source/33evidence R10 ở checkpoint lịch sử; bản UI hiện tại có manifest riêng; [HANDOFF](HANDOFF.md) đặt NEXT_TASK NONE. Release exe đã rebuild sau sửa mới, unsigned; installer cũ chưa tương ứng nguồn hiện tại. Không tự mở CLI hoặc chạy bản thường trên kho thật để audit.

## Quickstart Windows

Cần Windows x64, WebView2 Runtime và OpenSSH client trên PATH. Local shell ưu tiên PowerShell7 `pwsh.exe`, dự phòng Windows PowerShell. Shared dùng russh; OpenSSH vẫn cần cho adapter mặc định, SFTP, key/trust helpers và tunnel. Không tự cài/nâng SSH hoặc bật agent.

```powershell
# Cwd: Teminal_rust. Exe sẽ dùng profile thật của tài khoản.
.\src-tauri\target\release\teminal_rust.exe
```

Exe hiện có từ UI update2026-11-26; kiểm SHA-256 trong RELEASE_HANDOFF trước khi dùng. R13 không chạy trên kho thật. Installer cũ0.1.0 không tương ứng nguồn hiện tại, không phải bộ cài mới đã nghiệm thu.

Phát triển từ source cần thêm Node/npm, Rust và Microsoft C++ Build Tools:

```powershell
# Cwd: Teminal_rust
npm.cmd ci
npm.cmd run dev
```

Dev dùng identifier sản phẩm `com.local.teminal-rust`: đóng app và sao lưu dữ liệu trước khi chạy cùng tài khoản. Không dùng build `native-smoke` làm bản thường. R13 không build, cài/gỡ hoặc publish; build bộ cài để R12 sau này.

## Dữ liệu, backup, rollback

Kho ở `app_data_dir/vault.enc` do Tauri xác định cho identifier trên, không mặc định cạnh exe. Trên Windows tìm thư mục identifier trong AppData của tài khoản; profile WebView/layout có thể nằm riêng trong local AppData. Không lấy `Test-Path=False` trong sandbox làm bằng chứng dữ liệu không tồn tại.

AES-256-GCM/scrypt, mật khẩu tối thiểu12 byte. UI phân biệt Tạo kho có nhập lại mật khẩu và Mở kho có sẵn; không tự tạo khi mở nhầm hoặc trạng thái file lỗi. Auto-lock mặc định15 phút, setting1–240 phút lưu trong kho; output remote không tính là hoạt động. Khóa đóng session/hủy tác vụ theo owner.

Schema3 đọc mảng/schema2 và chuyển khi lưu. Snippet group là metadata mới: binary schema3 cũ chưa hiểu group cũng có thể từ chối kho. Không downgrade chỉ dựa số phiên bản0.1.0.

Backup dùng mật khẩu riêng, luôn loại password/passphrase, không nhúng private key; giữ metadata/snippet/settings. Restore merge không ghi đè mục trùng, giữ settings hiện tại và không phục hồi secret đã loại. Rekey giữ credential. Không có cơ chế khôi phục mật khẩu đã quên.

Trước nâng cấp/rekey/rollback: đóng app, sao chép nguyên trạng kho mã hóa và profile WebView sang nơi riêng, giữ đúng binary/hash và mật khẩu của bản sao. Giữ private key/known_hosts riêng. Rollback chỉ dùng dữ liệu tương thích với binary đó; giữ bản dữ liệu mới, không ghi đè bản sao cũ. Backup đã loại secret không thay được bản sao đầy đủ nếu cần giữ credential.

Picker backup/restore/log **đã nghiệm thu R03 B1–B9/L1–L6** trên profile thử qua Windows picker và đối chứng dữ liệu/hash độc lập; xem [báo cáo R03](docs/handoffs/R03.md). Giữ nhiều bản sao độc lập và kiểm khả năng đọc; kết quả profile thử không thay việc bảo quản dữ liệu thật.

## Sử dụng và giới hạn

Lưu host/user/port/key/jump, nhóm/notes/environment, thư mục/lệnh POSIX và tmux. Credential opt-in mã hóa ở Rust, renderer chỉ nhận cờ/version; đổi endpoint/key/jump xóa credential cũ. Xác minh fingerprint độc lập trước trust host mới. Importer SSH config có preview, Host tường minh và tối đa hai hop; không thực thi ProxyCommand/Include/Match hoặc tự kết nối, không nhập trực tiếp vault Electron. Tags/yêu thích/màu, thống kê lần dùng, sắp xếp theo nhóm/gần nhất và timeout/keepalive theo profile đã bổ sung ngày 2026-12-03 (chỉ áp cho SSH OpenSSH, chưa áp cho shared SSH; chưa kiểm native Windows), xem [PARITY_FOLLOWUP](docs/PARITY_FOLLOWUP.md).

Workspace có4 pane/tab,32 pane tổng, kéo tỷ lệ/đổi hướng/rename/phóng/tách/đóng. Restore layout dựng pane chờ, không tự nối mạng/startup. Layout/font/theme là metadata plaintext trong profile WebView, không chứa credential/output và không nằm trong backup kho.

OpenSSH là mặc định. Chọn **SSH chia sẻ** từ pane nguồn rồi thêm shell để tái dùng owner/auth; đóng nguồn giữ sibling. Shared không đọc SSH config/ProxyCommand/CA/certificate và không có tunnel. SFTP dùng OpenSSH riêng; metrics shared dùng exec channel trên owner. Backend kiểm endpoint/profile/lifetime; đóng/khóa không gắn tác vụ cũ vào phiên thay thế.

Reconnect có ngân sách/Stop/close-lock guards, không replay startup; Production/startup hỏi trước. Tmux manager list/attach/kill có xác nhận và stale guard. **R07 lịch sử đạt targeted/full/shared; UI followup mới đạt targeted/shared nhưng full-tmux tái hiện DA contamination khi reconnect**. Không patch upstream/lọc DA/đổi SSH. Xem UI_UX_UPDATE để biết nonce và lỗi; không lấy targeted pass thay full gate. Ngân sách10phút kiểm bằng đồng hồ giả lập, không phải chờ10phút thực.

SFTP có root guard, CRUD/chmod, upload nhiều file/download/progress/cancel và rollback. R05 có picker thật/hash/close-lock lúc transfer. Overwrite cần độc quyền ghi, không phải CAS với writer ngoài. Mất mạng có thể để remote temp/backup; giữ thông báo tên file để phục hồi.

Tunnel Local/Remote/SOCKS bind loopback, danh sách tối đa16 tunnel mỗi profile OpenSSH được lưu mã hóa. Apply/stop reconnect shell sau xác nhận; remote bind còn phụ thuộc GatewayPorts server. Lưu cấu hình và unlock không tự mở mạng; kết nối profile có tunnel phải xác nhận. Stop giữ danh sách đã lưu, lock đóng mọi listener. Shared SSH chưa hỗ trợ forwarding. **Không downgrade binary schema3 cũ trên kho đã lưu danh sách tunnel** vì validator cũ không nhận array. Kiểm mới tại [bàn giao R09](docs/handoffs/R09.md).

Snippet có nhóm/tìm tên/nội dung không dấu, biến `${NAME}`, preview/xác nhận và stale pane guard. Giá trị biến chèn nguyên văn, không tự shell-escape; chỉ gửi khi đang ở shell đúng, không ở prompt mật khẩu/editor.

Metrics Linux opt-in tự làm mới10 giây sau lượt trước, chỉ khi dialog/pane/document hiển thị; không overlap, lỗi dừng auto. Shared tái dùng owner, OpenSSH probe riêng strict trust. Mật khẩu nhập tay dùng một lượt, không giữ để polling. Đóng/ẩn/khóa hủy probe; remote cần `/proc` và `df`.

Output log mặc định tắt, output RAM tối đa4MiB, không ghi riêng phím nhập. Export UTF-8 plaintext có thể chứa secret/mã ANSI remote; không tự redaction toàn bộ output. Close/lock xóa RAM, không tự lưu. R10 chặn export nếu owner thay sau picker; R03 đã kiểm picker/overwrite/Unicode/4MiB và khóa khi picker đang mở.

Diagnostics mặc định tắt và tắt khi lock/restart; chỉ timestamp/enum nhóm/kết quả, không raw args/lỗi/lệnh/output/credential. Xoay2×1MiB, viewer200 record file hiện tại. Error bridge che secret theo chính sách, không suy luận mọi secret không nhãn. Đây là log khác output log.

F1 mở phím tắt, Ctrl+K palette, Ctrl+F search, Ctrl+L khóa; có search count/case, theme/font/zoom, copy/paste/menu và link có xác nhận. UniKey Telex được user báo3 tab đúng/không nhân đôi nhưng không còn marker; VNI/font/clipboard/phím vật lý/OS browser bổ sung đã hoãn, không nhận synthetic thành desktop PASS.

## Kiểm tra / troubleshooting

Lệnh từ root `C:\X1 Gen7 _ Document\Teminal`:

```powershell
node Teminal_rust/test/snippets.cjs
node Teminal_rust/test/diagnostics.cjs
node Teminal_rust/test/smoke-profile.cjs
cargo test --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml -- --test-threads=1
cargo clippy --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml --all-targets --features native-smoke -- -D warnings
node node_modules/electron/cli.js Teminal_rust/test/ui.cjs
node Teminal_rust/test/ssh-fixture.cjs --tauri
```

Offline cần cache dependency. Electron của root chỉ là renderer test/mock IPC, không runtime. Fixture dùng profile/key/trust riêng, cleanup auto profile có nonce/marker sau child close, giữ manual profile. Không chạy hai Cargo/native job trên cùng exe. `tauri-smoke.json` là scratch; xem report nonce có tên riêng trong [VALIDATION](docs/VALIDATION.md). WSL probes/tmux cũ không chứng minh client Linux và không phải yêu cầu R13 hiện tại.

Host key đổi: dừng và đối chiếu fingerprint, không xóa cả known_hosts. Encrypted key lỗi: kiểm đường dẫn và passphrase đúng loại; shared không thay mọi cấu hình OpenSSH. PTY không nhận input5 giây: chỉ owner đó dừng, có thể đã gửi một phần bytes và không tự replay. Thiếu glyph: kiểm font đã cài, không đổi encoding vault. Kho không mở: giữ file/bản sao cũ, không xóa dữ liệu để thử.

UI followup mới có42unit/8ignored,13nhómJS,31ảnh/12contrast,6SSH integration với release helper và normal WebView2/picker thật. Native full khôngtmux/R07targeted/shared/R09/F30/R10 đạt; full-tmux FAIL DA reconnect. [Báo cáo](docs/UI_UX_UPDATE.md) và [RELEASE_HANDOFF](docs/RELEASE_HANDOFF.md) ghi đúng hash, bằng chứng và giới hạn.
