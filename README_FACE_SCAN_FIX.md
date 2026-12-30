# Bản sửa chức năng quét khuôn mặt và đăng ký

## Các thay đổi chính

- Ổn định callback của trang đăng ký; thay đổi callback không làm camera bị khởi tạo lại.
- Viết lại `FaceScanner`: ưu tiên TinyFaceDetector chạy trực tiếp trong trình duyệt; chỉ dùng Flask làm phương án dự phòng khi không tải được thư viện/model.
- Giới hạn tần suất nhận diện; khi phải gọi backend thì giảm ảnh xuống tối đa 320x240, nén JPEG và đặt timeout cho request.
- Dừng vòng quét khi component bị tháo khỏi trang hoặc người dùng bấm Dừng/Hủy.
- Thêm timeout và trạng thái chờ cho đăng ký/điểm danh, tránh giao diện chờ vô hạn.
- Backend nạp Haar Cascade một lần, thay vì tạo lại ở mỗi request.
- Việc huấn luyện LBPH chạy nền sau khi đăng ký, không giữ request đăng ký chờ huấn luyện toàn bộ dữ liệu.
- Khóa đọc/ghi model và ghi file model theo cách thay thế nguyên tử để tránh đọc file đang ghi.

## 1. Chạy Frontend (Windows PowerShell)

```powershell
cd <thu_muc_du_an>
npm install
npm run fetch-models
```

Tạo file `.env.local` ở thư mục gốc (nếu chưa có), ví dụ:

```env
NEXT_PUBLIC_BACKEND_URL=http://localhost:4000
```

Sau đó chạy:

```powershell
npm run dev
```

Mở `http://localhost:3000`.

## 2. Chạy Backend Python

Mở cửa sổ PowerShell khác:

```powershell
cd <thu_muc_du_an>\backend_python
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Tạo file `backend_python\.env` dựa trên `.env.example`, sửa chuỗi MongoDB phù hợp:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/face_attendance
MONGO_TIMEOUT_MS=5000
BACKEND_ONCHAIN=false
```

Khởi động backend:

```powershell
python app.py
```

Backend cần chạy ở cổng `4000` như cấu hình mặc định trong `app.py`/frontend. Đảm bảo MongoDB đang chạy và database có thể truy cập.

## 3. Kiểm tra

1. Mở Frontend và cấp quyền camera.
2. Thử `Quét tự động`: camera cần mở và tự thêm một sample sau khi phát hiện mặt.
3. Thử chụp thủ công vài ảnh ở góc nhìn/ánh sáng khác nhau.
4. Nhấn `Lưu đăng ký`; backend lưu ảnh và trả kết quả đăng ký. Huấn luyện LBPH tiếp tục ở nền.
5. Chờ log backend có dòng `Trained LBPH recognizer` trước khi thử `Quét & Điểm danh` lần đầu.

## Lưu ý

- Lần đầu cần chạy `npm run fetch-models` để tải TinyFaceDetector vào `public/face-api-models`. Sau đó trình duyệt chạy nhận diện cục bộ; không gửi liên tục từng khung hình lên Flask. Nếu tải thư viện/model thất bại, ứng dụng mới chuyển sang endpoint `/api/detect-face`.
- Dữ liệu ảnh khuôn mặt, ảnh tải lên và model LBPH cũ đã được loại khỏi ZIP để không phát tán dữ liệu sinh trắc học. Các thư mục runtime sẽ được backend tạo lại. Sau khi giải nén, đăng ký lại nhân viên để tạo dữ liệu/model mới.
- Nếu Frontend và Backend chạy trên hai máy khác nhau, hãy đổi `NEXT_PUBLIC_BACKEND_URL` thành địa chỉ LAN của máy chạy backend, ví dụ `http://192.168.x.x:4000`, và cấu hình CORS/firewall phù hợp.
- Đây là bản sửa mã nguồn; tốc độ thực tế còn phụ thuộc camera, CPU, mạng và MongoDB.
