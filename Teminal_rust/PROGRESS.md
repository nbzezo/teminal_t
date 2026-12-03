## Sửa terminal cục bộ — 2026-11-26

Đã sửa cắt dòng cuối TUI khi resize: FitAddon trừ padding trên xterm, không trừ padding của parent; chuyển8px từ host sang xterm, giữ main min-height0. Mở khóa mặc định tạo đúng một Local trước, layout cũ giữ pending/không tự SSH/startup; đọc snapshot layout trước khi tạo Local để tránh tự ghi đè snapshot. Tối đa32pane gồm Local mới. Đây là yêu cầu mới thay hành vi fresh-empty của lượt UI trước.

Regression13nhómJS, TUI footer sau thu/phóng5lượt ở4kích thước và normal WebView2 resize/zoom4ca đạt. Native full khôngtmux đạt nonce489536a7-6639-4df3-815e-486f89f59410, sourceStable/profileRemovedtrue. EXE16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf, unsigned/no-smoke; lối tắt Desktop giữ cùng đích. User đã lưu/đóng app trước khi thay EXE; không kill phiên người dùng.

Lỗi tmux/DA WinSSH9.5 của lượt trước vẫn chưa sửa; không gọi lần native khôngtmux này là full-tmux pass. Không chạy Codex CLI của người dùng để kiểm TUI; dùng ANSI alternate-screen fixture và normal WebView2/ConPTY riêng. Không kho thật/installer/IME vật lý/systemSSH/PATH/tmux.conf. Xem [báo cáo](docs/TERMINAL_LAYOUT_FIX.md) và test-artifacts/terminal-layout/checkpoint.json.


# UI update2026-11-26 — IMPLEMENTED_WITH_KNOWN_LIMIT

UI/UX đã triển khai theo plan: shell/sidebar/header/snippet/settings chung, Yaru/font/palette gốc, connection dialog, owner/generation/focus guards và vault create/open tách riêng. Rust42unit/8ignored,13nhómJS,31ảnh/12contrast, native full khôngtmux/R07default/R07shared/R09Linux/F30/R10, normal WebView2 khôngsmoke và5Windows picker đều đạt. Sáu SSH integration dùng release helper đạt. **Native full-tmux FAIL** nonce5296e707-78d8-469e-80b8-bac870bedb5b: DA của systemOpenSSH9.5 lọt shell khi reconnect (`1cprintf`), timeout remote readiness. Không gọi R07 riêng pass thay cho gate này; upstream không được patch.

Release SHA256f0139d976778fa396dcbf8ff8f97380cd18e2c4ca9065ceded7c6a28f26d7e9d; [checklist](docs/UI_UX_UPDATE.md), test-artifacts/ui-update/checkpoint.json. Normal/picker PASS và cleanup hoàn tất. Không installer/kho thật/CLI/commit; R11/R12/R08 disposition giữ nguyên. Các checkpoint bên dưới là lịch sử.

# Cập nhật tồn đọng 2026-11-24

## R13 hoàn tất — 2026-11-25

Audit/bàn giao phạm vi Windows đã chốt DONE, NEXT_TASK NONE. Đối chiếu34F/14mốc,70source/33evidence R10, checkpoint R03/R07/F30 và release/installer PE/hash/signature; tài liệu/link được kiểm. README bỏ trạng thái chờ R03/OpenSSH/R10 đã hết hiệu lực; R13_AUDIT/RELEASE_HANDOFF/handoff/ma trận/roadmap thống nhất. Bằng chứng test-artifacts/r13-followup-checkpoint.json và verifier kèm theo; audit/checkpoint gốc bất biến, tài liệu trước chốt lưu riêng. Không rerun runtime/build/installer/CI, không đổi source/lock/config/rootdirty/kho thật/SSH/PATH/tmux/known_hosts/commit/push/CLI. R11 bỏ/R12 hoãn, R08 Telex user-reported và manual bổ sung hoãn giữ nguyên; unsigned release không phải installer đã nghiệm thu.

## R10 hoàn tất — 2026-11-25

Đã kiểm và hoàn thành trong chat. Sửa đóng protocol SFTP cùng SSH child, tránh request chờ/timeout khi disconnect; giữ nguyên deadline và bảo toàn đích, close/lock dọn temp. Sửa selector test R08 search count để không đọc nhầm span log/tunnel.41unit/8ignored,6 SSH integration dùng release helper, nativeR10 mới/32pane/backpressure/lock/sharedSFTP,3renderer/7helper,Clippy/fmt/production/release/guard đạt. Nonce native718f9e75-df4a-45ad-8955-300979ce04bf, profileRemovedtrue; CIM cuối không app/build/fixture/listener thử.

Release15832576byte/hash5377df863945ea30e094352553af5506c6750e6aa959d63f868e9d9abe2d0d03, unsigned/không smoke; chưa GUI release/installer. Checkpoint mới test-artifacts/r10-followup-checkpoint.json pin70source/33evidence, log lỗi trước sửa/sandbox/selector giữ riêng. R03/R07/F30 đã DONE được đối chiếu provenance. R10/R13 checkpoint gốc giữ lịch sử; transfer cũ lưu nguyênbyte tại r10-transfer-20261124.json. R13 tái audit là bước sau, chưa chạy; R11 bỏ/R12 hoãn/R08 manual hoãn giữ nguyên. Không CLI/kho thật/cài gỡ/SSH/PATH/tmux/known_hosts/commit/push.

## F30 hoàn tất — 2026-11-24

Lưu danh sách tunnel trong profile mã hóa, tối đa16; Local/Remote/SOCKS chạy đồng thời. Lưu không mở mạng; áp dụng/kết nối profile có xác nhận, stop giữ cấu hình, lock đóng tất cả listener, unlock không tự nối. IPC single cũ vẫn đọc, payload mơ hồ/duplicate/port hoặc host sai bị chặn trước spawn; shared SSH từ chối forwarding trước khi đóng phiên hiện tại. Phản hồi lưu đến muộn giữ đúng snapshot và không sửa owner mới.

41 unit/8 ignored, renderer (cả race), Clippy và native F30 cuối PASS; nonce 7aa37032-9c48-4487-af91-64cbead254af, cleanup removed=true. Native regression OpenSSH mặc định không tmux PASS. Xem test-artifacts/f30-checkpoint.json và f30-native-final.json. Schema3 có metadata array tùy chọn: binary cũ từ chối kho đã lưu tunnel, không downgrade. Chưa build release/installer mới. R03/R07/R10 vẫn WAITING; không nâng bằng native fixture này.

# Phạm vi hoàn thiện Teminal_rust

## R13 — Audit hoàn tất, nghiệm thu còn chờ, 2026-11-24

R13 audit/hồ sơ hoàn tất, acceptance WAITING. User bỏ R11 client Ubuntu/Linux/CI, hoãn R12 bộ cài để sau; không coi chúng là PASS và không dùng làm blocker audit. Đã đối chiếu34 F/R01–R12,68 source/31 evidence item và2 exe khớp R10. README sửa trạng thái cũ; thêm RELEASE_HANDOFF/R13_AUDIT. Còn R03 picker, R07/OpenSSH9.5-tmux, R10 và F30 tunnel persistence chưa đóng; R09 mở lại riêng F30, giữ F26/F27/F29 pass. Không chạy build/runtime/installer/CI/CLI, không commit/push.

Disposition R11 SKIPPED_BY_USER, R12 DEFERRED_BY_USER được ghi riêng, không phải DONE. Source/lock/config và artifact binary không đổi; hash/signature NotSigned đo lại, không có installer mới. Tài liệu ở [RELEASE_HANDOFF](docs/RELEASE_HANDOFF.md) và [R13_AUDIT](docs/R13_AUDIT.md); checkpoint R13 ghi toàn bộ proof/giới hạn. Các đoạn R10/R09 bên dưới là lịch sử; audit R13 mới nhất bổ sung F30, không che gate còn thiếu.


## R10 — WAITING, 2026-11-24

R10 WAITING — đã sửa3 lỗi backend: xuất log shared/stale owner, PTY ghi không giữ global mutex/timeout5s, SFTP shared với endpoint/lifetime guard; thêm cleanup harness parent-owned/nonce/marker/async sau close.39 unit/7 ignored,6 SSH integration, renderer baseline/R08/R09, Clippy/fmt/production/release và native R10 pass. Native OpenSSH9.5+tmux vẫn fail DA/reconnect; R03 picker vẫn WAITING. Không mở R11 hoặc CLI.

Native cuối 0e828673-eaf6-4c50-9d8b-070911bdda79:32 shared shell/1TCP1auth,2 channel exact UTF8, timeout PTY khi peer ngừng đọc và sibling vẫn chạy; vault lock khi8 writes nghẽn 5.5ms; log helper chặn same-ID replacement/lock; shared SFTP transport riêng có bind owner. R10 cố ý không cấp SSH fixture để thử cleanup: native workflow exit1 nhưng profile removed=true, không nhận case đó là workflow PASS.

Đo warm/debug local ready1767ms,2000 dòng local1291.3ms, raw echo2.409MiB/s; RAM sampled cây app835.00MiB có trang chung/chuỗi expected/queued input, không phải private/idle. Hai SFTP16MiB mỗi lượt upload12.274, download48.665MiB/s loopback, byte khớp/temp sạch. Bàn giao [R10](docs/handoffs/R10.md), [VALIDATION](docs/VALIDATION.md). Không release/installer, không commit/push/đổi config hệ thống.



## R09 — DONE, 2026-11-24

R09 DONE — nhóm/tìm nội dung snippet và guard preview; metrics opt-in10s không overlap, owner binding và cancel; diagnostics metadata-only mặc định tắt/2×1MiB cùng error redaction.39 unit, Clippy/fmt/production, renderer baseline/R08/R09 và native Linux pass; chi tiết docs/handoffs/R09.md. R03/R07 vẫn WAITING, manual R08 không kiểm lại. Không triển khai R10 trong phiên này.

Native Linux read-only/10s wall-clock: nonce1a1e42ba-4af9-41aa-8fe7-d9448fcd2d12; shared owner không thêm TCP/auth, close hủy riêng channel giữ shell, lock hủy và không polling sau11s. Diagnostics file thật717byte/13 record đúng schema không password/token/keypath/command fixture. Rotation kiểm unit giới hạn256byte; redaction bảo toàn recovery path. Group tùy chọn schema3 đọc dữ liệu cũ, binary cũ chưa hiểu group không được dùng downgrade. Output log/picker F28 giữ R03, không thay bằng diagnostics. Manifest/checks/giới hạn ở test-artifacts/r09-checkpoint.json và docs/handoffs/R09.md.

## R08 — triển khai xong; kiểm bổ sung hoãn theo người dùng, 2026-11-24

Đã hoàn tất shortcut workspace/F1/IME guards/focus; copy-paste/context menu/Windows clipboard sequence guard và auto-clear opt-in; link wrap/emoji + Ctrl-click/xác nhận/http-only backend; search count/case/Trước-Tiếp, zoom và system theme/font đồng bộ. Có caller/command registration/fixture đầy đủ. 36 Rust unit/6 ignored, Clippy/fmt/production check và renderer baseline/R08 cuối pass. Native auto nonce3f5f592c-81c0-4f91-bbe0-33339ca61ce5 pass UTF-8 local/SSH/tmux và byte bracketed paste đúng một lần; OS clipboard self-check SKIPPED vì định dạng non-text, giữ nguyên dữ liệu người dùng.

Người dùng chọn UniKey Telex, báo3 tab đúng/không nhân đôi; sau hỏi đối chiếu nói đã thử rồi, lỡ xóa và không cần kiểm thêm, nếu font lỗi sẽ báo sau. Ghi USER_REPORTED, không tạo marker/tick giả: observer manual nonce3c6215c6-bec1-4732-afae-3025877aeeab chưa có output marker/checkbox. VNI/font/desktop clipboard/phím vật lý/OS browser chưa được nghiệm thu thêm. Lượt manual đã dừng đúng app thử24056; wrapper exit1 là lượt chưa hoàn tất bị dừng theo user, không nhận native PASS. CIM cuối processes[], SSH vẫn System32, không app/fixture còn sống.

Bàn giao [R08](docs/handoffs/R08.md), [checklist](docs/R08_MANUAL_CHECKLIST.md), manifest test-artifacts/r08-checkpoint.json phân biệt auto/native/user-reported/deferred. R08 DONE **phần triển khai theo disposition của người dùng**, không nhận toàn bộ desktop pass. R03/R07 vẫn WAITING. NEXT_TASK đề nghị R09 khi được yêu cầu, chỉ chuẩn bị launcher --print, không chạy task tiếp theo; không commit/push/cài app thật.

## R07 — WAITING, 2026-11-23

Đã triển khai retry1/2/4 giây tối đa3 lần kể từ kết nối thủ công, tmux backoff tối đa30 giây/lần và10 phút; ngân sách không tự reset khi chập chờn, có Stop và hủy khi pane đóng/kho khóa. Giữ endpoint/key/jump/tmux/tunnel/adapter; các pane chung transport nối lại theo group, không mở từng TCP rồi gọi là reuse. Reconnect/tunnel không replay startup; backend chặn startup khi reconnect, giữ strict trust/Production/PTY size/parser launcher.

Manager tmux có list/refresh/attach/kill xác nhận trên endpoint backend của pane, chỉ Teminal-*; tuple name/id/created/serverPid kiểm và hành động trong tmux queue, quote qua shell/tmux, output64KiB/256 phiên/15 giây, cancellation theo close/lock. Đóng pane/kho chỉ detach. Thiếu tmux báo rõ/hướng dẫn SSH thường, không âm thầm fallback mất phiên bền.

Kiểm mới35 Rust unit/6 ignored,5 integration SSH, renderer (gồm hết ngân sách không tự khởi vòng mới), timer fake-clock cap10 phút, helper tmux Linux, Clippy/fmt và production check đều exit0. Native shared cuối passed nonce438467db-44bf-41ab-9b21-d0bbdb8b3449: mất TCP rồi giữ PID/env/startup một lần/Unicode/ANSI/backspace; manager list/attach đúng PID, cancel/stale/injection, kill chỉ selected giữ sibling; Stop và lock không mở thêm TCP. Native full OpenSSH10.4 Preview portable passed nonce473c0d50-c64b-45ce-b96b-4ea011153b82, cùng binary33c24e199e6ef8f8bd14dee7706c8774cb8fdf971bdf61ebfca241f3a1cb0c60. HTML dialog do driver DOM thao tác, không nhận CUA chuột thật;10 phút không chờ wall-clock.

Chưa DONE: OpenSSH9.5 hệ thống vẫn DA reply lọt shell lúc reconnect dù fixture đã hiệu chỉnh PTY. Report r07-openssh-calibrated.json failed nonce03e2148b-7db2-4dac-a2d0-0c04489d6a6d giữ nguyên. Preview chính thức ghi fix #2275 nhưng non-production; chỉ ZIP hash khớp/chữ ký Microsoft Valid và PATH riêng của tiến trình thử, không cài/thay hệ thống. Shared/Preview không thay gate SSH ổn định mặc định. Bàn giao [R07](docs/handoffs/R07.md), manifest test-artifacts/r07-checkpoint.json; NEXT_TASK vẫn R07, không R08/launcher. R03 vẫn WAITING. CIM mới ghi processes[], agent Stopped/Disabled, SSH mặc định vẫn System32. Giữ worktree/root cũ, không commit/push/cài app thật.

## Chốt R05 — DONE, 2026-11-23

Đã hoàn tất phạm vi R05. Hai ca native có kiểm soát trên binary 47e28c955a73ecbb0b2d6e9bd46622a9ab7c6c9f52d5ebf30dfd27b7cfc9143d: đóng tab lúc close-final.bin đạt 94.699.520/268.435.456 byte, tab thứ hai refresh SFTP /scope thành công; khóa kho khi lock-final.bin đang truyền (2.818.048 byte trước click, 47.185.920 byte trong chuyển trạng thái), màn Mở kho xuất hiện. Đối chứng độc lập: không file đích của hai ca, không remote temp/backup tại /scope; sau khóa không SSH con. Report r05-postfix-upload-close.json và r05-postfix-upload-lock.json; tổng test-artifacts/r05-complete.json.

User trước đó báo cả hai pass nhưng cancel-upload.bin thực tế đã hoàn tất ở remote /; r05-postfix-native-user.json giữ kết quả không đủ bằng chứng thời điểm, không nâng thành pass. Hai ca tên riêng ở trên thay thế kết luận đó. Tám report native binary cũ giữ nguyên và được phân biệt với kiểm sau sửa. Root /scope hiển thị đúng, parent disabled; fixture regression root/escape/CRUD/chmod pass, symlink escape là REALPATH mô phỏng, chưa kiểm mọi race symlink OS thật.

Gate cuối không có sửa nguồn sau chạy: 30 Rust unit pass/6 ignored; 5 integration OpenSSH pass với approval, gồm close/clear cleanup, pending picker và timeout 5s; Clippy all-targets/native-smoke -D warnings pass. Picker roundtrip nhiều file/rỗng/32 MiB/Unicode hash khớp; cancel/overwrite/conflict/disconnect/rollback và picker auto-lock có bằng chứng riêng trong lịch sử dưới đây.

Đã đóng cửa sổ thử qua UI, fixture exit0; CIM mới xác minh app8136/fixture20484 và SSH con đều không còn. Kho thử/temp được harness dọn, manifest từng run giữ lại. Không commit/push, không đổi kho/known_hosts/PATH thật. R03 vẫn WAITING / DEFERRED, phải quay lại trước R13. NEXT_TASK R06 chỉ ở phiên mới; phiên này không triển khai hoặc mở R06.

Giới hạn: metadata overwrite không phải CAS, cần độc quyền ghi; mất mạng có thể để remote temp được UI nêu chính xác; UI lỗi disconnect download còn thông báo kỹ thuật sender dropped.


**R05 15:10 +07 — WAITING native sau sửa:** đã tái hiện/sửa upload temp bị sót khi close/clear;30 unit/6 ignored,5 SSH integration,Clippy pass. Drain tối đa5s, pending picker stop ngay; r05-cleanup-fix.json. Tám ca native trước sửa giữ riêng, cần native upload-close/lock trên binary mới. Manual fixture48220 đang mở; NEXT_TASK R05, không R06.

**R05 11:30 +07 — IN_PROGRESS:** native upload disconnect cảnh báo đúng temp; active download lock giữ đích/dọn temp/SSHchild0. Tám report native trong r05-native-current.json. Đang kiểm nhánh upload owner-close/clear riêng bằng test mới, session8248/logr05-owner-close-before.log; chưa DONE, NEXT_TASK R05.

**R05 11:20 +07:** native auto-lock khi upload picker mở pass; chọn file sau khóa không upload, không temp, SSH child về0. Sáu ca native mới đã có report/hash trong r05-native-current.json. Chờ người dùng mở lại kho thử để kiểm active lock; R05 WAITING, NEXT_TASK R05. App4256/fixture18988/session46919 còn, idle=1; không dùng checkpoint cũ làm process check mới.

**R05 — native mới 11:18 +07:** CUA đã kiểm picker download cancel giữ sentinel; đóng tab đang truyền và tab khác tải hash đúng; conflict local giữ dữ liệu mới; disconnect download dọn temp; upload commit lỗi rollback giữ remote cũ. Năm report r05-native-*.json có đối chứng độc lập, tổng r05-native-current.json. Đang kiểm tự khóa khi picker mở, còn active lock/upload disconnect/scope symlink. Chỉ R05, chưa DONE; app 4256/fixture 18988/session46919 vẫn mở, idle kho thử=1 phút.

**R05 — cập nhật tiếp tục 11:02 +07:** sửa giữ cảnh báo backup khi batch upload lỗi và giữ metadata/hash root trong harness. Rust 30 pass/5 ignored, 4 SSH integration pass với approval (gồm disconnect upload/download), Clippy pass. Native download cancel/lifecycle vẫn chờ, không dùng sentinel unchanged làm PASS. Cửa sổ cũ hết watchdog; đang mở cửa sổ mới exec 46919 theo người dùng, lấy PID/port từ manual-current.json. WAITING, NEXT_TASK R05; chỉ R05.

**R05 10:44 +07:** hủy upload file 256 MiB được người dùng xác nhận; kiểm không có file đích/temp ở / và /scope. Report r05-picker-upload-cancel.json. Đã seed remote cancel-test.bin và local sentinel cancel-download.bin cho kiểm hủy download; hash trong manual-current.json. App 28136/fixture 30356 đang mở. WAITING, NEXT_TASK R05.

**R05 — 2026-11-23 10:40 +07, WAITING:** người dùng đã thao tác picker upload/download ba file (32 MiB/rỗng/Unicode) và xác nhận upload Cancel/overwrite tắt-bật, download từ chối-chấp nhận overwrite. Đối chứng nguồn/remote/download khớp SHA-256, không .teminal-* tại remote /. Report test-artifacts/r05-picker-roundtrip.json và r05-picker-overwrite.json. Chưa kiểm hủy đang truyền/disconnect/lock/close/tab isolation, scope /scope; NEXT_TASK R05. App PID 28136, fixture PID 30356 còn phản hồi lúc kiểm 10:40; cửa sổ tối đa 30 phút từ lúc mở. File cancel-test.bin 256 MiB trong uploads để thử hủy. R03 vẫn WAITING / DEFERRED; không làm R06.



**R04 — DONE, 2026-11-23:** màn Host key tra SHA-256/quên có xác nhận, hashed entry/giữ alias/snapshot/backup; caller và importer hỗ trợ hai bastion liên tiếp với identity OpenSSH riêng. Native pass trust failure từng hop, host mới no/yes, passphrase terminal không echo, form credential, reconnect và đóng/auto-lock giữa PTY/SFTP/metrics đang auth (server observer thấy 3 socket về 0). Sửa race output PTY trước open IPC khiến mất cursor response, renderer test tái hiện pass. Rust 29 unit pass/4 ignored; ba ignored SSH chạy riêng, renderer, Clippy/fmt pass. [Bàn giao](docs/handoffs/R04.md), report `r04-native-complete.json`, nonce `7af647ab-1b81-4fb9-89c1-0eaae6ef6826`. Agent Stopped/Disabled chưa test; confirm save/forget dùng stub, màn chỉ quản lý known_hosts mặc định và cần tránh writer ngoài ứng dụng. R03 vẫn WAITING / DEFERRED; R05 chưa bắt đầu, chỉ làm ở phiên mới. Các checkpoint IN_PROGRESS dưới đây là lịch sử.

**R04 — 2026-11-22, IN_PROGRESS; NEXT_TASK R04:** đã tách prompt askpass password/passphrase, chặn gửi passphrase vào password fallback, thêm unit cleanup listener. Fixture public key/chữ ký thật, encrypted key và jump + target có host key riêng. Native IPC/OpenSSH pass PTY/SFTP/metrics cho key mã hóa đúng/sai, password sai, jump và host mới/key đổi bị từ chối độc lập ở mỗi hop; báo cáo cuối tại [R04](docs/handoffs/R04.md). Rust 27 unit pass/4 ignored; ba ignored SSH chạy riêng pass, Clippy pass. Còn quản lý fingerprint F11, accept host mới/form auth bằng UI và lifecycle giữa handshake. Agent hiện Stopped/Disabled chưa test; hai bastion liên tiếp chưa hỗ trợ/chưa test. Không đánh dấu R04 DONE hoặc mở R05. R03 vẫn WAITING / DEFERRED. Các checkpoint bên dưới là lịch sử.

**Quyết định mới nhất:** người dùng hoãn kiểm chứng picker R03 để làm sau. R03 WAITING / DEFERRED, F09/F28 chưa nghiệm thu; giữ checklist và dữ liệu thử, phải quay lại trước R13. NEXT_TASK R04 ở phiên mới; không triển khai R04 trong phiên R03.

**Điểm vào từ 2026-11-22:** [HANDOFF.md](HANDOFF.md) ghi task tiếp theo; [ROADMAP.md](ROADMAP.md) quản lý thứ tự, phụ thuộc và nghiệm thu R01–R13. R01 và R02 đã DONE; người dùng cho phép R02 cùng phiên sau R01. [Ma trận 34 yêu cầu](docs/FEATURE_MATRIX.md), [báo cáo R01](docs/handoffs/R01.md), [báo cáo R02](docs/handoffs/R02.md). R03 đang WAITING. Các kết quả không ghi R02 bên dưới vẫn là lịch sử; ô đã tick không đồng nghĩa ngang tính năng Electron.

**R03 — tiếp tục:** đã build debug không native-smoke với identifier riêng và appDirectoriesOverride trỏ thư mục thử trong workspace; mở cửa sổ `R03 - isolated picker test`, PID 17596, Responding=true, EBWebView ở thư mục thử đã xác minh. Manifest/hash ở `test-artifacts/r03-picker/manual-current.json`. Chờ người dùng thao tác backup-native.enc; chưa tính picker pass. Không làm R04.

**R03 — 2026-11-22, WAITING:** đã kiểm công cụ hiện tại: không có node_repl, @oai/sky trả ERR_MODULE_NOT_FOUND. Bốn Rust unit backup và helper log pass mới; đây không phải picker native. Đã có [checklist](docs/R03_PICKER_CHECKLIST.md), [báo cáo R03](docs/handoffs/R03.md) và dữ liệu tạm có hash/size trong test-artifacts/r03-picker. Chưa thao tác hộp native; F09/F28 vẫn chờ người dùng trên VM/tài khoản thử riêng hoặc phiên có Computer Use. Không sửa app/IPC, không ghi đè report R02, không làm task tiếp theo.

**R02 — kiểm mới:** schema 3 tương thích đọc mảng/schema 2; lưu credential mã hóa chỉ ở Rust, clone ID/metadata, settings CAS, notes/environment/startup POSIX/tmux, importer preview/merge và bỏ cắt 100 mục. Backup luôn loại credential, restore giữ settings hiện tại; rekey giữ secret/snippet/settings. 25 unit pass/4 ignored, ba bài SSH ignored chạy riêng pass, renderer UI (108 mục)/native Tauri pass, helper snippet/log và fmt/Clippy pass. Native nonce `090f9c36-acf5-4395-8f73-c55954bba629` lưu ở `test-artifacts/r02-native.json`; source hash manifest riêng. Chưa làm picker/IME/installer/CI hoặc encrypted-key/agent/hai-hop. Bản cài cũ không chứa R02; cần build cuối R12. Không tick xong nhóm backup/SFTP vì picker thật còn R03/R05.

R01 chỉ sửa tài liệu, đối chiếu nguồn/IPC/fixture và đo artifact hiện có. Mọi ô chưa tick có task/điều kiện đạt trong ma trận; không tick thêm bằng audit. Installer hiện 2441575 byte (~2,33 MiB), SHA-256 `105a43e0e6ba96f362ba93bc1ff054d37401975a0b7672b35d57fc6e282eafc5`. Chưa có manifest gắn artifact với snapshot nguồn; cần build cuối ở R12. Không triển khai R02 trong phiên R01.

Ứng dụng độc lập Tauri 2 + Rust tương tự SSH Manager; bản Electron là tham chiếu và được giữ nguyên.

- [x] Tauri shell, Rust PTY và OpenSSH
- [x] Backend nhiều phiên, resize và đóng phiên
- [x] Kiểm chứng UI thật, nhiều tab và vòng đời phiên
  - Smoke Tauri/WebView2 + backend thật pass mở kho bằng UI, hai PTY input/output UTF-8/emoji, cách ly phiên, resize/validation, hai tab dùng chung dữ liệu mã hóa, auto-lock từ timer backend, chặn đọc sau khóa và mở lại dữ liệu đã lưu. Báo cáo có nonce riêng tại `test-artifacts/tauri-smoke.json`.
  - Renderer Chromium/mock IPC còn kiểm tra SFTP text an toàn, tiến độ/hủy, chống stale-save và teardown; ảnh `test-artifacts/sftp.png` đã kiểm tra. Hộp chọn file native và các chức năng chưa triển khai chưa được bao phủ bởi smoke này.
- [x] Quản lý kết nối: thêm/sửa/xóa, nhóm, tìm kiếm, key, jump host (UI thật còn cần kiểm chứng)
- [ ] Kho mã hóa, khóa/mở, đổi mật khẩu, backup/restore
  - Backup/restore đã dùng picker native thay Blob download/file input; backend ghi nguyên tử, chặn đích kho/symlink, đọc giới hạn 4 MiB. Unit pass file Unicode/thay thế/giới hạn/bảo vệ kho, renderer pass thành công/hủy và restore 0 mục. Hộp chọn native thật vẫn chưa kiểm chứng tự động.
  - Đã triển khai AES-256-GCM/scrypt, ghi thay thế nguyên tử, khóa/mở, đổi mật khẩu, backup/restore, auto-lock backend và nhập cấu hình bản thử nghiệm. Native smoke đã chứng minh UI khóa/mở/persistence/auto-lock và đổi mật khẩu: chặn nhập lại sai, xóa field sau đổi, mật khẩu cũ bị từ chối, mật khẩu mới giữ cả connection/snippet. Còn kiểm chứng hộp chọn backup/restore native.
- [ ] SFTP: duyệt, CRUD, upload/download, hủy, giới hạn root
  - Native Tauri/WebView2 + OpenSSH fixture pass key auth, shell output, SFTP Unicode listing/mkdir/rename/remove, chặn lên parent/vượt root và auto-lock đóng SSH/SFTP. Còn picker upload/download native, không phải chỉ còn kiểm thử toàn bộ SFTP qua mock.
  - Đã sửa hủy bắt tay SFTP theo từng phiên: đóng tab không ảnh hưởng tab khác, mở lại cùng tab hủy yêu cầu cũ, khóa kho hủy tất cả. Có giới hạn 32 yêu cầu, dọn token hết hạn và test đánh thức waiter/giới hạn/cách ly; fixture mạng pass lại sau sửa (lịch sử). Ghi chú cũ từng nói bộ cài trước chưa chứa bản sửa; R01 chưa có manifest nguồn để kết luận điều đó với artifact hiện có, R12 cần build lại trước bàn giao cuối.
  - Đã có browser, root/symlink guard, CRUD/chmod, chọn nhiều file native, streaming upload/download, progress/cancel, ghi tạm và rollback. Test mạng thật pass key, executable askpass/password, sai mật khẩu, Unicode, root/symlink guard, chặn host chưa tin, overwrite/conflict/cancel/rollback; renderer mock pass tiến độ/hủy. Còn kiểm chứng hộp chọn file thật và luồng truyền file qua picker trên Tauri.
- [x] Tunnel local/remote/SOCKS, cleanup theo phiên
  - Native Tauri/WebView2 UI pass cả ba kiểu, truyền Unicode qua listener thật, cleanup listener cũ khi thay tunnel, nút dừng và tự khóa kho. Fixture listener/probe chỉ bind loopback và chỉ có hook trong feature smoke.
  - Đã triển khai qua tiến trình OpenSSH của phiên; test mạng thật pass cho cả ba loại, Unicode và dọn listener. Đã sửa fixture echo trên Windows cần bỏ nonblocking trên socket accept và chạy lại 3 lần liên tiếp pass.
- [x] Snippet mã hóa, biến, xem trước/xác nhận, kiểm tra phiên trước khi gửi
  - Native WebView2 pass lưu qua UI, gửi sau xác nhận và output từ shell thật; unit pass migration kho cũ, giữ các phần dữ liệu khi lưu/đổi mật khẩu/backup/restore. Renderer pass đồng bộ tab, tìm không dấu/IME và chặn gửi khi phiên thay đổi.
- [x] Palette Ctrl+K cho kết nối/tab/snippet; tìm terminal Ctrl+F
- [x] Giao diện Sáng/Tối/Theo hệ thống, font/màu/cỡ chữ terminal
  - Lưu lựa chọn cục bộ, đồng bộ pane đang mở và pane mới; renderer pass chuyển sáng/tối/theo hệ thống, màu sidebar, font/cỡ chữ/fallback. Ảnh `test-artifacts/light.png` đã kiểm tra với hộp SFTP. Theme hệ thống dùng media query và cập nhật khi hệ điều hành đổi màu.
- [x] Workspace tab công việc tối đa bốn pane, focus/đổi tên/tách/đóng/resize và restore chờ (R06 DONE)
  - Renderer pass kích thước hai hướng, chuyển focus, thu về một pane và cleanup PTY khi đóng. Native WebView2 smoke pass chia hai hướng/thu về một pane cùng các bước Unicode, snippet, auto-lock và persistence. R06 đã bổ sung kéo tỷ lệ thực, bốn pane/tab, rename/restore chờ và shared SSH; xem docs/handoffs/R06.md cho gate mới.
- [ ] Reconnect, tmux, log và metrics (đã có nút kết nối lại thủ công)
  - Đã có output log tự nguyện, UTF-8 streaming, giới hạn 4 MiB trong RAM, tự dừng khi đổi phiên và xuất file native sau xác nhận. Helper pass chia byte emoji/giới hạn/stop/reset; renderer pass ghi output và export đúng nội dung. File log không mã hóa, không tự ghi phím nhập; hộp lưu native chưa thao tác tự động.
  - Metrics Linux đã có UI CPU/RAM/disk/uptime/load, probe chỉ đọc qua SSH riêng, key/agent/password/jump, giới hạn 64 KiB/15 giây và hủy theo phiên. Unit pass parser/dữ liệu sai, renderer pass hiển thị và không ghi terminal, OpenSSH fixture pass cả mẫu cố định lẫn probe Linux thật qua Ubuntu WSL. Native Tauri/WebView2 UI cũng pass hiển thị metrics qua SSH fixture với mẫu cố định.
  - Đã thêm tên tmux tùy chọn, lệnh remote có validation và giữ tên khi kết nối lại/tạo tunnel. Unit pass thứ tự đối số/chặn shell injection; renderer pass gửi/giữ tên. Linux/WSL test pass lệnh tmux thật qua PTY, detach/reattach giữ PID shell, biến môi trường và Unicode, dùng server/socket riêng có cleanup. Native UI Tauri → OpenSSH → tmux WSL đã pass hai lượt liên tiếp sau khi mặc định dùng parser VT100 dự phòng riêng cho tmux Windows; kiểm tra cùng PID/môi trường/Unicode, màu ANSI và backspace, kèm SFTP/tunnel/metrics/auto-lock/rekey. Biến SSH_TERM_CONHOST_PARSER từ launcher vẫn được tôn trọng. CI đã thêm bài Linux nhưng chưa chạy từ GitHub. Chưa có màn quản lý toàn bộ phiên tmux; parser dự phòng chưa được kiểm tra với mọi TUI.
  - Đã sửa PTY mở đúng kích thước ban đầu, bỏ resize trùng, resolve SSH theo PATH và xóa field mật khẩu trước khi đóng hộp đổi mật khẩu. Fixture WSL giữ distro sống trong lượt thử, detach client theo TTY và để bridge thoát tự nhiên thay vì kill sau detach.
- [ ] Kiểm thử tích hợp SSH/SFTP/tunnel và Unicode/IME
- [ ] Đóng gói Windows, tài liệu và CI Linux
  - Đã bật custom-protocol, cấu hình NSIS currentUser và workflow Ubuntu format/unit/Clippy/SSH/build. Dependency SSH fixture nằm trong clone và đã nạp được độc lập. Build release Windows và NSIS thành công (lịch sử): `src-tauri/target/release/bundle/nsis/Teminal_rust_0.1.0_x64-setup.exe`. R01 đo lại 2441575 byte (~2,33 MiB), thay số cũ 2,28 MiB; không build lại. Chưa kiểm tra cài/gỡ trên máy sạch, chưa ký số và chưa có kết quả CI từ GitHub.
  - Executable release đã tạo cửa sổ `Teminal_rust` và đóng bình thường; kiểm tra PE xác nhận GUI subsystem, không chứa nonce hook smoke. Fixture dùng helper release pass mật khẩu đúng/sai, SFTP CRUD/Unicode/root/symlink, streaming/cancel/overwrite/conflict/rollback và cả ba tunnel/dọn listener. Đây chưa phải kiểm tra toàn bộ giao diện bản đã cài.

Build/test backend hiện pass chưa đủ chứng minh các chức năng UI hay SSH thật.

Bàn giao theo yêu cầu mới nhất: mở phiên Codex CLI riêng chạy ONLY R04 bằng tools/start-next-session.cjs; dry-run exit 0 chọn R04, sandbox workspace-write, approval on-request, freshSession=true. Không resume/fork, không triển khai R04 trong phiên R03. R03 giữ WAITING / DEFERRED.


Cửa sổ mới đã xác minh với approval: app PID 4256, fixture Node PID 18988, exec session 46919; title R05 - isolated SFTP picker test, Responding=true. Port 56236; run r05-manual-0vhvlo; SHA-256 exe b8bc9330b82d7694842c50114dbb914e1d898e8e7ddb587377735c28e1cefde0. App nonce 814ea367-1094-45ba-8268-63b43187430d, data .tmp9fxdEH; starting không phải PASS. Chờ người dùng mở kho thử; chưa thao tác picker trong run mới. Watchdog 30 phút, kiểm PID/manifest trước dùng.


Run post-fix mới đã mở/xác minh15:11 +07: appPID8136/fixturePID20484, exec48220; R05 - isolated SFTP picker test Responding=true. Port54296, runr05-manual-oT4T5R, key/config tại manual-current.json. ExeSHA25647e28c955a73ecbb0b2d6e9bd46622a9ab7c6c9f52d5ebf30dfd27b7cfc9143d. Chờ user tự mở kho thử; chưa native pass trên run này.


### Hướng dẫn người dùng post-fix — 2026-11-23 15:13 +07

Đã xác minh app8136/fixture20484 Responding=true, port54296/keyr1uFjG. Chuẩn bị uploads/cancel-upload.bin 256MiB, SHA2568b9fe8048a8558097d5f17227727aaf80fcd8446269c263bd866146bebf1c87c; manifest postfixUploadFixture. User sẽ mở kho thử và tạo hai tab SSH/SFTP độc lập cùng fixture, root/scope, overwrite tắt. CaA: upload file qua picker trên tabA, khi progress còn nhỏ thì đóng tabA bằng × (không Hủy truyền); đợi5s, tabB Làm mới vẫn được và không có cancel-upload.bin hay .teminal-*. CaB: tabB upload cùng nguồn, khi progress còn nhỏ bấm Khóa kho, đợi5s, không tự mở lại/đóng app; báo hai kết quả để agent kiểm file/temp/SSHchildren. Nếu đã Hoàn tất trước thao tác, không tính là ca hủy và không tự overwrite/xóa bằng chứng. R05 vẫn WAITING; NEXT_TASK R05. Các ca đã kiểm trước giữ nguyên, chưa công nhận post-fix native pass.

Kiểm bàn giao cuối: hash nguồn khớp r05-cleanup-fix.json, UTF-8/trạng thái tài liệu và git diff --check pass. Launcher --print exit0 chọn R06, freshSession=true, workspace-write/on-request; chỉ chuẩn bị, chưa mở phiên R06.

## Chỉ thị mới nhất — quay lại hoàn tất R03, 2026-11-23

Người dùng yêu cầu kiểm tra và hoàn tất phần R03 còn thiếu. R05 đã DONE; không triển khai task lớn thứ hai trong lịch sử này. Chuyển phiên CLI mới ONLY R03, thay đề nghị R06 trước đó. R03 trở lại WAITING kiểm chứng, không còn hoãn theo lựa chọn cũ. Còn B1–B9 và L1–L6 trong docs/R03_PICKER_CHECKLIST.md: backup/restore picker thật, merge/idempotence/settings/không credential, sai mật khẩu/hỏng/quá cỡ/live-vault guard, cancel/overwrite/auto-lock; log opt-in/UTF-8/stop/4MiB/cancel/overwrite/lock và đối chứng kho thử thứ hai. Kiểm lại từng bằng chứng, không dùng unit hoặc ca SFTP R05 để nhận PASS R03.

CUA hiện dùng được qua mcp__cua_repl (R05 đã thao tác picker thật); các ghi chú thiếu node_repl/@oai/sky là lịch sử, không phải blocker mới. Đọc skill Computer Use hiện tại trước thao tác. Build bản thử mới từ nguồn hiện tại, identifier/appDirectoriesOverride riêng; không chạy bản thường trên kho thật. Người dùng tự thao tác xác thực khi skill yêu cầu. Không có app/fixture R05 còn chạy ở kiểm cuối; kiểm lại PID cũ R03 và mọi tiến trình trước mở. Giữ toàn bộ thay đổi; không commit/push/bypass approval.
## Checkpoint tiếp tục R03 — 2026-11-23

- Trạng thái: WAITING_USER tại màn tạo/mở kho thử; quyết định hoãn cũ đã hết hiệu lực. Chỉ R03, NEXT_TASK R03.
- Kiểm mới: đọc AGENTS/HANDOFF/ROADMAP R03/PROGRESS/checklist; CodeGraph đã lần theo vault_backup_file/vault_restore_file, write_export và caller workspace. Worktree root dirty/untracked có sẵn được bảo toàn.
- CIM với approval exit 0: không có cargo/rustc/teminal/ssh/sshd/electron trước khi mở. CUA inventory hoạt động; không còn blocker thiếu Computer Use. Node v24.15.0, Cargo 1.100.0.
- Build debug --no-bundle --locked --offline exit 0 từ nguồn hiện tại; config test-artifacts/r03-picker/native-db0527e8/tauri.r03.conf.json có identifier và appDirectoriesOverride riêng. Không native-smoke/installer, không thay config phát hành.
- Executable thử native-db0527e8/teminal-r03.exe SHA-256 9d124ba68f0e655d37257d6120e17ae9605b929619959017ce9343b1f629e107. Manifest current-session.json; không ghi đè manual-current.json cũ.
- node Teminal_rust/test/session-log.cjs exit 0. cargo test --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml backup -- --nocapture exit 0: 5 pass/31 filtered (gồm một host-key test trùng bộ lọc); chỉ kiểm hỗ trợ, không chứng minh picker native.
- Start-Process với approval mở app PID 2168. CUA chọn window 2429972 đúng title R03 - isolated picker test; quan sát màn “Mật khẩu kho (lần đầu sẽ tạo kho mới)”. Không tự nhập xác thực theo Computer Use guidance. Đã yêu cầu người dùng tự mở kho thử, không gửi mật khẩu vào chat.
- B1–B9/L1–L6 và đối chứng kho thứ hai chưa chạy trong lượt này. Không sửa mã ứng dụng; không commit/push, không mở task tiếp theo. Bước tiếp: nhận xác nhận mở kho, quan sát lại CUA rồi tạo dữ liệu/B1 qua picker thật. Không dùng kết quả R05 làm PASS R03.
- Tiến trình được để mở có chủ ý: PID 2168, executable/config/data ở native-db0527e8. Không dùng PID này như kết quả kiểm tương lai; kiểm lại trước build/mở thêm.

### Tiếp tục sau người dùng báo “đã mở” — 2026-11-23

CUA xác minh kho đã mở, Terminal 1/local hiện trong UI. Đã setValue tên R03 Tiếng Việt 🚀, host r03-a.invalid, user fixture, notes bản gốc; thao tác click Lưu kết nối lỗi `coordinate input geometry is unavailable` sau khoảng 306 giây. Recovery listWindows/getApp đúng window2429972; AX xác minh các field đã nhận giá trị nhưng chưa có bằng chứng profile được lưu. Click tọa độ không tạo kết quả lưu quan sát được; không nhận PASS dữ liệu seed. Không nhập lệnh terminal qua CUA.

Mở Backup / Khôi phục thành công bằng AX. Bấm Lưu khi mật khẩu trống hiện validation “Please fill out this field.”, chưa mở hộp file native. Đã yêu cầu người dùng tự nhập mật khẩu backup thử ≥12 ký tự, chưa bấm Lưu/Nhập và không gửi secret vào chat, theo Computer Use guidance cấm automate user authentication dialogs và confirmation policy yêu cầu handoff credential mới. Đang chờ bước này; B1–B9/L1–L6 vẫn chưa có native PASS. App PID2168/window2429972 được quan sát còn mở; không khởi chạy task khác. Bước tiếp: quan sát lại sau user nhập, kiểm dữ liệu seed rồi chạy B1 thật; không giả định Lưu kết nối trước đã thành công.

### Người dùng báo “xong rồi” — xác minh tiếp 2026-11-23

CUA quan sát status “Đã lưu backup mã hóa”; người dùng đã thao tác lưu ngoài lượt điều khiển của agent. Chưa biết đường dẫn file, đã hỏi người dùng chỉ gửi đường dẫn .enc, không secret. Liệt kê *.enc riêng trong test-artifacts/r03-picker chưa thấy file backup mới (chỉ fixture cũ và app-data/vault.enc 394 byte). Không coi status UI đơn lẻ là B1 PASS.

Click AX Lưu lỗi geometry; phục hồi listWindows/getApp, screenshot thấy cửa sổ terminal khác che ứng dụng. performSecondaryAction(0, Raise) đưa đúng app thử lên trước thành công, screenshot thấy hộp Backup và password field đã trống sau lưu. Không nhập/đọc credential. Đóng hộp Backup; AX nay xác minh profile R03 Tiếng Việt 🚀 đã tồn tại cùng nút Sửa/Sao chép/Lưu credential/Xóa, giải quyết nghi vấn seed chưa lưu của checkpoint trước. Tạo snippet R03 mẫu, command echo R03 bằng form quản lý; AX xác minh item tồn tại; không thực thi command/terminal qua CUA. Snippet tạo SAU lần backup user vừa lưu, nên backup cũ không được dùng để nhận PASS snapshot có snippet.

App2168/window2429972 vẫn mở, hiện ở workspace sau đóng quản lý snippet. Chờ đường dẫn backup để hash/header/plaintext-check độc lập, sau đó cần B1 mới có đủ profile+snippet. R03 WAITING; không thay code ứng dụng hay triển khai task khác.


## R06 — tiếp tục 2026-11-23, IN_PROGRESS

Theo yêu cầu mới của người dùng, chuyển task hiện tại sang R06; R03 vẫn WAITING. Workspace có tab công việc tối đa bốn pane/32 pane tổng, đổi tên, phóng/tách/đóng, ratio bằng chuột/phím, lưu layout metadata/ID profile và dựng lại chờ. Có close guard/nhớ kích thước logical cửa sổ; chưa lưu vị trí/maximized. Sửa toolbar pane hẹp, focus khi mở muộn và prefill profile chỉ một lần restore. Native WebView2/PTY/SSH fixture pass bốn pane, ratio tới PTY thật, hai server host key độc lập output/cleanup và restore sau khóa không PTY. F16 vẫn thiếu reuse thực; probe Windows OpenSSH 9.5p2 baseline kết nối được nhưng ControlMaster lỗi Not a socket. Không có adapter Rust owner/channel mới. Còn thao tác drag thật, restart tiến trình và close/size native; không DONE, không R07. Bằng chứng/gate/tiến trình cuối ở docs/handoffs/R06.md.


## R06 — DONE, 2026-11-23

Đã xử lý toàn bộ tồn đọng triển khai F15/F16/F17 trong scope được giao. Shared SSH russh opt-in chứng minh TCP1/auth1/channel2 thật, hỗ trợ key/password/passphrase/hai jump, guard trust/profile/credential/Production và cleanup pending PTY/auth/lock; OpenSSH mặc định giữ các workflow config/certificate/tunnel. CUA thực đã kiểm rename Unicode, drag hai hướng và master PTY đổi rows17/9→14/12, Hủy đóng giữ phiên, Đồng ý exit, restart hai process cùng profile/binary dựng UUID mới/pending/no PTY, normal1200×800/position26,26 và maximized. Không dùng kho/user authentication thật.

Gate cuối:34 Rust unit pass/6 ignored, renderer, native full SSH/WebView2, Clippy -D warnings, fmt và production cargo check không native-smoke đều exit0. Report r06-complete-native.json nonce3d18715a-63ed-4b72-b527-50e4085856cc; hash nguồn/binary/gate và bằng chứng CUA tách riêng trong r06-complete.json. CIM approval cuối không app/SSH/Cargo/fixture/child manual còn chạy; agent Stopped/Disabled, không bật dịch vụ. Một monitor scale1 kiểm thật, nhiều màn/DPI mới fixture, Linux/CI/installer thuộc R11/R12. Không nâng R03 WAITING hay các checkbox R07–R13 bằng kết quả này.

NEXT_TASK đề nghị R07 ở phiên mới; lịch sử hiện tại chỉ hoàn tất R06, chuẩn bị launcher --print và chưa triển khai task lớn khác. Không commit/push/cài/gỡ app thật; giữ worktree có trước.
## R03 picker native 2026-11-24 — đang làm

B1 export Unicode/giải mã đối chứng, B2 cancel, B3 overwrite No/Yes, B5 wrong password, B7 cancel đã kiểm trên normal isolated exe. B6 malformed/oversize và B8 live-vault guard có evidence nhưng còn phần đối chứng như report; B4/B9/output-log chưa xong. Report `test-artifacts/r03-picker/followup-85a6b048/picker-report.json`. App đã chuẩn bị mutation khi đóng và mở lại, PID36316 chờ user unlock. Không nâng R03 DONE, không sửa sản phẩm từ lỗi calibration CUA. Chi tiết docs/handoffs/R03.md.

## R03 log 2026-11-24 — Unicode và picker đạt

L2/L3/L4 native đạt: user tạo output, tool export qua Windows Save, strictUTF8/Unicode187byte, loại marker trước/sau; Cancel/hash giữ, overwrite No/Yes đúng. L1 partial phần filesystem baseline, L5 đang chờ user tạo >4MiB output, B9/L6 chưa chạy. File/check/report tại test-artifacts/r03-picker/followup-85a6b048/log-evidence.json và docs/handoffs/R03.md. Không sửa runtime, không nhận R03 DONE.

## R03 DONE — 2026-11-25

B1–B9/L1–L6 Windows picker thật đủ chứng cứ, normal isolated exe/no native-smoke. Giải mã/hash độc lập, UTF8/Unicode, loglimit/lock/cancel/overwrite và marker noauto scan318file/errors0/hits0 đạt. Final verify-live1pass, fmt/diffcheck pass. App thử đóng/Sky+CIMempty, không kho thật/CLI/installer. Chi tiết docs/handoffs/R03.md và test-artifacts/r03-picker-checkpoint.json. R07/tmux và aggregate R10/R13 vẫn chờ; R03 không còn blocker.

## R07 DONE — 2026-11-25

OpenSSH9.5 hệ thống qua native targeted3manual reconnect+resize, nativefullregression vànative sharedR07. Đóng gate bằng sửa calibration fixture(buffer thay từngbyte, giữdropmarker) vàremote readiness trướcUnicode; không đổi SSH/config/tmux/PATH hoặc lọcDA.41unit/8ignored, renderer, Clippy/production/fmt/retry/marker đềuPASS;3profilecleanuptrue, CIMprocessempty. Xem docs/handoffs/R07.md và test-artifacts/r07-followup-checkpoint.json. Upstream9.5 chưapatch; không nhận genericbugfix ngoài ma trận. NextR10aggregate rồiR13audit, chưa làm trong lượtR07; R11bỏ/R12hoãn, khôngCLI/installer/release/commit/push.
