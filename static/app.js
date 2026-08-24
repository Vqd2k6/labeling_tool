// State Management
let state = {
    classes: [],
    selectedClassId: 0,
    images: [],
    currentImageIndex: -1,
    currentImage: null, // HTML Image element
    currentImageAbsPath: '',
    annotations: [], // [{class_id, x_center, y_center, width, height}]
    selectedAnnIndex: -1,
    enableBBoxSelect: false, // Trạng thái bật/tắt chế độ chọn BBox để tránh gán nhãn nhầm khi chồng lấn
    isXPressed: false, // Trạng thái ẩn nhãn tên khi nhấn phím X (bật/tắt)
    loadSessionId: 0,  // Phiên tải để chống chồng lấn request (race condition)
    
    // Canvas interaction state
    isDrawing: false,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
    mouseX: null,
    mouseY: null,
    
    classColors: [
        '#ef4444', // Xe_01: Đỏ
        '#f97316', // Xe_02: Cam
        '#eab308', // Xe_03: Vàng
        '#84cc16', // Xe_04: Lime/Xanh đọt chuối
        '#22c55e', // Xe_05: Xanh lá
        '#10b981', // Xe_06: Ngọc
        '#06b6d4', // Xe_07: Cyan
        '#3b82f6', // Xe_08: Xanh dương
        '#6366f1', // Xe_09: Chàm/Indigo
        '#8b5cf6', // Xe_10: Tím hoa cà/Violet
        '#d946ef', // Xe_11: Magenta/Fuchsia
        '#ec4899', // Xe_12: Hồng phấn
        '#f43f5e', // Xe_13: Hồng đào/Rose
        '#a855f7', // Xe_14: Tím/Purple
        '#6b7280'  // Xe_15: Xám/Gray (Chưa xác định)
    ],
    
    // Explorer state for file browsing modal
    explorer: {
        currentPath: '',
        parentPath: '',
        selectedPath: '',
        selectedIsDir: false,
        targetField: null // 'dir' or 'video'
    }
};

// UI Elements
const els = {
    tabs: document.querySelectorAll('.tab-btn'),
    tabContents: document.querySelectorAll('.tab-content'),
    refreshFilesBtn: document.getElementById('refresh-files-btn'),
    dirSelect: document.getElementById('dir-select'),
    dirInput: document.getElementById('dir-input'),
    btnBrowseDir: document.getElementById('btn-browse-dir'),
    scanDirBtn: document.getElementById('scan-dir-btn'),
    fileList: document.getElementById('file-list'),
    currentImageName: document.getElementById('current-image-name'),
    currentImageMeta: document.getElementById('current-image-meta'),
    btnPrev: document.getElementById('btn-prev'),
    btnNext: document.getElementById('btn-next'),
    canvas: document.getElementById('label-canvas'),
    canvasContainer: document.getElementById('canvas-container'),
    canvasLoader: document.getElementById('canvas-loader'),
    classSelectorList: document.getElementById('class-selector-list'),
    bboxList: document.getElementById('bbox-list'),
    clearAllBtn: document.getElementById('clear-all-btn'),
    saveAnnotationBtn: document.getElementById('save-annotation-btn'),
    cropSelectedBtn: document.getElementById('crop-selected-btn'),
    btnToggleBBox: document.getElementById('btn-toggle-bbox'),
    
    // New: Run model button
    runModelBtn: document.getElementById('btn-run-model'),
    
    // Extractor elements
    videoSelect: document.getElementById('video-select'),
    btnBrowseVideo: document.getElementById('btn-browse-video'),
    videoPathInput: document.getElementById('video-path-input'),
    streetNameInput: document.getElementById('street-name-input'),
    dateInput: document.getElementById('date-input'),
    timeInput: document.getElementById('time-input'),
    lightingSelect: document.getElementById('lighting-select'),
    weatherSelect: document.getElementById('weather-select'),
    directionSelect: document.getElementById('direction-select'),
    stepInput: document.getElementById('step-input'),
    outputDirSelect: document.getElementById('output-dir-select'),
    btnBrowseOutputDir: document.getElementById('btn-browse-output-dir'),
    outputDirInput: document.getElementById('output-dir-input'),
    startExtractBtn: document.getElementById('start-extract-btn'),
    extractorStatus: document.getElementById('extractor-status'),
    refreshStatsBtn: document.getElementById('refresh-stats-btn'),
    statsContent: document.getElementById('stats-content'),
    
    // Autolabel elements
    autolabelDirSelect: document.getElementById('autolabel-dir-select'),
    btnBrowseAutolabelDir: document.getElementById('btn-browse-autolabel-dir'),
    autolabelDirInput: document.getElementById('autolabel-dir-input'),
    autolabelModelSelect: document.getElementById('autolabel-model-select'),
    autolabelTargetClass: document.getElementById('autolabel-target-class'),
    autolabelConfRange: document.getElementById('autolabel-conf-range'),
    autolabelConfVal: document.getElementById('autolabel-conf-val'),
    autolabelIouRange: document.getElementById('autolabel-iou-range'),
    autolabelIouVal: document.getElementById('autolabel-iou-val'),
    autolabelModeSelect: document.getElementById('autolabel-mode-select'),
    autolabelRecursiveCheck: document.getElementById('autolabel-recursive-check'),
    startAutolabelBtn: document.getElementById('start-autolabel-btn'),
    autolabelStatus: document.getElementById('autolabel-status'),
    autolabelGalleryContainer: document.getElementById('autolabel-gallery-container'),
    autolabelGalleryGrid: document.getElementById('autolabel-gallery-grid'),
    galleryCounter: document.getElementById('gallery-counter'),
    
    // Web explorer modal elements
    explorerModal: document.getElementById('explorer-modal'),
    closeExplorerBtn: document.getElementById('close-explorer-btn'),
    explorerCurrentPath: document.getElementById('explorer-current-path'),
    explorerList: document.getElementById('explorer-list'),
    explorerParentBtn: document.getElementById('explorer-parent-btn'),
    explorerSelectBtn: document.getElementById('explorer-select-btn')
};

const ctx = els.canvas.getContext('2d');

// --- INITIALIZATION ---
window.addEventListener('DOMContentLoaded', async () => {
    setupTabSwitching();
    await fetchClasses();
    setupEventListeners();
    setupCanvas();
    setupShortcuts();
    
    // Tải danh sách thư mục, video & models từ server
    await fetchFolders();
    await fetchVideos();
    await fetchModels();
    loadMetadataStats();
});

// --- TABS & NAVIGATION ---
function setupTabSwitching() {
    els.tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            els.tabs.forEach(t => t.classList.remove('active'));
            els.tabContents.forEach(tc => tc.classList.remove('active'));
            
            tab.classList.add('active');
            const targetContent = document.getElementById(tab.dataset.tab);
            targetContent.classList.add('active');
            
            if (tab.dataset.tab === 'labeling-tab' && state.currentImage) {
                // Redraw canvas on tab switch back to labeling
                setTimeout(resizeCanvasAndDraw, 100);
            }
        });
    });
}

// --- FETCH & LOAD CLASSES ---
async function fetchClasses() {
    try {
        const response = await fetch('/api/classes');
        state.classes = await response.json();
        renderClassSelector();
    } catch (err) {
        console.error("Lỗi khi tải danh sách class:", err);
    }
}

// --- FETCH MODELS ---
async function fetchModels() {
    try {
        const response = await fetch('/api/list_models');
        const data = await response.json();
        if (data.models && els.autolabelModelSelect) {
            els.autolabelModelSelect.innerHTML = '';
            data.models.forEach(m => {
                const opt = document.createElement('option');
                opt.value = m.name;
                opt.textContent = `${m.name}${m.name === 'best_LMN.pt' ? ' (Mặc định)' : ''}`;
                els.autolabelModelSelect.appendChild(opt);
            });
        }
    } catch (err) {
        console.error("Lỗi khi tải danh sách model:", err);
    }
}

function renderClassSelector() {
    els.classSelectorList.innerHTML = '';
    state.classes.forEach(cls => {
        const color = state.classColors[cls.id % state.classColors.length];
        
        let shortcutKey = '';
        if (cls.id >= 0 && cls.id <= 8) shortcutKey = `[${cls.id + 1}]`;
        else if (cls.id === 9) shortcutKey = '[0]';
        else if (cls.id === 10) shortcutKey = '[B]';
        else if (cls.id === 12) shortcutKey = '[M]';
        else if (cls.id === 13) shortcutKey = '[N]';
        
        const item = document.createElement('div');
        item.className = `class-item ${cls.id === state.selectedClassId ? 'selected' : ''}`;
        item.dataset.id = cls.id;
        
        item.innerHTML = `
            <span class="class-id" style="background-color: ${cls.id === state.selectedClassId ? color : 'rgba(255,255,255,0.1)'}">${cls.id + 1}</span>
            <div class="class-info">
                <span class="class-name">${cls.name} ${shortcutKey ? `<span style="font-size:11px; opacity:0.75; font-weight:normal; margin-left:4px; color: var(--accent-light, #38bdf8);">${shortcutKey}</span>` : ''}</span>
                <span class="class-label">${cls.label}</span>
            </div>
            <span class="class-color-indicator" style="background-color: ${color}"></span>
        `;
        
        item.addEventListener('click', () => {
            selectClass(cls.id);
        });
        
        els.classSelectorList.appendChild(item);
    });
}

// --- FETCH FOLDERS & VIDEOS FOR DROPDOWNS ---
async function fetchFolders() {
    try {
        const response = await fetch('/api/list_folders');
        const data = await response.json();
        
        // 1. Populate dirSelect for Labeling
        els.dirSelect.innerHTML = '';
        data.folders.forEach(folder => {
            const opt = document.createElement('option');
            opt.value = folder.abs_path;
            opt.textContent = folder.name;
            els.dirSelect.appendChild(opt);
        });
        
        const customOpt1 = document.createElement('option');
        customOpt1.value = "CUSTOM";
        customOpt1.textContent = "✍️ Nhập đường dẫn thủ công...";
        els.dirSelect.appendChild(customOpt1);
        
        // 2. Populate outputDirSelect for Extractor
        els.outputDirSelect.innerHTML = '';
        
        const defaultOpt = document.createElement('option');
        defaultOpt.value = "";
        defaultOpt.textContent = "-- Tự động phân phối theo Quota --";
        els.outputDirSelect.appendChild(defaultOpt);
        
        data.folders.forEach(folder => {
            const opt = document.createElement('option');
            opt.value = folder.abs_path;
            opt.textContent = folder.name;
            els.outputDirSelect.appendChild(opt);
        });
        
        const customOpt2 = document.createElement('option');
        customOpt2.value = "CUSTOM";
        customOpt2.textContent = "✍️ Nhập đường dẫn thủ công...";
        els.outputDirSelect.appendChild(customOpt2);

        // 3. Populate autolabelDirSelect for Auto-Labeling
        if (els.autolabelDirSelect) {
            els.autolabelDirSelect.innerHTML = '';
            data.folders.forEach(folder => {
                const opt = document.createElement('option');
                opt.value = folder.abs_path;
                opt.textContent = folder.name;
                els.autolabelDirSelect.appendChild(opt);
            });
            const customOpt3 = document.createElement('option');
            customOpt3.value = "CUSTOM";
            customOpt3.textContent = "✍️ Nhập đường dẫn thủ công...";
            els.autolabelDirSelect.appendChild(customOpt3);
        }
        
        // Mặc định chọn thư mục đầu tiên cho gán nhãn
        const rawLake = data.folders.find(f => f.name.includes("01_raw_data_lake"));
        if (rawLake) {
            els.dirSelect.value = rawLake.abs_path;
            els.dirInput.value = rawLake.abs_path;
            if (els.autolabelDirSelect) {
                els.autolabelDirSelect.value = rawLake.abs_path;
                els.autolabelDirInput.value = rawLake.abs_path;
            }
            scanDirectory(rawLake.abs_path);
        } else if (data.folders.length > 0) {
            els.dirSelect.value = data.folders[0].abs_path;
            els.dirInput.value = data.folders[0].abs_path;
            if (els.autolabelDirSelect) {
                els.autolabelDirSelect.value = data.folders[0].abs_path;
                els.autolabelDirInput.value = data.folders[0].abs_path;
            }
            scanDirectory(data.folders[0].abs_path);
        }
    } catch (err) {
        console.error("Lỗi tải thư mục:", err);
    }
}

async function fetchVideos() {
    try {
        const response = await fetch('/api/list_videos');
        const data = await response.json();
        
        els.videoSelect.innerHTML = '';
        if (data.videos.length === 0) {
            const opt = document.createElement('option');
            opt.value = "";
            opt.textContent = "Không tìm thấy video nào trong store/";
            els.videoSelect.appendChild(opt);
        } else {
            data.videos.forEach(vid => {
                const opt = document.createElement('option');
                opt.value = vid.abs_path;
                opt.textContent = vid.name;
                els.videoSelect.appendChild(opt);
            });
        }
        
        // Thêm tùy chọn nhập thủ công
        const customOpt = document.createElement('option');
        customOpt.value = "CUSTOM";
        customOpt.textContent = "✍️ Nhập đường dẫn video thủ công...";
        els.videoSelect.appendChild(customOpt);
        
        // Mặc định chọn video đầu tiên nếu có
        if (data.videos.length > 0) {
            els.videoSelect.value = data.videos[0].abs_path;
            els.videoPathInput.value = data.videos[0].abs_path;
        } else {
            els.videoSelect.value = "CUSTOM";
            document.getElementById('video-path-wrapper').style.display = 'block';
        }
    } catch (err) {
        console.error("Lỗi tải video:", err);
    }
}

function selectClass(classId) {
    state.selectedClassId = classId;
    renderClassSelector();
}

function toggleBBoxSelectMode() {
    state.enableBBoxSelect = !state.enableBBoxSelect;
    updateBBoxToggleUI();
}

function updateBBoxToggleUI() {
    if (state.enableBBoxSelect) {
        els.btnToggleBBox.textContent = '🎯 Chọn BBox: BẬT';
        els.btnToggleBBox.classList.remove('btn-secondary');
        els.btnToggleBBox.classList.add('btn-primary');
    } else {
        els.btnToggleBBox.textContent = '🎯 Chọn BBox: TẮT';
        els.btnToggleBBox.classList.remove('btn-primary');
        els.btnToggleBBox.classList.add('btn-secondary');
    }
}

// --- SCAN DIRECTORY & IMAGES ---
async function scanDirectory(directory) {
    els.canvasLoader.classList.remove('hidden');
    try {
        const response = await fetch('/api/list_images', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ directory })
        });
        
        if (!response.ok) {
            const errData = await response.json();
            alert(errData.error || "Không thể quét thư mục");
            els.canvasLoader.classList.add('hidden');
            return;
        }
        
        const data = await response.json();
        state.images = data.images;
        
        renderFileList();
        loadMetadataStats();
        
        if (state.images.length > 0) {
            loadImage(0);
        } else {
            els.canvasLoader.classList.add('hidden');
            els.currentImageName.textContent = "Không tìm thấy ảnh";
        }
    } catch (err) {
        console.error("Lỗi quét thư mục:", err);
        els.canvasLoader.classList.add('hidden');
    }
}

function renderFileList() {
    els.fileList.innerHTML = '';
    if (state.images.length === 0) {
        els.fileList.innerHTML = '<li class="empty-state">Thư mục không có ảnh hợp lệ</li>';
        return;
    }
    
    state.images.forEach((img, idx) => {
        const item = document.createElement('li');
        let classes = [];
        if (idx === state.currentImageIndex) classes.push('active');
        if (img.has_label) classes.push('labeled');
        item.className = classes.join(' ');
        item.title = img.abs_path;
        
        // Wrap filename in span to prevent ellipsis from hiding checkmark icon
        item.innerHTML = `<span class="file-name">${img.name}</span>`;
        
        item.addEventListener('click', () => {
            loadImage(idx);
        });
        
        els.fileList.appendChild(item);
    });
}

// --- LOAD IMAGE & ANNOTATIONS ---
async function loadImage(index) {
    if (index < 0 || index >= state.images.length) return;
    
    // Tăng session ID để đánh dấu phiên tải mới nhất, bỏ qua các phản hồi cũ hơn
    const sessionId = ++state.loadSessionId;
    
    state.currentImageIndex = index;
    const imgData = state.images[index];
    state.currentImageAbsPath = imgData.abs_path;
    els.currentImageName.textContent = imgData.name;
    
    // Highlight file list
    const items = els.fileList.querySelectorAll('li');
    items.forEach((item, idx) => {
        if (idx === index) {
            item.classList.add('active');
            item.scrollIntoView({ block: 'nearest' });
        } else {
            item.classList.remove('active');
        }
    });
    
    els.canvasLoader.classList.remove('hidden');
    
    // Fetch image metadata to display viewpoints/direction
    fetchImageMetadata(imgData.abs_path);
    
    // Load image elements
    const img = new Image();
    img.src = `/api/get_image?path=${encodeURIComponent(imgData.abs_path)}`;
    img.onload = async () => {
        // Nếu đã có lượt click mới hơn thì dừng render phiên cũ
        if (sessionId !== state.loadSessionId) return;
        
        state.currentImage = img;
        
        // Fetch annotations
        await fetchAnnotations(imgData.abs_path);
        
        // Kiểm tra lại một lần nữa sau khi fetch annotations xong
        if (sessionId !== state.loadSessionId) return;
        
        resizeCanvasAndDraw();
        els.canvasLoader.classList.add('hidden');
    };
}

async function fetchAnnotations(imagePath) {
    try {
        const response = await fetch('/api/get_annotations', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ image_path: imagePath })
        });
        const data = await response.json();
        state.annotations = data.annotations || [];
        state.selectedAnnIndex = -1;
        renderBBoxList();
    } catch (err) {
        console.error("Lỗi khi tải nhãn:", err);
        state.annotations = [];
    }
}

// --- DRAWING & CANVAS ---
function setupCanvas() {
    window.addEventListener('resize', resizeCanvasAndDraw);
    
    els.canvas.addEventListener('mousedown', (e) => {
        if (!state.currentImage) return;
        const rect = els.canvas.getBoundingClientRect();
        state.startX = e.clientX - rect.left;
        state.startY = e.clientY - rect.top;
        
        // Check if user clicked an existing box to select it
        const clickedIndex = getBBoxAtPos(state.startX, state.startY);
        if (state.enableBBoxSelect && clickedIndex !== -1 && !e.shiftKey) {
            // Select existing BBox
            state.selectedAnnIndex = clickedIndex;
            renderBBoxList();
            draw();
        } else {
            // Start drawing new BBox
            state.isDrawing = true;
            state.currentX = state.startX;
            state.currentY = state.startY;
            state.selectedAnnIndex = -1;
            renderBBoxList();
        }
    });
    
    els.canvas.addEventListener('mousemove', (e) => {
        const rect = els.canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        
        state.mouseX = mouseX;
        state.mouseY = mouseY;
        
        if (state.isDrawing) {
            state.currentX = mouseX;
            state.currentY = mouseY;
        }
        draw();
    });
    
    els.canvas.addEventListener('mouseleave', () => {
        state.mouseX = null;
        state.mouseY = null;
        draw();
    });
    
    els.canvas.addEventListener('mouseup', (e) => {
        if (!state.isDrawing) return;
        state.isDrawing = false;
        
        const rect = els.canvas.getBoundingClientRect();
        const endX = e.clientX - rect.left;
        const endY = e.clientY - rect.top;
        
        const w_px = Math.abs(state.startX - endX);
        const h_px = Math.abs(state.startY - endY);
        
        // Bỏ qua các hình vẽ quá nhỏ (click chuột nhầm)
        if (w_px > 5 && h_px > 5) {
            const x_min = Math.min(state.startX, endX) / els.canvas.width;
            const y_min = Math.min(state.startY, endY) / els.canvas.height;
            const width = w_px / els.canvas.width;
            const height = h_px / els.canvas.height;
            
            const x_center = x_min + width / 2;
            const y_center = y_min + height / 2;
            
            state.annotations.push({
                class_id: state.selectedClassId,
                x_center,
                y_center,
                width,
                height
            });
            
            state.selectedAnnIndex = state.annotations.length - 1;
            renderBBoxList();
        }
        draw();
    });
}

function resizeCanvasAndDraw() {
    if (!state.currentImage) return;
    
    const wrapper = els.canvasContainer;
    const maxWidth = wrapper.clientWidth;
    const maxHeight = wrapper.clientHeight;
    
    const scale = Math.min(maxWidth / state.currentImage.naturalWidth, maxHeight / state.currentImage.naturalHeight);
    
    els.canvas.width = state.currentImage.naturalWidth * scale;
    els.canvas.height = state.currentImage.naturalHeight * scale;
    
    draw();
}

function draw() {
    if (!state.currentImage) return;
    
    // Clear canvas
    ctx.clearRect(0, 0, els.canvas.width, els.canvas.height);
    
    // Draw base image
    ctx.drawImage(state.currentImage, 0, 0, els.canvas.width, els.canvas.height);
    
    // Draw crosshair lines (con trỏ chữ thập)
    if (state.mouseX !== null && state.mouseY !== null) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.setLineDash([4, 4]);
        
        // Vertical line
        ctx.beginPath();
        ctx.moveTo(state.mouseX, 0);
        ctx.lineTo(state.mouseX, els.canvas.height);
        ctx.stroke();
        
        // Horizontal line
        ctx.beginPath();
        ctx.moveTo(0, state.mouseY);
        ctx.lineTo(els.canvas.width, state.mouseY);
        ctx.stroke();
        
        ctx.setLineDash([]); // Reset
    }
    
    // Draw guidelines Zone boundary rules as defined in metadata.csv (vehicle_size Screen Zoning)
    // Horizontal lines at 1/3 and 2/3 of the height
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    
    ctx.beginPath();
    ctx.moveTo(0, els.canvas.height / 3);
    ctx.lineTo(els.canvas.width, els.canvas.height / 3);
    ctx.moveTo(0, 2 * els.canvas.height / 3);
    ctx.lineTo(els.canvas.width, 2 * els.canvas.height / 3);
    ctx.stroke();
    ctx.setLineDash([]); // Reset
    
    // Text labels for zoning
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '10px Outfit';
    ctx.fillText('VÙNG XA (SMALL)', 10, 15);
    ctx.fillText('VÙNG TRUNG BÌNH (MEDIUM)', 10, els.canvas.height / 3 + 15);
    ctx.fillText('VÙNG GẦN (LARGE)', 10, 2 * els.canvas.height / 3 + 15);
    
    // Draw all saved bounding boxes
    state.annotations.forEach((ann, idx) => {
        const color = state.classColors[ann.class_id % state.classColors.length];
        const isSelected = idx === state.selectedAnnIndex;
        
        // Convert normalized coordinates back to canvas pixel coordinates
        const w = ann.width * els.canvas.width;
        const h = ann.height * els.canvas.height;
        const x = (ann.x_center - ann.width / 2) * els.canvas.width;
        const y = (ann.y_center - ann.height / 2) * els.canvas.height;
        
        // Bounding Box Rect
        ctx.strokeStyle = color;
        ctx.lineWidth = isSelected ? 2.5 : 1.2;
        ctx.strokeRect(x, y, w, h);
        
        if (isSelected) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
            ctx.fillRect(x, y, w, h);
        }
        
        if (!state.isXPressed) {
            // Label Text background
            const className = state.classes.find(c => c.id === ann.class_id)?.name || `Cls_${ann.class_id}`;
            ctx.fillStyle = color;
            ctx.font = 'bold 12px Outfit';
            const textWidth = ctx.measureText(className).width;
            ctx.fillRect(x, y - 18 > 0 ? y - 18 : 0, textWidth + 8, 18);
            
            // Label Text
            ctx.fillStyle = '#ffffff';
            ctx.fillText(className, x + 4, y - 18 > 0 ? y - 5 : 12);
        }
    });
    
    // Draw dynamic box while dragging mouse
    if (state.isDrawing) {
        const color = state.classColors[state.selectedClassId % state.classColors.length];
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        
        const w = state.currentX - state.startX;
        const h = state.currentY - state.startY;
        ctx.strokeRect(state.startX, state.startY, w, h);
        ctx.setLineDash([]);
    }
}

// Check which BBox contains coordinates
function getBBoxAtPos(px, py) {
    // Search in reverse order to select top box first if layered
    for (let i = state.annotations.length - 1; i >= 0; i--) {
        const ann = state.annotations[i];
        const w = ann.width * els.canvas.width;
        const h = ann.height * els.canvas.height;
        const x = (ann.x_center - ann.width / 2) * els.canvas.width;
        const y = (ann.y_center - ann.height / 2) * els.canvas.height;
        
        if (px >= x && px <= x + w && py >= y && py <= y + h) {
            return i;
        }
    }
    return -1;
}

// --- RENDER BBOX LIST ---
function renderBBoxList() {
    els.bboxList.innerHTML = '';
    
    if (state.annotations.length === 0) {
        els.bboxList.innerHTML = '<li class="empty-state">Chưa có BBox nào được vẽ</li>';
        return;
    }
    
    state.annotations.forEach((ann, idx) => {
        const color = state.classColors[ann.class_id % state.classColors.length];
        const className = state.classes.find(c => c.id === ann.class_id)?.name || `Xe_${ann.class_id}`;
        
        const item = document.createElement('li');
        item.className = `bbox-item ${idx === state.selectedAnnIndex ? 'selected' : ''}`;
        
        item.innerHTML = `
            <span class="bbox-tag">
                <span class="bbox-color-indicator" style="background-color: ${color}"></span>
                <strong>${className}</strong> 
                <span style="color: var(--text-muted); margin-left: 5px;">
                    (${ann.x_center.toFixed(2)}, ${ann.y_center.toFixed(2)})
                </span>
            </span>
            <button class="delete-bbox-btn" title="Xóa box">✕</button>
        `;
        
        // Select bbox on click
        item.addEventListener('click', (e) => {
            if (e.target.classList.contains('delete-bbox-btn')) {
                deleteBBox(idx);
            } else {
                state.selectedAnnIndex = idx;
                renderBBoxList();
                draw();
            }
        });
        
        els.bboxList.appendChild(item);
    });
}

function deleteBBox(idx) {
    state.annotations.splice(idx, 1);
    if (state.selectedAnnIndex === idx) {
        state.selectedAnnIndex = -1;
    } else if (state.selectedAnnIndex > idx) {
        state.selectedAnnIndex--;
    }
    renderBBoxList();
    draw();
}

// --- ACTIONS & API CLIENTS ---
async function saveAnnotations() {
    if (state.currentImageIndex === -1) return;
    
    const imgData = state.images[state.currentImageIndex];
    try {
        const response = await fetch('/api/save_annotations', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                image_path: imgData.abs_path,
                annotations: state.annotations
            })
        });
        
        if (response.ok) {
            // Update labeled style in sidebar
            const items = els.fileList.querySelectorAll('li');
            if (items[state.currentImageIndex]) {
                items[state.currentImageIndex].classList.add('labeled');
            }
            if (state.images[state.currentImageIndex]) {
                state.images[state.currentImageIndex].has_label = true;
            }
            
            // Show brief notification
            const saveBtn = els.saveAnnotationBtn;
            const originalText = saveBtn.textContent;
            saveBtn.textContent = "✓ Đã lưu nhãn!";
            saveBtn.style.backgroundColor = "var(--success)";
            setTimeout(() => {
                saveBtn.textContent = originalText;
                saveBtn.style.backgroundColor = "";
            }, 1000);
        } else {
            alert("Lưu nhãn thất bại!");
        }
    } catch (err) {
        console.error("Lỗi khi lưu nhãn:", err);
    }
}

async function runModelOnCurrentImage() {
    if (state.currentImageIndex === -1) return;
    const imgData = state.images[state.currentImageIndex];
    
    els.canvasLoader.classList.remove('hidden');
    try {
        const confInput = document.getElementById('conf-threshold');
        const confVal = confInput ? parseFloat(confInput.value) : 0.25;

        const response = await fetch('/api/run_model', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ 
                image_path: imgData.abs_path,
                conf: confVal
            })
        });
        
        const data = await response.json();
        if (response.ok) {
            state.annotations = data.annotations || [];
            state.selectedAnnIndex = -1;
            renderBBoxList();
            draw();
        } else {
            alert(data.error || "Lỗi chạy mô hình");
        }
    } catch (err) {
        console.error("Lỗi khi gọi mô hình:", err);
    } finally {
        els.canvasLoader.classList.add('hidden');
    }
}

async function cropSelected() {
    if (state.selectedAnnIndex === -1) {
        alert("Vui lòng chọn 1 Bounding Box cần cắt (click chọn trong danh sách hoặc canvas)!");
        return;
    }
    
    const ann = state.annotations[state.selectedAnnIndex];
    const imgData = state.images[state.currentImageIndex];
    
    // Convert center box coordinates back to relative bounding box corners (x_min, y_min, x_max, y_max)
    const x_min = ann.x_center - ann.width / 2;
    const y_min = ann.y_center - ann.height / 2;
    const x_max = ann.x_center + ann.width / 2;
    const y_max = ann.y_center + ann.height / 2;
    
    try {
        const response = await fetch('/api/crop_image', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                image_path: imgData.abs_path,
                x_min,
                y_min,
                x_max,
                y_max
            })
        });
        
        const data = await response.json();
        if (response.ok) {
            alert(`Đã cắt ảnh thành công và lưu vào:\n${data.crop_filename}`);
        } else {
            alert(data.error || "Cắt ảnh thất bại");
        }
    } catch (err) {
        console.error("Lỗi cắt ảnh:", err);
    }
}

// --- VIDEO FRAME EXTRACTOR ---
async function startFrameExtraction() {
    const videoPath = els.videoPathInput.value.trim();
    const streetName = els.streetNameInput.value.trim();
    const dateStr = els.dateInput.value.trim();
    const timeStr = els.timeInput.value.trim();
    const lighting = els.lightingSelect.value;
    const weather = els.weatherSelect.value;
    const direction = els.directionSelect.value;
    const frameStep = parseInt(els.stepInput.value);
    const outputDir = els.outputDirInput.value.trim();
    
    if (!videoPath) {
        alert("Vui lòng điền đường dẫn video gốc!");
        return;
    }
    
    els.startExtractBtn.disabled = true;
    els.startExtractBtn.textContent = "⏳ Đang trích xuất...";
    els.extractorStatus.innerHTML = '<div class="status-line">Khởi chạy quy trình trích xuất OpenCV...</div>';
    
    try {
        const response = await fetch('/api/extract_frames', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                video_path: videoPath,
                street_name: streetName,
                date: dateStr,
                time: timeStr,
                lighting,
                weather,
                tracking_direction: direction,
                frame_step: frameStep,
                output_dir: outputDir
            })
        });
        
        const data = await response.json();
        if (response.ok) {
            els.extractorStatus.innerHTML += `
                <div class="status-line status-success">✓ Hoàn thành trích xuất!</div>
                <div class="status-line">Đường dẫn đích: ${data.output_directory}</div>
                <div class="status-line">Tổng số ảnh đã trích: <b>${data.frames_extracted}</b></div>
                <div class="status-line">FPS video: ${data.fps.toFixed(2)} | Tổng số frame: ${data.total_frames}</div>
            `;
            // Tự động chuyển đường dẫn làm việc sang thư mục vừa trích xuất
            els.dirInput.value = data.output_directory;
            scanDirectory(data.output_directory);
            loadMetadataStats();
        } else {
            els.extractorStatus.innerHTML += `<div class="status-line status-error">❌ Lỗi: ${data.error}</div>`;
        }
    } catch (err) {
        els.extractorStatus.innerHTML += `<div class="status-line status-error">❌ Lỗi hệ thống: ${err.message}</div>`;
    } finally {
        els.startExtractBtn.disabled = false;
        els.startExtractBtn.textContent = "⚡ Bắt đầu trích xuất";
    }
}

// --- EVENTS & SHORTCUTS ---
function setupEventListeners() {
    // Xử lý thay đổi Dropdown Thư mục
    els.dirSelect.addEventListener('change', () => {
        if (els.dirSelect.value === "CUSTOM") {
            els.dirInput.style.display = "block";
            els.dirInput.value = "";
        } else {
            els.dirInput.style.display = "none";
            els.dirInput.value = els.dirSelect.value;
            scanDirectory(els.dirSelect.value);
        }
    });

    // Xử lý thay đổi Dropdown Video
    els.videoSelect.addEventListener('change', () => {
        const wrapper = document.getElementById('video-path-wrapper');
        if (els.videoSelect.value === "CUSTOM") {
            wrapper.style.display = "block";
            els.videoPathInput.value = "";
        } else {
            wrapper.style.display = "none";
            els.videoPathInput.value = els.videoSelect.value;
            
            // Hỗ trợ tự động trích xuất thông số metadata từ tên file nếu đúng chuẩn đặt tên
            // [Ten_Duong]_[Ngay]_[Gio]_[Anh_Sang]_[Thoi_Tiet].mp4
            const filename = els.videoSelect.options[els.videoSelect.selectedIndex].text.split('/').pop();
            const parts = filename.replace('.mp4', '').split('_');
            if (parts.length >= 5) {
                els.streetNameInput.value = parts[0];
                els.dateInput.value = parts[1];
                els.timeInput.value = parts[2];
                els.lightingSelect.value = parts[3];
                els.weatherSelect.value = parts[4];
            }
        }
    });

    // Xử lý thay đổi Dropdown Thư mục xuất ảnh (Video Extractor)
    els.outputDirSelect.addEventListener('change', () => {
        if (els.outputDirSelect.value === "CUSTOM") {
            els.outputDirInput.style.display = "block";
            els.outputDirInput.value = "";
        } else {
            els.outputDirInput.style.display = "none";
            els.outputDirInput.value = els.outputDirSelect.value;
        }
    });

    // Xử lý thay đổi Dropdown Thư mục gán nhãn tự động (Auto-Label)
    if (els.autolabelDirSelect) {
        els.autolabelDirSelect.addEventListener('change', () => {
            if (els.autolabelDirSelect.value === "CUSTOM") {
                els.autolabelDirInput.style.display = "block";
                els.autolabelDirInput.value = "";
            } else {
                els.autolabelDirInput.style.display = "none";
                els.autolabelDirInput.value = els.autolabelDirSelect.value;
            }
        });
    }

    // Slider conf & iou updates
    if (els.autolabelConfRange) {
        els.autolabelConfRange.addEventListener('input', () => {
            els.autolabelConfVal.textContent = els.autolabelConfRange.value;
        });
    }
    if (els.autolabelIouRange) {
        els.autolabelIouRange.addEventListener('input', () => {
            els.autolabelIouVal.textContent = els.autolabelIouRange.value;
        });
    }

    // Sự kiện khi nhấn Duyệt thư mục ảnh cục bộ (Mở Web Explorer)
    els.btnBrowseDir.addEventListener('click', () => {
        openExplorer('dir');
    });

    // Sự kiện khi nhấn Duyệt tệp video cục bộ (Mở Web Explorer)
    els.btnBrowseVideo.addEventListener('click', () => {
        openExplorer('video');
    });

    // Sự kiện khi nhấn Duyệt thư mục xuất ảnh của video (Mở Web Explorer)
    els.btnBrowseOutputDir.addEventListener('click', () => {
        openExplorer('output_dir');
    });

    // Sự kiện khi nhấn Duyệt thư mục gán nhãn tự động (Mở Web Explorer)
    if (els.btnBrowseAutolabelDir) {
        els.btnBrowseAutolabelDir.addEventListener('click', () => {
            openExplorer('autolabel_dir');
        });
    }

    // Sự kiện cho cửa sổ duyệt file
    els.closeExplorerBtn.addEventListener('click', closeExplorer);
    els.explorerParentBtn.addEventListener('click', () => {
        if (state.explorer.parentPath) {
            loadExplorerPath(state.explorer.parentPath);
        }
    });
    els.explorerSelectBtn.addEventListener('click', confirmExplorerSelection);

    els.scanDirBtn.addEventListener('click', () => {
        scanDirectory(els.dirInput.value.trim());
    });
    
    els.refreshFilesBtn.addEventListener('click', async () => {
        await fetchFolders();
        await fetchVideos();
        scanDirectory(els.dirInput.value.trim());
    });
    
    els.btnPrev.addEventListener('click', () => {
        if (state.currentImageIndex > 0) loadImage(state.currentImageIndex - 1);
    });
    
    els.btnNext.addEventListener('click', () => {
        if (state.currentImageIndex < state.images.length - 1) loadImage(state.currentImageIndex + 1);
    });
    
    // New: Run model button click
    els.runModelBtn.addEventListener('click', runModelOnCurrentImage);
    
    els.clearAllBtn.addEventListener('click', () => {
        if (confirm("Bạn có chắc chắn muốn xóa toàn bộ BBox của ảnh hiện tại?")) {
            state.annotations = [];
            state.selectedAnnIndex = -1;
            renderBBoxList();
            draw();
        }
    });
    
    els.saveAnnotationBtn.addEventListener('click', saveAnnotations);
    
    els.cropSelectedBtn.addEventListener('click', cropSelected);
    els.btnToggleBBox.addEventListener('click', toggleBBoxSelectMode);
    els.startExtractBtn.addEventListener('click', startFrameExtraction);
    els.refreshStatsBtn.addEventListener('click', loadMetadataStats);
    
    if (els.startAutolabelBtn) {
        els.startAutolabelBtn.addEventListener('click', startAutoLabeling);
    }
}

function setupShortcuts() {
    document.addEventListener('keydown', (e) => {
        // Tránh bắt phím khi đang nhập liệu trong form
        if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT') {
            return;
        }
        
        const key = e.key.toLowerCase();
        
        // Phím 1-9 chọn các lớp Xe_01 đến Xe_09, phím 0 chọn Xe_10
        if (key >= '1' && key <= '9') {
            const idx = parseInt(key) - 1;
            if (idx < state.classes.length) {
                selectClass(state.classes[idx].id);
            }
        } else if (key === '0') {
            if (state.classes.length >= 10) {
                selectClass(state.classes[9].id);
            }
        }
        
        if (key === 'x') {
            if (e.repeat) return;
            state.isXPressed = !state.isXPressed;
            draw();
            return;
        }
        
        switch (key) {
            case 'm': // Phím M: Xe máy (Xe_13, class_id 12)
                selectClass(12);
                break;
            case 'n': // Phím N: Xe đạp (Xe_14, class_id 13)
                selectClass(13);
                break;
            case 'b': // Phím B: Xe container số 11 (Xe_11, class_id 10)
                selectClass(10);
                break;
            case 'a': // Phím A: Lùi ảnh
                if (state.currentImageIndex > 0) loadImage(state.currentImageIndex - 1);
                break;
            case 'd': // Phím D: Tiến ảnh
                if (state.currentImageIndex < state.images.length - 1) loadImage(state.currentImageIndex + 1);
                break;
            case 's': // Phím S: Lưu nhãn
                saveAnnotations();
                break;
            case 'c': // Phím C: Cắt ảnh
                cropSelected();
                break;
            case 'q': // Phím Q: Bật/Tắt Chọn BBox
                toggleBBoxSelectMode();
                break;
            case 'r': // Phím R: Chạy mô hình
                runModelOnCurrentImage();
                break;
            case 'delete':
            case 'backspace': // Xóa bbox được chọn
                if (state.selectedAnnIndex !== -1) {
                    deleteBBox(state.selectedAnnIndex);
                }
                break;
        }
    });
}

// --- WEB FILE EXPLORER CONTROLLER ---
function openExplorer(targetField) {
    state.explorer.targetField = targetField;
    state.explorer.selectedPath = '';
    state.explorer.selectedIsDir = false;
    els.explorerModal.classList.remove('hidden');
    
    // Khởi đầu từ đường dẫn hiện tại trong input hoặc mặc định
    let startPath = '';
    if (targetField === 'dir') {
        startPath = els.dirInput.value.trim();
    } else if (targetField === 'output_dir') {
        startPath = els.outputDirInput.value.trim();
    } else {
        startPath = els.videoPathInput.value.trim();
        // Nếu là tệp tin, lấy thư mục chứa tệp đó
        if (startPath && !startPath.endsWith('/')) {
            const idx = startPath.lastIndexOf('/');
            startPath = idx !== -1 ? startPath.substring(0, idx) : '';
        }
    }
    
    loadExplorerPath(startPath);
}

function closeExplorer() {
    els.explorerModal.classList.add('hidden');
}

async function loadExplorerPath(path) {
    els.explorerCurrentPath.textContent = "Đang tải...";
    els.explorerList.innerHTML = '<li>Đang đọc hệ thống...</li>';
    
    try {
        const response = await fetch('/api/explore', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ path })
        });
        
        if (!response.ok) {
            throw new Error("Lỗi mạng khi tải thư mục");
        }
        
        const data = await response.json();
        state.explorer.currentPath = data.current_path;
        state.explorer.parentPath = data.parent_path;
        
        els.explorerCurrentPath.textContent = data.current_path;
        els.explorerList.innerHTML = '';
        
        if (data.items.length === 0) {
            els.explorerList.innerHTML = '<li class="empty-state">Thư mục trống</li>';
            return;
        }
        
        data.items.forEach(item => {
            const li = document.createElement('li');
            li.className = 'explorer-item';
            li.dataset.path = item.path;
            li.dataset.isdir = item.is_dir;
            
            const icon = item.is_dir ? '📁' : (item.name.toLowerCase().endsWith('.mp4') ? '🎥' : '📄');
            li.innerHTML = `
                <span class="explorer-icon">${icon}</span>
                <span class="explorer-name">${item.name}</span>
            `;
            
            // Xử lý click chọn
            li.addEventListener('click', () => {
                const activeItems = els.explorerList.querySelectorAll('.explorer-item');
                activeItems.forEach(el => el.classList.remove('selected'));
                li.classList.add('selected');
                
                state.explorer.selectedPath = item.path;
                state.explorer.selectedIsDir = item.is_dir;
            });
            
            // Xử lý double click để vào thư mục
            if (item.is_dir) {
                li.addEventListener('dblclick', () => {
                    loadExplorerPath(item.path);
                });
            }
            
            els.explorerList.appendChild(li);
        });
    } catch (err) {
        console.error(err);
        els.explorerCurrentPath.textContent = "Lỗi khi đọc đường dẫn";
        els.explorerList.innerHTML = `<li class="empty-state error-msg">❌ Lỗi: ${err.message}</li>`;
    }
}

function confirmExplorerSelection() {
    let finalPath = state.explorer.selectedPath;
    
    // Nếu chọn thư mục nhưng người dùng không click vào item nào cụ thể, 
    // ta lấy chính thư mục hiện tại đang hiển thị
    if ((state.explorer.targetField === 'dir' || state.explorer.targetField === 'output_dir' || state.explorer.targetField === 'autolabel_dir') && !finalPath) {
        finalPath = state.explorer.currentPath;
    }
    
    if (!finalPath) {
        alert("Vui lòng chọn một đối tượng!");
        return;
    }
    
    if (state.explorer.targetField === 'dir') {
        els.dirSelect.value = "CUSTOM";
        els.dirInput.style.display = "block";
        els.dirInput.value = finalPath;
        scanDirectory(finalPath);
    } else if (state.explorer.targetField === 'output_dir') {
        els.outputDirSelect.value = "CUSTOM";
        els.outputDirInput.style.display = "block";
        els.outputDirInput.value = finalPath;
    } else if (state.explorer.targetField === 'autolabel_dir') {
        els.autolabelDirSelect.value = "CUSTOM";
        els.autolabelDirInput.style.display = "block";
        els.autolabelDirInput.value = finalPath;
    } else {
        // Kiểm tra xem có chọn nhầm thư mục cho tệp video không
        if (state.explorer.selectedIsDir) {
            alert("Vui lòng chọn 1 tệp tin video (.mp4/...), không phải thư mục!");
            return;
        }
        els.videoSelect.value = "CUSTOM";
        const wrapper = document.getElementById('video-path-wrapper');
        wrapper.style.display = "block";
        els.videoPathInput.value = finalPath;
        
        // Trích xuất metadata từ tên tệp video tự động
        const filename = finalPath.split('/').pop();
        const parts = filename.replace('.mp4', '').split('_');
        if (parts.length >= 5) {
            els.streetNameInput.value = parts[0];
            els.dateInput.value = parts[1];
            els.timeInput.value = parts[2];
            els.lightingSelect.value = parts[3];
            els.weatherSelect.value = parts[4];
        }
    }
    
    closeExplorer();
}

async function fetchImageMetadata(imagePath) {
    try {
        const response = await fetch('/api/image_metadata', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ image_path: imagePath })
        });
        const data = await response.json();
        if (data.metadata) {
            const m = data.metadata;
            els.currentImageMeta.innerHTML = '';
            
            const badges = [
                { label: 'Đường', val: m.street_name, bg: 'var(--accent-color)' },
                { label: 'Ánh sáng', val: m.lighting, bg: m.lighting === 'DAY' ? '#e67e22' : m.lighting === 'NIGHT' ? '#9b59b6' : '#f1c40f' },
                { label: 'Thời tiết', val: m.weather, bg: m.weather === 'SUNNY' ? '#2ecc71' : '#3498db' },
                { label: 'Hướng xe', val: m.tracking_direction, bg: '#e74c3c' },
                { label: 'Góc Cam', val: m.camera_angle, bg: '#34495e' },
                { label: 'Cỡ Xe', val: m.vehicle_size, bg: '#16a085' }
            ];
            
            badges.forEach(b => {
                const badge = document.createElement('span');
                badge.style.cssText = `background-color: ${b.bg}; color: white; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;`;
                badge.textContent = `${b.label}: ${b.val}`;
                els.currentImageMeta.appendChild(badge);
            });
        } else {
            els.currentImageMeta.innerHTML = '<span style="font-size: 11px; color: var(--text-muted);">Không có metadata</span>';
        }
    } catch (err) {
        console.error("Lỗi khi tải metadata ảnh:", err);
        els.currentImageMeta.innerHTML = '';
    }
}

async function loadMetadataStats() {
    try {
        const currentDir = els.dirInput.value ? els.dirInput.value.trim() : '';
        const response = await fetch(`/api/metadata_stats?directory=${encodeURIComponent(currentDir)}`);
        const stats = await response.json();
        
        if (stats.error) {
            els.statsContent.innerHTML = `<div class="status-line status-error">❌ ${stats.error}</div>`;
            return;
        }
        
        let html = `
            <div style="font-size: 13px; margin-bottom: 8px; color: var(--text-muted);">
                Tổng số ảnh đã trích xuất: <strong style="color: var(--text-main); font-size: 14px;">${stats.total_images}</strong> ảnh
            </div>
            
            <div style="margin-top: 12px;">
                <span style="font-size: 12px; font-weight: 600; color: var(--text-muted); display: block; margin-bottom: 6px;">Phân bổ theo hướng xe chạy (Viewpoints):</span>
                <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;">
        `;
        
        const directions = ["D", "T", "N", "B", "DB", "DN", "TN", "TB"];
        const dirNames = {
            "D": "Đông", "T": "Tây", "N": "Nam", "B": "Bắc",
            "DB": "Đông Bắc", "DN": "Đông Nam", "TN": "Tây Nam", "TB": "Tây Bắc"
        };
        
        directions.forEach(d => {
            const count = stats.directions[d] || 0;
            const percentage = stats.total_images > 0 ? ((count / stats.total_images) * 100).toFixed(0) : 0;
            
            html += `
                <div style="background-color: rgba(255,255,255,0.03); border: 1px solid var(--border-color); padding: 8px; border-radius: 4px; text-align: center;">
                    <div style="font-weight: bold; color: var(--accent-color); font-size: 13px;">${d}</div>
                    <div style="font-size: 10px; color: var(--text-muted); margin: 2px 0;">${dirNames[d]}</div>
                    <div style="font-size: 12px; font-weight: 600; color: var(--text-main);">${count} <span style="font-size: 9px; font-weight: normal; color: var(--text-muted);">(${percentage}%)</span></div>
                </div>
            `;
        });
        
        html += `
                </div>
            </div>
            
            <div style="margin-top: 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <div>
                    <span style="font-size: 12px; font-weight: 600; color: var(--text-muted); display: block; margin-bottom: 4px;">Ánh sáng (Lighting):</span>
                    <ul style="list-style: none; padding: 0; margin: 0; font-size: 12px; color: var(--text-muted);">
                        <li>☀️ DAY (Sáng): <strong style="color: var(--text-main);">${stats.lighting.DAY || 0}</strong></li>
                        <li>🌙 NIGHT (Tối): <strong style="color: var(--text-main);">${stats.lighting.NIGHT || 0}</strong></li>
                        <li>🌆 DUSK/DAWN (Nhập nhoạng): <strong style="color: var(--text-main);">${stats.lighting.DUSK_DAWN || 0}</strong></li>
                    </ul>
                </div>
                <div>
                    <span style="font-size: 12px; font-weight: 600; color: var(--text-muted); display: block; margin-bottom: 4px;">Thời tiết (Weather):</span>
                    <ul style="list-style: none; padding: 0; margin: 0; font-size: 12px; color: var(--text-muted);">
                        <li>☀️ SUNNY (Khô ráo): <strong style="color: var(--text-main);">${stats.weather.SUNNY || 0}</strong></li>
                        <li>🌧️ RAINY (Mưa/Ướt): <strong style="color: var(--text-main);">${stats.weather.RAINY || 0}</strong></li>
                    </ul>
                </div>
            </div>
        `;
        
        els.statsContent.innerHTML = html;
        
    } catch (err) {
        console.error("Lỗi khi load thống kê:", err);
        els.statsContent.innerHTML = `<div class="status-line status-error">❌ Lỗi kết nối stats API</div>`;
    }
}

// --- AUTO LABEL MOTORBIKES ---
async function startAutoLabeling() {
    let targetDir = els.autolabelDirSelect.value;
    if (targetDir === 'CUSTOM' || !targetDir) {
        targetDir = els.autolabelDirInput.value.trim();
    }
    if (!targetDir) {
        alert("Vui lòng chọn hoặc nhập đường dẫn thư mục chứa ảnh!");
        return;
    }
    
    const modelName = els.autolabelModelSelect.value || 'best_LMN.pt';
    const targetClassVal = els.autolabelTargetClass.value;
    const targetClasses = targetClassVal === 'all' ? [] : [parseInt(targetClassVal)];
    const conf = parseFloat(els.autolabelConfRange.value);
    const iou = parseFloat(els.autolabelIouRange.value);
    const mode = els.autolabelModeSelect.value;
    const recursive = els.autolabelRecursiveCheck.checked;
    
    els.startAutolabelBtn.disabled = true;
    els.startAutolabelBtn.textContent = '⌛ Đang chạy mô hình tự động gán nhãn...';
    
    els.autolabelStatus.innerHTML = `
        <div class="status-line status-info">
            ⏳ Đang tiến hành quét và chạy mô hình YOLO gán nhãn cho các ảnh trong thư mục...
            <div class="progress-bar-container">
                <div class="progress-bar-fill" style="width: 100%;"></div>
            </div>
        </div>
    `;
    
    try {
        const response = await fetch('/api/auto_label_folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                directory: targetDir,
                model_name: modelName,
                target_classes: targetClasses,
                conf: conf,
                iou: iou,
                mode: mode,
                recursive: recursive
            })
        });
        
        const res = await response.json();
        
        if (res.error) {
            els.autolabelStatus.innerHTML = `<div class="status-line status-error">❌ ${res.error}</div>`;
            return;
        }
        
        els.autolabelStatus.innerHTML = `
            <div class="status-line status-success" style="padding: 16px; border-radius: var(--radius-md); background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3);">
                <h4 style="margin: 0 0 8px 0; color: #10b981; font-size: 16px;">✅ Gán nhãn tự động hoàn tất thành công!</h4>
                <ul style="margin-left: 20px; font-size: 13px; color: var(--text-main); line-height: 1.6;">
                    <li><strong>Tổng số ảnh quét được:</strong> ${res.total_images} ảnh</li>
                    <li><strong>Số ảnh đã xử lý:</strong> ${res.processed_images} ảnh</li>
                    <li><strong>Số ảnh đã bỏ qua (đã có nhãn):</strong> ${res.skipped_images} ảnh</li>
                    <li><strong>Số xe máy/xe điện nhận diện được:</strong> <span style="color: #f43f5e; font-weight: bold; font-size: 14px;">${res.total_motorbikes}</span> xe</li>
                    <li><strong>Số file nhãn (.txt) đã lưu:</strong> ${res.labels_saved} file</li>
                </ul>
            </div>
        `;
        
        if (res.previews && res.previews.length > 0) {
            els.autolabelGalleryContainer.classList.remove('hidden');
            els.galleryCounter.textContent = `${res.previews.length} ảnh xem trước`;
            renderAutoLabelPreviews(res.previews, targetDir);
        } else {
            els.autolabelGalleryContainer.classList.add('hidden');
        }
    } catch (err) {
        console.error("Lỗi gán nhãn tự động:", err);
        els.autolabelStatus.innerHTML = `<div class="status-line status-error">❌ Lỗi kết nối hệ thống: ${err.message}</div>`;
    } finally {
        els.startAutolabelBtn.disabled = false;
        els.startAutolabelBtn.textContent = '🚀 Bắt đầu Tự động Gán Nhãn Xe Máy';
    }
}

function renderAutoLabelPreviews(previews, targetDir) {
    els.autolabelGalleryGrid.innerHTML = '';
    
    previews.forEach(item => {
        const card = document.createElement('div');
        card.className = 'preview-card';
        
        const canvasWrapper = document.createElement('div');
        canvasWrapper.className = 'preview-card-canvas-wrapper';
        
        const canvas = document.createElement('canvas');
        canvasWrapper.appendChild(canvas);
        
        const info = document.createElement('div');
        info.className = 'preview-card-info';
        info.innerHTML = `
            <div class="preview-card-title" title="${item.name}">${item.name}</div>
            <div class="preview-card-meta">
                <span class="preview-badge-mb">🛵 ${item.motorbike_count} Xe máy</span>
                <span>📦 ${item.total_boxes} BBox</span>
            </div>
        `;
        
        card.appendChild(canvasWrapper);
        card.appendChild(info);
        
        // Load image into canvas thumbnail
        const img = new Image();
        img.src = `/api/get_image?path=${encodeURIComponent(item.abs_path)}`;
        img.onload = () => {
            const aspect = img.naturalWidth / img.naturalHeight;
            canvas.width = 220;
            canvas.height = 220 / aspect;
            
            const cCtx = canvas.getContext('2d');
            cCtx.drawImage(img, 0, 0, canvas.width, canvas.height);
            
            // Draw BBoxes
            item.annotations.forEach(ann => {
                const color = state.classColors[ann.class_id % state.classColors.length] || '#f43f5e';
                const w = ann.width * canvas.width;
                const h = ann.height * canvas.height;
                const x = (ann.x_center - ann.width / 2) * canvas.width;
                const y = (ann.y_center - ann.height / 2) * canvas.height;
                
                cCtx.strokeStyle = color;
                cCtx.lineWidth = 1.5;
                cCtx.strokeRect(x, y, w, h);
            });
        };
        
        // Click thumbnail -> Switch to Tab 1 and load image
        card.addEventListener('click', async () => {
            // Switch tab
            els.tabs.forEach(t => t.classList.remove('active'));
            els.tabContents.forEach(tc => tc.classList.remove('active'));
            
            const tabBtn1 = document.querySelector('.tab-btn[data-tab="labeling-tab"]');
            if (tabBtn1) tabBtn1.classList.add('active');
            const tabContent1 = document.getElementById('labeling-tab');
            if (tabContent1) tabContent1.classList.add('active');
            
            // Set directory input and scan
            els.dirSelect.value = "CUSTOM";
            els.dirInput.style.display = "block";
            els.dirInput.value = targetDir;
            await scanDirectory(targetDir);
            
            const targetIdx = state.images.findIndex(i => i.abs_path === item.abs_path);
            if (targetIdx !== -1) {
                loadImage(targetIdx);
            }
        });
        
        els.autolabelGalleryGrid.appendChild(card);
    });
}


