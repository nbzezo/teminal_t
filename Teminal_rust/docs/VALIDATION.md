## Sửa terminal cục bộ — 2026-11-26

Đã sửa cắt dòng cuối TUI khi resize: FitAddon trừ padding trên xterm, không trừ padding của parent; chuyển8px từ host sang xterm, giữ main min-height0. Mở khóa mặc định tạo đúng một Local trước, layout cũ giữ pending/không tự SSH/startup; đọc snapshot layout trước khi tạo Local để tránh tự ghi đè snapshot. Tối đa32pane gồm Local mới. Đây là yêu cầu mới thay hành vi fresh-empty của lượt UI trước.

Regression13nhómJS, TUI footer sau thu/phóng5lượt ở4kích thước và normal WebView2 resize/zoom4ca đạt. Native full khôngtmux đạt nonce489536a7-6639-4df3-815e-486f89f59410, sourceStable/profileRemovedtrue. EXE16260096byte/SHA256e6acdfb05c21a0b842345e3331f8e8e555d63afaa1040b37492f1d7f788e6ddf, unsigned/no-smoke; lối tắt Desktop giữ cùng đích. User đã lưu/đóng app trước khi thay EXE; không kill phiên người dùng.

Lỗi tmux/DA WinSSH9.5 của lượt trước vẫn chưa sửa; không gọi lần native khôngtmux này là full-tmux pass. Không chạy Codex CLI của người dùng để kiểm TUI; dùng ANSI alternate-screen fixture và normal WebView2/ConPTY riêng. Không kho thật/installer/IME vật lý/systemSSH/PATH/tmux.conf. Xem [báo cáo](./TERMINAL_LAYOUT_FIX.md) và test-artifacts/terminal-layout/checkpoint.json.


# Validation UI followup — 2026-11-26

UI/UX đã triển khai theo plan: shell/sidebar/header/snippet/settings chung, Yaru/font/palette gốc, connection dialog, owner/generation/focus guards và vault create/open tách riêng. Rust42unit/8ignored,13nhómJS,31ảnh/12contrast, native full khôngtmux/R07default/R07shared/R09Linux/F30/R10, normal WebView2 khôngsmoke và5Windows picker đều đạt. Sáu SSH integration dùng release helper đạt. **Native full-tmux FAIL** nonce5296e707-78d8-469e-80b8-bac870bedb5b: DA của systemOpenSSH9.5 lọt shell khi reconnect (`1cprintf`), timeout remote readiness. Không gọi R07 riêng pass thay cho gate này; upstream không được patch.

|Gate|Evidence ui-update/|Kết quả|
|---|---|---|
|Rust5gate|rust-gates.json|PASS42unit/8ignored; releaseguard101 đúng compile_error|
|JS13nhóm|js-gates.json|PASS; visual-final.log chụp có repaint và assert geometry bổ sung|
|Visual31state/12contrast|visual/report.json|PASS1400/1200/900/700, no horizontal page overflow|
|Native6ca|native-{full,r07-openssh,r07-shared,r09,f30,r10}-gate.json|PASS sourceStable/profileRemovedtrue|
|Native full-tmux|native-full-tmux-final.json|FAIL WinSSH9.5DA after reconnect; retained, not waived|
|Normal no-smoke|native-normal-current.json|PASS WebView2/realConPTY;5actualWindows pickers; closed exit0|
|Release helper6integration|release-integration.log|PASS|
|Release metadata/cleanup|release-metadata.json,cleanup.json|AMD64/NotSigned/no smoke, no test process|

Normal log uses fixture text via owner-bound IPC; no new physical IME/clipboard/output-input claim. R03 deep native pickers evidence retained historically, not all rerun. Close destroy loses CDP reply after window gone (recorded timeout); actual child exit0/closed verified. Baseline audit and failures preserved. Source/evidence integrity verifier does not turn full-tmux into pass.

## Historical R10 validation


# R10 — Windows regression, security, concurrency và hiệu năng

## Checkpoint hiện tại — 2026-11-25: DONE

R03/R07/F30 đã DONE theo checkpoint riêng; R10 đã kiểm lại trong chat, không CLI. [Checkpoint mới](../test-artifacts/r10-followup-checkpoint.json) pin70source/33evidence và provenance. Các phần ngày2026-11-24 bên dưới giữ lịch sử, không mô tả trạng thái hiện tại. Môi trường Node24.15/Cargo1.100/system OpenSSH9.5p2 giữ nguyên; fixture/profile riêng, không kho thật hay cấu hình hệ thống.

Lỗi phát hiện và sửa mới: disconnect SFTP có thể giữ request chờ vì chỉ kill SSH child; bài disconnect timeout15s, temp còn lại ảnh hưởng bài owner-close sau. `Entry::stop` nay đóng cả protocol qua Arc client để đánh thức request, vẫn giữ cleanup deadline5s/request15s và bảo toàn file đích. Không thay timeout để đạt test. Upload khi transport chết báo tên residue; close/lock trên transport còn sống dọn temp. Renderer R08 chỉ sửa selector test để đọc đúng bộ đếm search cạnh input, tránh span log/tunnel; yêu cầu3/2 kết quả giữ nguyên.

Cwd các lệnh mới: `Teminal_rust`. Gate cần socket/GUI được chạy với quyền phù hợp, không tắt sandbox toàn phiên. Lượt socket-denied10013/255 giữ trong log riêng, không phải kết quả sản phẩm.

| Gate mới | Lệnh / evidence | Kết quả |
|---|---|---|
| Release +6 SSH integration | `node test/ssh-fixture.cjs --release --wsl-metrics`; r10-followup-release-verified.log | exit0; CRUD/auth/trust/scope/cancel/overwrite/rollback/concurrent load/disconnect/close/clear/metrics/3 forwarding đạt |
| Native concurrency/security/perf | process env `TEMINAL_TEST_R10_ONLY=1`, `node test/ssh-fixture.cjs --tauri`; r10-followup-native-fixed.json | exit0, nonce718f9e75-df4a-45ad-8955-300979ce04bf, profile removed |
| Rust unit/Clippy/production/fmt/guard | `node test-artifacts/r10-followup-gates.cjs rust`; r10-followup-rust-gates.json |41unit/8ignored, all-targets native-smoke Clippy và production custom-protocol check đạt; fmt đạt; release guard exit101 đúng compile_error |
| Helpers + renderer baseline/R08/R09 | `node test-artifacts/r10-followup-gates.cjs js`; r10-followup-js-gates.json |7helpers và3 renderer exit0, không physical IME/picker acceptance |
| Release binary | r10-followup-release-binary.json |15832576byte, SHA2565377df863945ea30e094352553af5506c6750e6aa959d63f868e9d9abe2d0d03, NotSigned,9 smoke markers vắng UTF8/UTF16 |
| Cleanup | r10-followup-processes.json + native report | CIM/listener thử empty, native profile absent; không xóa temp vô chủ |

Số đo một lượt sau sửa, không có build/renderer test chạy chồng workload:

| Workload | Số đo |
|---|---|
| Prepare → unlocked Local |2431ms; gồm fixture preparation/unlock, không phải cold install startup |
|2000dòng Unicode qua ConPTY/xterm |2739.9ms, max renderer timer delay43.9ms |
|2shared channel/32round/4865240byte |2426.9ms,1.912MiB/s, byte exact, timer delay6.5ms |
|8write bị nghẽn | sibling4.6ms, timeout5139.6ms; lock8.8ms; không replay input |
|32pane |1TCP/1auth/32channel, pane33 bị từ chối |
|App + descendant working sets,500ms sampling | peak803045376byte (~766MiB),23samples; gồm shared pages, không private/idle RAM |
|2×16MiB SFTP mỗi chiều | upload3.523s/9.082MiB/s, download0.969s/33.024MiB/s; byte exact/no remote temp, nonceec73e8e8-5f47-447a-ac6c-f73963568583 |

R03 Windows picker và R07 default OpenSSH/tmux dùng checkpoint hoàn tất đã đối chiếu hash, không chạy lại manual. Native metrics/privacy và tmux Linux helper trước đây giữ làm evidence có provenance; metrics Linux qua SSH có integration mới. Checkpoint R10/R13 gốc bất biến; transfer cũ được lưu nguyênbyte `r10-transfer-20261124.json` với hash75992b943e56acf538adcc44de495bcad191701d561f3bf86ee72e0b85e2e183. Scratch transfer/native được lưu riêng cho lượt mới.

Giới hạn còn giữ: R08 physical IME/font/clipboard hoãn theo user; R11 client Linux/CI bỏ; R12 installer hoãn; R13 tái audit còn chờ. Release được build và dùng làm askpass helper, chưa test GUI release/installer. Không hard cap đã chứng minh cho mọi output queue/WebView; input có thể gửi một phần trước timeout. Mất transport có thể để lại temp được báo tên; overwrite SFTP vẫn cần độc quyền ghi theo giới hạn metadata. Upstream WinSSH9.5 không patch; R07 chỉ xác nhận ma trận đã quan sát sau sửa calibration. Không commit/push hoặc đổi cấu hình hệ thống.

## Báo cáo lịch sử — 2026-11-24

Ngày kiểm: 2026-11-24, Asia/Saigon. Cwd mọi lệnh: `C:\X1 Gen7 _ Document\Teminal`, trừ khi ghi khác. Node24.15.0, Cargo1.100.0, Windows OpenSSH9.5p2/LibreSSL3.8.2, WebView2 và Ubuntu WSL. Không cài/gỡ ứng dụng, không thay PATH/SSH/tmux config/known_hosts thật, không commit/push.

## Trạng thái

WAITING: phần triển khai/kiểm tự động R10 đã hoàn tất, nhưng gate nghiệm thu chưa đạt. R03 picker/log còn WAITING; R07 DA/tmux trên OpenSSH9.5 còn WAITING. Không dùng baseline không tmux, shared transport hoặc OpenSSH Preview để nâng các gate này. R08 manual giữ disposition hoãn của người dùng; không lặp lại Telex/font/clipboard desktop.

## Sửa lỗi trong R10

1. `terminal_log_file` trước đây chỉ tìm phiên regular và không kiểm owner sau picker. Nay hỗ trợ shared, giữ token vòng đời và so sánh lại sau picker cùng kiểm khóa kho; đóng rồi mở lại cùng ID cũng không xuất log cũ. Bỏ một lớp Zeroizing trùng. Caller/IPC không đổi tên/đối số; thêm State shared do Tauri inject.
2. Ghi PTY regular trước đây giữ mutex chung cho mọi terminal trong khi `write_all`. Nay lấy writer theo phiên, xếp thứ tự bằng async mutex rồi chuyển blocking I/O sang blocking pool. Sau5 giây không nhận input, chỉ dừng đúng owner cũ và SFTP của nó; token tránh tác động phiên đã thay thế. Shared giữ timeout/queue sẵn có. Đây là giới hạn input; không tuyên bố đã có hard cap cho mọi queue output của WebView.
3. `sftp_connect` trước đây commit chỉ chấp nhận regular ID, nên shared pane không dùng được SFTP riêng. Nay nhận shared/regular owner thật, bắt endpoint/profile/key/jump khớp trước transport và so token vòng đời lúc commit. SFTP vẫn là OpenSSH riêng với strict trust; disconnect SFTP không đóng shared shell. Không đổi caller args, thêm State do Tauri inject.

Input timeout có thể xảy ra sau khi một phần bytes đã tới remote; không tự replay phần còn lại hoặc lệnh cũ. Phiên ngừng được báo lỗi, không nhận thành công giả. Mạng/remote rất chậm có thể chạm giới hạn5 giây cho một lượt ghi; không coi paste là transaction nguyên tử.

## Gate và bằng chứng

Các lệnh có GUI/socket dùng quyền phù hợp; không tắt sandbox. Manifest `test-artifacts/r10-checkpoint.json` ghi source/report hashes, exit code và tiến trình cuối. Report `tauri-smoke.json` là scratch, bản lưu R10 có nonce riêng mới là bằng chứng bền.

| Gate | Lệnh | Phạm vi |
|---|---|---|
| Unit | `cargo test --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml -- --test-threads=1` | Validator, vault/rekey/backup/CAS, trust, parser, cancellation,32 operation/transfer guards; ignored không được nhận PASS |
| Static | `cargo clippy --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml --all-targets --features native-smoke -- -D warnings` và `cargo fmt ... --check` | Toàn target gồm helper; không thay runtime/native evidence |
| Helpers | `node Teminal_rust/test/{diagnostics,snippets,retry,session-log,session-launcher}.cjs` | Redaction, snippet/control chars, retry fake-clock10phút, UTF8 log/cap, launcher validation |
| Profile cleanup | `node Teminal_rust/test/smoke-profile.cjs` và native pass/fail | Parent-owned profile, root/nonce/marker/namespace guards, async rm sau ChildProcess close; giữ manual profile |
| Renderer | `node node_modules/electron/cli.js Teminal_rust/test/{ui,terminal-ux,session-tools}.cjs` | Kho/tabs/stale UI, shortcut/IME guard programmatic, metrics fake-clock; profile tạm, không physical IME/clipboard |
| SSH integration | `node Teminal_rust/test/ssh-fixture.cjs --wsl-metrics` |6 real loopback OpenSSH tests: metrics Linux, SFTP CRUD/stream/conflict/rollback, disconnect/close/lock cleanup, tunnels và hai transfer16MiB đồng thời |
| R10 native | `TEMINAL_TEST_R10_ONLY=1 node Teminal_rust/test/ssh-fixture.cjs --tauri` | Native IPC CAS/injection, actual ConPTY/xterm output, exact2-channel UTF8,32-session cap, stalled PTY, lifetime export helper, lock cleanup và sampled RAM |
| Native baseline | `node Teminal_rust/test/ssh-fixture.cjs --tauri` | Saved credentials, key/passphrase/jumps/trust, SFTP/metrics UI, tunnels và pending handshake cleanup; không tmux |
| Native tmux | `node Teminal_rust/test/ssh-fixture.cjs --tauri --wsl-tmux` | Gate OpenSSH mặc định, phải phân biệt với selected shared R07 driver |
| Tmux helper | `wsl.exe -d Ubuntu --exec sh /mnt/c/'X1 Gen7 _ Document'/Teminal/Teminal_rust/test/tmux-linux.sh` | Real Linux PTY, detach/attach giữ shell/env/Unicode, server riêng; không chứng minh Win OpenSSH DA |
| Release | `node Teminal_rust/test/ssh-fixture.cjs --release` | Release binary không native-smoke, dùng làm askpass helper trong integration; không cài installer |
| Release guard | `cargo check --release --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml --features native-smoke` | Phải exit101 đúng compile_error test-only; expected rejection, không ghi PASS cho build bật helper |

## Số đo R10 mới

Native nonce `0e828673-eaf6-4c50-9d8b-070911bdda79`, report `r10-native-complete-final.json`, tài nguyên `r10-resources-complete-final.json`; i5-8365U4core/8thread, RAM15.75GiB, Windows11Pro26300. Một lượt warm/debug, không ngưỡng hoặc SLA.

| Workload | Kết quả |
|---|---|
| Chuẩn bị profile → unlock/local ready |1767ms |
|2000 dòng Unicode PowerShell → ConPTY → xterm DOM |1291.3ms; timer delay32.8ms |
|2 raw channel,32 lượt/channel |4865240byte/1926.2ms ≈2.409MiB/s; timer delay3.9ms; byte khớp |
| Peer PTY ngừng đọc,8 writes chờ | Sibling4.5ms; explicit timeout5117.6ms, chỉ stalled owner dừng |
| Khóa khi8 writes khác đang nghẽn |5.5ms; write kết thúc trước timeout5s |
|32 shared shell |1 TCP/1 auth; phiên33 và ID trùng bị từ chối |
| RAM sampled app/WebView/children | Peak835.00MiB,22 mẫu; cộng trang chung |
|2 upload16MiB đồng thời |32MiB/2.6072s ≈12.274MiB/s |
|2 download16MiB đồng thời |32MiB/0.6576s ≈48.665MiB/s; byte khớp/temp sạch |

Transfer nonce `0a59144c-21f9-4344-8ff0-4b8261e16ea2`, `r10-transfer.json` từ `r10-release.log`. Transfer chạy trong Rust test debug; executable release là askpass helper. Không nhận đây là GUI/transfer service release. RAM gồm chuỗi expected để so byte và hai lần8MiB queued input có chủ ý; không phải private/idle RAM sản phẩm.

## Phương pháp tải và giới hạn số đo

- Startup ghi thời gian từ khi smoke profile/config chuẩn bị xong đến khi kho thử đã unlock và local PTY ready. Bao gồm KDF và WebView load; đây là lượt warm/debug, không phải cold production startup.
- Local renderer chạy2000 dòng Unicode từ PowerShell `Console.WriteLine` qua ConPTY tới xterm, đợi marker cuối trong DOM. Đây không phải chứng minh mọi dòng còn giữ trong scrollback.
- Hai channel raw IPC echo32 lượt mỗi channel, so sánh nguyên chuỗi UTF8 để phát hiện trộn/mất/nhân đôi; đo bytes/time và timer delay20ms. Không coi raw IPC là số đo render xterm.
- Hai OpenSSH SFTP độc lập cùng upload16MiB/file rồi cùng download, so sánh byte hai file và không remote temp/backup. Thời gian upload/download không bao gồm tạo payload/kết nối hoặc đọc lại so sánh. Loopback/Windows filesystem, không suy ra tốc độ WAN/ổ từ xa.
- RAM do PowerShell/CIM lấy mẫu cây app/WebView mỗi500ms sau chi phí truy vấn. Tổng working set cộng cả trang dùng chung, không phải private bytes/RSS duy nhất, peak có thể bị bỏ lỡ giữa mẫu. Không so sánh tốc độ/RAM với Electron hoặc đặt ngưỡng đạt sau khi thấy số.

## Phân biệt helper với hành động thật

Delayed log export driver dùng chính capture/save helper sản phẩm, path chỉ trong profile smoke và delay500ms để đóng/thay ID/khóa xen vào. Nó không mở hộp Windows, không nhận picker overwrite/cancel/lock của R03 là đã PASS. Unit transfer pending-picker tương tự chỉ kiểm lifecycle helper. Không dùng mock/DOM làm bằng chứng thao tác chuột/phím/IME hoặc OS picker.

Helper tmux lượt đầu phát output `__READY__` cùng dòng với prompt `$ ` nên exact-line matcher timeout dù lệnh đã chạy. Trace giữ riêng, sửa fixture thêm newline trước marker, không sửa cấu hình/shell sản phẩm để làm pass.

## Cleanup harness thực

Kiểm có quyền đọc thực phát hiện profile smoke cũ còn EBWebView/vault fixture sau app exit; `Test-Path` trong sandbox từng trảFalse không phải bằng chứng không còn file. R10 sửa harness: runner tạo profile và marker nonce, native child chỉ nhận profile trong temp root có marker khớp, report ghi path/automatic flag. Runner đợi ChildProcess `close` rồi dùng async rm có retry, để event loop giải phóng handles Windows. Không dùng xóa đồng bộ trong callback `exit`.

`smoke-profile.cjs` tự kiểm wrong nonce/marker, manual flag, ngoài root, namespace Windows và idempotence. Native cố ý không cấp SSH fixture exit1 đúng `Error: SSH fixture`, nonce `ec5825f8-cd89-4f94-b72d-f947a4e2591f`; profile vẫn removed=true (`r10-native-negative-cleanup-final.json`). Đây là expected test failure cho cleanup, không được nhận native workflow PASS.

Các profile cũ quy được đúng path/nonce đã được dọn sau khi lưu danh mục/hash fixture; xem `r10-legacy-profile-cleanup.json`, `r10-partial-profile-cleanup.json`, `r10-partial-profiles-cleanup-final.json`, `r10-parent-profile-postfix-cleanup.json`. Không quét/xóa temp không quy được nguồn. Manual workspace/SFTP/IME profile không tự xóa. Các lượt cleanup EPERM/prefix mismatch được giữ trong report riêng và không nhận là gate pass; binary sản phẩm không chứa helper này.

## Phần chưa nghiệm thu

R03 B1–B9/L1–L6 theo checklist riêng; R07 stable OpenSSH9.5 DA/tmux; R08 manual đã hoãn; Linux GUI/release/remote CI R11; installer thật R12. R10 không phát hành thay các gate đó. Trạng thái và bước tiếp theo sẽ được chốt trong `docs/handoffs/R10.md` sau gate cuối.

## Blocker được tái kiểm trong R10

Native OpenSSH9.5 + tmux exit1, nonce `23e60783-ea04-49f8-b5b3-edf9de16b0f7`, timeout reconnect giữ môi trường/Unicode. `diagnostics.uiTerminals` có DA `?61;6;7;21;22;23;24;28;32;42c` và `>0;10;1c` chen vào lệnh, shell báo `1cprintf: not found`. Shared tmux đối chứng pass nonce `37830976-ee18-4434-a348-95b976b9b99e`; không thay gate mặc định.

Đối chiếu nguồn chính ngày2026-11-24: [issue2275](https://github.com/PowerShell/Win32-OpenSSH/issues/2275), [PR806](https://github.com/PowerShell/openssh-portable/pull/806) mô tả resize event gây retry write sai và duplicate console output/request. Trace R10 phù hợp hiện tượng đó; đây là đối chiếu, không chứng minh mọi lỗi terminal đều cùng nguyên nhân. [Release10.4 Preview](https://github.com/PowerShell/Win32-OpenSSH/releases/tag/10.4.0.0p1-Preview) ghi fix và vẫn non-production ready. R10 không cài/thay SSH, không filter bỏ bytes terminal hay sửa tmux config để tạo pass.

## Kết quả gate cuối

| Gate | Exit/result | Report/log |
|---|---|---|
| Unit |0;39 pass/7 ignored |r10-unit-complete.log |
| Clippy/fmt |0/0 |r10-clippy-complete.log / r10-fmt.log |
| Helpers / renderer3 bộ |0 |r10-helpers-final.log / r10-*-renderer-final.log |
| SSH integration, release helper |0;6 pass |r10-integration.log / r10-release.log |
| Production release check |0 |r10-production-check.log |
| Native R10 + profile cleanup |0;pass/removed=true |r10-native-complete-final.json |
| Native baseline không tmux |0;pass |r10-native-baseline.json |
| Native shared tmux |0;pass |r10-native-shared-tmux.json |
| Native metrics/privacy |0;pass |r10-native-metrics-privacy.json |
| OpenSSH9.5 + tmux |1;FAIL blocker |r10-native-openssh-tmux.json |
| Release bật native-smoke |101 đúng compile_error; expected rejection |r10-release-guard-complete.json |
| Cleanup negative không SSH fixture |1 đúng lỗi fixture;profile removed=true |r10-native-negative-cleanup-final.json |
| Listener/temp/process cuối |Đọc với quyền thực, không sandbox Test-Path |r10-cleanup-final.json / r10-processes.json |

Native baseline/tmux/metrics đã chạy sau ba sửa backend. Các sửa tiếp theo chỉ ở harness sở hữu/xóa profile; R10 native cuối và negative cleanup kiểm harness cuối. Không nâng OpenSSH fail hoặc cleanup-negative thành workflow pass.
