# R08 — kiểm desktop thật / UniKey Telex

Ngày cập nhật: 2026-11-24 (Asia/Saigon). Người dùng chọn **UniKey Telex**. VNI chưa được kiểm; synthetic composition/keyCode229 và UTF-8 transport không thay bằng chứng bộ gõ thật.

Chỉ dùng cửa sổ **R08 - isolated Telex test** do harness mở: kho/profile/key/known_hosts và tmux server riêng. Không nhập secret/dữ liệu công việc. Ba tab:1 Local PowerShell,2 SSH shell WSL,3 tmux WSL, đều là PTY/SSH thật. Mỗi dòng đã được điền sẵn tiền tố lệnh ASCII, chưa Enter. Thời hạn cửa sổ30 phút.

## T1–T3 — Telex, Enter, Backspace, mũi tên

Bật UniKey Telex/V thủ công. Không paste nguyên câu để thay bài IME. Trên từng tab, gõ `Tieengs Vieetj` bằng bàn phím để thành **Tiếng Việt**; thử Backspace/Left/Right sửa rồi hoàn tất lại đúng cụm từ, xác nhận không mất dấu/nhân đôi chữ/phím bị cướp.

- Ctrl+1 Local: sau cụm từ, gõ `')` rồi Enter. Output riêng phải có `R08_TELEX_LOCAL_Tiếng Việt`.
- Ctrl+2 SSH: sau cụm từ, gõ `'` rồi Enter. Output riêng phải có `R08_TELEX_SSH_Tiếng Việt`.
- Ctrl+3 tmux: sau cụm từ, gõ `'` rồi Enter. Output riêng phải có `R08_TELEX_TMUX_Tiếng Việt`.

Tick từng ô Telex trong panel thử chỉ sau khi tự kiểm. Output marker được observer đối chiếu; lệnh echo trên prompt không được tính là kết quả. Thử một từ đang soạn rồi Escape/Backspace trước khi chốt; F1/Ctrl+K không được tự bật khi IME báo composition/229. Sau split/reconnect/modal, focus phải về pane đúng; không gửi chữ sang pane khác.

## C1–C4 — clipboard và phím thật

Chỉ chọn nội dung mẫu trong terminal. Ctrl+Shift+C/Ctrl+Insert hoặc menu chuột phải Sao chép; paste bằng Ctrl+Shift+V/Shift+Insert/menu Dán. Ctrl+C phải vẫn là ngắt shell, không copy. Paste nhiều dòng phải hỏi, Hủy không gửi; Đồng ý gửi đúng một lần và đúng pane. Xterm dùng bracketed paste khi remote bật mode2004; bài raw-byte tự động đã kiểm riêng.

Sau lần copy chủ động từ app, bấm **Kiểm clipboard an toàn**. Self-check native chỉ chạy nếu clipboard là plain text/empty; nếu đang có hình/HTML/custom format thì SKIPPED và giữ nguyên. Nó giữ Windows clipboard lock suốt kiểm/khôi phục, không in nội dung cũ vào report.

Chọn tự xóa15s, copy nội dung mẫu và kiểm sau hạn. Lặp lại: copy mẫu rồi chủ động copy một nội dung mới trước hạn; timer cũ phải giữ nội dung mới, kể cả copy lại cùng chuỗi với sequence mới. Auto-clear mặc định tắt, không xóa clipboard history của Windows/app khác. Native read/write/compare-clear giữ lock OS; lỗi clipboard bận được retry hữu hạn. Linux dùng clipboard WebView, chưa có auto-clear nguyên tử.

Tick ô **Copy/paste và phím thật** sau khi kiểm. Chỉ tự động có clipboard mock không được tick thay.

## U1 — URL/browser thật

Ở tab Local đã có URL mẫu `https://example.com/#teminal-r08-test`. Ctrl+click phải hỏi; Hủy không mở, Đồng ý mở đúng trình duyệt mặc định/URL đó. Không mở URL output tự động. Chỉ http/https, không credential; file/javascript/data bị chặn ở Rust. Tick ô URL chỉ khi thấy browser thật.

## F1 — giao diện/focus

F1 mở bảng phím tắt; đóng bằng Escape trả focus đúng terminal. Ctrl+N tạo tab SSH chờ, Ctrl+Shift+N local; Ctrl+Tab/Shift+Tab và Ctrl+1–9 đổi tab, Alt+1–4 đổi pane. Ctrl+Shift+E/O chia hai hướng; Ctrl+W đóng pane, Ctrl+Shift+W hỏi đóng tab; Ctrl+L khóa. Modal đang mở không được mở/chuyển/đóng workspace; IME composition/229 nhường phím.

Ctrl+F tìm; Enter/Shift+Enter, nút Trước/Tiếp, Aa case-sensitive và số đếm đúng. Ctrl+/-/0 đồng bộ cỡ chữ, theme sáng/tối/system và font fallback giữa pane. Kiểm chữ Việt/emoji có glyph, pane nhỏ vẫn cuộn toolbar và nhìn được focus/nhãn.

## Chốt

Sau khi các ô bắt buộc đều tự kiểm, bấm **Hoàn tất lượt thử**. Harness đối chiếu marker Telex và status clipboard rồi ghi report/đóng app/cleanup fixture. Nếu có lỗi hoặc chưa kiểm đủ, báo nguyên bước; không bấm hoàn tất để tạo PASS giả. Các trạng thái auto/self-check/manual phải được phân biệt trong bàn giao. R07 lỗi OpenSSH9.5 vẫn WAITING; R08 dùng shared SSH cho ca tmux để không bỏ qua khoản chờ đó.

Computer Use [SKILL.md](<C:/Users/tuand/.codex/plugins/cache/openai-bundled/computer-use/26.1117.41037/skills/computer-use/SKILL.md>) yêu cầu theo [guidance.md](<C:/Users/tuand/.codex/plugins/cache/openai-bundled/computer-use/26.1117.41037/docs/guidance.md>), trong đó ghi “Do not automate terminal applications”. Vì vậy các lần gõ/clipboard/phím thật trong terminal ở checklist này do người dùng thao tác; driver API/DOM chỉ được ghi là tự động, không nhận thành UniKey thật.
