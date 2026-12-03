# R06 — workspace và SSH transport dùng chung

Cập nhật 2026-11-23. Thiết kế đã triển khai; kết quả gate và giới hạn bằng chứng nằm ở [bàn giao R06](handoffs/R06.md).

Bổ sung2026-11-24: R09 đã chuyển metrics shared sang exec channel trên owner đã xác thực. R10 sửa SFTP trên shared pane để dùng OpenSSH riêng, kiểm endpoint/lifetime; không quảng cáo SFTP là cùng TCP với shared shell. Xem [VALIDATION R10](VALIDATION.md). Phần thiết kế/gate R06 bên dưới giữ bối cảnh lịch sử.

## Tab và pane

Mỗi job là một tab công việc sở hữu 1–4 ID pane; toàn workspace tối đa 32 pane, khớp backend. Iframe/session ID không đổi khi chuyển tab, đổi hướng, phóng hoặc tách pane. Đóng pane gọi cùng close_terminal để hủy PTY, SFTP/metrics pending và shared channel đúng ID trước khi bỏ iframe. Đóng tab/thoát dùng dialog trong ứng dụng; Hủy giữ phiên, Đồng ý cleanup trước destroy.

Grid hỗ trợ bốn pane. Thanh chia thay 20–80% theo hướng đang chọn; chiều còn lại chia đều. Pointer capture nhận drag qua iframe; mũi tên thay 5%, Home về 50%. ResizeObserver gửi kích thước thật qua IPC. Tab dài cuộn ngang, không ép tên và toolbar terminal thành nhiều dòng làm mất vùng terminal.

workspaceLayout trong localStorage chỉ có version, tên tab (100 ký tự), active tab/pane, hướng/ratio và connectionId. Không có host/user, key path, credential, output/input hoặc startup command. Tên tab là metadata plaintext do người dùng đặt. Chỉ nhớ profile ID khi endpoint và các trường kết nối thực tế vẫn khớp profile đã lưu; cấu hình sửa tay chưa lưu không được khôi phục thành endpoint khác.

Khóa bỏ iframe, giữ layout. Unlock/restart tạo UUID mới và iframe pending; chỉ nạp profile theo ID vào form một lần. Không gọi open_terminal/open_shared_terminal, không tự nối mạng, mở local hay chạy startup. Profile bị xóa hoặc cấu hình chưa lưu thì pane chờ không có endpoint. Người dùng phải chọn kết nối lại rõ ràng.

workspaceWindow nhớ kích thước logical bình thường, vị trí physical và maximized. Không ghi kích thước tối đa đè lên kích thước thường. Restore chọn monitor chứa tọa độ cũ hoặc màn hiện tại, đổi theo scale và chặn ra ngoài workArea; metadata hỏng không vô hiệu hóa close guard. Close guard kiểm phiên thật, hỏi trước, rồi vault_lock và destroy. Không hứa kill tác vụ tmux remote.

## Hai adapter SSH có chủ đích

OpenSSH vẫn mặc định, giữ luồng hiện có: SSH config/alias, xác nhận host mới, auth tương tác, certificate/CA, tunnel và tmux. Probe ControlMaster trên OpenSSH_for_Windows_9.5p2 có đối chứng: kết nối thường thành công, multiplex lỗi Not a socket. Không bật cờ rồi âm thầm fallback thành hai TCP.

Chế độ SSH chia sẻ là adapter russh native opt-in, chọn trước khi mở pane nguồn. Không thể biến transport OpenSSH đã xác thực thành russh. Nút Thêm shell dùng chung chỉ hoạt động với nguồn ở chế độ này và tạo session channel/PTY mới trên cùng owner, không TCP/auth mới.

Chế độ chia sẻ dùng host/user/port/key/jump đã khai, không đọc SSH config hoặc ProxyCommand. UI nói rõ điều này. Host key phải được tin trước trong known_hosts chuẩn; đọc cả user/system known_hosts/known_hosts2, kiểm hashed entries qua helper ssh-keygen hiện có, từ chối unknown/changed/revoked và certificate/CA. Test feature chỉ dùng known_hosts fixture. Config/certificate/custom trust/tunnel cần adapter OpenSSH; không quảng cáo SFTP/metrics (vẫn là SSH riêng) thành cùng transport.

Auth hỗ trợ key file thường hoặc mã hóa/passphrase trong kho, password trong kho và agent đang chạy. Không hỏi/nhận credential qua layout hoặc bản public profile. Key path giới hạn 4096, file thường tối đa 1 MiB; nội dung đọc có giới hạn và Zeroizing. Windows agent dùng SSH_AUTH_SOCK hoặc named pipe OpenSSH chuẩn; Unix dùng SSH_AUTH_SOCK. Không bật dịch vụ hay thêm key của người dùng để làm test pass.

Tối đa hai jump dạng user@host:port (IPv6 dùng [host]:port). Mỗi jump chọn đúng một profile đã lưu với endpoint/user/port, key/credential riêng, không có jump lồng. Backend mở direct-tcpip qua từng owner/hop và xác minh từng host key. Không suy alias từ SSH config; hậu tố IPv6 sai bị từ chối thay vì ngầm chọn cổng khác.

## Owner, lifecycle và trust

Identity cố định gồm host/user/port, key, jump chain, profile ID và môi trường. Reuse phải chỉ ra ID pane nguồn còn chạy, đã auth, identity khớp. Public profile snapshot gồm credentialVersion của target/jump và trust entries phải còn nguyên; sửa/xóa profile, credential hay trust yêu cầu kết nối lại owner trước khi thêm shell. Backend đọc policy Production từ profile đã lưu để không tin mỗi environment của request.

Owner giữ client handle, hai hop nếu có và socket guard. Pane giữ channel/input queue/cancel riêng. Đóng nguồn không đóng owner khi còn sibling; channel cuối/lock/drop dọn TCP cả chuỗi. Owner hỏng thì mọi channel nhận kết thúc. Khóa dùng cùng SharedState.clear, kể cả mutex poison vẫn gửi hủy. Giới hạn kích thước/input và giới hạn phiên nằm ở IPC, không chỉ renderer.

Connection/auth giới hạn 30 giây; channel open/PTY/shell ACK giới hạn 10 giây; input queue có hạn và chờ 5 giây. Chờ PTY/shell ACK thật, giữ output sớm tối đa 64 KiB. PendingChannel guard đóng channel khi cancel/error, không để shell mồ côi trên owner còn sibling. Hủy trong lúc server chưa xác nhận channel allocation drain tối đa 2 giây; nếu không xác định/dọn được channel thì coi owner lỗi và ngắt socket, kéo theo các shell dùng chung. Đây là failure fan-out, không phải fallback transport. Socket guard cũng đóng kết nối nếu auth/key lỗi giữa chuỗi jump.

Thêm shell không kế thừa startup hoặc tmux của nguồn. Production vẫn hỏi qua dialog workspace; startup của nguồn cũng phải được duyệt trước khi gửi remote command qua helper quoting sẵn có. Nhánh thêm shell không tự replay lệnh đã chạy.

## Gate và giới hạn

Native observer ở server đếm TCP/auth/session channel, nhận PTY/window-change và quan sát cleanup. Gate cần một TCP/auth nhưng hai channel; đóng nguồn giữ sibling; resize/output/Unicode riêng; wrong credential không mở shell; trust/profile/credential/policy đổi không reuse; pending PTY/auth close/lock không để socket/channel mồ côi; owner lỗi fan-out. Không dùng hai process SSH để nhận PASS reuse.

Computer Use kiểm trực tiếp tên Unicode, drag hai hướng, hủy/đồng ý đóng, maximized/normal bounds và restart hai tiến trình. Observer helper chỉ đọc state/PTY; kho fixture được test driver tạo sẵn, không dùng auth hay kho thật. Report CUA ghi hash binary riêng, không biến nó thành bằng chứng auth mới của binary khác.

Máy kiểm có một monitor scale 1; nhiều monitor/scale khác được kiểm bằng fixture renderer, chưa nghiệm thu phần cứng nhiều màn. Agent thật Stopped/Disabled trong CIM mới, không có ca agent sign thực; không tự bật dịch vụ. Linux build/CI thuộc R11; không nhận Windows test thành Linux pass. Đây là giới hạn bằng chứng, không phải những tính năng được giả lập để đổi trạng thái DONE.
