# Backend Python (Flask) - Face Attendance

Backend dùng Flask, OpenCV Haar Cascade để phát hiện khuôn mặt, OpenCV LBPH để nhận diện và MongoDB để lưu nhân viên/điểm danh.

## Chạy trên Windows PowerShell

```powershell
cd <thu_muc_du_an>\backend_python
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
notepad .env
python app.py
```

Trong `.env`, sửa `MONGODB_URI` cho đúng MongoDB đang sử dụng. Backend mặc định chạy cổng `4000`.

## Các endpoint chính

- `POST /api/detect-face` - nhận `{ dataUrl }`, trả bounding box khuôn mặt.
- `POST /api/register` - nhận `{ name, department, dataUrls }`, lưu ảnh mẫu và khởi chạy huấn luyện LBPH ở nền.
- `POST /api/scan-and-mark` - phát hiện, so khớp khuôn mặt và ghi nhận điểm danh.
- `GET /api/employees` - lấy danh sách nhân viên.
- `GET /api/attendances` - lấy danh sách lượt điểm danh.
- `GET /uploads/<file>` - trả ảnh đã tải lên.

## Ghi chú

- Haar Cascade được nạp một lần khi backend khởi động để giảm độ trễ phát hiện.
- LBPH được huấn luyện ở background sau khi đăng ký; request đăng ký không phải chờ huấn luyện xong.
- Hãy đợi log `Trained LBPH recognizer` trước khi thử nhận diện nhân viên vừa đăng ký lần đầu.
- Ảnh khuôn mặt và model là dữ liệu runtime nhạy cảm, không nên đưa vào Git/ZIP chia sẻ. Backend tự tạo lại các thư mục cần thiết.
