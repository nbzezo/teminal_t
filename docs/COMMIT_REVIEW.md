# Kiểm tra trước commit — 2026-12-03

Phạm vi là lưu các thay đổi hiện có của Electron và bản Rust vào Git. Đây không
phải một lượt nghiệm thu phát hành hoặc triển khai task R01–R13 mới.

## Electron

- `npm ci` thành công theo lockfile; `npm test` hoàn tất với exit 0, gồm lint,
  vault/backup/import/security, SFTP/tunnel/SSH, local PTY, runtime, UI, IME và
  theme sáng/tối.
- Sửa thêm lỗi backpressure ghi log: lỗi stream, đóng hoặc kết thúc ghi phải
  giải phóng luồng terminal đúng một lần. Test hồi quy nằm trong runtime suite.
- ESLint bỏ qua target/test-artifacts/node_modules lồng nhau và các thư viện
  xterm đóng gói; vẫn kiểm tra nguồn Electron và JavaScript nguồn Rust.
- `npm audit --omit=dev` báo 0 cảnh báo. Lượt cài dependency báo 10 cảnh báo ở
  dependency phát triển (8 moderate, 1 high, 1 critical); chưa nâng dependency.

## Rust

- `cargo test --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml -- --test-threads=1`:
  42 passed, 8 ignored, exit 0.
- Chạy mặc định song song đã gặp lỗi socket Windows 10013/10053 trong
  `askpass_token_required`; chạy riêng và toàn bộ tuần tự đều qua. Chưa khẳng
  định đã sửa hoặc xác định nguyên nhân lỗi khi chạy song song.
- `cargo fmt --check` và Clippy `--all-targets -- -D warnings` đều exit 0.
- Bảy nhóm helper snippets/session-log/diagnostics/retry/marker-input/
  session-launcher/smoke-profile và sáu renderer suite ui/session-tools/
  terminal-ux/ui-shell/ui-vault/terminal-layout đều qua.
- Driver manual R06 được mở nhầm trong lúc chọn test, đã đóng đúng executable
  thử trong `test-artifacts/r06-workspace-QRhOch`; không nhận manual gate PASS.
- Không chạy lại native full-tmux, SSH integration Rust, picker Windows,
  physical IME, installer hoặc Linux CI. Giới hạn tmux/OpenSSH trong HANDOFF
  vẫn giữ nguyên. Không thay bản ứng dụng thật hay cấu hình SSH của người dùng.

## Nội dung Git

- Quét các file ứng viên không thấy mẫu private key thật hoặc token GitHub/AWS
  phổ biến; đây không phải chứng nhận phát hiện mọi loại secret.
- Build, dependency, vault và test-artifacts giữ ngoài Git theo ignore hiện có.
  Tài liệu dẫn đến evidence cục bộ không có nghĩa evidence được đưa lên GitHub.
- File `0` rỗng, chưa rõ nguồn gốc, được giữ nguyên ngoài commit.
