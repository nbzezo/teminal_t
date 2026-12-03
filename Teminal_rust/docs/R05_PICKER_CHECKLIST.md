# R05 — Kiểm chứng picker thật

Trạng thái: WAITING_USER. Chưa có ca PASS từ người dùng. Các test backend/mock không thay cho các ca dưới đây.

## Phiên đã mở ngày 2026-11-23

Đọc `test-artifacts/r05-manual-current.json` trước khi dùng: cửa sổ `R05 - isolated SFTP picker test`, app PID 28136, fixture PID 30356, exec session 62301. Phiên tự dừng sau 30 phút; khi hết hạn phải chạy lại fixture và đọc thông số mới. Không dùng cổng/key cũ sau khi fixture đóng.

- Host `127.0.0.1`, port `57836`, user `fixture`.
- Private key: `C:\Users\tuand\AppData\Local\Temp\teminal-rust-ssh-5qh1Up\client`.
- Bỏ trống Jump host, tmux và password/passphrase. Đây là key thử không passphrase.
- Mở kho thử bằng mật khẩu thử >=12 ký tự, không dùng mật khẩu thật. Kho và WebView tạm, không phải kho ứng dụng thường. Build debug có native-smoke phục vụ cấu hình fixture, không có driver tự thao tác hoặc tự báo PASS.
- Upload folder: `C:\X1 Gen7 _ Document\Teminal\Teminal_rust\test-artifacts\r05-manual-JMqUIO\uploads`.
- Download folder: `C:\X1 Gen7 _ Document\Teminal\Teminal_rust\test-artifacts\r05-manual-JMqUIO\downloads`.

## Thao tác theo từng đợt

1. Mở kho, điền kết nối ở trên và bấm Kết nối. Terminal phải có `Fixture SSH shell ready`. Bấm SFTP, root `/scope`, password trống, bấm Kết nối SFTP.
2. Bấm Upload file…, trong hộp Windows chọn đồng thời `Tiếng Việt 🚀.txt`, `rỗng.txt`, `lớn.bin` từ uploads. Giữ checkbox ghi đè tắt. Chờ đủ ba kết quả Hoàn tất, làm mới thấy đúng tên/kích thước. Ghi nhận progress file lớn (loopback có thể nhanh).
3. Với từng file đã upload, bấm Tải về… rồi lưu vào downloads bằng hộp Windows, giữ tên. Báo lại sau đợt này để agent đối chứng hash nguồn/remote/download; không cần tự chép hash.
4. Mở upload rồi Cancel; mở download rồi Cancel. Không có file đích mới, UI báo hủy. Upload lại file đã có khi checkbox tắt: lỗi đã tồn tại, hash remote không đổi. Bật checkbox và upload lại: thành công. Download vào file đã có: từ chối rồi chấp nhận hộp xác nhận overwrite Windows; đối chứng hash hai lần.
5. File lớn: upload/download và hủy giữa progress, không chỉ hủy picker. Nếu quá nhanh, yêu cầu chuẩn bị file lớn hơn; không tự coi hủy sau Hoàn tất là pass. Đối chứng file cũ, không còn temp/backup; nếu mất kết nối có temp thì UI phải báo đường dẫn.
6. Tạo tab B với cùng fixture. Thử đóng tab A khi picker/transfer còn chạy; B vẫn truyền được. Mở picker A rồi khóa kho (hoặc idle 1 phút), sau đó chọn file: không truyền mới sau khóa. Thử khóa lúc đang truyền. Không giả định hộp native đóng ngay khi token bị hủy; ghi hành vi thật.
7. Ca conflict/mất mạng/symlink/rollback: thực hiện cùng agent để chỉnh đúng file trong fixture và đối chứng, không đụng file/SSH thật. Backend đã có ca conflict/rollback nhưng UI/native vẫn NOT RUN.

## Bằng chứng cần thu

Mỗi ca ghi thao tác thật, PASS/FAIL, thông báo UI và thời điểm. Hash SHA-256/size đọc độc lập từ uploads, remoteRoot/scope và downloads; danh sách `.teminal-*` và mọi file tạm khác được kiểm trước khi đóng app. Manifest lúc app đóng thu hash local/remote trước dọn remote; CLOSED_UNREVIEWED không phải PASS.

Không đóng cửa sổ ngay sau đợt đầu: báo kết quả để agent kiểm file còn trên server. Không gửi mật khẩu. R05 chỉ DONE khi các ca bắt buộc đạt; R03 F09/F28 vẫn hoãn riêng. Khi kết thúc, đóng cửa sổ thử, kiểm PID fixture/app đã dừng, ghi report R05 và giữ NEXT_TASK R05 nếu còn thiếu.



## Kết quả mới 10:40 +07

**R05 — 2026-11-23 10:40 +07, WAITING:** người dùng đã thao tác picker upload/download ba file (32 MiB/rỗng/Unicode) và xác nhận upload Cancel/overwrite tắt-bật, download từ chối-chấp nhận overwrite. Đối chứng nguồn/remote/download khớp SHA-256, không .teminal-* tại remote /. Report test-artifacts/r05-picker-roundtrip.json và r05-picker-overwrite.json. Chưa kiểm hủy đang truyền/disconnect/lock/close/tab isolation, scope /scope; NEXT_TASK R05. App PID 28136, fixture PID 30356 còn phản hồi lúc kiểm 10:40; cửa sổ tối đa 30 phút từ lúc mở. File cancel-test.bin 256 MiB trong uploads để thử hủy. R03 vẫn WAITING / DEFERRED; không làm R06.

Đợt tiếp theo: upload cancel-test.bin trong uploads rồi bấm Hủy truyền khi đang có progress, trước Hoàn tất. Báo kết quả để kiểm remote/temp. Nếu xong quá nhanh, không tính là ca hủy.


### R05 10:44 +07 — hủy upload đang truyền

Người dùng sau hướng dẫn upload file 256 MiB và bấm Hủy truyền báo “Đã upload 0 file; Tác vụ đã hủy”. Kiểm độc lập với approval exit 0: không có cancel-test.bin ở remote / hay /scope, không .teminal-* trong cả hai thư mục. Report test-artifacts/r05-picker-upload-cancel.json cleanupPassed=true; không có trace số byte tại thời điểm hủy nên không khẳng định đã truyền bao nhiêu. App 28136/fixture 30356 vẫn phản hồi. Sau kiểm, agent chủ động seed cancel-test.bin vào remote / và tạo downloads/cancel-download.bin sentinel để kiểm hủy download giữ file cũ; đây không phải upload thành công. Hash/preparation trong manual-current.json. R05 WAITING, còn download cancel/disconnect/lock/close/tab isolation/native scope-conflict.


## Tiếp tục R05 — 2026-11-23 khoảng 11:02 +07

Người dùng đã đóng phiên terminal trước và yêu cầu tiếp tục ở đây. Giữ tập thay đổi root, chỉ R05. CUA mới đọc được AX của UI thật (các thông báo thành công/hủy trước đó); input/capture gặp geometry/bounds/foreground PID lỗi, không hoàn tất ca picker mới. Cửa sổ cũ sau đó hết watchdog 30 phút, PID app 28136/fixture 30356 không còn; manual app report ghi native smoke timed out (harness timeout, không phải kết luận lỗi transfer). Manifest cũ từng ghi mất metadata do save từ memory; đã phục hồi nativePickerRun/evidence từ các report độc lập và lưu r05-manual-JMqUIO/manifest.json. File sentinel cancel-download.bin còn hash cũ, nhưng native download cancel vẫn NOT RUN (r05-download-pending.json).

Đã sửa upload nhiều file giữ cảnh báo cleanup/backup của file trước khi file sau lỗi; unit partial_upload_failure_keeps_previous_cleanup_warnings pass. Sửa manual save giữ metadata cùng run, archive manifest từng run, thu cả remote / và /scope; assert tự kiểm giữ đúng evidence, không trộn run cũ, archive khớp current pass. Thêm native_sftp_disconnect_cleanup: ngắt transport trong callback progress; upload giữ file đích cũ và mọi residue remote phải có tên trong lỗi; observer dọn residue fixture sau đối chứng; download ngắt giữa file 1 MiB giữ file local cũ, không temp local. Đây là backend OpenSSH thật, không picker UI.

Kiểm mới: 30 Rust unit pass/5 ignored; fixture approval 4 native_* pass, có test disconnect mới; Clippy all-targets/native-smoke -D warnings exit 0, fmt/node --check pass. Lượt fixture sandbox đầu 4 fail do loopback Permission denied, không nhận pass; rerun approval pass. Logs/hash nguồn/report trong test-artifacts/r05-continuation.json. Không sửa caller IPC hay UI trong lượt này.

Người dùng chọn mở cửa sổ thử mới và tự mở kho vì skill Computer Use cấm automate user authentication dialogs. Launcher manual mới exec session 46919; phải đọc test-artifacts/r05-manual-current.json để lấy PID/port/key/run mới. Không dùng cổng/PID cũ. Chờ người dùng mở kho thử rồi thử tiếp download cancel/lock/close/tab isolation/conflict/scope. R05 WAITING, NEXT_TASK R05; R03 giữ DEFERRED; không R06, không commit/push.


## Native CUA — 2026-11-23 11:05–11:18 +07

Người dùng mở kho run r05-manual-0vhvlo. CUA điền endpoint fixture 127.0.0.1:56236/user fixture/key PTMW1j, mở SSH và SFTP root /scope bằng UI. Root hiển thị /scope, nút parent disabled. Không inject DOM/IPC/mock picker. Các ca sau qua hộp Windows thật:

- Download 256 MiB → Save As vào cancel-download.bin → chấp nhận Confirm Save As → quan sát progress 112918528/268435456 byte → Hủy truyền → UI Tác vụ đã hủy. Hash sentinel 40 byte giữ nguyên, downloads không temp. r05-native-download-cancel.json passed.
- Hai tab SSH/SFTP: tab 1 download close-tab.bin, quan sát 144375808/268435456 rồi đóng tab 1. Tab 2 còn sống, tải Tiếng Việt.txt qua picker thành tab2-alive.txt (24 byte), hash bằng remote; close-tab.bin không tồn tại, downloads không temp. r05-native-tab-close.json passed.
- Download ghi đè: sau quan sát progress 7667712 byte, writer độc lập thay nội dung local đích. UI cuối File đích đã thay đổi trong lúc tải; không ghi đè; giữ hash mới 74 byte, không temp. r05-native-download-conflict.json passed.
- Native mất mạng: Save As disconnect-native.bin, progress 8323072 byte; xác minh CIM SFTP child PID 31440/parent 4256/fixture PTMW1j/suffix sftp rồi Stop-Process đúng PID qua approval. UI sender dropped (lỗi kỹ thuật, không báo success); file đích không tồn tại, không local temp. PTY SSH PID 24008 không bị dừng. r05-native-download-disconnect.json passed. Sau đó reconnect SFTP qua UI thành công.
- Native upload rollback: chuẩn bị fail-promote.bin local/remote riêng, fault rename đã có trong fixture. Bật overwrite, chọn nguồn qua picker thật, progress 60/60; UI Đã upload 0 file; Failure: injected commit failure. Remote cũ SHA-256 63b5b8df5301fc55e0d71eeb5db55d9cd6382e2b7c456dfd2990f5c541cd8d6c giữ nguyên; không .teminal-* temp/backup. r05-native-upload-rollback.json passed.

Báo cáo tổng/hash evidence test-artifacts/r05-native-current.json. Đang kiểm auto-lock 1 phút lúc native upload picker mở; còn active lock/upload disconnect/native scope symlink chưa chốt nên R05 chưa DONE. Kho thử có idle=1, cần người dùng tự mở lại sau ca khóa theo skill Computer Use. App PID 4256/fixture 18988, exec session 46919 vẫn đang chạy; không mở task khác.


### R05 11:20 +07 — tự khóa khi native picker còn mở

Đặt idle=1 phút trong kho thử qua UI, mở picker upload thật và không chọn. Sau timeout CUA quan sát màn Mở kho phía sau picker; CIM approval lúc 11:19:44 không còn SSH child của app 4256. Chọn rỗng.txt từ picker sau khóa, dialog đóng và app vẫn ở màn mở kho. Kiểm filesystem fixture: rỗng.txt không được upload, không .teminal-* trong /scope; report r05-native-picker-lock.json passed. UI của iframe đã bị tháo khi khóa nên không còn caption từng transfer; kiểm bằng file/process và lock gate, không tự báo per-transfer caption pass. Các report mới trước đó gồm download-cancel/tab-close/download-conflict/download-disconnect/upload-rollback đều passed, tổng r05-native-current.json có hash.

Đang chờ người dùng tự mở lại kho theo skill Computer Use (Do not automate user authentication dialogs) để thử active lock; app 4256/fixture18988/session46919 vẫn còn, watchdog 30 phút kể từ khoảng11:02, idle=1. Không build/test lại vì chưa sửa code sau regression30 unit/4SSH/Clippy; chỉ thêm native evidence. R05 WAITING, NEXT_TASK R05, chưa DONE.


### R05 11:25–11:30 +07 — upload disconnect và khóa transfer

Native upload-disconnect.bin 256 MiB qua picker, progress 1507328 byte; ngắt đúng SFTP child15564 (CIM kiểm parent4256/configPTMW1j/suffixsftp). UI cuối cảnh báo đúng /scope/.teminal-upload-3c86f4e56ab389aab6a963001fb00047: Timeout. File đích chưa có; residue39256064 byte/hash được ghi r05-native-upload-disconnect.json, không che temp còn trên remote. Temp nằm trong fixture sẽ được dọn khi fixture kết thúc; không xóa file thật.

Native active-lock: user mở lại kho, idle thử về15; download active-lock.bin qua Save As thật, progress161808384/268435456 rồi bấm Khóa kho. UI về Mở kho; không active-lock.bin/temp local, CIM lúc11:27:44 không SSH child. r05-native-active-lock.json passed. Tổng tám report native trong r05-native-current.json.

Chưa chốt R05: phải kiểm riêng nhánh upload khi owner close/vault clear vì transport bị kill có thể cản cleanup remote và UI iframe đã đóng không còn chỗ báo residue. Đã thêm native_sftp_owner_close_cleans_upload, đang chạy SSH fixture exec session8248, log r05-owner-close-before.log. Không suy download lock pass thành upload lock pass. R05 IN_PROGRESS, NEXT_TASK R05; không chuyển R06.


## Checkpoint hiện tại — 2026-11-23 15:10 +07

R05 vẫn chưa DONE. Sau tám ca native trước đó, test riêng đã tái hiện lỗi owner-close upload để lại remote temp (r05-owner-close-before.log: 4 pass/1 fail, exit101). Đã sửa SftpState.close/clear: cancel trước, gỡ entry khỏi state ngay; chỉ giữ transport cho transfer đã vào I/O để cleanup, Weak fallback ngắt sau5 giây, không giữ Arc làm kéo dài transport. Pending picker chưa truyền vẫn stop ngay. Cancel.start_transfer đánh dấu active trước check cancel để tránh race close/khởi truyền. Không thay IPC/caller UI; close_terminal/vault_lock/auto-lock/sftp_disconnect dùng chung đường sửa.

Gate cuối mới: cargo test --locked --offline --manifest-path Teminal_rust/src-tauri/Cargo.toml với approval exit0:30 pass/6 ignored; Clippy all-targets/native-smoke -D warnings exit0; node ssh-fixture với approval5 native_* pass, có owner close/vault clear dọn remote temp, pending picker stop ngay, stalled cleanup hết hạn. Logs r05-unit-final.log/r05-clippy-final.log/r05-owner-close-final.log, manifest/hash nguồn tại r05-cleanup-fix.json. Không biến tám native report của binary cũ thành pass cho bản sửa mới.

Kiểm CIM approval lúc15:09 không còn cargo/rustc/teminal-r05/ssh/sshd. Hai manual run cũ đều đã đóng theo watchdog; run0vhvlo manifest đã archive hash remote/temp trước fixture cleanup và giữ nativePickerRun=true. Tập git status root giữ nguyên. Đang mở run manual mới exec48220, chờ người dùng tự mở kho theo skill Computer Use. Cần kiểm native upload đang truyền khi đóng tab và khóa kho trên binary mới; rà scope/symlink/cleanup cuối trước DONE. NEXT_TASK R05, không R06, R03 giữ DEFERRED.


### Hướng dẫn người dùng post-fix — 2026-11-23 15:13 +07

Đã xác minh app8136/fixture20484 Responding=true, port54296/keyr1uFjG. Chuẩn bị uploads/cancel-upload.bin 256MiB, SHA2568b9fe8048a8558097d5f17227727aaf80fcd8446269c263bd866146bebf1c87c; manifest postfixUploadFixture. User sẽ mở kho thử và tạo hai tab SSH/SFTP độc lập cùng fixture, root/scope, overwrite tắt. CaA: upload file qua picker trên tabA, khi progress còn nhỏ thì đóng tabA bằng × (không Hủy truyền); đợi5s, tabB Làm mới vẫn được và không có cancel-upload.bin hay .teminal-*. CaB: tabB upload cùng nguồn, khi progress còn nhỏ bấm Khóa kho, đợi5s, không tự mở lại/đóng app; báo hai kết quả để agent kiểm file/temp/SSHchildren. Nếu đã Hoàn tất trước thao tác, không tính là ca hủy và không tự overwrite/xóa bằng chứng. R05 vẫn WAITING; NEXT_TASK R05. Các ca đã kiểm trước giữ nguyên, chưa công nhận post-fix native pass.
