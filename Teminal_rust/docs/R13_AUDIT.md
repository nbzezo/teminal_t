# R13 — Audit nghiệm thu Windows

Ngày2026-11-25, Asia/Saigon. **DONE trong phạm vi Windows và disposition đã chốt.** Không tuyên bố parity toàn bộ Electron, mọi phần cứng/IME hoặc nghiệm thu installer. R11 bỏ, R12 hoãn; R08 bổ sung kiểm vật lý giữ hoãn theo user. Không có acceptance blocker chưa được xử lý trong phạm vi còn lại.

Đối chiếu mới70source/33evidence R10, checkpoint R03/R07/F30, release/installer hash và chữ ký, đủ34F/14mốc R00–R13 và local document links. [Checkpoint mới](../test-artifacts/r13-followup-checkpoint.json), [audit JSON](../test-artifacts/r13-followup-audit.json), [verifier](../test-artifacts/r13-followup-audit-check.cjs). Đây là audit integrity/tài liệu; không chạy lại runtime/build/installer/CI.

## Từng cổng task

| Task | Disposition | Kết luận |
|---|---|---|
| R00 | DONE | Kế hoạch/baseline |
| R01 | DONE | Ma trận scope |
| R02 | DONE_SCOPED | Kho/schema/credential/import; F04 limits |
| R03 | DONE_SCOPED | Native Windows picker B1–B9/L1–L6 + independent verification complete |
| R04 | DONE_SCOPED | Auth/trust/jump; agent chưa kiểm |
| R05 | DONE_SCOPED | SFTP picker/transfer có evidence riêng |
| R06 | DONE_SCOPED | Workspace/shared; phần cứng có giới hạn |
| R07 | DONE_SCOPED | Default system OpenSSH9.5 targeted/full/shared native accepted within measured matrix |
| R08 | DONE_IMPLEMENTATION_MANUAL_DEFERRED | Disposition người dùng giữ nguyên |
| R09 | DONE_SCOPED | F26/F27/F29 and F30 encrypted multiple tunnel profiles complete |
| R10 | DONE_SCOPED | Fresh regression/security/concurrency/performance/release gates complete |
| R11 | SKIPPED_BY_USER | Không client Ubuntu/Linux/CI |
| R12 | DEFERRED_BY_USER | Bộ cài/cài-gỡ để sau |
| R13 | DONE_SCOPED | Current scoped audit and handoff complete; no next task |

## Đủ34 hàng ma trận

ACCEPTED_SCOPED/WITH_LIMITS chỉ nhận evidence và giới hạn trong [FEATURE_MATRIX](FEATURE_MATRIX.md). MANUAL_DEFERRED/USER_REPORTED không phải machine-correlated PASS.

| ID | Disposition | Kết luận |
|---|---|---|
| F01 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F02 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F03 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F04 | ACCEPTED_WITH_LIMITS | Metadata theo disposition R02; không parity tags/favorite/usage/timeout riêng. |
| F05 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F06 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F07 | ACCEPTED_WITH_LIMITS | Production/startup POSIX; không nhận shell Windows remote hoặc mọi caller ngoài evidence. |
| F08 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F09 | ACCEPTED_SCOPED | R03 B1–B9 Windows picker + independent decrypt/hash/merge/lock guards; r03-picker-checkpoint.json. |
| F10 | ACCEPTED_WITH_LIMITS | Password/key đã kiểm; agent thật không có môi trường thử. |
| F11 | ACCEPTED_WITH_LIMITS | Trust file mặc định/endpoint literal; custom alias/writer ngoài có giới hạn. |
| F12 | ACCEPTED_WITH_LIMITS | Hai jump/trust riêng; không chứng nhận mọi tổ hợp auth/config. |
| F13 | ACCEPTED_WITH_LIMITS | Scope/CRUD/chmod; symlink escape fixture không chứng minh mọi OS race. |
| F14 | ACCEPTED_WITH_LIMITS | R05 picker/transfer có evidence thật; overwrite/network residue có giới hạn. |
| F15 | ACCEPTED_WITH_LIMITS | 4 pane/tab và32 tổng; không suy ra mọi load/OS race. |
| F16 | ACCEPTED_WITH_LIMITS | Shared owner/channel thật; không config/CA/tunnel parity hoặc agent hardware. |
| F17 | ACCEPTED_WITH_LIMITS | Restore chờ/rename/drag có evidence; nhiều màn/DPI mới fixture. |
| F18 | ACCEPTED_WITH_LIMITS | R07 default/shared retry/Stop/close/lock native pass;10-minute budget deterministic timer tested, not10-minute wall-clock acceptance. |
| F19 | ACCEPTED_WITH_LIMITS | Default system OpenSSH9.5 targeted/full and shared native pass after buffer/readiness fixture calibration; upstream defect not patched. |
| F20 | ACCEPTED_WITH_LIMITS | R07 default/shared manager list/attach/kill/cancel/stale/sibling guards pass; driver DOM, not physical mouse acceptance. |
| F21 | MANUAL_DEFERRED_BY_USER | Shortcut/IME guard auto pass; phím vật lý bổ sung hoãn. |
| F22 | MANUAL_DEFERRED_BY_USER | Paste bytes native/sequence guard có; OS clipboard self-check skipped/non-text. |
| F23 | MANUAL_DEFERRED_BY_USER | URL boundary/confirmation có; OS browser chưa nghiệm thu. |
| F24 | MANUAL_DEFERRED_BY_USER | Search/theme/zoom auto có; font/glyph/phím thật bổ sung hoãn. |
| F25 | USER_REPORTED_PARTIAL | Telex3 tab user báo đúng; marker không còn; VNI chưa kiểm. |
| F26 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F27 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F28 | ACCEPTED_SCOPED | R03 L1–L6 native picker/Unicode/overwrite/4MiB/lock/noauto scoped scan; r03-picker-checkpoint.json. |
| F29 | ACCEPTED_SCOPED | Triển khai và evidence theo task tương ứng; giữ nguyên giới hạn ma trận. |
| F30 | ACCEPTED_WITH_LIMITS | F30 encrypted profile list/max16/three simultaneous forwarding types/confirmations/lock cleanup pass; no schema3 binary downgrade. |
| F31 | ACCEPTED_WITH_LIMITS | R10 fresh41unit/6SSH integration/native32panes/backpressure/lock/sharedSFTP/3renderer/release/guard pass; workload and residue limits retained. |
| F32 | SKIPPED_BY_USER | R11 client Ubuntu/Linux/CI không còn thuộc phạm vi Windows hiện tại. |
| F33 | DEFERRED_BY_USER | R12 build installer/install/uninstall làm sau; installer lịch sử không current. |
| F34 | ACCEPTED_SCOPED | R13 follow-up source/evidence/artifact/link audit and current handoff complete; user dispositions retained. |

## Chuỗi bằng chứng và giới hạn

R03 source pins đều khớp; R07 pins đều khớp, system OpenSSH9.5 không bị thay. F30 chỉ vault.rs/smoke.rs đổi do helper R03/selector R07; hai file hiện tại được pin và kiểm trong R10. F30 artifact hashes giữ nguyên. R10 sửa shutdown SFTP, deadline cũ và bảo toàn đích được6integration kiểm lại. Các kết quả cũ được ghi đúng provenance, không gọi là rerun mới.

Release15832576byte/hash5377df863945ea30e094352553af5506c6750e6aa959d63f868e9d9abe2d0d03 khớp R10, AMD64/NotSigned/không smoke. Installer lịch sử2441575byte/hash105a43e0e6ba96f362ba93bc1ff054d37401975a0b7672b35d57fc6e282eafc5 không tương ứng nguồn mới, không dùng thay R12. Xem [release handoff](RELEASE_HANDOFF.md) và [VALIDATION](VALIDATION.md).

R08 Telex do user báo3tab đúng, marker không còn; VNI/font/clipboard/phím/browser bổ sung chưa nghiệm thu. Agent thật và đa màn/DPI có giới hạn môi trường. SFTP overwrite cần độc quyền ghi; mất transport có thể còn temp/backup được báo tên. Input có thể gửi một phần trước timeout và không replay. Startup remote POSIX; shared không có SSH config/CA/certificate/tunnel parity. Số đo workload một máy không chứng minh WAN, idle/private RAM hay hard cap mọi output queue. Output log plaintext có thể chứa secret.

Checkpoint/audit R13 gốc2026-11-24 giữ bất biến. Bản tài liệu trước lần chốt lưu [audit cũ](../test-artifacts/r13-audit-before-followup.md); các WAITING/OPEN_GAP trong đó đã được thay bằng bằng chứng nêu trên. Không đổi source/lock/config, root Electron, kho thật, SSH/PATH/tmux/known_hosts; không commit/push/publish/cài gỡ hoặc CLI. NEXT_TASK NONE.
