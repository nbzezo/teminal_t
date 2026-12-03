# Sửa cắt dòng cuối và mặc định Local

- Ngày:2026-11-26; trạng thái DONE cho hai yêu cầu này. Lỗi full-tmux cũ giữ nguyên.
- Caller/source:ui/shell.css và ui/workspace.js; không đổi Rust/backend/IPC/schema. Các driver renderer/native cập nhật expectation Local/restore/close-confirmation; không nới các assertion trust/owner/SSH.
- Lỗi cũ:thử có repaint thật cho screenBottom688 > pane683, rows40/cell17; chuyển padding để FitAddon trừ đúng. Case hidden-window lưu riêng, không dùng làm visual acceptance.
- Startup:đọc layout trước khi mở Local, Local mới active và giữ một slot trong32; pane phục hồi vẫn pending. Không mở shell trước unlock, không tự SSH hoặc replay startup.
- Kiểm:TUI alternate-screen/footer5lượt ở4kích thước (terminal-layout/result.json),13JS (ui-update/js-gates.json),normal WebView2 actual-window/zoom4ca (normal-VuKK84/report.json),nativefull khôngtmux nonce489536a7-6639-4df3-815e-486f89f59410; startup/malformed/restore/lock và close confirmation. Không thay test nghiệp vụ bằng mock pass; mock/native được phân biệt.
- Native bất thường lúc hai fixture GUI chạy chồng:exit3221226505/reportstarting, chưa có crash event hỗ trợ rootcause; giữ log, dọn profile bằng nonce, lượt độc lập đạt. Không suy đoán đã sửa crash hoặc xóa failreport.
- Lượt regression ban đầu lộ lỗi thứ tự đọc layout mới và driver chờ close-confirmation; đã sửa rồi kiểm lại.
- Release:16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf,NotSigned/AMD64/no-smoke. Bản f0139d... trước sửa và89evidence/docs của checkpointUI trước nằm test-artifacts/terminal-layout/before theo path gốc. Không ghi đè checkpointUI cũ bằng nguồn mới; nó đã superseded.
- Không rerun picker5ca/sáuSSHintegration/physicalIME ở hotfix này:Rust/IPC/picker không đổi, evidence trước giữ lịch sử. Nativefull mới kiểm SSH/tool/lock; khôngtmux. Lỗi full-tmux/DA9.5 chưa sửa.
- Profile thật không mở; user tự lưu/đóng trước buildrelease; cleanup kiểm không testprocess còn sống. Không CLI/cài-gỡ/commit/push.
- Bước đầu nếu tiếp tục:Tái hiện full-tmux/DA trên fixture với systemSSH9.5; không tự chạy scope transport.
