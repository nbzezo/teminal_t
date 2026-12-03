## Sửa terminal cục bộ — 2026-11-26

Đã sửa cắt dòng cuối TUI khi resize: FitAddon trừ padding trên xterm, không trừ padding của parent; chuyển8px từ host sang xterm, giữ main min-height0. Mở khóa mặc định tạo đúng một Local trước, layout cũ giữ pending/không tự SSH/startup; đọc snapshot layout trước khi tạo Local để tránh tự ghi đè snapshot. Tối đa32pane gồm Local mới. Đây là yêu cầu mới thay hành vi fresh-empty của lượt UI trước.

Regression13nhómJS, TUI footer sau thu/phóng5lượt ở4kích thước và normal WebView2 resize/zoom4ca đạt. Native full khôngtmux đạt nonce489536a7-6639-4df3-815e-486f89f59410, sourceStable/profileRemovedtrue. EXE16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf, unsigned/no-smoke; lối tắt Desktop giữ cùng đích. User đã lưu/đóng app trước khi thay EXE; không kill phiên người dùng.

Lỗi tmux/DA WinSSH9.5 của lượt trước vẫn chưa sửa; không gọi lần native khôngtmux này là full-tmux pass. Không chạy Codex CLI của người dùng để kiểm TUI; dùng ANSI alternate-screen fixture và normal WebView2/ConPTY riêng. Không kho thật/installer/IME vật lý/systemSSH/PATH/tmux.conf. Xem [báo cáo](./TERMINAL_LAYOUT_FIX.md) và test-artifacts/terminal-layout/checkpoint.json.


# UI/UX update — 2026-11-26

Trạng thái **IMPLEMENTED_WITH_KNOWN_LIMIT**. UI/UX đã triển khai theo plan: shell/sidebar/header/snippet/settings chung, Yaru/font/palette gốc, connection dialog, owner/generation/focus guards và vault create/open tách riêng. Rust42unit/8ignored,13nhómJS,31ảnh/12contrast, native full khôngtmux/R07default/R07shared/R09Linux/F30/R10, normal WebView2 khôngsmoke và5Windows picker đều đạt. Sáu SSH integration dùng release helper đạt. **Native full-tmux FAIL** nonce5296e707-78d8-469e-80b8-bac870bedb5b: DA của systemOpenSSH9.5 lọt shell khi reconnect (`1cprintf`), timeout remote readiness. Không gọi R07 riêng pass thay cho gate này; upstream không được patch.

## Checklist theo plan

1. [x] Baseline/rollback:70source và EXE cũ giữ tại test-artifacts/ui-update/before; SHA2565377df863945ea30e094352553af5506c6750e6aa959d63f868e9d9abe2d0d03. Root Electron không đổi.
2. [x] Assets: licensed Ubuntu Sans400/500/700, Mono400/700 latin/latin-ext và symbolic SVG có attribution; Yaru light/dark/Aubergine/Tango. Giữ font/theme đã lưu.
3. [x] Shell chung: một sidebar/header/settings/snippet bar; pane chỉ hiện terminal. Header47px, sidebar280px rộng/240px ở900px, drawer dưới900px; tabbar39px, min700×450. Fresh empty; layout version1 restore pending, không tự SSH/startup.
4. [x] Routing: active pane/generation, portal giữ owner, đổi pane đóng dialog; transfer giữ owner cũ; metrics ngừng auto sau đóng. Stale/lock/close không gửi nhầm phiên.
5. [x] Connection dialog chung, trường chính/nâng cao; CAS/endpoint/credential/trust guards. Lưu không nối mạng; connect không tự lưu, lỗi chỉ đóng pane vừa tạo.
6. [x] Header icon có aria-label/tooltip, overflow thay toolbar cuộn ngang; terminal search chung. Palette/Local/kết nối qua workspace; giữ xác nhận clipboard/URL/log/startup.
7. [x] Settings5tab Chung/Terminal/Bảo mật/Backup/Giới thiệu, chỉ hiện chức năng Rust hỗ trợ. Snippet group/search, form biến, preview rồi mới gửi; modal không bị terminal giật focus.
8. [x] Vault status/create/open-existing, confirmation/reveal/Caps Lock/cảnh báo mất mật khẩu;12–1024UTF8byte. Status lỗi disabled; persist_noclobber không ghi đè kho. Unit mismatch/missing/existing/directory/no-clobber.
9. [x] Responsive1400/1200/900/700 không overflow toàn trang; header/sidebar sai lệch≤2CSSpx so mốc gốc47/280/240; keyboard/focus/modal renderer;12key-token contrast assertions. Không phải audit WCAG/screen reader toàn bộ.
10. [x] Rust/JS/visual/native regression đã chạy và lưu riêng từng nonce/sourceStable/profileRemoved.
    - [ ] Native full-tmux chưa pass: lỗi DA nói trên giữ nguyên evidence, không lọc/nới assertion/đổi SSH/PATH/tmux.conf để làm pass.
11. [x] Normal WebView2 thật/profile cô lập/no-smoke: create mismatch không tạo file, tạo kho/empty, hai ConPTY, search/settings/lock; Windows backup Save/Cancel/Open, log UTF8 Save/Cancel. Release custom-protocol/no-smoke,6SSH integration/helper, guard/hash/AMD64/NotSigned/cleanup/docs/checkpoint. Không build installer.

## Artifact và bằng chứng

EXE src-tauri/target/release/teminal_rust.exe, 16260096byte, SHA256

`f0139d976778fa396dcbf8ff8f97380cd18e2c4ca9065ceded7c6a28f26d7e9d`

[Báo cáo UI](UI_UX_UPDATE.md), [manifest nguồn/bằng chứng](../test-artifacts/ui-update/checkpoint.json), [normal](../test-artifacts/ui-update/native-normal-current.json), [visual](../test-artifacts/ui-update/visual/report.json), [full-tmux thất bại](../test-artifacts/ui-update/native-full-tmux-final.json).

Ảnh [Local](../test-artifacts/ui-update/visual/local-dark.png), [hai pane](../test-artifacts/ui-update/visual/panes-2-dark.png), [kết nối](../test-artifacts/ui-update/visual/connection-dark.png), [SFTP](../test-artifacts/ui-update/visual/sftp-list-dark.png), [700px light](../test-artifacts/ui-update/visual/light-700.png). Không công bố phần trăm giống suy đoán.

Normal dùng debugger WebView2 process-only/profile riêng, không registry hoặc browser thật. Backup đi qua formUI; log fixture gọi IPC với owner thật, không tuyên bố đó là output gõ vật lý. Đóng bằng destroy sau lock với capability có sẵn; close confirmation kiểm renderer. R03 B1–B9/L1–L6 là evidence lịch sử sâu hơn, không nhận đã rerun toàn bộ trong UI followup.

Log sandbox10013, selector cũ, ảnh iframe cũ từ compositor cửa sổ ẩn, ComputerUse reset/premature signal/missing-owner driver và full-tmux lỗi đều được giữ. Harness sửa chỉ để chọn đúng UI/owner và chờ kết quả thực; không biến các lượt lỗi thành pass.

## Khác biệt và giới hạn

Window decoration native Tauri khác Electron. Nút chính#c7431a thay accent#e95420 để chữ trắng đạt4.95:1; border/error tăng contrast. Chỉ hiện chức năng Rust đang có. DOM/controller pane cũ vẫn ẩn để module cũ tiếp tục hoạt động; giao diện và routing chung thuộc workspace.

Không kho thật/cài-gỡ/CLI/commit/push. R11 bỏ, R12 hoãn, kiểm vật lý bổ sung R08 giữ disposition. Chưa nghiệm thu screen reader, nhiều màn/DPI, IME/font/clipboard vật lý hoặc mọi remote shell. Lỗi WinSSH9.5 cần scope transport riêng; trạng thái này không phải mọi gate đều PASS.
