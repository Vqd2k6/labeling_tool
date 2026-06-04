# Công cụ gán nhãn ảnh & Trích xuất video (Labeling & Extraction Tool)

Ứng dụng web được xây dựng bằng Flask (Python) giúp trích xuất các khung hình (frames) từ video giám sát giao thông và hỗ trợ gán nhãn bounding box cho các phương tiện giao thông theo định dạng **YOLO**.

---

## 📌 Các Tính Năng Chính
1. **Trích xuất Frame**: Đọc video từ thư mục lưu trữ, trích xuất khung hình tự động theo chu kỳ (ví dụ: mỗi 1 giây/30 frames) và tự động chuẩn hóa tên file theo quy chuẩn đặt tên.
2. **Gán nhãn YOLO**: Vẽ bounding box trực quan trên giao diện web, phân loại phương tiện theo danh sách 14 lớp (xe con, xe tải, xe buýt, xe máy, xe đạp,...), và tự động lưu/tải file `.txt` định dạng YOLO.
3. **Cắt ảnh (Crop)**: Hỗ trợ cắt một khu vực trên ảnh và lưu thành ảnh mới trực tiếp từ giao diện.
4. **Xem thống kê**: Báo cáo tổng số lượng ảnh đã gán nhãn, phân bổ theo các hướng di chuyển (`tracking_direction`), điều kiện ánh sáng (`lighting`), thời tiết (`weather`), và các tuyến đường (`street_name`).

---

## 🛠️ Yêu Cầu Hệ Thống
* **Python 3.8+**
* Trình duyệt web hiện đại (Chrome, Edge, Safari, Firefox)

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Ứng Dụng

### Bước 1: Khởi tạo và kích hoạt môi trường ảo (Khuyến nghị)
Di chuyển vào thư mục dự án và khởi tạo virtual environment:

```bash
# Trên macOS/Linux:
python3 -m venv .venv
source .venv/bin/activate

# Trên Windows:
python -m venv .venv
.venv\Scripts\activate
```

### Bước 2: Cài đặt các thư viện cần thiết
```bash
pip install -r requirements.txt
```

### Bước 3: Chạy ứng dụng Flask
```bash
python app.py
```

Ứng dụng mặc định chạy trên cổng **`5050`** để tránh xung đột với cổng `5000` (dịch vụ AirPlay trên macOS).

### Bước 4: Truy cập giao diện
Mở trình duyệt web của bạn và truy cập địa chỉ:
👉 **[http://127.0.0.1:5050](http://127.0.0.1:5050)**

---

## 📂 Cấu Trúc Thư Mục Mặc Định
Ứng dụng sẽ tự động tạo thư mục lưu trữ `store` ở cấp thư mục cha của dự án (nếu chưa có):
```text
Project/
├── store/                          # Nơi lưu trữ video và tập dữ liệu
│   ├── 01_raw_data_lake/           # Thư mục chứa các ảnh thô trích xuất từ video
│   ├── 02_annotated_dataset/       # Thư mục lưu dataset sau khi gán nhãn
│   └── metadata.csv                # Tệp metadata quản lý thông tin các ảnh
└── labeling_tool/                  # Mã nguồn ứng dụng (Repository này)
    ├── app.py                      # File chạy ứng dụng Flask chính
    ├── requirements.txt            # Danh sách thư viện phụ thuộc
    ├── static/                     # Chứa các file CSS, JS phục vụ giao diện
    └── templates/                  # Chứa file HTML template
```

---

## 🏷️ Danh Sách Các Lớp Phương Tiện (Classes)
Dự án được cấu hình sẵn 14 lớp phương tiện giao thông chính:
* `Xe_01`: Xe con, xe bán tải
* `Xe_02`: Xe khách 12-30 chỗ
* `Xe_03`: Xe khác từ 31 chỗ
* `Xe_04`: Xe buýt dưới 25 chỗ
* `Xe_05`: Xe buýt từ 25 chỗ
* `Xe_06`: Xe tải 2 trục từ 2-4 tấn
* `Xe_07`: Xe tải 2 trục từ 4-10 tấn
* `Xe_08`: Xe tải 3 trục từ 4-18 tấn
* `Xe_09`: Xe tải 3 trục > 18 tấn
* `Xe_10`: Xe đầu kéo 20 feet
* `Xe_11`: Xe đầu kéo 40 feet
* `Xe_12`: Xe kéo
* `Xe_13`: Xe máy/Xe điện
* `Xe_14`: Xe đạp
