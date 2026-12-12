# Sổ Thu Chi – ứng dụng quản lý tài chính cá nhân

Bản mẫu PWA chạy trên Android, lưu giao dịch trực tiếp trong IndexedDB của trình duyệt trên thiết bị. Không có máy chủ cơ sở dữ liệu, không cần đăng nhập và không gửi dữ liệu giao dịch lên Google Sheets.

## 1. Tính năng đã có trong bản mẫu

- Tổng quan: tổng số dư, thu, chi và chênh lệch theo tháng.
- Quản lý nhiều tài khoản: tiền mặt, ngân hàng, tiết kiệm; số dư tính từ số dư ban đầu và giao dịch.
- Giao dịch: thu nhập, chi tiêu, chuyển tiền giữa các tài khoản; lịch sử theo tháng và xóa giao dịch thu/chi/chuyển tiền.
- Ngân sách: thiết lập ngân sách theo tháng và danh mục, theo dõi số đã chi.
- Báo cáo: thu, chi, chênh lệch và cơ cấu chi tiêu theo danh mục.
- Tiết kiệm: mục tiêu tiết kiệm và tiến độ.
- Tài sản: danh sách tài sản với giá trị tham khảo.
- Vay và nợ: khoản vay/cho vay, ghi nhận trả nợ/thu hồi nợ; số dư tài khoản phản ánh dòng tiền nhưng không cộng vào thu nhập/chi phí.
- Sao lưu/khôi phục: xuất và nhập toàn bộ dữ liệu bằng file JSON.
- Offline: Service Worker cache phần giao diện sau lần tải đầu tiên.

## 2. Cách cài ứng dụng lên Android

PWA cần được phục vụ qua HTTPS. Không thể cài PWA đầy đủ bằng cách chỉ mở trực tiếp file `index.html` từ bộ nhớ điện thoại.

### Cách đơn giản: GitHub Pages

1. Trên máy tính, tạo hoặc đăng nhập tài khoản GitHub tại https://github.com/.
2. Tạo repository mới, ví dụ `so-thu-chi`.
3. Giải nén toàn bộ thư mục dự án này; tải lên repository các file và thư mục gồm `index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js`, `icons/`, `README.md`.
4. Trong repository, mở **Settings → Pages**.
5. Ở phần **Build and deployment**, chọn **Deploy from a branch**; chọn nhánh `main` và thư mục `/(root)`, rồi bấm **Save**.
6. Đợi GitHub Pages xuất bản trang và mở địa chỉ có dạng `https://TEN-TAI-KHOAN.github.io/so-thu-chi/`.
7. Trên điện thoại Android, mở địa chỉ đó bằng Chrome. Chọn menu ba chấm → **Install app** hoặc **Add to Home screen** → xác nhận.
8. Mở ứng dụng từ biểu tượng trên màn hình chính. Sau khi ứng dụng tải đủ lần đầu, hãy thử bật chế độ máy bay và mở lại để xác nhận hoạt động ngoại tuyến.

Tên mục trong Chrome có thể thay đổi đôi chút theo phiên bản. Cách cài đặt PWA Android được mô tả trong tài liệu về cài đặt PWA: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing.

## 3. Cấu trúc dữ liệu

Dữ liệu nằm trong 7 object stores của IndexedDB:

| Store | Các trường chính | Mục đích |
|---|---|---|
| `accounts` | `id`, `name`, `type`, `openingBalance`, `active` | Tài khoản tiền mặt/ngân hàng/tiết kiệm |
| `categories` | `id`, `name`, `type`, `icon`, `active` | Danh mục thu và chi |
| `transactions` | `id`, `type`, `amount`, `date`, `accountId`, `fromAccountId`, `toAccountId`, `categoryId`, `debtId`, `note` | Sổ giao dịch |
| `budgets` | `id`, `month`, `categoryId`, `amount` | Ngân sách theo tháng/danh mục |
| `savingsGoals` | `id`, `name`, `targetAmount`, `currentAmount`, `targetDate` | Mục tiêu tiết kiệm |
| `assets` | `id`, `name`, `value`, `valuationDate`, `note` | Giá trị tài sản tham khảo |
| `debts` | `id`, `person`, `direction`, `initialAmount`, `date`, `dueDate`, `note` | Khoản phải trả/phải thu |

Các loại giao dịch:

- `income`: thu nhập.
- `expense`: chi tiêu.
- `transfer`: chuyển tiền giữa hai tài khoản.
- `debt_borrow`: nhận tiền vay.
- `debt_lend`: đưa tiền cho người khác vay.
- `debt_repay`: trả khoản đã vay.
- `debt_collect`: thu hồi khoản đã cho vay.

## 4. Công thức tính

### Số dư từng tài khoản

`Số dư = Số dư ban đầu + Tổng tiền vào − Tổng tiền ra`

Trong đó:

- Thu nhập vào tài khoản: cộng.
- Chi tiêu từ tài khoản: trừ.
- Chuyển tiền: trừ tài khoản nguồn, cộng tài khoản đích.
- Vay tiền: cộng số dư tài khoản nhưng không phải thu nhập.
- Cho vay: trừ số dư tài khoản nhưng không phải chi phí.
- Trả nợ: trừ số dư tài khoản nhưng không phải chi phí.
- Thu hồi nợ: cộng số dư tài khoản nhưng không phải thu nhập.

### Tổng quan tháng

`Tổng thu = Tổng amount của giao dịch income trong tháng`

`Tổng chi = Tổng amount của giao dịch expense trong tháng`

`Chênh lệch = Tổng thu − Tổng chi`

Chuyển khoản và giao dịch công nợ không được đưa vào tổng thu/tổng chi.

### Ngân sách

`Đã chi theo danh mục = Tổng amount của expense có cùng tháng và CategoryID`

`Tỷ lệ sử dụng = Đã chi / Ngân sách × 100%`

### Công nợ

`Dư nợ còn lại = Số tiền gốc − Tổng trả nợ/thu hồi nợ đã ghi nhận`

### Mục tiêu tiết kiệm

`Tiến độ = CurrentAmount / TargetAmount × 100%`

Mục tiêu tiết kiệm và giá trị tài sản là trường theo dõi riêng; không tự cộng vào số dư tài khoản để tránh tính trùng.

## 5. Nguyên tắc sử dụng và giới hạn

- Đơn vị tiền tệ hiện tại là VND, nhập số nguyên đồng.
- Ứng dụng không kết nối ngân hàng và không tự đọc SMS ngân hàng; mọi giao dịch phải nhập thủ công.
- Dữ liệu gắn với trình duyệt và địa chỉ website cài đặt. Xóa dữ liệu website/trình duyệt có thể làm mất dữ liệu.
- Nên xuất file JSON sau mỗi tuần hoặc sau các lần nhập liệu quan trọng. Lưu bản sao lưu ở nơi an toàn và không chia sẻ công khai.
- Khi khôi phục bản sao lưu, dữ liệu đang có sẽ bị thay thế.
- Đây là bản mẫu cá nhân, chưa có khóa ứng dụng bằng PIN/mật khẩu riêng, mã hóa dữ liệu ở cấp ứng dụng hoặc đồng bộ nhiều thiết bị.
- Không nhập mật khẩu ngân hàng, mã OTP hoặc thông tin đăng nhập tài khoản tài chính.

## 6. Mở rộng thành ứng dụng Android native

Nếu cần một ứng dụng Android APK độc lập, hướng phát triển phù hợp là Kotlin + Jetpack Compose + Room (SQLite). Room là thư viện Android khuyến nghị để lưu trữ dữ liệu có cấu trúc trên thiết bị: https://developer.android.com/training/data-storage/room.
