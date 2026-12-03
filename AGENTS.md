# Hướng dẫn tiếp tục Teminal_rust

Khi làm dự án Teminal_rust, đọc theo thứ tự:

1. `Teminal_rust/HANDOFF.md`: task tiếp theo, điểm dừng và tiến trình còn sống.
2. `Teminal_rust/ROADMAP.md`: phạm vi, phụ thuộc, điều kiện hoàn thành của task đó.
3. `Teminal_rust/PROGRESS.md` và các file nguồn/test liên quan.

## Một task lớn trong một phiên

- Mỗi phiên chỉ chạy một task có mã R01–R13. Không tiếp tục task lớn tiếp theo trong cùng lịch sử hội thoại.
- Khi bắt đầu, kiểm tra trạng thái worktree, công cụ, tiến trình và bằng chứng hiện tại. Không xem ghi chú cũ là kết quả kiểm tra mới.
- Khi xong hoặc cần chuyển phiên: cập nhật trạng thái/ghi chú đúng task trong ROADMAP, cập nhật HANDOFF và ghi báo cáo `Teminal_rust/docs/handoffs/Rxx.md` theo mẫu ở HANDOFF.
- Sau task DONE: chuẩn bị phiên Codex CLI mới bằng `node Teminal_rust/tools/start-next-session.cjs --print`, rồi mở bằng lệnh không có `--print` khi đang được yêu cầu tiếp tục triển khai. Kết thúc phiên cũ sau khi bàn giao; không chạy hai task song song trên worktree này.
- Nếu chỉ đang lập kế hoạch, không khởi chạy task tiếp theo. Nếu cần người dùng/công cụ, ghi rõ điểm chờ và bước gỡ vướng; không đánh dấu DONE bằng mock hoặc suy đoán.
- Task chưa xong thì phiên mới tiếp tục cùng mã task; không bỏ dở để chuyển mã khác cho dễ đạt kiểm tra.
- Launcher tạo phiên Codex CLI riêng, không phải tab chat mới trong ứng dụng hiện tại. Không dùng `resume`/`fork`, không tắt sandbox hay cơ chế phê duyệt để giả lập phiên mới.

## Giữ nguyên dữ liệu và phạm vi

- Clone ở `Teminal_rust/`; bản Electron ở root là tham chiếu. Root đang có nhiều thay đổi từ trước, kể cả file chưa rõ nguồn gốc. Không reset, clean, xóa hoặc stage hàng loạt.
- Không tự commit/push/publish hoặc cài/gỡ bản ứng dụng thật của người dùng. Kiểm tra installer phải dùng đích thử đã xác minh, bảo toàn kho và known_hosts.
- Không sửa cấu hình tmux/SSH hoặc PATH hệ thống để làm test pass. Chỉ dùng fixture/temp hoặc cấu hình riêng của tiến trình được nêu rõ.
- Build phát hành không được bật `native-smoke`. Những kiểm tra cần hộp thoại thật phải phân biệt với renderer/mock và test helper.
- Với thay đổi Rust, frontend, IPC: kiểm tra cả caller, đăng ký command, fixture và test có liên quan. Không thêm tính năng ngoài task; không bỏ mục đã cam kết chỉ vì khó kiểm chứng.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
