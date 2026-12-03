## Sửa terminal cục bộ — 2026-11-26

Đã sửa cắt dòng cuối TUI khi resize: FitAddon trừ padding trên xterm, không trừ padding của parent; chuyển8px từ host sang xterm, giữ main min-height0. Mở khóa mặc định tạo đúng một Local trước, layout cũ giữ pending/không tự SSH/startup; đọc snapshot layout trước khi tạo Local để tránh tự ghi đè snapshot. Tối đa32pane gồm Local mới. Đây là yêu cầu mới thay hành vi fresh-empty của lượt UI trước.

Regression13nhómJS, TUI footer sau thu/phóng5lượt ở4kích thước và normal WebView2 resize/zoom4ca đạt. Native full khôngtmux đạt nonce489536a7-6639-4df3-815e-486f89f59410, sourceStable/profileRemovedtrue. EXE16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf, unsigned/no-smoke; lối tắt Desktop giữ cùng đích. User đã lưu/đóng app trước khi thay EXE; không kill phiên người dùng.

Lỗi tmux/DA WinSSH9.5 của lượt trước vẫn chưa sửa; không gọi lần native khôngtmux này là full-tmux pass. Không chạy Codex CLI của người dùng để kiểm TUI; dùng ANSI alternate-screen fixture và normal WebView2/ConPTY riêng. Không kho thật/installer/IME vật lý/systemSSH/PATH/tmux.conf. Xem [báo cáo](./TERMINAL_LAYOUT_FIX.md) và test-artifacts/terminal-layout/checkpoint.json.


# Bàn giao Windows — UI update2026-11-26

**IMPLEMENTED_WITH_KNOWN_LIMIT**. UI/UX đã triển khai theo plan: shell/sidebar/header/snippet/settings chung, Yaru/font/palette gốc, connection dialog, owner/generation/focus guards và vault create/open tách riêng. Rust42unit/8ignored,13nhómJS,31ảnh/12contrast, native full khôngtmux/R07default/R07shared/R09Linux/F30/R10, normal WebView2 khôngsmoke và5Windows picker đều đạt. Sáu SSH integration dùng release helper đạt. **Native full-tmux FAIL** nonce5296e707-78d8-469e-80b8-bac870bedb5b: DA của systemOpenSSH9.5 lọt shell khi reconnect (`1cprintf`), timeout remote readiness. Không gọi R07 riêng pass thay cho gate này; upstream không được patch.

## Artifact

| Artifact | Byte | SHA256 |
|---|---:|---|
|src-tauri/target/release/teminal_rust.exe|16260096|f0139d976778fa396dcbf8ff8f97380cd18e2c4ca9065ceded7c6a28f26d7e9d|
|test-artifacts/ui-update/before/teminal_rust.exe|15832576|5377df863945ea30e094352553af5506c6750e6aa959d63f868e9d9abe2d0d03|

EXE mới AMD64/NotSigned/custom-protocol/không native-smoke; dùng release helper trong6integration. Normal GUI được kiểm bằng debug build khôngsmoke có identifier/app-data riêng, không phải chạy GUI EXE sản phẩm trên kho thật. Installer NSIS cũ2441575byte/hash105a43e0e6ba96f362ba93bc1ff054d37401975a0b7672b35d57fc6e282eafc5 vẫn lịch sử, không tương ứng nguồn mới. Không publish hoặc cài/gỡ.

[Báo cáo UI](UI_UX_UPDATE.md), [manifest nguồn/bằng chứng](../test-artifacts/ui-update/checkpoint.json), [normal](../test-artifacts/ui-update/native-normal-current.json), [visual](../test-artifacts/ui-update/visual/report.json), [full-tmux thất bại](../test-artifacts/ui-update/native-full-tmux-final.json).

## Vận hành và rollback

[README](../README.md) có lệnh chạy và hướng dẫn backup. EXE bình thường dùng profile thật; cần WebView2/OpenSSH, không cần Node/Electron lúc chạy. AES-GCM/scrypt/schema3 không đổi; create/open IPC tách rõ, tạo kho không ghi đè. Snippet group/tunnel array có từ trước; binaryschema3 cũ có thể từ chối capability mới, không downgrade chỉ dựa version0.1.0.

Trước nâng cấp/rekey/rollback: đóng app, sao chép nguyên kho mã hóa và profile WebView, giữ binary/hash/password tương ứng cùng privatekey/known_hosts. Không ghi đè dữ liệu mới hoặc bản sao cũ. Backup loại credential/privatekey, merge giữ mục trùng và settings; không thay bản sao đầy đủ nếu cần giữ secret. Layout/font/theme là metadata plaintext không chứa credential/output.

R11 bỏ, R12 hoãn, kiểm vật lý bổ sung R08 hoãn; Telex user-reported không có marker tương quan. Không screen-reader/fullWCAG/multipleDPI/agent mọi loại. Shared không đọc SSHconfig/CA/cert/tunnel; SFTP transport riêng, mất mạng có thể để residue được báo tên. Log plaintext có thể chứa secret/ANSI, không tự redaction mọi output.

## Tiếp tục

UI implementation đã bàn giao; validation full-tmux còn lỗi nêu trên, không ghi DONE toàn bộ gate. Nếu mở scope transport: đọc log native-full-tmux-final.json rồi tái hiện reconnect với systemOpenSSH9.5 trên fixture trước khi sửa, giữ bản pass targeted/shared. Không tự đổi SSH/PATH/tmux.conf hoặc lọc dữ liệu. Không CLI/commit/push. R13/R10/checkpoint cũ bất biến, tài liệu trước lần chốt này ở test-artifacts/ui-update/docs-before-final. Verifier mới: node Teminal_rust/test-artifacts/ui-update/verify-checkpoint.cjs (từ root).
