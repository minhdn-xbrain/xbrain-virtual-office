# Admin control inventory

Snapshot of DOM controls captured after selecting each tab. Counts include repeated global navigation on each tab and potentially hidden controls; this is not a count of distinct controls. PASS is limited to an exercised action with an observed outcome. All other controls were inspected only and are NOT TESTED. The separate employee editor is covered below.

Evidence: [browser output](admin-browser-results.txt), [create](admin-create-results.txt), [edit](admin-edit-results.txt), [raw controls](admin-control-inventory.json), screenshots 11 and 14–17 and 21.

## Cấu hình chung (9 captured controls)

| # | Label | Type | Status and outcome |
| --- | --- | --- | --- |
| 1 | Đóng Bảng điều khiển Quản trị | button/button | NOT TESTED — Escape closed and restored opener focus; close button itself not tested |
| 2 | Cấu hình chung | button/button | PASS — tab opened and contents observed |
| 3 | Nhân sự & Quyền | button/button | PASS — tab opened and contents observed |
| 4 | Tài sản | button/button | PASS — tab opened and contents observed |
| 5 | Sự kiện & Nhật ký | button/button | PASS — tab opened and contents observed |
| 6 | Bật NPC | button/button | NOT TESTED — observed only |
| 7 | Đang bật | input/checkbox | NOT TESTED — observed only |
| 8 | Nội dung thông báo văn phòng | textarea | NOT TESTED — observed only |
| 9 | Lưu & cập nhật bảng tin | button/submit | NOT TESTED — observed only |

## Nhân sự & Quyền (19 captured controls)

| # | Label | Type | Status and outcome |
| --- | --- | --- | --- |
| 1 | Đóng Bảng điều khiển Quản trị | button/button | NOT TESTED — Escape closed and restored opener focus; close button itself not tested |
| 2 | Cấu hình chung | button/button | PASS — tab opened and contents observed |
| 3 | Nhân sự & Quyền | button/button | PASS — tab opened and contents observed |
| 4 | Tài sản | button/button | PASS — tab opened and contents observed |
| 5 | Sự kiện & Nhật ký | button/button | PASS — tab opened and contents observed |
| 6 | Thêm nhân viên | button/button | PASS — opened form, created account, persisted after reload |
| 7 | Tìm nhân viên | input/search | NOT TESTED — observed only |
| 8 | Tìm | button/submit | NOT TESTED — observed only |
| 9 | Lọc theo vai trò | select | NOT TESTED — observed only |
| 10 | Lọc theo trạng thái | select | NOT TESTED — observed only |
| 11 | Lọc theo phòng ban | select | NOT TESTED — observed only |
| 12 | Chỉnh sửa | button/button | PARTIAL — one synthetic account was edited, suspended and restored; this captured row was not individually identified |
| 13 | Đặt lại mật khẩu | button/button | NOT TESTED — observed only |
| 14 | Chỉnh sửa | button/button | PARTIAL — one synthetic account was edited, suspended and restored; this captured row was not individually identified |
| 15 | Đặt lại mật khẩu | button/button | NOT TESTED — observed only |
| 16 | Chỉnh sửa | button/button | PARTIAL — one synthetic account was edited, suspended and restored; this captured row was not individually identified |
| 17 | Đặt lại mật khẩu | button/button | NOT TESTED — observed only |
| 18 | Trang trước | button/button | NOT TESTED — disabled in capture |
| 19 | Trang sau | button/button | NOT TESTED — disabled in capture |

## Tài sản (30 captured controls)

| # | Label | Type | Status and outcome |
| --- | --- | --- | --- |
| 1 | Đóng Bảng điều khiển Quản trị | button/button | NOT TESTED — Escape closed and restored opener focus; close button itself not tested |
| 2 | Cấu hình chung | button/button | PASS — tab opened and contents observed |
| 3 | Nhân sự & Quyền | button/button | PASS — tab opened and contents observed |
| 4 | Tài sản | button/button | PASS — tab opened and contents observed |
| 5 | Sự kiện & Nhật ký | button/button | PASS — tab opened and contents observed |
| 6 | Chọn định nghĩa Chọn vật phẩm hiện có Quạt để bàn · v1 Đồng hồ số · v1 Bể cá mini · v1 Radio để bàn … (options in JSON) | select | NOT TESTED — observed only |
| 7 | Tạo vật phẩm từ mẫu | button/button | NOT TESTED — observed only |
| 8 | Unlabelled in DOM capture; visibility not verified | button/button | NOT TESTED — observed only |
| 9 | Unlabelled in DOM capture; visibility not verified | input/number | NOT TESTED — observed only |
| 10 | Unlabelled in DOM capture; visibility not verified | input/number | NOT TESTED — observed only |
| 11 | Unlabelled in DOM capture; visibility not verified | input/number | NOT TESTED — observed only |
| 12 | Unlabelled in DOM capture; visibility not verified | input/number | NOT TESTED — observed only |
| 13 | Unlabelled in DOM capture; visibility not verified | button/submit | NOT TESTED — observed only |
| 14 | Unlabelled in DOM capture; visibility not verified | select | NOT TESTED — observed only |
| 15 | Unlabelled in DOM capture; visibility not verified | textarea | NOT TESTED — observed only |
| 16 | Unlabelled in DOM capture; visibility not verified | button/submit | NOT TESTED — disabled in capture |
| 17 | Tên đăng nhập nhân viên | input | NOT TESTED — observed only |
| 18 | Lý do | textarea | NOT TESTED — observed only |
| 19 | Thao tác Kiểm kê Cấp vật phẩm Thu hồi tài sản | select | NOT TESTED — observed only |
| 20 | Xem kho nhân viên | button/submit | NOT TESTED — observed only |
| 21 | Mẫu lời nhắn Tự soạn Lễ kỷ niệm Cảm ơn đồng đội Cột mốc dự án | select | NOT TESTED — observed only |
| 22 | Phát sau bao nhiêu phút (0 = phát ngay) | input/number | NOT TESTED — observed only |
| 23 | Mã chiến dịch | input | NOT TESTED — observed only |
| 24 | Danh sách tên đăng nhập | textarea | NOT TESTED — observed only |
| 25 | Quà Chọn quà tiêu hao Cà phê sữa đá Trà sữa trân châu Bánh kem mini Bó hoa hướng dương Hộp bánh trun… (options in JSON) | select | NOT TESTED — observed only |
| 26 | Số lượng mỗi người | input/number | NOT TESTED — observed only |
| 27 | Gói quà Lễ hội Cổ điển | select | NOT TESTED — observed only |
| 28 | Lời nhắn | textarea | NOT TESTED — observed only |
| 29 | Xem lại trước khi phát | button/submit | NOT TESTED — observed only |
| 30 | Làm mới trạng thái | button/button | NOT TESTED — observed only |

## Sự kiện & Nhật ký (11 captured controls)

| # | Label | Type | Status and outcome |
| --- | --- | --- | --- |
| 1 | Đóng Bảng điều khiển Quản trị | button/button | NOT TESTED — Escape closed and restored opener focus; close button itself not tested |
| 2 | Cấu hình chung | button/button | PASS — tab opened and contents observed |
| 3 | Nhân sự & Quyền | button/button | PASS — tab opened and contents observed |
| 4 | Tài sản | button/button | PASS — tab opened and contents observed |
| 5 | Sự kiện & Nhật ký | button/button | PASS — tab opened and contents observed |
| 6 | Kết thúc sự kiện | button/button | NOT TESTED — observed only |
| 7 | Kích hoạt Tết Nguyên Đán | button/button | NOT TESTED — observed only |
| 8 | Kích hoạt Giáng Sinh | button/button | NOT TESTED — observed only |
| 9 | Kích hoạt Sinh nhật Công ty | button/button | NOT TESTED — observed only |
| 10 | Nội dung phát thông báo | textarea | NOT TESTED — observed only |
| 11 | Phát thông báo | button/submit | NOT TESTED — observed only |

## Employee editor exercised controls

| Control | Status and observed outcome |
| --- | --- |
| Username, display name, department, job title, initial password inputs | PASS — entered synthetic values and submitted; POST 201; new record visible after reload. |
| Create account | PASS — submitted once and verified record and login. |
| Edit job title and account status | PASS — changed title and suspended synthetic account; PATCH 200 and suspended login 401; restored active via PATCH 200 and login 200. |
| Role, default avatar and clothing selects | NOT TESTED — defaults used; no selection change. |
| Cancel, password reset, duplicate usernames, pagination and filters | NOT TESTED — controls observed, no action asserted. |
