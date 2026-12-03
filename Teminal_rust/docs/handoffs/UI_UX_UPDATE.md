# R13 — UI/UX followup

- Ngày:2026-11-26, chat hiện tại theo user; không CLI.
- Trạng thái:IMPLEMENTED_WITH_KNOWN_LIMIT; UI triển khai, full-tmux validation còn FAIL.
- Mã yêu cầu:F01–F34 trong phạm vi Rust hiện có, chủ yếu vault/workspace/terminal/tools. Không mở rộng missing Electron features.
- Phạm vi:UI/UX đã triển khai theo plan: shell/sidebar/header/snippet/settings chung, Yaru/font/palette gốc, connection dialog, owner/generation/focus guards và vault create/open tách riêng. Rust42unit/8ignored,13nhómJS,31ảnh/12contrast, native full khôngtmux/R07default/R07shared/R09Linux/F30/R10, normal WebView2 khôngsmoke và5Windows picker đều đạt. Sáu SSH integration dùng release helper đạt. **Native full-tmux FAIL** nonce5296e707-78d8-469e-80b8-bac870bedb5b: DA của systemOpenSSH9.5 lọt shell khi reconnect (`1cprintf`), timeout remote readiness. Không gọi R07 riêng pass thay cho gate này; upstream không được patch.
- File:ui/theme.css,fonts.css/fonts/licenses,icons.js,shell.css,workspace-shell.js,pane-host.js; index/session/workspace/app/terminal-ux/snippets/session-log/sftp/metrics; Rustvault/main/smoke; testdrivers/fixtures/ui-dom/ui-shell/ui-vault/ui-visual/ui-native-normal; docs. Manifest liệt kê hash đầy đủ.
- Kiểm chứng:rust-gates.json5gate,js-gates.json13gate,native7report(6pass/1fail),normal no-smoke5picker,release-integration6pass. Cwdroot hoặc Teminal_rust được ghi trong runner/gate; Node24.15/Cargo1.100/systemOpenSSH9.5p2, WSLfixtureLinux, WebView2Edg158.
- Bằng chứng:test-artifacts/ui-update/checkpoint.json, native-*-gate.json/nonces/sourceStable; visual/report.json31ảnh/12contrast; normal-SM8Hsy/report.json; EXE16260096byte/SHA256f0139d976778fa396dcbf8ff8f97380cd18e2c4ca9065ceded7c6a28f26d7e9d.
- Giới hạn:full-tmux nonce5296e707-78d8-469e-80b8-bac870bedb5b DA1cprintf, sourceStable/profileRemovedtrue. Không lọc/nới test/đổi SSH. R07targeted/shared pass không thay fullgate. Không screenreader/fullWCAG/physicalIME/font/clipboard/multiDPI/installer; R11 bỏ/R12 hoãn.
- Tiến trình:normal app closed exit0; cleanup.json kiểm mới không app/build/SSH/fixture thử. Profile manual/evidence giữ lại; không xóa temp không rõ nguồn.
- Bước đầu phiên sau nếu có scopefix:đọc full-tmux report rồi tái hiện reconnect trên systemOpenSSH9.5 với fixture, trước khi chọn cách sửa. Không tự chạy transport task.
- NEXT_TASK:NONE tự động; user quyết định scope transport/installer sau.
