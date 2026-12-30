 cách chạy be
 # nếu chưa có venv, tạo (chỉ chạy 1 lần)
python -m venv .venv

# kích hoạt venv (PowerShell)
.\.venv\Scripts\Activate.ps1

# nếu chưa có venv, tạo (chỉ chạy 1 lần)
python -m venv .venv

# kích hoạt venv (PowerShell)
.\.venv\Scripts\Activate.ps1


docker pull vothecong/quetmat:latest
build docker file
## Tăng tốc quét khuôn mặt

Luồng quét ưu tiên TinyFaceDetector chạy trực tiếp trên trình duyệt để tránh gửi từng khung hình lên Flask. Sau khi cài npm dependencies, tải model nhẹ bằng:

```powershell
npm run fetch-models
```

Lệnh tải model vào `public/face-api-models`. Cần kết nối Internet trong lần tải đầu tiên. Nếu không tải được thư viện/model trên trình duyệt, ứng dụng sẽ tự chuyển sang endpoint Flask `/api/detect-face`.
