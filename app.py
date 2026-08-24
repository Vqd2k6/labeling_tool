import os
import torch
from ultralytics import YOLO
import cv2
import json
from flask import Flask, request, jsonify, render_template, send_from_directory
# Register safe globals for loading YOLO weights on PyTorch 2.6+
try:
    from ultralytics.nn.tasks import DetectionModel
    from torch.nn.modules.container import Sequential
    torch.serialization.add_safe_globals([DetectionModel, Sequential])
except Exception:
    pass

# -----------------------------------------------------------------
# Patch torch.load to ensure weights_only=False (required for newer PyTorch
# where the default is True). This patch is safe because the checkpoint is
# from a trusted source (our own model file). It only modifies the behavior
# of torch.load for this process.
_original_torch_load = torch.load

def _patched_torch_load(*args, **kwargs):
    """Force ``weights_only=False`` for all ``torch.load`` calls.
    If the caller explicitly provides ``weights_only`` we respect it.
    """
    if "weights_only" not in kwargs:
        kwargs["weights_only"] = False
    return _original_torch_load(*args, **kwargs)

torch.load = _patched_torch_load
# -----------------------------------------------------------------

# Register additional safe globals for all classes in ultralytics.nn.modules.block
try:
    import ultralytics.nn.modules.block as _ultra_block
    _block_classes = [getattr(_ultra_block, name) for name in dir(_ultra_block)
                     if not name.startswith("_") and isinstance(getattr(_ultra_block, name), type)]
    if _block_classes:
        torch.serialization.add_safe_globals(_block_classes)
except Exception:
    pass
# -----------------------------------------------------------------

app = Flask(__name__, template_folder='templates', static_folder='static')

# Cấu hình mặc định đường dẫn thư mục làm việc
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STORE_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "store"))

# Đảm bảo thư mục lưu trữ tồn tại
os.makedirs(STORE_DIR, exist_ok=True)
os.makedirs(os.path.join(STORE_DIR, "01_raw_data_lake"), exist_ok=True)
os.makedirs(os.path.join(STORE_DIR, "02_annotated_dataset"), exist_ok=True)

# Lớp phương tiện được đồng bộ với dataset_master_guideline.md
CLASSES = [
    {"id": 0, "name": "Xe_01", "label": "Xe con, xe bán tải"},
    {"id": 1, "name": "Xe_02", "label": "Xe khách 12-30 chỗ"},
    {"id": 2, "name": "Xe_03", "label": "Xe khác từ 31 chỗ"},
    {"id": 3, "name": "Xe_04", "label": "Xe buýt dưới 25"},
    {"id": 4, "name": "Xe_05", "label": "Xe buýt từ 25 chỗ"},
    {"id": 5, "name": "Xe_06", "label": "Xe tải 2 từ 2-4 tấn"},
    {"id": 6, "name": "Xe_07", "label": "Xe tải 2 từ 4-10 tấn"},
    {"id": 7, "name": "Xe_08", "label": "Xe tải 3 từ 4-18 tấn"},
    {"id": 8, "name": "Xe_09", "label": "Xe tải 3 > 18 tấn"},
    {"id": 9, "name": "Xe_10", "label": "Xe đầu kéo 20 feet"},
    {"id": 10, "name": "Xe_11", "label": "Xe đầu kéo 40 feet"},
    {"id": 11, "name": "Xe_12", "label": "Xe kéo"},
    {"id": 12, "name": "Xe_13", "label": "Xe máy/Xe điện"},
    {"id": 13, "name": "Xe_14", "label": "Xe đạp"},
    {"id": 14, "name": "Xe_15", "label": "Phương tiện chưa xác định"}
]

@app.route('/')
def index():
    return render_template('index.html')

# API lấy danh sách các lớp định nghĩa
@app.route('/api/classes', methods=['GET'])
def get_classes():
    return jsonify(CLASSES)

# API liệt kê các thư mục con trong store phục vụ chọn dropdown
@app.route('/api/list_folders', methods=['GET'])
def list_folders():
    folders = []
    # Thêm chính thư mục store và các thư mục con của nó
    folders.append({
        "name": "store",
        "abs_path": STORE_DIR
    })
    for root, dirs, _ in os.walk(STORE_DIR):
        for d in dirs:
            # Bỏ qua các thư mục ẩn hoặc thư mục metadata/guidelines nếu muốn, 
            # nhưng tốt nhất giữ cấu trúc chính
            if d.startswith('.'):
                continue
            abs_path = os.path.join(root, d)
            rel_path = os.path.relpath(abs_path, STORE_DIR)
            folders.append({
                "name": f"store/{rel_path}",
                "abs_path": abs_path
            })
    # Sắp xếp theo bảng chữ cái
    folders.sort(key=lambda x: x["name"])
    return jsonify({"folders": folders})

# API liệt kê các video trong store phục vụ chọn dropdown
@app.route('/api/list_videos', methods=['GET'])
def list_videos():
    videos = []
    supported_video_exts = ('.mp4', '.avi', '.mkv', '.mov')
    for root, _, files in os.walk(STORE_DIR):
        for file in files:
            if file.lower().endswith(supported_video_exts):
                abs_path = os.path.join(root, file)
                rel_path = os.path.relpath(abs_path, STORE_DIR)
                videos.append({
                    "name": f"store/{rel_path}",
                    "abs_path": abs_path
                })
    videos.sort(key=lambda x: x["name"])
    return jsonify({"videos": videos})

# API Duyệt thư mục/tệp tin hệ thống an toàn không crash luồng macOS
@app.route('/api/explore', methods=['POST'])
def explore():
    data = request.json or {}
    current_path = data.get('path', '')
    
    # Mặc định là store hoặc thư mục dự án
    if not current_path or not os.path.exists(current_path):
        current_path = STORE_DIR
    
    current_path = os.path.abspath(current_path)
    
    try:
        items = []
        for entry in os.scandir(current_path):
            if entry.name.startswith('.'):
                continue
            items.append({
                "name": entry.name,
                "is_dir": entry.is_dir(),
                "path": entry.path
            })
            
        # Thư mục trước file, sắp xếp theo tên
        items.sort(key=lambda x: (not x["is_dir"], x["name"].lower()))
        
        parent_path = os.path.abspath(os.path.join(current_path, ".."))
        # Giới hạn không cho ra ngoài thư mục gốc của hệ điều hành nếu muốn bảo mật (tùy chọn),
        # nhưng để thuận tiện, cho phép duyệt bình thường.
        
        return jsonify({
            "current_path": current_path,
            "parent_path": parent_path,
            "items": items
        })
    except Exception as e:
        return jsonify({"error": f"Không thể đọc thư mục: {str(e)}"}), 500

# API quét danh mục để liệt kê các ảnh cần gán nhãn
@app.route('/api/list_images', methods=['POST'])
def list_images():
    data = request.json or {}
    target_dir = data.get('directory', '')
    
    # Nếu rỗng, mặc định là thư mục raw_data_lake hoặc store
    if not target_dir:
        target_dir = os.path.join(STORE_DIR, "01_raw_data_lake")
    
    if not os.path.exists(target_dir):
        return jsonify({"error": f"Thư mục không tồn tại: {target_dir}"}), 400
        
    supported_extensions = ('.jpg', '.jpeg', '.png', '.bmp')
    images = []
    
    # Đi bộ qua thư mục (tìm cả các thư mục con)
    for root, _, files in os.walk(target_dir):
        for file in files:
            if file.lower().endswith(supported_extensions):
                abs_path = os.path.join(root, file)
                rel_path = os.path.relpath(abs_path, target_dir)
                # Kiểm tra xem ảnh đã được đánh nhãn chưa (file txt tương ứng tồn tại)
                base_no_ext, _ = os.path.splitext(abs_path)
                txt_path_same = base_no_ext + ".txt"
                txt_path_parallel = None
                if '/images/' in abs_path:
                    txt_path_parallel = abs_path.replace('/images/', '/labels/').rsplit('.', 1)[0] + ".txt"
                
                has_label = os.path.exists(txt_path_same) or (txt_path_parallel is not None and os.path.exists(txt_path_parallel))
                
                images.append({
                    "name": file,
                    "rel_path": rel_path,
                    "abs_path": abs_path,
                    "has_label": has_label
                })
                
    images.sort(key=lambda x: x["name"])
    return jsonify({"images": images, "base_directory": target_dir})

# API đọc ảnh trực tiếp từ disk an toàn
@app.route('/api/get_image')
def get_image():
    path = request.args.get('path', '')
    if not path or not os.path.exists(path):
        return "Image not found", 404
    directory = os.path.dirname(path)
    filename = os.path.basename(path)
    return send_from_directory(directory, filename)

# API đọc file nhãn YOLO tương ứng
@app.route('/api/get_annotations', methods=['POST'])
def get_annotations():
    data = request.json or {}
    img_path = data.get('image_path', '')
    
    if not img_path or not os.path.exists(img_path):
        return jsonify({"error": "Đường dẫn ảnh không hợp lệ"}), 400
        
    # Tìm file nhãn tương ứng (cùng thư mục hoặc thư mục song song /labels)
    # Ví dụ: image: train/images/abc.jpg -> label: train/labels/abc.txt hoặc train/images/abc.txt
    base_no_ext, _ = os.path.splitext(img_path)
    txt_path_same = base_no_ext + ".txt"
    
    # Check if inside a typical yolo structure containing '/images/'
    txt_path_parallel = None
    if '/images/' in img_path:
        txt_path_parallel = img_path.replace('/images/', '/labels/').rsplit('.', 1)[0] + ".txt"
        
    txt_path = None
    if txt_path_parallel and os.path.exists(txt_path_parallel):
        txt_path = txt_path_parallel
    elif os.path.exists(txt_path_same):
        txt_path = txt_path_same
        
    annotations = []
    if txt_path:
        try:
            with open(txt_path, 'r', encoding='utf-8') as f:
                lines = f.readlines()
                for line in lines:
                    parts = line.strip().split()
                    if len(parts) >= 5:
                        class_id = int(parts[0])
                        # YOLO format: class_id, x_center, y_center, width, height
                        annotations.append({
                            "class_id": class_id,
                            "x_center": float(parts[1]),
                            "y_center": float(parts[2]),
                            "width": float(parts[3]),
                            "height": float(parts[4])
                        })
        except Exception as e:
            return jsonify({"error": f"Lỗi đọc nhãn: {str(e)}"}), 500
            
    return jsonify({
        "annotations": annotations,
        "annotation_file": txt_path or txt_path_same
    })

# API Lưu nhãn YOLO
@app.route('/api/save_annotations', methods=['POST'])
def save_annotations():
    data = request.json or {}
    img_path = data.get('image_path', '')
    annotations = data.get('annotations', [])
    
    if not img_path or not os.path.exists(img_path):
        return jsonify({"error": "Đường dẫn ảnh không hợp lệ"}), 400
        
    base_no_ext, _ = os.path.splitext(img_path)
    txt_path = base_no_ext + ".txt"
    
    # Nếu ảnh nằm trong cấu trúc /images/, tự động tạo file lưu trong /labels/ nếu muốn đồng bộ YOLO
    if '/images/' in img_path:
        txt_path = img_path.replace('/images/', '/labels/').rsplit('.', 1)[0] + ".txt"
        label_dir = os.path.dirname(txt_path)
        os.makedirs(label_dir, exist_ok=True)
        
    try:
        with open(txt_path, 'w', encoding='utf-8') as f:
            for ann in annotations:
                f.write(f"{ann['class_id']} {ann['x_center']:.6f} {ann['y_center']:.6f} {ann['width']:.6f} {ann['height']:.6f}\n")
        return jsonify({"success": True, "saved_to": txt_path})
    except Exception as e:
        return jsonify({"error": f"Lỗi lưu nhãn: {str(e)}"}), 500

# API chạy mô hình YOLO trên ảnh hiện tại
@app.route('/api/run_model', methods=['POST'])
def run_model():
    data = request.json or {}
    img_path = data.get('image_path', '')
    if not img_path or not os.path.exists(img_path):
        return jsonify({"error": "Đường dẫn ảnh không hợp lệ"}), 400
    model_name = data.get('model_name', 'best_DT7_HL2.pt')
    model_path = os.path.join(BASE_DIR, model_name) if not os.path.isabs(model_name) else model_name
    if not os.path.exists(model_path):
        model_path = os.path.join(BASE_DIR, "best_DT7_HL2.pt")
        
    try:
        if not hasattr(app, '_models'):
            app._models = {}
        if model_path not in app._models:
            app._models[model_path] = YOLO(model_path)
        model = app._models[model_path]
    except Exception as e:
        return jsonify({"error": f"Lỗi nạp mô hình: {str(e)}"}), 500
        
    # Read optional thresholds from request (default 0.25 confidence, 0.45 iou)
    conf_thr = float(data.get('conf', 0.25))
    iou_thr = float(data.get('iou', 0.45))
    try:
        results = model(img_path, imgsz=640, conf=conf_thr, iou=iou_thr, save=False)
        annotations = []
        for r in results:
            if r.boxes is None or len(r.boxes) == 0:
                continue
            boxes_xywhn = r.boxes.xywhn.cpu().numpy()
            classes = r.boxes.cls.cpu().numpy()
            for box, cls_id in zip(boxes_xywhn, classes):
                x_center, y_center, w, h = box
                ann = {
                    "class_id": int(cls_id),
                    "x_center": float(x_center),
                    "y_center": float(y_center),
                    "width":    float(w),
                    "height":   float(h)
                }
                annotations.append(ann)
        return jsonify({"annotations": annotations})
    except Exception as e:
        return jsonify({"error": f"Lỗi chạy mô hình: {str(e)}"}), 500

# API liệt kê các file model YOLO (.pt) có sẵn trong dự án
@app.route('/api/list_models', methods=['GET'])
def list_models():
    models = []
    supported_exts = ('.pt', '.pth', '.onnx')
    for file in os.listdir(BASE_DIR):
        if file.lower().endswith(supported_exts):
            models.append({
                "name": file,
                "path": os.path.join(BASE_DIR, file)
            })
    models.sort(key=lambda x: (0 if x["name"] == "best_LMN.pt" else 1, x["name"].lower()))
    return jsonify({"models": models})

# API tự động nhận diện xe máy & gán nhãn cho toàn bộ ảnh trong thư mục
@app.route('/api/auto_label_folder', methods=['POST'])
def auto_label_folder():
    data = request.json or {}
    target_dir = data.get('directory', '')
    model_name = data.get('model_name', 'best_LMN.pt')
    target_classes = data.get('target_classes', [12]) # Default 12 (Xe máy/Xe điện - Xe_13)
    conf_thr = float(data.get('conf', 0.25))
    iou_thr = float(data.get('iou', 0.45))
    mode = data.get('mode', 'merge') # 'merge', 'overwrite', 'skip_existing'
    recursive = data.get('recursive', True)
    
    if not target_dir or not os.path.exists(target_dir):
        return jsonify({"error": f"Thư mục không tồn tại: {target_dir}"}), 400
        
    model_path = os.path.join(BASE_DIR, model_name) if not os.path.isabs(model_name) else model_name
    if not os.path.exists(model_path):
        model_path = os.path.join(BASE_DIR, "best_LMN.pt")
        
    try:
        if not hasattr(app, '_models'):
            app._models = {}
        if model_path not in app._models:
            app._models[model_path] = YOLO(model_path)
        model = app._models[model_path]
    except Exception as e:
        return jsonify({"error": f"Không thể nạp mô hình YOLO ({os.path.basename(model_path)}): {str(e)}"}), 500
        
    supported_extensions = ('.jpg', '.jpeg', '.png', '.bmp')
    image_paths = []
    
    if recursive:
        for root, _, files in os.walk(target_dir):
            for f in files:
                if f.lower().endswith(supported_extensions):
                    image_paths.append(os.path.join(root, f))
    else:
        for f in os.listdir(target_dir):
            if f.lower().endswith(supported_extensions):
                image_paths.append(os.path.join(target_dir, f))
                
    image_paths.sort()
    
    total_images = len(image_paths)
    processed_images = 0
    total_detected_motorbikes = 0
    total_saved_labels = 0
    skipped_images = 0
    previews = []
    
    for img_path in image_paths:
        base_no_ext, _ = os.path.splitext(img_path)
        txt_path_same = base_no_ext + ".txt"
        txt_path_parallel = img_path.replace('/images/', '/labels/').rsplit('.', 1)[0] + ".txt" if '/images/' in img_path else None
        
        target_txt = txt_path_parallel if txt_path_parallel else txt_path_same
        has_existing_txt = os.path.exists(target_txt) or os.path.exists(txt_path_same)
        
        if mode == 'skip_existing' and has_existing_txt:
            skipped_images += 1
            continue
            
        existing_anns = []
        if mode == 'merge' and has_existing_txt:
            txt_to_read = target_txt if os.path.exists(target_txt) else txt_path_same
            try:
                with open(txt_to_read, 'r', encoding='utf-8') as f:
                    for line in f:
                        parts = line.strip().split()
                        if len(parts) >= 5:
                            existing_anns.append({
                                "class_id": int(parts[0]),
                                "x_center": float(parts[1]),
                                "y_center": float(parts[2]),
                                "width": float(parts[3]),
                                "height": float(parts[4])
                            })
            except Exception:
                pass
                
        # Run inference
        try:
            results = model(img_path, imgsz=640, conf=conf_thr, iou=iou_thr, save=False)
            new_anns = []
            m_count = 0
            for r in results:
                if r.boxes is None or len(r.boxes) == 0:
                    continue
                boxes_xywhn = r.boxes.xywhn.cpu().numpy()
                classes = r.boxes.cls.cpu().numpy()
                for box, cls_id in zip(boxes_xywhn, classes):
                    cls_id_int = int(cls_id)
                    if target_classes and len(target_classes) > 0 and cls_id_int not in target_classes:
                        continue
                    x_center, y_center, w, h = box
                    new_ann = {
                        "class_id": cls_id_int,
                        "x_center": float(x_center),
                        "y_center": float(y_center),
                        "width": float(w),
                        "height": float(h)
                    }
                    new_anns.append(new_ann)
                    if cls_id_int == 12: # Xe máy/Xe điện (Xe_13)
                        m_count += 1
                        
            total_detected_motorbikes += m_count
            
            # Combine annotations if mode is merge
            if mode == 'merge':
                # Avoid exact duplicate boxes
                final_anns = list(existing_anns)
                for n_ann in new_anns:
                    is_dup = False
                    for e_ann in existing_anns:
                        if e_ann["class_id"] == n_ann["class_id"] and \
                           abs(e_ann["x_center"] - n_ann["x_center"]) < 0.01 and \
                           abs(e_ann["y_center"] - n_ann["y_center"]) < 0.01 and \
                           abs(e_ann["width"] - n_ann["width"]) < 0.01 and \
                           abs(e_ann["height"] - n_ann["height"]) < 0.01:
                            is_dup = True
                            break
                    if not is_dup:
                        final_anns.append(n_ann)
            else:
                final_anns = new_anns
                
            # Save to txt file
            if '/images/' in img_path:
                label_dir = os.path.dirname(target_txt)
                os.makedirs(label_dir, exist_ok=True)
                
            with open(target_txt, 'w', encoding='utf-8') as f:
                for ann in final_anns:
                    f.write(f"{ann['class_id']} {ann['x_center']:.6f} {ann['y_center']:.6f} {ann['width']:.6f} {ann['height']:.6f}\n")
                    
            total_saved_labels += 1
            processed_images += 1
            
            if len(previews) < 100:
                rel_p = os.path.relpath(img_path, target_dir)
                previews.append({
                    "name": os.path.basename(img_path),
                    "abs_path": img_path,
                    "rel_path": rel_p,
                    "motorbike_count": m_count,
                    "total_boxes": len(final_anns),
                    "annotations": final_anns
                })
        except Exception as e:
            print(f"Lỗi gán nhãn {img_path}: {e}")
            
    return jsonify({
        "success": True,
        "total_images": total_images,
        "processed_images": processed_images,
        "skipped_images": skipped_images,
        "total_motorbikes": total_detected_motorbikes,
        "labels_saved": total_saved_labels,
        "previews": previews
    })

# API trích xuất frame từ video
@app.route('/api/extract_frames', methods=['POST'])
def extract_frames():
    data = request.json or {}
    video_path = data.get('video_path', '')
    output_dir = data.get('output_dir', '')
    street_name = data.get('street_name', 'DienBienPhu').replace(" ", "")
    date_str = data.get('date', '20260525') # YYYYMMDD
    time_str = data.get('time', '143000') # HHMMSS
    lighting = data.get('lighting', 'DAY')
    weather = data.get('weather', 'SUNNY')
    frame_step = int(data.get('frame_step', 30)) # Mặc định lấy mỗi 30 frame (~1 giây với video 30fps)
    tracking_direction = data.get('tracking_direction', 'TN')
    
    if not video_path or not os.path.exists(video_path):
        return jsonify({"error": "Đường dẫn video không tồn tại"}), 400
        
    if not output_dir:
        # Tự động chọn thư mục trong raw_data_lake dựa trên lighting & weather
        subfolder = f"{'01' if lighting == 'DAY' and weather == 'SUNNY' else '02' if lighting == 'DAY' else '03' if weather == 'SUNNY' else '04'}_"
        subfolder += f"{lighting.lower()}_{weather.lower()}"
        output_dir = os.path.join(STORE_DIR, "01_raw_data_lake", subfolder)
        
    os.makedirs(output_dir, exist_ok=True)
    
    # Bắt đầu đọc video bằng OpenCV
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return jsonify({"error": "Không thể mở file video"}), 400
        
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    
    extracted_count = 0
    frame_id = 0
    
    # Danh sách các frame được xuất ra để lưu metadata
    exported_files = []
    
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
            
        # Kiểm tra nếu đúng chu kỳ frame_step thì lưu
        if frame_id % frame_step == 0:
            # Tạo tên file theo chuẩn: [Ten_Duong]_[Ngay]_[Gio]_[Anh_Sang]_[Thoi_Tiet]_f[Frame].jpg
            # Định dạng Frame 4 chữ số
            filename = f"{street_name}_{date_str}_{time_str}_{lighting}_{weather}_f{frame_id:06d}.jpg"
            out_file_path = os.path.join(output_dir, filename)
            
            cv2.imwrite(out_file_path, frame)
            exported_files.append(filename)
            extracted_count += 1
            
        frame_id += 1
        
    cap.release()
    
    # Cập nhật thông tin vào metadata.csv ở thư mục chứa ảnh trích xuất luôn
    metadata_csv_path = os.path.join(output_dir, "metadata.csv")
    write_header = not os.path.exists(metadata_csv_path)
    
    try:
        with open(metadata_csv_path, 'a', encoding='utf-8') as mf:
            if write_header:
                mf.write("file_id,street_name,lighting,weather,camera_angle,vehicle_size,tracking_direction,width,height\n")
            for filename in exported_files:
                file_id = os.path.splitext(filename)[0]
                # Default values as required: camera_angle=HIGH, vehicle_size=MEDIUM
                mf.write(f"{file_id},{street_name},{lighting},{weather},HIGH,MEDIUM,{tracking_direction},{width},{height}\n")
    except Exception as e:
        print("Lỗi ghi file metadata.csv:", e)
        
    return jsonify({
        "success": True,
        "message": f"Đã trích xuất thành công {extracted_count} ảnh từ video.",
        "output_directory": output_dir,
        "frames_extracted": extracted_count,
        "total_frames": total_frames,
        "fps": fps
    })

# API cắt ảnh (Crop image)
@app.route('/api/crop_image', methods=['POST'])
def crop_image():
    data = request.json or {}
    img_path = data.get('image_path', '')
    # Tọa độ tương đối (0-1) hoặc tuyệt đối
    # Chúng ta sẽ nhận tọa độ tương đối từ frontend để tiện
    x_min = data.get('x_min', 0.0)
    y_min = data.get('y_min', 0.0)
    x_max = data.get('x_max', 1.0)
    y_max = data.get('y_max', 1.0)
    
    if not img_path or not os.path.exists(img_path):
        return jsonify({"error": "Đường dẫn ảnh không tồn tại"}), 400
        
    try:
        img = cv2.imread(img_path)
        h, w, _ = img.shape
        
        # Chuyển đổi sang pixel tuyệt đối
        px_xmin = int(max(0, x_min * w))
        px_ymin = int(max(0, y_min * h))
        px_xmax = int(min(w, x_max * w))
        px_ymax = int(min(h, y_max * h))
        
        if px_xmax <= px_xmin or px_ymax <= px_ymin:
            return jsonify({"error": "Kích thước cắt không hợp lệ (bằng 0 hoặc âm)"}), 400
            
        cropped_img = img[px_ymin:px_ymax, px_xmin:px_xmax]
        
        # Đặt tên cho ảnh đã cắt
        dir_name = os.path.dirname(img_path)
        base_name, ext = os.path.splitext(os.path.basename(img_path))
        crop_filename = f"{base_name}_crop_{px_xmin}_{px_ymin}{ext}"
        crop_path = os.path.join(dir_name, crop_filename)
        
        cv2.imwrite(crop_path, cropped_img)
        
        return jsonify({
            "success": True,
            "crop_path": crop_path,
            "crop_filename": crop_filename
        })
    except Exception as e:
        return jsonify({"error": f"Lỗi cắt ảnh: {str(e)}"}), 500

# API Lấy thống kê metadata để kiểm tra góc nhìn (tracking_direction)
@app.route('/api/metadata_stats', methods=['GET'])
def get_metadata_stats():
    target_dir = request.args.get('directory', '')
    if not target_dir or not os.path.exists(target_dir):
        target_dir = STORE_DIR
    metadata_csv_path = os.path.join(target_dir, "metadata.csv")
    stats = {
        "total_images": 0,
        "directions": {d: 0 for d in ["D", "T", "N", "B", "DB", "DN", "TN", "TB"]},
        "lighting": {"DAY": 0, "NIGHT": 0, "DUSK_DAWN": 0},
        "weather": {"SUNNY": 0, "RAINY": 0},
        "streets": {}
    }
    
    if os.path.exists(metadata_csv_path):
        try:
            import csv
            with open(metadata_csv_path, 'r', encoding='utf-8') as f:
                reader = csv.DictReader(f)
                for row in reader:
                    stats["total_images"] += 1
                    
                    # Direction
                    d = row.get("tracking_direction", "").upper()
                    if d in stats["directions"]:
                        stats["directions"][d] += 1
                    elif d:
                        stats["directions"][d] = stats["directions"].get(d, 0) + 1
                            
                    # Lighting
                    l = row.get("lighting", "").upper()
                    if l in stats["lighting"]:
                        stats["lighting"][l] += 1
                        
                    # Weather
                    w = row.get("weather", "").upper()
                    if w in stats["weather"]:
                        stats["weather"][w] += 1
                        
                    # Street
                    s = row.get("street_name", "")
                    if s:
                        stats["streets"][s] = stats["streets"].get(s, 0) + 1
        except Exception as e:
            return jsonify({"error": f"Lỗi đọc metadata.csv: {str(e)}"}), 500
            
    return jsonify(stats)

# API Lấy chi tiết metadata của một ảnh
@app.route('/api/image_metadata', methods=['POST'])
def get_image_metadata():
    data = request.json or {}
    image_path = data.get('image_path', '')
    filename = data.get('filename', '')
    
    if not image_path and not filename:
        return jsonify({"error": "Thiếu đường dẫn ảnh hoặc tên file"}), 400
        
    if image_path:
        filename = os.path.basename(image_path)
        metadata_csv_path = os.path.join(os.path.dirname(image_path), "metadata.csv")
    else:
        metadata_csv_path = os.path.join(STORE_DIR, "metadata.csv")
        
    file_id = os.path.splitext(filename)[0]
    
    if os.path.exists(metadata_csv_path):
        try:
            import csv
            with open(metadata_csv_path, 'r', encoding='utf-8') as f:
                reader = csv.DictReader(f)
                for row in reader:
                    if row.get("file_id") == file_id:
                        return jsonify({"found": True, "metadata": row})
        except Exception as e:
            return jsonify({"error": f"Lỗi đọc metadata.csv: {str(e)}"}), 500
            
    # Try parsing from standard file name format
    parts = file_id.split('_')
    if len(parts) >= 6:
        street = parts[0]
        lighting = parts[3] if parts[3] in ['DAY', 'NIGHT', 'DUSK_DAWN'] else 'DAY'
        weather = parts[4] if parts[4] in ['SUNNY', 'RAINY'] else 'SUNNY'
        return jsonify({
            "found": False,
            "metadata": {
                "file_id": file_id,
                "street_name": street,
                "lighting": lighting,
                "weather": weather,
                "camera_angle": "HIGH",
                "vehicle_size": "MEDIUM",
                "tracking_direction": "Chưa rõ",
                "width": "N/A",
                "height": "N/A"
            }
        })
        
    return jsonify({"found": False, "metadata": None})

if __name__ == '__main__':
    # Chạy trên localhost cổng 5051 bảo mật hoàn toàn offline (tránh trùng cổng 5000 của AirPlay trên macOS)
    app.run(host='127.0.0.1', port=5052, debug=True)
