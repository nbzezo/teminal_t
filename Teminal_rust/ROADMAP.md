# Lộ trình hoàn thiện và bàn giao Teminal_rust

Cập nhật kế hoạch: 2026-11-22, Asia/Saigon.

Mục tiêu giữ nguyên: ứng dụng desktop tương tự dự án SSH Manager hiện tại, dùng Tauri 2 + Rust, tên **Teminal_rust**. Không sửa lại bản Electron để thay cho việc hoàn thiện clone.

## Cách dùng kế hoạch

- Điểm vào mỗi phiên: [HANDOFF.md](HANDOFF.md). Phiên sau đọc task được chỉ định, không cần đọc toàn bộ lịch sử chat.
- **Một task lớn / một phiên mới.** Nếu task quá dài hoặc bị gián đoạn, bàn giao và tiếp tục cùng mã ở phiên mới.
- Trạng thái: `TODO`, `IN_PROGRESS`, `WAITING`, `DONE`; `SKIPPED_BY_USER`/`DEFERRED_BY_USER` ghi disposition rõ, không phải PASS. DONE cần bằng chứng đúng phạm vi; chưa chạy hoặc chỉ chạy mock thì ghi rõ.
- Sau mỗi task: điền phần ghi chú ngay dưới task, tạo báo cáo `docs/handoffs/Rxx.md`, cập nhật HANDOFF và PROGRESS. Không chỉ báo kết quả trong chat.
- Không có mốc ngày giả định: chuyển bước theo điều kiện đầu ra. Nếu một phụ thuộc không đạt, không gọi mốc phát hành đã hoàn tất.
- Đây là kế hoạch, không phải bằng chứng các task đã được thực hiện. Phiên lập kế hoạch R00 không triển khai task R01–R13.

## Thứ tự và phụ thuộc

| Task | Phiên / kết quả chính | Phụ thuộc | Trạng thái |
|---|---|---|---|
| R00 | Kế hoạch, baseline và quy trình bàn giao | — | DONE |
| R01 | Ma trận phạm vi / tính năng / bằng chứng còn thiếu | R00 | DONE |
| R02 | Kho, cấu hình kết nối, settings và nhập dữ liệu | R01 | DONE |
| R03 | Backup/restore và lưu log qua picker native thật | R02 | DONE |
| R04 | Xác thực SSH, host key và jump host | R02 | DONE |
| R05 | SFTP upload/download qua picker native và vòng đời transfer | R03, R04 | DONE |
| R06 | Workspace, tab/pane và khôi phục bố cục | R01, R02 | DONE |
| R07 | Reconnect và vòng đời/quản lý tmux | R04, R06 | DONE |
| R08 | Terminal UX, bàn phím, clipboard và IME thật | R06, R07 | DONE |
| R09 | Hoàn thiện snippet, metrics và log theo ma trận | R02, R04, R08 | DONE |
| R10 | Regression, bảo mật, concurrency và hiệu năng | R03–R09 | DONE |
| R11 | Linux build/test và CI có bằng chứng | R10 | SKIPPED_BY_USER |
| R12 | Bộ cài Windows cuối, cài/chạy/gỡ an toàn | R10, R11 | DEFERRED_BY_USER |
| R13 | Audit nghiệm thu và bộ hồ sơ bàn giao cuối | R01–R10; R11/R12 disposition | DONE |

Thứ tự mặc định là R01 → R13, chạy tuần tự. Nếu thiếu môi trường của một task, ghi WAITING và chỉ chọn task độc lập chưa làm sau khi kiểm tra phụ thuộc; HANDOFF phải nêu rõ lý do đổi thứ tự. Không bỏ cổng nghiệm thu còn chờ.

## R00 — Kế hoạch và điểm khởi động

- Trạng thái: **DONE — 2026-11-22**.
- Đã tạo: ROADMAP, HANDOFF, hướng dẫn root AGENTS và launcher phiên mới.
- Đã đối chiếu file có thật, report native và hash installer hiện có; không chạy tính năng còn lại, không cài/gỡ ứng dụng trong phiên này.
- Ghi chú: baseline nằm trong HANDOFF; task kế tiếp là **R01**.

## R01 — Ma trận phạm vi và bằng chứng

- Mục tiêu: biết chính xác còn thiếu chức năng nào và chức năng nào chỉ thiếu kiểm chứng.
- Đọc: README bản Electron, README/PROGRESS clone; dùng CodeGraph kiểm tra nguồn liên quan trước khi kết luận.
- Tạo `docs/FEATURE_MATRIX.md`: mỗi dòng có mã yêu cầu, hành vi bản gốc, hành vi clone, trạng thái triển khai, bằng chứng, task chịu trách nhiệm và điều kiện đạt.
- Ghi đầy đủ các khác biệt đã thấy: credential/settings chưa lưu như bản gốc, import SSH config, môi trường Production/lệnh khởi động, 2 pane so với 4 pane, đổi tên/khôi phục tab, tự reconnect, danh sách phiên tmux, bộ phím tắt/clipboard/link, metrics tự làm mới và log chẩn đoán.
- Phân biệt yêu cầu của người dùng với chi tiết tương đương 1:1 chưa được yêu cầu. Không tự nhận clone ngang tính năng; không tự bỏ mục đã cam kết bằng nhãn “ngoài phạm vi”. Chỉ hỏi khi thật sự thiếu quyết định, không yêu cầu duyệt lại các việc đã được giao.
- DONE khi: mọi ô chưa tick trong PROGRESS và mọi khác biệt nêu trên có dòng ma trận, task/điều kiện xử lý rõ; không còn mục mơ hồ “xong cơ bản”.
- Bàn giao: ma trận + ghi chú phạm vi cho R02–R09. Không viết lại backend trong task audit này.
- Ghi chú phiên: **DONE — 2026-11-22.** Đã tạo [FEATURE_MATRIX](docs/FEATURE_MATRIX.md), 34 mã F01–F34, bao phủ mọi ô chưa tick PROGRESS và các khác biệt được giao; mỗi hàng có trạng thái triển khai, tầng bằng chứng, task và điều kiện đạt. Đã kiểm nguồn qua CodeGraph rồi đọc phần chưa được phủ, đo lại hash Windows/report và kiểm process với approval. Không chạy lại runtime hay triển khai R02. Xem [báo cáo R01](docs/handoffs/R01.md). R02 bắt đầu F01–F08, đặc biệt không đưa credential vào bản connection trả nguyên qua IPC.

## R02 — Kho, kết nối, settings và nhập cấu hình

- Mục tiêu: hoàn thiện các trường dữ liệu và hành vi đã chốt trong R01, trước khi sửa các luồng dùng dữ liệu đó.
- File chính: `src-tauri/src/vault.rs`, `ui/app.js`, `ui/workspace.js`, fixture UI và test kho.
- Đối chiếu/làm phần còn thiếu: credential mã hóa, settings cần lưu, tên phiên tmux, metadata kết nối/nhóm/ghi chú/môi trường, nhân bản cấu hình, import SSH config; chỉ triển khai các hàng ma trận thuộc phạm vi đã xác định.
- Mọi schema mới phải đọc kho cũ, giữ connection/snippet, chống stale-save giữa tab và không làm hỏng kho khi ghi lỗi.
- Backup credential phải có chính sách rõ theo bản tham chiếu; không âm thầm xuất secret hoặc tự chạy lệnh lấy từ import. Cảnh báo Production/lệnh khởi động phải xuất hiện ở đúng caller nếu tính năng đó thuộc ma trận.
- Kiểm tra: round-trip kho cũ/mới, sai mật khẩu/tamper, rekey, backup/merge, hai tab cập nhật, import không hợp lệ và file/path Unicode.
- DONE khi: các hàng ma trận giao cho R02 có test phù hợp; rekey/backup không làm mất dữ liệu; secret không xuất hiện trong danh sách rút gọn, lỗi hoặc log.
- Bàn giao: schema/compatibility notes và dữ liệu fixture cho R03/R04. Không dùng kho thật của người dùng.
- Ghi chú phiên: **DONE — 2026-11-22**, theo yêu cầu mới tiếp tục R02 ngay trong phiên R01. Đã làm F01–F08: schema 3 đọc mảng/schema 2, credential Rust/IPC rút gọn, ID/nhân bản, settings CAS, metadata/Production/startup POSIX và preview/merge SSH config; backup luôn loại credential. 25 unit pass, 3 SSH fixture pass, renderer/native pass, fmt/Clippy pass; nonce native `090f9c36-acf5-4395-8f73-c55954bba629`. Xem [báo cáo R02](docs/handoffs/R02.md) cho policy, giới hạn importer/startup và các test từng fail đã sửa. Không làm R03; tiếp theo picker thật F09/F28.

## R03 — Picker native: backup, restore và log

- **Checkpoint cuối 2026-11-25: DONE.** B1–B9/L1–L6 đã kiểm trên normal isolated exe qua Windows picker thật, với user làm auth/security settings/shell output và Sky điều khiển picker. Đối chứng giải mã backup/merge, hash ca lỗi/lock, log strictUTF8/Unicode/marker/overwrite/4MiB và no-auto plaintext trong profile thử đều đạt. App đã đóng, không installer/CLI. Xem docs/handoffs/R03.md và test-artifacts/r03-picker-checkpoint.json. Các trạng thái WAITING/DEFERRED dưới đây là lịch sử.

- **Checkpoint mới nhất 2026-11-23: WAITING_USER, không còn DEFERRED.** Build thử mới native-db0527e8 thành công, CUA hoạt động; PID 2168 đã mở kho theo người dùng; hiện chờ người dùng nhập mật khẩu backup riêng. Đã xác minh profile lưu và tạo snippet qua UI; status báo đã lưu backup do user thao tác, chờ đường dẫn để đối chứng. Chưa có native PASS đầy đủ. 5 test lọc backup và helper log pass; B1–B9/L1–L6 chưa có native pass mới. Chi tiết docs/handoffs/R03.md. NEXT_TASK R03; các quyết định hoãn bên dưới là lịch sử.

- Mục tiêu: kiểm chứng thao tác thật, không thay picker bằng mock rồi gọi là native pass.
- File chính: `src-tauri/src/vault.rs`, `src-tauri/src/main.rs`, `ui/workspace.js`, `ui/session-log.js`, native smoke.
- Đầu phiên kiểm tra công cụ Computer Use/node_repl hiện có. Phiên trước thiếu `@oai/sky` và node_repl; không giả định hạn chế này đã tự hết.
- Kiểm tra lưu backup, hủy, ghi đè có xác nhận, mở backup, sai mật khẩu, file hỏng/quá cỡ, đường dẫn Unicode, merge không ghi đè và bảo vệ kho đang dùng.
- Kiểm tra bật/dừng log, lưu đúng UTF-8, hủy lưu, giới hạn 4 MiB và khóa kho trong lúc picker mở; không ghi plaintext tự động.
- Nếu không có công cụ điều khiển picker: chuẩn bị checklist thao tác và dữ liệu tạm cho người dùng, ghi WAITING cùng bước cần họ thực hiện. Không dùng helper file IO hoặc DOM mock thay bằng chứng picker.
- DONE khi: file thật được chọn/lưu qua hộp native, dữ liệu sau restore/log được kiểm tra độc lập; report nêu rõ thao tác tự động hay người dùng.
- Bàn giao: quy trình picker dùng được cho R05 và kết quả cancel/lock/error.
- Ghi chú phiên: **WAITING — 2026-11-22**. Không có node_repl; @oai/sky không resolve được. 4 unit backup và helper log pass mới, không tính là native picker. Đã chuẩn bị [checklist](docs/R03_PICKER_CHECKLIST.md), dữ liệu thử/manifest tại test-artifacts/r03-picker và [báo cáo R03](docs/handoffs/R03.md). Cần người dùng thao tác trên VM/tài khoản thử riêng hoặc phiên có Computer Use hỗ trợ; chưa chạy các ca native/đối chứng file. Tiếp tục: đã build/mở cửa sổ thử riêng bằng appDirectoriesOverride, PID 17596; manifest manual-current.json có hash/config, chờ người dùng thao tác picker. Tiếp tục cùng R03, không chuyển task.

- Quyết định mới nhất: **WAITING / DEFERRED theo người dùng** — hoãn kiểm tra picker để làm sau; không đánh dấu DONE. Giữ checklist F09/F28, quay lại trước R13; NEXT_TASK R04 trong phiên mới. Quyết định này thay yêu cầu ở lại R03 tại ghi chú cũ phía trên.

- Bàn giao: người dùng yêu cầu mở phiên CLI mới thực hiện R04; launcher dry-run đã chọn đúng R04 với sandbox/approval giữ nguyên.

## R04 — SSH authentication, host key và jump host

- Mục tiêu: xác thực đúng các nhánh chưa có bằng chứng toàn tuyến.
- File chính: `src-tauri/src/main.rs`, `askpass.rs`, `sftp.rs`, `metrics.rs`, form kết nối và `test/ssh-fixture.cjs`.
- Dùng fixture cho password đúng/sai, key được mã hóa/passphrase, agent nếu có, host mới, host key bị đổi và hai hop jump host xác minh độc lập.
- Kiểm tra tương tác terminal và các caller SFTP/metrics; backend password fixture pass trước đây không chứng minh mọi UI auth flow đã pass.
- Đối chiếu/hoàn thiện màn quản lý host key nếu được gán ở R01; không tắt kiểm tra host key hoặc sửa known_hosts thật để làm test pass.
- DONE khi: có bằng chứng cho từng nhánh, từ chối đúng trust failure, đóng/khóa không giữ tiến trình hay secret; cấu hình key/jump được giữ khi reconnect.
- Bàn giao: fixture hai hop, cách tái hiện và phần môi trường chưa có (nếu có).
- Ghi chú phiên: **DONE — 2026-11-23.** [Báo cáo R04](docs/handoffs/R04.md): askpass phân loại secret, quản lý fingerprint known_hosts mặc định với snapshot/backup/giữ alias, importer/caller tối đa hai jump; fixture có identity/host key độc lập từng bastion. Native PTY/SFTP/metrics pass key mã hóa đúng/sai, password sai, hai bastion và trust failure ở từng hop; UI accept/reject host mới, nhập passphrase, form credential và reconnect giữ key/jump pass. Đóng/auto-lock giữa ba handshake pending được observer server xác minh về 0. Sửa race output đến trước open IPC làm mất cursor response; renderer regression có test ép race pass. Rust 29 unit pass/4 ignored, ba ignored SSH chạy riêng pass, Clippy/fmt pass; nonce cuối `7af647ab-1b81-4fb9-89c1-0eaae6ef6826`. Agent Stopped/Disabled nên chưa test theo nhánh “nếu có”; confirm forget/save được stub trong native driver. Không quản lý custom known_hosts/alias, không UI chọn ID bastion; identity dùng OpenSSH config, CAS cần tránh writer ngoài ứng dụng. R03 giữ hoãn theo người dùng; chưa làm R05 trong phiên này.

## R05 — SFTP transfer qua picker native

- **DONE — 2026-11-23.** Native sau sửa upload-close/lock có tiến độ và cleanup độc lập pass; 30 unit/6 ignored, 5 SSH integration, Clippy pass. Tổng [r05-complete.json](test-artifacts/r05-complete.json), chi tiết [R05](docs/handoffs/R05.md). R03 vẫn hoãn theo người dùng; symlink REALPATH fixture mô phỏng, overwrite cần độc quyền ghi. Các checkpoint WAITING sau đây là lịch sử.

- Mục tiêu: nối các kiểm tra backend truyền file đã có vào thao tác UI/native thật.
- File chính: `src-tauri/src/sftp_transfer.rs`, `sftp.rs`, `ui/sftp.js`, fixture SSH/native.
- Upload nhiều file, download/save-as, Unicode/emoji trong path và nội dung, file rỗng/file đủ lớn để thấy progress.
- Thử hủy picker/hủy đang truyền, không ghi đè mặc định, overwrite chủ động, file đích đổi giữa chừng, mất kết nối và cleanup/rollback.
- Thử đóng tab/khóa kho lúc picker hoặc transfer còn chạy; tab khác không bị hủy nhầm; root/symlink guard vẫn giữ.
- DONE khi: hash file nguồn/đích khớp, không rò plaintext/temp/backup không được báo, UI báo đúng trạng thái cuối; thử qua picker thật.
- Bàn giao: ma trận transfer, hash và bằng chứng cleanup; không chỉ dẫn lại kết quả unit cũ.
- Ghi chú phiên: **R05 — 2026-11-23 10:40 +07, WAITING:** người dùng đã thao tác picker upload/download ba file (32 MiB/rỗng/Unicode) và xác nhận upload Cancel/overwrite tắt-bật, download từ chối-chấp nhận overwrite. Đối chứng nguồn/remote/download khớp SHA-256, không .teminal-* tại remote /. Report test-artifacts/r05-picker-roundtrip.json và r05-picker-overwrite.json. Chưa kiểm hủy đang truyền/disconnect/lock/close/tab isolation, scope /scope; NEXT_TASK R05. App PID 28136, fixture PID 30356 còn phản hồi lúc kiểm 10:40; cửa sổ tối đa 30 phút từ lúc mở. File cancel-test.bin 256 MiB trong uploads để thử hủy. R03 vẫn WAITING / DEFERRED; không làm R06.

- Bổ sung 10:44 +07: user báo upload 0 file / tác vụ đã hủy khi thử file 256 MiB; kiểm độc lập không file đích/temp ở / và /scope. Report r05-picker-upload-cancel.json. Đang chờ download cancel/lifecycle; giữ WAITING R05.

- Tiếp tục 2026-11-23 11:02 +07: sửa giữ cảnh báo cleanup của batch upload và metadata manual harness; thêm test mất transport. Rust 30 pass/5 ignored, SSH integration 4 pass với approval, Clippy pass; report r05-continuation.json. Cửa sổ cũ hết watchdog; người dùng chọn mở cửa sổ mới và tự unlock để tiếp tục picker/lifecycle. R05 vẫn WAITING, không chuyển R06.

- Kiểm native CUA 11:05–11:18 +07: picker download cancel, close-tab isolation, download conflict/disconnect và upload rollback đều có UI thật + hash/temp đối chứng pass. Tổng test-artifacts/r05-native-current.json. Đang auto-lock picker; chưa chốt active lock/upload disconnect/symlink, không DONE.

- Native 11:20 +07: auto-lock khi upload picker mở pass; chọn sau khóa không upload, SSH child về0, không temp. r05-native-picker-lock.json; chờ user unlock cho active-lock, giữ WAITING R05.

- Native11:25–11:30: upload disconnect cảnh báo residue đúng đường dẫn; active download lock pass. Tám report native; còn kiểm upload owner-close/clear bằng test mới, giữ IN_PROGRESS R05.

- Checkpoint15:10 +07: lỗi close/clear upload temp đã có red test và sửa drain tối đa5s/pending picker stop ngay.30 unit/6 ignored,5 SSH integration,Clippy pass; r05-cleanup-fix.json. Chờ native upload-close/lock trên binary mới, không dùng tám report binary cũ làm post-fix pass. NEXT_TASK R05.

-15:13+07: đã chuẩn bị cancel-upload.bin256MiB và hướng dẫn user hai ca native post-fix đóng tab/khóa khi upload đang truyền; app8136/fixture20484 đang mở. Chưa có kết quả hai ca nên giữ WAITING R05.

## R06 — Workspace và tab/pane

- Mục tiêu: xử lý các khác biệt workspace được R01 xác định, giữ vòng đời PTY đúng.
- File chính: `ui/workspace.js`, `workspace.css`, `app.js`, `src-tauri/src/main.rs`, UI/native tests.
- Baseline: hiện mỗi tab là iframe, split chỉ hiển thị hai tab. Không gọi đó là workspace bốn pane như bản gốc.
- Hoàn thiện các hàng được giao: tab theo công việc, đổi tên, pane độc lập/cross-host, tối đa bốn pane, chuyển/đóng pane, resize và bố cục khôi phục ở trạng thái chờ.
- Nếu có yêu cầu pane dùng chung SSH: phải giữ đúng ngữ nghĩa dùng chung kết nối và lỗi liên đới; không mở kết nối mới rồi đặt tên là reuse. Ghi quyết định kỹ thuật và tác động trước khi thay cấu trúc lớn.
- DONE khi: đóng pane không giết pane khác; đổi tab/split/resize không tráo endpoint; restore không tự nối mạng hay chạy lệnh; test kích thước/cleanup có PTY thật.
- Bàn giao: cấu trúc workspace, caller thay đổi và cách tiếp tục layout trong phiên sau.
- Ghi chú phiên: **DONE — 2026-11-23.** Hoàn tất F15/F16/F17: tab 1–4 pane, rename/phóng/tách/đóng/ratio/restore chờ; SSH chia sẻ russh opt-in với owner/channel thật, key/password/passphrase/hai jump, trust/profile/credential/Production guards và cleanup close/lock/pending ACK/auth; OpenSSH mặc định giữ config/certificate/tunnel. Native observer đo TCP1/auth1/channel2, UTF-8/resize/cách ly/sibling close/fan-out; CUA thực drag/rename/close/restart, normal size/position/maximized. 34 Rust unit pass/6 ignored, renderer/native full/Clippy/fmt/production check pass. Agent thật Stopped/Disabled, nhiều monitor/DPI mới fixture; Linux/CI/installer thuộc R11/R12. Report docs/handoffs/R06.md và test-artifacts/r06-complete.json. NEXT_TASK đề nghị R07 ở phiên mới; yêu cầu này chỉ R06 nên chỉ chuẩn bị launcher --print. R03 vẫn WAITING, phải quay lại trước R13.

## R07 — Reconnect và quản lý tmux

- **Checkpoint2026-11-25: DONE.** Native tập trung3manual reconnect/resize và full regression trên OpenSSH9.5p2 mặc định đềuPASS, sharedR07 cũngPASS. Đã sửa fixture byte-at-a-time và đợi phản hồi remote sau spawn; không lọc DA, không đổi SSH/tmuxconf.41unit/8ignored, renderer, Clippy/production/fmt/retry/marker checks PASS. Xem docs/handoffs/R07.md và test-artifacts/r07-followup-checkpoint.json. Upstream9.5 không được patch, chỉ nghiệm thu ma trận đã kiểm; trạng thái WAITING phía dưới là lịch sử. R03 đãDONE, next R10aggregate; không CLI/R11/R12.

- Mục tiêu: hoàn thiện các hàng reconnect/tmux chưa đạt, giữ bản sửa tương thích đã kiểm chứng.
- File chính: `main.rs`, `ui/app.js`, workspace/settings, fixture SSH và `test/tmux-linux.sh`.
- Giữ: tên tmux được kiểm tra, prefix Teminal-, PTY đúng kích thước, không resize trùng, Windows parser dự phòng riêng cho tmux và tôn trọng biến môi trường launcher.
- Phần còn thiếu theo ma trận: tự reconnect có backoff/giới hạn và nút dừng; không retry sau khóa/đóng, không tự lặp lệnh khởi động nguy hiểm; liệt kê/nối lại/kết thúc phiên tmux có xác nhận.
- Không thay ~/.tmux.conf hoặc kết thúc phiên của người dùng ngoài lựa chọn rõ ràng trong UI. Không đồng nghĩa đóng tab với kill phiên bền.
- DONE khi: giả lập mất mạng và reconnect giữ PID/môi trường/Unicode; retry bị hủy đúng lúc; quản lý phiên không chọn nhầm; chạy lại native WSL tmux + ANSI/backspace.
- Bàn giao: chính sách retry, session identity và giới hạn còn lại có bằng chứng.
- Ghi chú phiên: **WAITING — 2026-11-23. Đã triển khai retry/Stop/cancel/startup guard/shared owner và list/attach/kill tmux có xác nhận/identity guard. 35 Rust unit/5 SSH integration/renderer/helper WSL/Clippy/fmt/production check pass; native shared và native full OpenSSH10.4 Preview portable pass. Native full OpenSSH9.5 hệ thống vẫn lỗi DA reply sau reconnect dù PTY fixture đã hiệu chỉnh; Preview không thay cổng ổn định mặc định, không DONE/chuyển R08. Bàn giao docs/handoffs/R07.md, report test-artifacts/r07-checkpoint.json. Không sửa tmux.conf/PATH hệ thống/cài SSH; R03 vẫn WAITING. Người dùng cho phép cùng chat cho R07, không mở task khác.**

## R08 — Terminal UX, clipboard, phím tắt và IME

- Mục tiêu: hoàn thiện và kiểm chứng tương tác terminal từ người dùng thật.
- Đối chiếu R01: copy/paste và bracketed paste, context menu, link mở bằng trình duyệt, chọn/chuyển tab/pane, F1 và các phím tắt đã cam kết.
- Thử UniKey Unicode Telex/VNI, composition/keyCode 229, dấu tiếng Việt, emoji, Enter/Backspace/arrow, focus sau modal và sau split/reconnect.
- Phân biệt: synthetic KeyboardEvent/isComposing fixture đã pass nhưng không chứng minh UniKey hoặc bàn phím/clipboard hệ thống đã pass.
- Kiểm tra sáng/tối, font fallback, kích thước nhỏ, focus/nhãn trợ năng và không cướp phím trong khi IME đang composing.
- DONE khi: có bằng chứng nhập/clipboard/IME thật hoặc ghi rõ phần chờ người dùng; không double-send/mất ký tự/lộ secret qua clipboard tự động.
- Bàn giao: phím tắt cuối, checklist thủ công và lỗi theo môi trường.
- Ghi chú phiên: **DONE phần triển khai — 2026-11-24. Shortcut/focus/IME guard, clipboard/context menu/bracketed paste, URL boundary/confirmation, search case/count và zoom/theme/font đã có caller/IPC/fixture. 36 Rust unit, Clippy/fmt/production check, renderer baseline/R08 pass; native auto local/SSH/tmux và raw paste bytes pass. Người dùng xác nhận Telex3 tab rồi yêu cầu không kiểm lại, font sẽ báo sau; ghi USER_REPORTED chưa còn marker, VNI/desktop clipboard/browser/font deferred, không tuyên bố native PASS cho các mục này. R03/R07 vẫn WAITING. Xem docs/handoffs/R08.md; không tự chạy R09.**

## R09 — Snippet, metrics, output/diagnostic log

**F30 hoàn tất 2026-11-24:** danh sách tunnel mã hóa/tối đa16,3 loại đồng thời, confirm/stop/lock và race guards đã kiểm unit/renderer/native. F26/F27/F29 giữ nguyên. Xem docs/handoffs/R09.md và test-artifacts/f30-checkpoint.json.

- Mục tiêu: hoàn thiện các hàng còn thiếu của nhóm công cụ phiên, không làm lại phần đã đạt.
- Đối chiếu nhóm/tìm nội dung snippet, biến và preview/xác nhận; không gửi nếu endpoint/phiên đã đổi.
- Đối chiếu metrics tự làm mới theo bản gốc: chỉ polling khi được bật/đang hiển thị, không chồng probe hoặc giữ credential lâu; hủy khi đóng/khóa.
- Nếu diagnostic log thuộc phạm vi: mặc định tắt, giới hạn dung lượng, lọc secret cùng thông báo lỗi; output log là chức năng riêng, không ghi phím nhập tự động.
- DONE khi: UI phản ánh đúng trạng thái, không có probe/timer/tác vụ còn sống sau đóng/khóa, logs không chứa secret fixture; không dùng output log để thay diagnostic log.
- Bàn giao: bảng timer/log/giới hạn và các test tương ứng.
- Ghi chú phiên: **DONE — 2026-11-24. R09 DONE — nhóm/tìm nội dung snippet và guard preview; metrics opt-in10s không overlap, owner binding và cancel; diagnostics metadata-only mặc định tắt/2×1MiB cùng error redaction.39 unit, Clippy/fmt/production, renderer baseline/R08/R09 và native Linux pass; chi tiết docs/handoffs/R09.md. R03/R07 vẫn WAITING, manual R08 không kiểm lại. Không triển khai R10 trong phiên này.**

## R10 — Regression, bảo mật, concurrency và hiệu năng

- Mục tiêu: chốt chất lượng sau các task có thể đổi kiến trúc/schema/caller.
- Chạy các gate Windows trong HANDOFF, đúng fixture/phiên bản, thu report mới có nonce. Không xem screenshot hay JSON cũ là lần chạy mới.
- Kiểm tra hai tab ghi đồng thời, giới hạn phiên/transfer/probe, khóa khi handshake/IO/picker đang chờ, timeout, process/listener/temp cleanup, input/path/option injection.
- Giữ cổng release không có native-smoke; kiểm tra build bật nhầm feature phải bị từ chối. Ghi môi trường, thời gian startup/RAM/transfer với workload thật, không đưa số đo ước lượng.
- DONE khi: không còn lỗi nghiêm trọng mất dữ liệu/trust/secret/lifecycle; những hạn chế không chặn phát hành được ghi cụ thể, không thay đổi tiêu chí để có dấu xanh.
- Bàn giao: `docs/VALIDATION.md` có lệnh, exit code, cấu hình, report và phạm vi từng bằng chứng.
- Ghi chú phiên: **2026-11-24. R10 WAITING — đã sửa3 lỗi backend: xuất log shared/stale owner, PTY ghi không giữ global mutex/timeout5s, SFTP shared với endpoint/lifetime guard; thêm cleanup harness parent-owned/nonce/marker/async sau close.39 unit/7 ignored,6 SSH integration, renderer baseline/R08/R09, Clippy/fmt/production/release và native R10 pass. Native OpenSSH9.5+tmux vẫn fail DA/reconnect; R03 picker vẫn WAITING. Không mở R11 hoặc CLI. Xem docs/VALIDATION.md và docs/handoffs/R10.md.**

**Checkpoint cuối R10 — 2026-11-25: DONE.** R03/R07/F30 đã đóng đúng checkpoint. Sửa protocol shutdown SFTP để disconnect không treo request;6 integration giữ deadline cũ đạt, close/lock dọn temp.41unit/8ignored, renderer baseline/R08/R09, helpers, nativeR10 mới, Clippy/fmt/production/release/guard đạt. Release mới không smoke, unsigned; không installer. Xem docs/VALIDATION.md, docs/handoffs/R10.md và test-artifacts/r10-followup-checkpoint.json (70source/33evidence). Ghi chú WAITING R10 trên là lịch sử; NEXT_TASK R13, chưa chạy audit hoặc CLI.

## R11 — Linux và CI

- Mục tiêu: chứng minh Linux build/test, không chỉ tạo YAML rồi báo đã hỗ trợ.
- File chính: `.github/workflows/tauri.yml`, Cargo/package lock, test helpers, Linux prerequisite docs.
- Baseline: Ubuntu WSL có tmux, /proc và openssl; kiểm tra trước chưa tìm thấy cargo/WebKitGTK. Revalidate, không tự giả định đã cài.
- Dùng môi trường tách biệt/runner với dependency đúng; chạy format, helper JS, Rust unit/Clippy, SSH fixture, tmux Linux và release build như workflow.
- GitHub run cần commit/remote/quyền phù hợp; không tự push worktree đang dirty. Nếu chưa được phép chạy remote, ghi kết quả Linux cục bộ và để cổng remote ở WAITING, không giả mạo run URL.
- DONE khi: có bằng chứng Linux mới, sửa portability issue nếu có, workflow có kết quả phù hợp với phạm vi đã chốt và ghi rõ môi trường/UI chưa bao phủ.
- Bàn giao: log/run URL hoặc report local, dependency/version và artifact Linux nếu có yêu cầu trong ma trận.
- Ghi chú phiên: **2026-11-24 SKIPPED_BY_USER: không làm client Ubuntu/Linux/CI nữa; ghi nhận tại R13, không chạy task hoặc nhận PASS.**

## R12 — Bộ cài Windows và cài/gỡ

- Mục tiêu: tạo artifact cuối từ nguồn sau R10/R11 và kiểm chứng bản cài, không chỉ executable debug.
- Baseline: đã có NSIS 0.1.0 khoảng 2,33 MiB; xem hash trong HANDOFF. Chưa có bằng chứng cài/gỡ.
- Rebuild khi code thay đổi; không bật native-smoke. Kiểm tra PE, hook test, dependency WebView2/OpenSSH và checksum.
- Ưu tiên VM/profile sạch. Nếu thử tài khoản hiện tại: xác minh thật sự không có bản cài sẵn, kho/known_hosts/registry và target trước thao tác; không xem Test-Path bị sandbox che là bằng chứng vắng bản cài.
- Cài vào thư mục thử đã kiểm tra trong workspace, không shortcut nếu có thể; chạy cửa sổ, thử luồng chính, đóng rồi gỡ. Gỡ không chọn xóa app data; xác minh dữ liệu người dùng không đổi.
- Chỉ ký số nếu đã có chứng thư/quyền được giao; không giả chữ ký hoặc tự mua dịch vụ. Nếu unsigned thì ghi rõ trong bàn giao.
- DONE khi: có report install/start/uninstall/cleanup và khớp artifact/source; không còn process test hoặc đăng ký thử chưa được ghi nhận.
- Bàn giao: installer + SHA-256, report cài/gỡ và manifest môi trường/source.
- Ghi chú phiên: **2026-11-24 DEFERRED_BY_USER: chưa cần build/cài/gỡ bộ cài, để sau; không dùng NSIS cũ thay snapshot hiện tại.**

## R13 — Nghiệm thu và bàn giao cuối

- **Checkpoint cuối2026-11-25: DONE trong phạm vi Windows/disposition đã chốt.** Audit34F/14mốc,70source/33evidence R10, R03/R07/F30 checkpoint, release/installer hash/signature/PE và local links đạt. README/hồ sơ được sửa hết các blocker lịch sử còn trình bày như hiện tại; xem docs/R13_AUDIT.md, docs/handoffs/R13.md và test-artifacts/r13-followup-checkpoint.json. Không runtime/build/installer/CI/CLI, không sửa nguồn hoặc kho thật. R11 bỏ/R12 hoãn/manualR08 giữ disposition, không nhận PASS. NEXT_TASK NONE. Các ghi chú WAITING dưới là lịch sử.

- Mục tiêu: người dùng/phiên mới cầm hồ sơ có thể cài, chạy, kiểm tra và tiếp tục bảo trì.
- Audit từng dòng FEATURE_MATRIX và từng cổng R01–R12. Mục WAITING/không có bằng chứng không tự biến thành DONE.
- Hoàn thiện README quickstart, yêu cầu runtime, sử dụng, kho/backup/khôi phục, rollback, hạn chế, test commands và troubleshooting.
- Tạo `docs/RELEASE_HANDOFF.md`: phiên bản, artifact/hash, nguồn tương ứng, kết quả kiểm tra, thay đổi schema, rủi ro và việc còn chờ nếu có.
- Không tự đưa thay đổi root Electron hay file `0` vào commit. Commit/push/publish chỉ trong phạm vi người dùng giao, không cần để giả hoàn tất bàn giao cục bộ.
- DONE khi: toàn bộ phạm vi đã chốt được chứng minh và hồ sơ khớp artifact; nếu còn cổng chờ thì bàn giao trạng thái chưa hoàn tất, nêu đúng người/công cụ cần giải quyết.
- Bàn giao: cập nhật HANDOFF `NEXT_TASK: NONE` chỉ khi đủ điều kiện, kết thúc chuỗi phiên.
- Ghi chú phiên: **2026-11-24 WAITING acceptance, audit/hồ sơ hoàn tất: đủ34 F và R01–R12; source/evidence/artifact hash đối chiếu mới, README và RELEASE_HANDOFF cập nhật. R11 bỏ, R12 hoãn theo user; còn R03/R07/R10 và F30 mới phát hiện chưa đóng (R09). Không build/runtime/installer/CI hoặc CLI; xem docs/handoffs/R13.md.**

## Nhật ký task bắt buộc

Mỗi task khi kết thúc cập nhật phần “Ghi chú phiên” ở trên bằng: ngày, trạng thái, file/report bằng chứng, phần chưa xong và bước tiếp theo. Nội dung chi tiết lưu trong `docs/handoffs/Rxx.md`; dùng mẫu ở HANDOFF. Không ghi mật khẩu/key/secret thật vào các file bàn giao.

R03 — chỉ thị 2026-11-23 mới nhất: người dùng yêu cầu quay lại hoàn tất B1–B9/L1–L6; không còn hoãn. NEXT_TASK R03 ở phiên CLI mới, R05 giữ DONE.




## UI followup2026-11-26 — theo plan user duyệt

IMPLEMENTED_WITH_KNOWN_LIMIT. UI/UX đã triển khai theo plan: shell/sidebar/header/snippet/settings chung, Yaru/font/palette gốc, connection dialog, owner/generation/focus guards và vault create/open tách riêng. Rust42unit/8ignored,13nhómJS,31ảnh/12contrast, native full khôngtmux/R07default/R07shared/R09Linux/F30/R10, normal WebView2 khôngsmoke và5Windows picker đều đạt. Sáu SSH integration dùng release helper đạt. **Native full-tmux FAIL** nonce5296e707-78d8-469e-80b8-bac870bedb5b: DA của systemOpenSSH9.5 lọt shell khi reconnect (`1cprintf`), timeout remote readiness. Không gọi R07 riêng pass thay cho gate này; upstream không được patch.

Không phải taskR14 hoặc tự mở task tiếp. [Checklist](docs/UI_UX_UPDATE.md), [bàn giao](docs/handoffs/UI_UX_UPDATE.md), checkpoint ui-update. R13 DONE cũ chỉ audit phạm vi lịch sử; current full-tmux không PASS. Native normal/pickers/release/helper6integration/metadata/cleanup đã làm; transport upstream và R11/R12/R08physical không được đổi thành PASS.


## Sửa terminal cục bộ — 2026-11-26

Đã sửa cắt dòng cuối TUI khi resize: FitAddon trừ padding trên xterm, không trừ padding của parent; chuyển8px từ host sang xterm, giữ main min-height0. Mở khóa mặc định tạo đúng một Local trước, layout cũ giữ pending/không tự SSH/startup; đọc snapshot layout trước khi tạo Local để tránh tự ghi đè snapshot. Tối đa32pane gồm Local mới. Đây là yêu cầu mới thay hành vi fresh-empty của lượt UI trước.

Regression13nhómJS, TUI footer sau thu/phóng5lượt ở4kích thước và normal WebView2 resize/zoom4ca đạt. Native full khôngtmux đạt nonce489536a7-6639-4df3-815e-486f89f59410, sourceStable/profileRemovedtrue. EXE16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf, unsigned/no-smoke; lối tắt Desktop giữ cùng đích. User đã lưu/đóng app trước khi thay EXE; không kill phiên người dùng.

Lỗi tmux/DA WinSSH9.5 của lượt trước vẫn chưa sửa; không gọi lần native khôngtmux này là full-tmux pass. Không chạy Codex CLI của người dùng để kiểm TUI; dùng ANSI alternate-screen fixture và normal WebView2/ConPTY riêng. Không kho thật/installer/IME vật lý/systemSSH/PATH/tmux.conf. Xem [báo cáo](docs/TERMINAL_LAYOUT_FIX.md) và test-artifacts/terminal-layout/checkpoint.json.

## Bổ sung tương đương Electron — 2026-12-03

IMPLEMENTED_WITH_KNOWN_LIMIT theo yêu cầu user, không phải task R mới. Thêm tags/yêu thích/màu, thống kê dùng (`vault_mark_used`), danh sách nhóm và sắp xếp như bản gốc, timeout/keepalive theo profile (backend đọc từ kho), chọn jump host đã lưu, điều hướng danh sách bằng bàn phím và menu chuột phải, mở máy chủ thành pane trong tab hiện tại, copy khi bôi đen, màu nền terminal. Rust 42 unit/8 ignored, clippy/fmt/release build, renderer mới `test/ui-parity.cjs` và các regression liên quan đều đạt trên Linux. `ui.cjs`/`terminal-ux.cjs`/`terminal-layout.cjs` fail cả trên baseline trong môi trường đó. Chưa kiểm Windows native/exe. Lỗi tmux/DA WinSSH 9.5 vẫn chưa sửa. Chi tiết tại [docs/PARITY_FOLLOWUP.md](docs/PARITY_FOLLOWUP.md).
