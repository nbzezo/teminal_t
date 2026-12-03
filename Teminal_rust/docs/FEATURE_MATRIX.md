## Bổ sung tương đương Electron — 2026-12-03

F04 tags/favorite/color/thống kê dùng/timeout-keepalive theo profile, F12 chọn jump host đã lưu, F21 danh sách máy chủ bằng bàn phím/menu và mở pane sang máy khác, F22 copy khi bôi đen, F24 màu nền terminal đã được triển khai. Kiểm unit/renderer trên Linux; chưa kiểm native Windows. Xem [PARITY_FOLLOWUP](PARITY_FOLLOWUP.md). Các disposition F04 "không nhận parity tags/color/favorite/lịch sử dùng/timeout/keepalive" bên dưới là lịch sử.

## Sửa terminal cục bộ — 2026-11-26

Đã sửa cắt dòng cuối TUI khi resize: FitAddon trừ padding trên xterm, không trừ padding của parent; chuyển8px từ host sang xterm, giữ main min-height0. Mở khóa mặc định tạo đúng một Local trước, layout cũ giữ pending/không tự SSH/startup; đọc snapshot layout trước khi tạo Local để tránh tự ghi đè snapshot. Tối đa32pane gồm Local mới. Đây là yêu cầu mới thay hành vi fresh-empty của lượt UI trước.

Regression13nhómJS, TUI footer sau thu/phóng5lượt ở4kích thước và normal WebView2 resize/zoom4ca đạt. Native full khôngtmux đạt nonce489536a7-6639-4df3-815e-486f89f59410, sourceStable/profileRemovedtrue. EXE16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf, unsigned/no-smoke; lối tắt Desktop giữ cùng đích. User đã lưu/đóng app trước khi thay EXE; không kill phiên người dùng.

Lỗi tmux/DA WinSSH9.5 của lượt trước vẫn chưa sửa; không gọi lần native khôngtmux này là full-tmux pass. Không chạy Codex CLI của người dùng để kiểm TUI; dùng ANSI alternate-screen fixture và normal WebView2/ConPTY riêng. Không kho thật/installer/IME vật lý/systemSSH/PATH/tmux.conf. Xem [báo cáo](./TERMINAL_LAYOUT_FIX.md) và test-artifacts/terminal-layout/checkpoint.json.


# Trạng thái UI followup2026-11-26

IMPLEMENTED_WITH_KNOWN_LIMIT. UI/UX đã triển khai theo plan: shell/sidebar/header/snippet/settings chung, Yaru/font/palette gốc, connection dialog, owner/generation/focus guards và vault create/open tách riêng. Rust42unit/8ignored,13nhómJS,31ảnh/12contrast, native full khôngtmux/R07default/R07shared/R09Linux/F30/R10, normal WebView2 khôngsmoke và5Windows picker đều đạt. Sáu SSH integration dùng release helper đạt. **Native full-tmux FAIL** nonce5296e707-78d8-469e-80b8-bac870bedb5b: DA của systemOpenSSH9.5 lọt shell khi reconnect (`1cprintf`), timeout remote readiness. Không gọi R07 riêng pass thay cho gate này; upstream không được patch.

Không mở rộng chức năng beyond Rust support/F01–F34. F32/R11 bỏ, F33/R12 hoãn, physicalR08 giữ disposition. UI findings8 đã có thay đổi tương ứng; không nhận mọi Electron feature parity hoặc mọi native gate đạt. [Báo cáo mới](UI_UX_UPDATE.md) supersede kết luận visual NOT_ACCEPTED của audit baseline; các mốc bên dưới giữ lịch sử.

# Ma trận phạm vi và bằng chứng — R01

**Audit R13 2026-11-24:** xem R13_AUDIT/RELEASE_HANDOFF. Windows-only: F32 bỏ theo user, F33 hoãn. F30 mở lại R09 vì thiếu lưu tunnel; F34 hồ sơ xong nhưng acceptance chưa đóng. Các S/E và checkpoint phía dưới có phần lịch sử, không phải mọi kết quả được rerun.

Cập nhật 2026-11-23 (Asia/Saigon); R06 thay trạng thái F15–F17, các S1–S6/E1–E5 bên dưới vẫn là baseline audit R01. R01 là audit nguồn/artifact; R02 đã triển khai F01–F08 và có kiểm tra mới nêu dưới. Clone chưa ngang tính năng bản Electron. Các mục S1–S6/E1–E5 là quan sát lịch sử R01; checkpoint R02 thay thế trạng thái F01–F08.

## Phạm vi và cách đọc

Yêu cầu trực tiếp: desktop độc lập Tauri 2 + Rust tương tự SSH Manager, bảo toàn dữ liệu và hoàn thiện các mục đã cam kết trong ROADMAP/PROGRESS. Hành vi bản gốc dưới đây lấy từ [README Electron](../../README.md); chúng là tiêu chí đối chiếu, không phải bằng chứng bản Electron đã được chạy trong R01.

Các khác biệt đã được ROADMAP nêu phải được xử lý ở task nhận trách nhiệm; không tự loại bỏ bằng nhãn ngoài phạm vi. Không mặc định yêu cầu giống từng pixel, cùng tên class, cùng thư viện SSH, cùng định dạng kho hay mọi tùy chọn trang trí. Trường tham chiếu bổ sung được ghi riêng ở F04; task triển khai phải ghi rõ phần đáp ứng và phần còn khác, không âm thầm bỏ. Không có quyết định nào cần người dùng duyệt lại để hoàn thành audit R01.

Trạng thái: **Có** = thấy đường đi trong nguồn; **Một phần** = chỉ đáp ứng một phần hành vi; **Thiếu** = chưa thấy luồng tương ứng trong vùng nguồn đã đối chiếu; **Chờ chứng cứ** = code có nhưng chưa đủ kiểm chứng. Không trạng thái nào tự đồng nghĩa nghiệm thu. Task ở cột cuối là nơi xử lý tiếp, không được triển khai trong R01.

## Nguồn và tầng chứng cứ

- S1: `ui/app.js` — `save.onclick`, `fillConnection`, `open`, `persist`, `currentConnection`, kiểm tra process mỗi 2 giây; form chỉ lưu host/user/port/name/group/keyPath/jumpHost, tối đa 100 mục ở UI.
- S2: `ui/workspace.js` — `open`, `renderPanes`, `pinnedId`, khóa, idle, backup; mỗi tab là iframe, hai tab hiển thị thành hai pane, không có cây bốn pane/tab.
- S3: `src-tauri/src/vault.rs` — `validate_document`, `validate`, `compare_and_save`, `backup`, `restore`, `vault_idle`; schema 2 chỉ có connections/snippets, idle ở RAM. Validator connection nhận cả trường chuỗi tùy ý: không được coi việc UI không lưu credential là ranh giới ngăn secret qua IPC.
- S4: `src-tauri/src/main.rs` — `OpenRequest`, `open_terminal`, `ssh_options`, `tmux_options`, `terminal_log_file`, `generate_handler!`; IPC không có lệnh quản lý host key/tmux. PTY giới hạn 32, kích thước 1–1000, OpenSSH cho SSH tương tác.
- S5: `ui/metrics.js`, `src-tauri/src/metrics.rs`, `metrics-probe.sh`; đo chủ động, không polling. `ui/session-log.js` và `src-tauri/src/main.rs` cho output log/picker.
- S6: `ui/sftp.js`, `src-tauri/src/sftp.rs`, `sftp_transfer.rs`, `askpass.rs`, `tunnel.rs`; [README clone](../README.md) mô tả giới hạn và fixture.
- E1: [report native cũ](../test-artifacts/tauri-smoke.json), status passed, runtime tauri, nonce `4b607134-5655-4a01-a6da-14c0fb3c40b5`, mtime `2026-11-20T14:03:58.387Z`. R01 đọc lại report; không chạy lại. Steps trong report chứng minh UI unlock, snippet gửi thật, hai PTY/resize, split hai hướng, SSH key, SFTP CRUD/root, metrics, tmux WSL PID/environment/Unicode/ANSI/backspace, ba tunnel/cleanup, auto-lock, rekey. Không có picker thật, IME thật, auth toàn bộ hay installer trong report.
- E2: `test/ui.cjs` + `ui-preload.cjs` là Chromium/Electron với **mock IPC**. Đã đọc assertions backup/restore thành công/hủy/0 mục, theme, split, snippets; chữ “native” trong nhãn assertion không biến mock thành hộp native thật. Ảnh light.png/sftp.png là artifact cũ, R01 không đánh giá lại hình ảnh.
- E3: `test/ssh-fixture.cjs`, `test/tmux-linux.sh`, `test/snippets.cjs`, `test/session-log.cjs` và unit Rust là bộ kiểm tra hiện có. Kết quả helper/password/transfer/WSL, 21 unit pass/4 ignored/Clippy trong PROGRESS là **lịch sử**, chưa rerun ở R01, không có report mới để gắn với snapshot nguồn hiện tại.
- E4: `.github/workflows/tauri.yml` có Linux fmt/unit/Clippy/fixture/tmux/build; chưa có run URL được xác minh. WSL metrics/tmux không chứng minh Linux Tauri build.
- E5: artifact Windows được đo/hash lại ở R01, chi tiết bên dưới. Chưa có bằng chứng cài/gỡ hoặc nguồn build tương ứng.

CodeGraph đã được dùng trước khi dò nguồn. Kết quả chỉ trả một số symbol và có lần chọn `workspace.js` cho truy vấn `app.js`; phần không được phủ được đọc trực tiếp. Đã đối chiếu caller UI, request Rust và đăng ký IPC cho các kết luận trên; không thay mã nguồn, fixture hay config.

## Kho, cấu hình và bảo mật

| ID | Hành vi bản gốc | Hành vi clone / trạng thái triển khai | Bằng chứng và khoảng trống | Task | Điều kiện đạt |
|---|---|---|---|---|---|
| F01 | Kho mã hóa, khóa/mở, đổi mật khẩu, tự khóa | Có; đọc mảng/schema 2, ghi schema 3; giữ snippet/metadata/settings | R02: 25 unit pass, gồm tamper/rekey/ghi lỗi; native unlock/lock/rekey pass | R02 | Đạt phần R02; picker vẫn F09/R03 |
| F02 | Credential mã hóa trong vault, danh sách không trả secret | Có opt-in qua form riêng; chỉ trả cờ/version, gắn ID+endpoint+key+jump; đổi đích xóa secret | R02 + R04 native form password/passphrase, PTY/SFTP/metrics, IPC redaction, close/lock giữa auth | R02 | Đạt phần lưu/dùng credential; R04 bổ sung encrypted key/hai hop; agent không có môi trường thử |
| F03 | Settings được nhớ (auto-lock, terminal, phiên bền…) | Có idleMinutes/persistentSession trong kho, CAS và đồng bộ tab; font/theme ở hồ sơ riêng | R02 unit reload/rekey, native lock/reopen/rekey, UI settings | R02 | Đạt; backup chứa settings, restore giữ settings hiện tại |
| F04 | Metadata nhóm/notes/tags/color/favorite, thư mục, timeout/keepalive và lần dùng | Có nhóm/notes/environment/onConnect/defaultDirectory/tmuxName/persistentSession; trường tham chiếu bổ sung xem disposition R02 | R02 unit Unicode/metadata round-trip; UI lưu/tìm notes, tmux | R02 | Đạt phạm vi metadata đã chốt; không nhận parity tags/color/favorite/lịch sử dùng/timeout/keepalive theo profile |
| F05 | Sửa/xóa/nhân bản cấu hình có credential | Có nhân bản cùng endpoint với ID mới, secret copy ở Rust; bỏ cắt 100 mục, giới hạn backend 1000 | R02 unit copy/backup ID/secret; UI stale-save và lưu 108 mục | R02 | Đạt; bản legacy chưa ID vẫn đọc được, thêm ID khi lưu credential |
| F06 | Nhập ~/.ssh/config, ProxyJump, bỏ trùng | Có preview rồi merge; explicit Host và tối đa hai-hop alias (R04 mở rộng); cảnh báo phần không hỗ trợ | R02 parser unit + native preview; R04 unit resolve từng hop; UI merge không tự kết nối | R02 | Đạt theo giới hạn đã công bố: wildcard/global/Include/Match/ProxyCommand không thực thi, được cảnh báo để kiểm tra thủ công |
| F07 | Production cảnh báo; lệnh khởi động được hỏi ở đúng pane | Có xác nhận chung cho saved/palette/reconnect/tunnel; backend chặn thiếu approved; startup remote POSIX sau auth | R02 UI cancel/approved; unit remote quoting; native từ chối request chưa approved | R02 | Đạt luồng POSIX hiện có; pane R06 đã đi qua open/startup_options chung; thêm shared shell không replay startup/tmux, shared Production có dialog và backend policy guard; chưa kiểm thực thi startup trên máy chủ POSIX thật hoặc shell Windows remote |
| F08 | Backup riêng mật khẩu; credential mặc định loại bỏ | Backup luôn bỏ password/passphrase, không có opt-in xuất secret; rekey giữ credential | R02 unit giải mã backup kiểm không có secret, merge/ID/snippet/settings và rekey; R03 Windows picker/hash | R02/R03 | Đạt chính sách R02 và picker/overwrite/lock R03; chỉ profile thử, không kho thật |
| F09 | Backup/restore bằng file thật, merge không phá dữ liệu | DONE: Windows picker B1–B9, mã hóa/merge/guard dữ liệu thật | r03-picker-checkpoint.json, native picker + đối chứng Rust/hash; user auth, Sky picker | R03 DONE2026-11-25 | Profile riêng; credential loại khỏi backup; lỗi/lock không đổi kho; không tác động kho thật |
| F10 | SSH password/key có passphrase/agent | R04 đạt nhánh có môi trường: encrypted key đúng/sai, password sai qua native PTY/SFTP/metrics; UI form credential và passphrase terminal không echo | [R04](handoffs/R04.md), r04-native-complete.json; close/lock giữa auth có observer server; agent Stopped/Disabled NOT RUN theo “nếu có” | R04 | Đã kiểm UI/backend thật cho password/key, redaction/lifecycle; không nhận agent hoặc mọi tổ hợp auth đã pass |
| F11 | Trust host mới, từ chối key đổi, xem/quên fingerprint | R04 có UI tra/quên SHA-256 trong known_hosts mặc định, hashed entry/giữ alias/backup/CAS; native terminal no/yes host mới; từ chối key đổi từng hop | [R04](handoffs/R04.md), fixture riêng; confirm forget stub trong driver, trust no/yes qua terminal thật | R04 | Đạt phạm vi file mặc định/endpoint literal; custom file/alias, marker/wildcard quản lý qua OpenSSH; tránh writer bên ngoài khi quên |
| F12 | Jump host lưu sẵn; mỗi hop xác minh độc lập | R04 có hai bastion nối tiếp, user/client key riêng và ba host key độc lập; native PTY/SFTP/metrics/tunnel và UI reconnect giữ key/hai jump pass | [R04](handoffs/R04.md), importer/caller chung validator; không UI chọn ID bastion, identity từng hop theo OpenSSH config | R04 | Đạt chuỗi hai jump/trust độc lập và giữ cấu hình; không nhận mọi tổ hợp credential/config đã kiểm |

## File, workspace và terminal

| ID | Hành vi bản gốc | Hành vi clone / trạng thái triển khai | Bằng chứng và khoảng trống | Task | Điều kiện đạt |
|---|---|---|---|---|---|
| F13 | SFTP duyệt/CRUD/chmod, root/symlink guard | Có; R05 native /scope khóa nút parent, đóng tab đang truyền giữ tab khác hoạt động | [R05](handoffs/R05.md); r05-native-tab-close.json có file tab còn lại/hash; CRUD/chmod/scope fixture regression mới pass, symlink escape fixture còn giới hạn mô phỏng | R05 | Native/fixture kiểm tra scope, Unicode, chmod, lỗi quyền; đóng tab chỉ dọn đúng phiên |
| F14 | Upload nhiều file/download/progress/cancel | R05 DONE: picker thật, hash/overwrite/cancel/conflict/disconnect/rollback, khóa/đóng khi picker hoặc truyền | [R05](handoffs/R05.md); r05-complete.json tổng hợp baseline và hai ca upload lifecycle sau sửa; cleanup/hash đối chứng độc lập | R05 | Đạt phạm vi R05; overwrite cần độc quyền ghi, disconnect có thể để temp được báo rõ |
| F15 | Tab công việc có tối đa 4 pane PTY độc lập, cross-host | Có tab 1–4 pane/32 tổng, focus/rename/phóng/tách/đóng, hai hướng và ratio 20–80% | R06 renderer + native bốn PTY/resize/cross-host; CUA drag hai hướng giữ ID, master PTY rows17/9→14/12; r06-complete-workspace.json | R06 DONE | Đạt scope workspace; không nhận test một máy là mọi race OS/performance, regression rộng hơn tiếp tục R10 |
| F16 | Thêm shell dùng chung kết nối không xác thực lại | Có russh native opt-in từ pane nguồn; owner/channel riêng, đóng nguồn giữ sibling, owner lỗi fan-out, khóa hủy mọi pending | r06-complete-native.json: TCP1/auth1/channel2, key/password/passphrase/hai jump, Unicode/resize, wrong credential/trust/version/Production guard, pending PTY/auth cleanup | R06 DONE | OpenSSH mặc định giữ config/CA/certificate/tunnel; shared dùng endpoint/trust chuẩn rõ ràng, không đọc SSH config, không chuyển transport OpenSSH đang chạy. Agent thật chưa test vì Stopped/Disabled |
| F17 | Đổi tên tab, khôi phục layout chờ, nhớ cửa sổ, hỏi khi thoát | Có metadata/profile ID match thực tế, dialog app, normal logical bounds/physical position/maximized, workArea clamp, pending UUID mới không auto PTY/network/startup | R06 CUA hai process PID19384→28860 cùng binary/profile, tên Unicode/ratio giữ, pending/running=false, max và normal1200×800/26,26; renderer multi-monitor/DPI fixture | R06 DONE | Một monitor scale1 đã kiểm thật; nhiều màn/DPI mới fixture, không tuyên bố hardware pass. Layout không chứa credential/command/output hay transport sống |
| F18 | Reconnect giữ pane; retry 1/2/4 giây tối đa 3, phiên bền tới 10 phút | Ngân sách không tự reset, Stop/close/lock, giữ adapter/owner/config, không replay startup | [R07](handoffs/R07.md), r07-followup-checkpoint.json; native default9.5/full/shared PASS | R07 DONE | Timer10phút bằng đồng hồ giả lập; networkdrop/Stop/lock native thật, không nhận wall-clock10phút |
| F19 | tmux per-pane, bật riêng/toàn cục, thiếu tmux có fallback | Reconnect chỉ attach, PID/env/startupcount1/Unicode/ANSI/Backspace và3manual resize đạt trên defaultSSH9.5 | r07-system-targeted.json, r07-system-full-final.json, r07-shared-followup.json | R07 DONE | Fixture chuyển buffer/remote readiness đã hiệu chỉnh; không lọcDA/đổiclient/tmuxconf. Upstream9.5 không được patch, không cam kết ngoài ma trận thử |
| F20 | Danh sách tmux, kết thúc có xác nhận | UI/IPC list/attach/kill, backend endpoint và tuple identity trong queue, stricttrust/quota/timeout/cancel | [R07](handoffs/R07.md), native default9.5 vàshared followup PASS | R07 DONE | Đúng selectedPID, cancel/stale/injection guard vàkill giữsibling; driverDOM/HTML không nhận chuột vật lý |
| F21 | F1, Ctrl+N/Shift+N, Ctrl+Tab/1–9, Alt+1–4, đóng/chia pane | R08 có bảng shortcut/workspace, pending SSH, modal/focus/IME guards và palette pane | [R08](handoffs/R08.md), renderer cuối; native F1/229 qua DOM | R08 | Triển khai/auto pass; phím vật lý thêm được user hoãn, không lấy synthetic thành desktop PASS |
| F22 | Copy/paste, bracketed paste, context menu, chọn/copy, clipboard tự xóa | Copy/paste/menu, multiline confirm/stale target guard; Windows sequence+value compare/clear dưới OS lock, mặc định off | [R08](handoffs/R08.md); native raw PTY hex bracketed paste/UTF-8 pass | R08 | Clipboard mock pass; native OS self-check SKIPPED vì non-text clipboard, giữ dữ liệu. Desktop/auto-clear thật hoãn theo user; Linux auto-clear chưa hỗ trợ; không xóa history |
| F23 | URL mở trình duyệt hệ điều hành | Link provider wrap/cell/emoji, Ctrl+click+confirm, backend http/https không credential/control chars | [R08](handoffs/R08.md); unit boundary + renderer confirmation/range | R08 | IPC/renderer pass; OS browser thật chưa nghiệm thu, user dừng kiểm bổ sung; không tự mở link output |
| F24 | Tìm terminal đếm/tới/lui/case, zoom phím, theme/font nhớ | Search count/case/Trước-Tiếp, zoom +/-/0, system theme/font/preferences đồng bộ; sửa addon API và cache options | [R08](handoffs/R08.md); renderer case/theme/zoom và native theme DOM pass | R08 | Font/glyph/phím desktop chưa nghiệm thu thêm; user sẽ báo nếu gặp lỗi, không suy ra từ UTF-8 bytes |
| F25 | UniKey Unicode Telex/VNI, composition không kích phím tắt, UTF-8 streaming | IME guards có auto test; UTF-8 local/SSH/tmux và paste byte thật; user chọn Telex báo3 tab đúng/không nhân đôi | [R08](handoffs/R08.md), user disposition và native auto nonce3f5f592c-81c0-4f91-bbe0-33339ca61ce5 | R08 | Telex USER_REPORTED, marker không còn/observer chưa corroborate; user từ chối kiểm lại, font deferred; VNI chưa kiểm. Không nhận thành machine-correlated native IME PASS |

## Tiện ích và nghiệm thu

| ID | Hành vi bản gốc | Hành vi clone / trạng thái triển khai | Bằng chứng và khoảng trống | Task | Điều kiện đạt |
|---|---|---|---|---|---|
| F26 | Snippet mã hóa, tìm/nhóm/biến, preview trước gửi | DONE R09: group tùy chọn, tìm tên/nhóm/content, biến/preview/stale active guard | E1 native local save/search/preview/send; E2 R09 renderer inactive/stale; E3 group rekey/backup/validator | R09 | Pass trong scope; không downgrade binary cũ chưa hiểu group |
| F27 | Dashboard Linux chỉ đọc tự cập nhật10 giây | DONE R09: opt-in/visible/nonoverlap/cancel và backend owner binding | E1 native WSL dữ liệu thật/10s/1TCP1auth/close-lock; E2 fake-clock hide/resume/error/password; E3 endpoint/cancel tests | R09 | Pass; OpenSSH probe riêng stricttrust/shared channel trênowner; gateR07 đãPASS theo checkpoint2026-11-25 |
| F28 | Log phiên mặc định tắt, cảnh báo nhạy cảm, lưu file | DONE: L1–L6, outputRAM/cảnh báo/native export/4MiB/lock | r03-picker-checkpoint.json, log187byte Unicode/marker, limit4190604byte, noauto scan318file | R03 DONE2026-11-25 | User tạo output; Sky picker; scan noauto trong app-data/evidence riêng, không tuyên bố toàn máy |
| F29 | Nhật ký chẩn đoán opt-in, che secret như lỗi | DONE R09: enum metadata-only mặc định tắt,2×1MiB, viewer200 và error redaction chung | E1 native file13records/schema-only/secret absence; E2 bridge errors; E3 bounded rotation/untrusted records | R09 | Pass trong chính sách; không raw error/input/output; redaction không suy luận mọi secret không nhãn |
| F30 | Local/Remote/SOCKS loopback cleanup và lưu tunnel | DONE: profile mã hóa tối đa16,3 loại đồng thời; lưu/unlock không mở mạng, xác nhận trước nối | 41 unit, renderer race, f30-native-final.json và f30-checkpoint.json; legacy IPC retained | R09 DONE | Binary schema3 cũ từ chối array tunnel: không downgrade; không thay gate tmux R07 |
| F31 | Phiên đồng thời, an toàn lỗi/luồng dữ liệu, không mất kho | DONE R10: owner log, PTY timeout, shared SFTP, protocol shutdown và cleanup harness;32 panes/CAS/transfer/lock đã kiểm |41 unit/6 SSH integration/3 renderer/native R10 mới/release/guard pass; R03/R07/F30 DONE; VALIDATION và r10-followup-checkpoint.json | R10 DONE 2026-11-25 | Số đo là workload thử; input có thể gửi một phần trước timeout; mất transport có thể còn temp được báo tên. R08 manual hoãn; R13 audit DONE trong scope, installer R12 hoãn |
| F32 | Linux client/build/CI | SKIPPED_BY_USER ngày2026-11-24 | User không làm client Ubuntu nữa; không rerun Linux/CI, workflow cũ không phải PASS | R11 SKIPPED_BY_USER | Ngoài scope Windows hiện tại, chỉ mở lại khi user yêu cầu |
| F33 | Windows installer cài/chạy/gỡ an toàn | DEFERRED_BY_USER ngày2026-11-24 | Không build/cài/gỡ; exeR10 hash lại; NSIS0.1.0 cũ không khớp snapshot | R12 DEFERRED_BY_USER | Làm sau khi được yêu cầu, không nhận PASS |
| F34 | Hồ sơ bàn giao và tuyên bố đúng bằng chứng | R13 DONE: audit/bàn giao phạm vi Windows đã chốt | README/R13_AUDIT/RELEASE_HANDOFF/r13-followup-checkpoint;34 F/14mốc/70source/33evidence R10 và mọi gate có disposition | R13 DONE2026-11-25 | NEXT_TASK NONE; R03/R07/F30/R10 DONE, R11 bỏ/R12 hoãn/manualR08 giữ disposition; không nhận parity toàn bộ hoặc installer PASS |

## Bao phủ PROGRESS chưa tick

| Mục chưa tick | Hàng xử lý |
|---|---|
| Kho mã hóa/khóa/mở/rekey/backup/restore | F01–F09 |
| SFTP duyệt/CRUD/upload/download/hủy/root | F10–F14 |
| Reconnect/tmux/log/metrics | F18–F20, F27–F29 |
| Tích hợp SSH/SFTP/tunnel/Unicode/IME | F10–F14, F25, F30–F31 |
| Đóng gói Windows/tài liệu/CI Linux | F32–F34 |

Các ô đã tick là bằng chứng luồng hẹp đã có, không phủ nhận khoảng trống: quản lý kết nối/jump F02–F12, split hai pane F15–F17, shortcut/search F21–F24. Mọi khác biệt R01 nêu trong ROADMAP có hàng và điều kiện xử lý ở trên.

## Baseline đo lại trong R01

Lúc khoảng 09:42–09:45 +07 ngày 2026-11-22: branch main, HEAD `cc399812d8223b19ed02b0ee8600025b80004031`; clone untracked cùng nhiều thay đổi Electron có từ trước. HEAD không đại diện snapshot clone. Node `v24.15.0`, Cargo `1.100.0 (3acc79c0c 2026-11-05)`. Đọc process CIM ban đầu bị sandbox từ chối; chạy lại với approval đọc thành công, không thấy cargo/rustc/teminal_rust/ssh/sshd/wsl/electron. Không khởi chạy build/test runtime hay installer.

| Artifact | Kích thước | mtime UTC | SHA-256 đo lại |
|---|---|---|---|
| `src-tauri/target/release/bundle/nsis/Teminal_rust_0.1.0_x64-setup.exe` | 2441575 byte (~2,33 MiB) | 2026-11-20T14:07:52.382Z | `105a43e0e6ba96f362ba93bc1ff054d37401975a0b7672b35d57fc6e282eafc5` |
| `src-tauri/target/release/teminal_rust.exe` | 10808320 byte | 2026-11-20T14:07:52.442Z | `df89dc709ae55ffb7ba952116f21f164b174f475dae1dd2ef2407235d0132342` |

Dòng “2,28 MiB” và “installer chưa chứa bản sửa SFTP” trong ghi chép trước là lịch sử. Hash khớp bàn giao nhưng chưa có manifest nguồn build, nên hiện không thể kết luận installer có/không chứa bản sửa chỉ dựa timestamp. R12 phải build lại từ snapshot cuối; không coi có exe là đã kiểm cài/gỡ.

## Điểm vào R02 khi bàn giao R01 (lịch sử)

R02: bắt đầu hợp đồng schema/credential/settings F01–F08. Đọc vault_load/vault_save và các caller trước: không thêm secret vào connection rồi trả nguyên qua IPC. Giữ tương thích kho schema 2, giữ snippets, stale-save và policy backup mặc định không secret. R03–R09 nhận các hàng theo cột task; mọi thay đổi schema/caller phải bổ sung fixture/test tương ứng trước nghiệm thu.

## Checkpoint R02 — đã hoàn thành

[Báo cáo R02](handoffs/R02.md) ghi file/caller/test và disposition chi tiết. Native mới [r02-native.json](../test-artifacts/r02-native.json) nonce `090f9c36-acf5-4395-8f73-c55954bba629`, passed ngày 2026-11-22, có stored credential qua PTY/SFTP/metrics, settings/CAS/import preview và regression UI/lock/rekey/tunnel. File `tauri-smoke.json` đã được các lượt R02 cập nhật; E1 ở trên là quan sát R01 về report cũ, không phải nội dung file hiện nay. Bài này không chạy WSL tmux, picker hay installer.

Disposition F04: nhóm/ghi chú/môi trường/thư mục/lệnh khởi động/tmux đã triển khai và kiểm tra. Tags/color/favorite và thống kê createdAt/updatedAt/lastUsedAt/useCount chỉ là chi tiết đối chiếu 1:1, chưa thành yêu cầu độc lập trong R02: không thêm UI/sorting cho chúng, không nhận ngang tính năng. Các trường cũ dạng chuỗi/số được giữ khi sửa. Timeout/keepalive theo profile chưa có UI hoặc caller; giữ cách OpenSSH hiện có, nêu khác biệt này để R13 không chứng nhận parity nhầm. Không loại các yêu cầu đã giao như credential/import/Production khỏi phạm vi.

Schema 3 đọc mảng/schema 2 và chuyển khi ghi, không sửa kho thật trong tests; bản cũ không đọc schema 3. Backup luôn bỏ credential, không nhúng key. Restore giữ settings hiện tại và gộp connection/snippet, không phục hồi secret đã loại. Startup/thư mục remote dùng POSIX, tmux chỉ chạy startup khi tạo session mới. R04/R07 cần xác minh thêm auth/tmux theo hàng riêng; không dùng R02 thay các gate đó.

Tiếp theo **R03**, F09/F28: kiểm công cụ điều khiển picker thật trước, giữ nguyên ranh giới native/mock. Không có triển khai R03 trong phiên R02.
