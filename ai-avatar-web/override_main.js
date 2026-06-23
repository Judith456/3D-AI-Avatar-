// override_main.js - FIXED: Single control bar, top nav in avatar section
import * as THREE from 'three';
import { VRMUtils } from '@pixiv/three-vrm';

// ==========================================
// 1. INTERCEPT THREE.JS & VRM
// ==========================================
const origObject3DAdd = THREE.Object3D.prototype.add;
THREE.Object3D.prototype.add = function(obj) {
    if (obj.isCamera) window.__myCamera = obj;
    if (obj.type === 'Scene') window.__myScene = obj;
    return origObject3DAdd.call(this, obj);
};

const origRotateVRM0 = VRMUtils.rotateVRM0;
VRMUtils.rotateVRM0 = function(vrm) {
    window.__myVRM = vrm;
    window.__myVRMScene = vrm.scene;
    return origRotateVRM0.call(this, vrm);
};

const origDecode = AudioContext.prototype.decodeAudioData;
AudioContext.prototype.decodeAudioData = function(arrayBuffer) {
    const silentBuffer = this.createBuffer(1, this.sampleRate, this.sampleRate);
    return Promise.resolve(silentBuffer);
};

// ==========================================
// 2. INJECT CSS
// ==========================================
const injectedStyles = `
    /* HIDE ORIGINAL TOP NAV AND CONTROLS */
    .mode-switcher { display: none !important; }
    .controls-bar { display: none !important; }

    /* AVATAR SECTION - Top Nav relocated here */
    #avatar-section-nav {
        position: absolute;
        top: 12px;
        left: 12px;
        right: 12px;
        z-index: 100;
        display: flex;
        gap: 6px;
        padding: 6px 10px;
        background: rgba(0,0,0,0.5);
        backdrop-filter: blur(10px);
        border-radius: 8px;
        border: 1px solid rgba(255,255,255,0.1);
    }
    #avatar-section-nav .mode-btn {
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 500;
        border-radius: 6px;
        border: none;
        background: rgba(255,255,255,0.1);
        color: white;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.2s;
    }
    #avatar-section-nav .mode-btn:hover {
        background: rgba(255,255,255,0.2);
    }
    #avatar-section-nav .mode-btn.active {
        background: #007bff;
        color: white;
    }

    /* RESPONSE AREA */
    #responseArea {
        flex: 1;
        overflow-y: auto;
        padding: 15px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        background: rgba(0,0,0,0.2);
        border-radius: 10px;
        margin-bottom: 10px;
    }
    #responseArea .msg-user {
        align-self: flex-end;
        background: #007bff;
        color: white;
        padding: 8px 12px;
        border-radius: 12px;
        max-width: 80%;
    }
    #responseArea .msg-avatar {
        align-self: flex-start;
        background: rgba(255,255,255,0.1);
        color: white;
        padding: 8px 12px;
        border-radius: 12px;
        max-width: 80%;
    }
    #responseArea .text-en { font-weight: 500; }
    #responseArea .text-ja { font-size: 0.9em; opacity: 0.8; margin-top: 4px; }

    /* MODAL */
    .modal { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.8); z-index: 9999; align-items: center; justify-content: center; }
    .modal.active { display: flex; }
    .modal-content { background: #1a1a2e; padding: 20px; border-radius: 12px; width: 90%; max-width: 500px; color: white; position: relative; }
    .modal .close { position: absolute; top: 10px; right: 15px; font-size: 24px; cursor: pointer; }
    .material-item { background: rgba(255,255,255,0.05); padding: 10px; border-radius: 8px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }

    /* FULL-WIDTH BOTTOM CONTROL BAR - 2 ROWS */
    #full-width-control-bar {
        position: fixed;
        bottom: 0;
        left: 0;
        right: 0;
        z-index: 1000;
        background: rgba(10, 10, 30, 0.9);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border-top: 1px solid rgba(255,255,255,0.1);
        padding: 10px 16px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }
    #full-width-control-bar .control-row {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
    }
    #full-width-control-bar select,
    #full-width-control-bar input[type="text"] {
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid rgba(255,255,255,0.2);
        background: rgba(255,255,255,0.1);
        color: white;
        font-size: 13px;
        outline: none;
    }
    #full-width-control-bar select:focus,
    #full-width-control-bar input[type="text"]:focus {
        border-color: #7c6aff;
    }
    #full-width-control-bar input[type="text"] {
        flex: 1;
        min-width: 150px;
    }
    #full-width-control-bar button {
        padding: 8px 12px;
        border-radius: 8px;
        border: none;
        cursor: pointer;
        font-size: 13px;
        font-weight: 500;
        transition: all 0.2s;
    }
    #full-width-control-bar .control-btn {
        background: rgba(255,255,255,0.15);
        color: white;
    }
    #full-width-control-bar .control-btn:hover {
        background: rgba(255,255,255,0.25);
    }
    #full-width-control-bar .control-btn.active {
        background: rgba(124, 106, 255, 0.4);
    }
    #full-width-control-bar #speakBtnBottom {
        background: #007bff;
        color: white;
        font-weight: 600;
    }
    #full-width-control-bar #speakBtnBottom:hover {
        background: #0069d9;
    }
    #full-width-control-bar #recordBtnBottom.recording {
        background: #dc3545 !important;
        color: white !important;
    }

    /* Adjust chat wrapper to not overlap with new control bar */
    #chat-wrapper {
        padding-bottom: 110px !important;
    }

    /* Avatar container needs relative positioning for the nav */
    #avatarMode {
        position: relative;
    }

    @media (max-width: 768px) {
        #avatar-section-nav {
            padding: 4px 6px;
            gap: 4px;
        }
        #avatar-section-nav .mode-btn {
            padding: 5px 8px;
            font-size: 11px;
        }
        #full-width-control-bar {
            padding: 8px 10px;
        }
        #full-width-control-bar select,
        #full-width-control-bar input[type="text"],
        #full-width-control-bar button {
            padding: 6px 8px;
            font-size: 12px;
        }
        #chat-wrapper {
            padding-bottom: 130px !important;
        }
    }
`;
const styleSheet = document.createElement('style');
styleSheet.textContent = injectedStyles;
document.head.appendChild(styleSheet);

// ==========================================
// 3. INJECT UI & BUTTONS
// ==========================================
function injectUI() {
    // 1. Inject Top Nav into Avatar Section (not the original mode-switcher)
    const avatarMode = document.getElementById('avatarMode');
    if (avatarMode && !document.getElementById('avatar-section-nav')) {
        const nav = document.createElement('div');
        nav.id = 'avatar-section-nav';
        
        const homeBtn = document.createElement('button');
        homeBtn.className = 'mode-btn';
        homeBtn.innerHTML = '🏠 Home';
        homeBtn.addEventListener('click', () => {
            if (window.showCoverPage) window.showCoverPage();
        });

        const resetBtn = document.createElement('button');
        resetBtn.className = 'mode-btn';
        resetBtn.innerHTML = '🔄 Reset';
        resetBtn.addEventListener('click', () => {
            const chatContainer = document.getElementById('chat-container');
            const responseArea = document.getElementById('responseArea');
            if (chatContainer) chatContainer.innerHTML = '';
            if (responseArea) responseArea.innerHTML = '';
            
            const userInput = document.getElementById('userInput');
            const userInputBottom = document.getElementById('userInputBottom');
            if (userInput) userInput.value = '';
            if (userInputBottom) userInputBottom.value = '';
            
            if (window.conversation_history) window.conversation_history = [];
            console.log('🔄 Interface and history reset.');
        });

        const avatarChatBtn = document.createElement('button');
        avatarChatBtn.className = 'mode-btn active';
        avatarChatBtn.innerHTML = ' Avatar Chat';
        avatarChatBtn.addEventListener('click', () => {
            document.getElementById('avatarModeBtn')?.click();
            avatarChatBtn.classList.add('active');
            document.getElementById('liveCommBtn')?.classList.remove('active');
        });

        const liveCommBtn = document.createElement('button');
        liveCommBtn.id = 'liveCommBtn';
        liveCommBtn.className = 'mode-btn';
        liveCommBtn.innerHTML = '📹 Live Communication';
        liveCommBtn.addEventListener('click', () => {
            document.getElementById('liveModeBtn')?.click();
            liveCommBtn.classList.add('active');
            avatarChatBtn.classList.remove('active');
        });

        nav.appendChild(homeBtn);
        nav.appendChild(resetBtn);
        nav.appendChild(avatarChatBtn);
        nav.appendChild(liveCommBtn);
        avatarMode.insertBefore(nav, avatarMode.firstChild);
    }

    // 2. Inject Response Area
    const chatWrapper = document.getElementById('chat-wrapper');
    if (chatWrapper && !document.getElementById('responseArea')) {
        const responseArea = document.createElement('div');
        responseArea.id = 'responseArea';
        chatWrapper.insertBefore(responseArea, chatWrapper.firstChild);
        const chatContainer = document.getElementById('chat-container');
        if (chatContainer) chatContainer.style.display = 'none';
    }

    // 3. Create Full-Width Bottom Control Bar (2 ROWS ONLY)
    if (!document.getElementById('full-width-control-bar')) {
        const controlBar = document.createElement('div');
        controlBar.id = 'full-width-control-bar';
        
        // ROW 1: Dropdowns + Text Input + Send + Small Actions
        const row1 = document.createElement('div');
        row1.className = 'control-row';
        
        // ROW 2: Toggle buttons (Audio, Text, Upload, Materials)
        const row2 = document.createElement('div');
        row2.className = 'control-row';
        
        controlBar.appendChild(row1);
        controlBar.appendChild(row2);
        document.body.appendChild(controlBar);

        // === ROW 1 CONTENT ===
        const langSelect = document.createElement('select');
        langSelect.id = 'languageSelect';
        langSelect.innerHTML = '<option value="English">🇧 English</option><option value="Japanese">🇯🇵 Japanese</option>';
        
        const tutorModeSelect = document.createElement('select');
        tutorModeSelect.id = 'tutorModeSelect';
        tutorModeSelect.innerHTML = '<option value="general">📚 General</option><option value="language">🌍 Language Learning</option>';
        
        const learningLangSelect = document.createElement('select');
        learningLangSelect.id = 'learningLangSelect';
        learningLangSelect.innerHTML = '<option value="Japanese">🇯🇵 Japanese</option><option value="English">🇬🇧 English</option>';

        const personaSelect = document.createElement('select');
        personaSelect.id = 'personaSelectBottom';
        personaSelect.innerHTML = '<option value="Tutor">👨‍🏫 Tutor</option><option value="Business">💼 Business</option><option value="Casual">😎 Casual</option>';

        const userInput = document.createElement('input');
        userInput.type = 'text';
        userInput.id = 'userInputBottom';
        userInput.placeholder = 'Type here...';
        
        const speakBtn = document.createElement('button');
        speakBtn.id = 'speakBtnBottom';
        speakBtn.innerText = 'Send';
        
        const recordBtn = document.createElement('button');
        recordBtn.id = 'recordBtnBottom';
        recordBtn.className = 'control-btn';
        recordBtn.innerText = '🎙️';
        recordBtn.title = 'Record Voice';
        
        const imageUploadBtn = document.createElement('button');
        imageUploadBtn.id = 'imageUploadBtnBottom';
        imageUploadBtn.className = 'control-btn';
        imageUploadBtn.innerText = '🖼️';
        imageUploadBtn.title = 'Upload Image';

        row1.appendChild(langSelect);
        row1.appendChild(tutorModeSelect);
        row1.appendChild(learningLangSelect);
        row1.appendChild(personaSelect);
        row1.appendChild(userInput);
        row1.appendChild(speakBtn);
        row1.appendChild(recordBtn);
        row1.appendChild(imageUploadBtn);

        // === ROW 2 CONTENT ===
        const audioToggle = document.createElement('button');
        audioToggle.id = 'audioToggleBtn';
        audioToggle.className = 'control-btn active';
        audioToggle.innerText = '🔊 Audio';
        
        const textToggle = document.createElement('button');
        textToggle.id = 'textToggleBtn';
        textToggle.className = 'control-btn active';
        textToggle.innerText = '📝 Text';
        
        const materialUploadBtn = document.createElement('button');
        materialUploadBtn.id = 'materialUploadBtn';
        materialUploadBtn.className = 'control-btn';
        materialUploadBtn.innerText = '📚 Upload';
        
        const viewMaterialsBtn = document.createElement('button');
        viewMaterialsBtn.id = 'viewMaterialsBtn';
        viewMaterialsBtn.className = 'control-btn';
        viewMaterialsBtn.innerText = ' Materials';

        row2.appendChild(audioToggle);
        row2.appendChild(textToggle);
        row2.appendChild(materialUploadBtn);
        row2.appendChild(viewMaterialsBtn);

        // Hidden file inputs
        const imageFileInput = document.createElement('input');
        imageFileInput.type = 'file';
        imageFileInput.id = 'imageFileBottom';
        imageFileInput.accept = 'image/*';
        imageFileInput.style.display = 'none';
        
        const materialFileInput = document.createElement('input');
        materialFileInput.type = 'file';
        materialFileInput.id = 'materialFile';
        materialFileInput.multiple = true;
        materialFileInput.style.display = 'none';
        materialFileInput.accept = '.pdf,.txt,.doc,.docx,.md';

        document.body.appendChild(imageFileInput);
        document.body.appendChild(materialFileInput);
    }

    // 4. Inject Materials Modal
    if (!document.getElementById('materialsModal')) {
        const modal = document.createElement('div');
        modal.id = 'materialsModal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content">
                <span id="materialsClose" class="close">&times;</span>
                <h2>Uploaded Materials</h2>
                <div id="materialsList"></div>
                <button id="clearAllMaterialsBtn" class="control-btn danger" style="margin-top:15px;">Clear All</button>
            </div>
        `;
        document.body.appendChild(modal);
    }
}
injectUI();

// ==========================================
// 4. INTERCEPT FETCH
// ==========================================
const originalFetch = window.fetch;
window.fetch = async function(url, options) {
    if (url === 'http://localhost:8000/ask' && options.method === 'POST') {
        const body = JSON.parse(options.body);
        body.language = document.getElementById('languageSelect')?.value || 'English';
        body.tutormode = document.getElementById('tutorModeSelect')?.value || 'general';
        body.learninglang = document.getElementById('learningLangSelect')?.value || 'Japanese';
        body.persona = document.getElementById('personaSelectBottom')?.value || document.getElementById('personaSelect')?.value || 'Tutor';
        options.body = JSON.stringify(body);
        
        const response = await originalFetch.call(this, url, options);
        const data = await response.clone().json();
        
        renderResponse(data);
        if (window.audioEnabled !== false) playAudio(data);
        
        return response;
    }
    
    if (url === 'http://localhost:8000/upload' && options.method === 'POST') {
        const response = await originalFetch.call(this, url, options);
        const data = await response.clone().json();
        if (data.error) alert(`❌ Error: ${data.error}`);
        else alert(`✅ Uploaded: ${data.filename}`);
        return response;
    }
    
    return originalFetch.call(this, url, options);
};

function renderResponse(data) {
    const responseArea = document.getElementById('responseArea');
    if (!responseArea) return;
    const avatarMsg = document.createElement('div');
    avatarMsg.className = 'msg-avatar';
    
    if (data.response_language === 'mixed' || data.text_en === data.text_ja) {
        avatarMsg.innerHTML = `<div class="text-en">🇬🇧 ${data.text_en}</div>`;
    } else {
        let html = '';
        if (data.text_en) html += `<div class="text-en">🇬🇧 ${data.text_en}</div>`;
        if (data.text_ja) html += `<div class="text-ja">🇯🇵 ${data.text_ja}</div>`;
        avatarMsg.innerHTML = html;
    }
    
    responseArea.appendChild(avatarMsg);
    responseArea.scrollTop = responseArea.scrollHeight;
}

async function playAudio(data) {
    if (data.audio_url_en) new Audio(data.audio_url_en).play();
    if (data.audio_url_ja) new Audio(data.audio_url_ja).play();
}

// ==========================================
// 5. EVENT LISTENERS FOR NEW CONTROLS
// ==========================================

// Send button (bottom bar)
document.getElementById('speakBtnBottom').addEventListener('click', () => {
    const text = document.getElementById('userInputBottom').value.trim();
    if (!text) return;
    
    const responseArea = document.getElementById('responseArea');
    const userMsg = document.createElement('div');
    userMsg.className = 'msg-user';
    userMsg.innerText = text;
    responseArea.appendChild(userMsg);
    responseArea.scrollTop = responseArea.scrollHeight;
    
    // Also update original input for compatibility
    const origInput = document.getElementById('userInput');
    if (origInput) origInput.value = text;
    
    // Trigger original send
    const origSend = document.getElementById('speakBtn');
    if (origSend) origSend.click();
    
    document.getElementById('userInputBottom').value = '';
});

// Enter key to send
document.getElementById('userInputBottom').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        document.getElementById('speakBtnBottom').click();
    }
});

// Audio toggle
window.audioEnabled = true;
document.getElementById('audioToggleBtn').addEventListener('click', (e) => {
    window.audioEnabled = !window.audioEnabled;
    e.target.innerText = window.audioEnabled ? '🔊 Audio' : '🔇 Muted';
    e.target.classList.toggle('active', window.audioEnabled);
});

// Text toggle
document.getElementById('textToggleBtn').addEventListener('click', (e) => {
    const ra = document.getElementById('responseArea');
    const isHidden = ra.style.display === 'none';
    ra.style.display = isHidden ? 'flex' : 'none';
    e.target.innerText = isHidden ? '📝 Text' : '📝 Hidden';
    e.target.classList.toggle('active', isHidden);
});

// Image upload
document.getElementById('imageUploadBtnBottom').addEventListener('click', () => {
    document.getElementById('imageFileBottom').click();
});

document.getElementById('imageFileBottom').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (ev) => {
            document.getElementById('uploaded-face').src = ev.target.result;
            const mode2dBtn = document.getElementById('mode2dBtn');
            if (mode2dBtn) mode2dBtn.click();
        };
        reader.readAsDataURL(file);
    }
});

// Materials
document.getElementById('materialUploadBtn').addEventListener('click', () => document.getElementById('materialFile').click());
document.getElementById('materialFile').addEventListener('change', async (e) => {
    for (const file of e.target.files) {
        const formData = new FormData();
        formData.append('file', file);
        await fetch('http://localhost:8000/upload', { method: 'POST', body: formData });
    }
});
document.getElementById('viewMaterialsBtn').addEventListener('click', async () => {
    const res = await fetch('http://localhost:8000/materials');
    const data = await res.json();
    document.getElementById('materialsList').innerHTML = data.materials.map((m, i) => `
        <div class="material-item">
            <span>${m.name} (${m.char_count} chars)</span>
            <button onclick="deleteMaterial(${i})">️</button>
        </div>
    `).join('');
    document.getElementById('materialsModal').classList.add('active');
});
document.getElementById('materialsClose').addEventListener('click', () => document.getElementById('materialsModal').classList.remove('active'));
window.deleteMaterial = async (i) => {
    await fetch(`http://localhost:8000/materials/${i}`, { method: 'DELETE' });
    document.getElementById('viewMaterialsBtn').click();
};
document.getElementById('clearAllMaterialsBtn').addEventListener('click', async () => {
    await fetch('http://localhost:8000/materials', { method: 'DELETE' });
    document.getElementById('viewMaterialsBtn').click();
});

// Sync persona selection between top and bottom
document.getElementById('personaSelectBottom').addEventListener('change', (e) => {
    const origSelect = document.getElementById('personaSelect');
    if (origSelect) {
        origSelect.value = e.target.value;
        origSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
});

// ==========================================
// 6. THREE.JS LOGIC
// ==========================================
let zoomDistance = 2;
let cameraTarget = new THREE.Vector3(0, 1.2, 0);

function applyZoom(distance) {
    if (!window.__myCamera) return;
    zoomDistance = THREE.MathUtils.clamp(distance, 0.5, 6);
    const direction = new THREE.Vector3().subVectors(window.__myCamera.position, cameraTarget).normalize();
    window.__myCamera.position.copy(cameraTarget).addScaledVector(direction, zoomDistance);
    window.__myCamera.lookAt(cameraTarget);
}

const canvas = document.querySelector('#canvas-container canvas');
if (canvas) {
    canvas.style.cursor = 'grab';
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        applyZoom(zoomDistance + e.deltaY * 0.0015 * zoomDistance);
    }, { passive: false });

    let isDragging = false, lastX = 0, lastY = 0;
    canvas.addEventListener('mousedown', (e) => { isDragging = true; lastX = e.clientX; lastY = e.clientY; canvas.style.cursor = 'grabbing'; });
    window.addEventListener('mousemove', (e) => {
        if (isDragging && window.__myVRMScene) {
            const vFov = window.__myCamera.fov * Math.PI / 180;
            const factor = (2 * Math.tan(vFov / 2) * zoomDistance) / canvas.clientHeight;
            window.__myVRMScene.position.x += (e.clientX - lastX) * factor;
            window.__myVRMScene.position.y -= (e.clientY - lastY) * factor;
            lastX = e.clientX; lastY = e.clientY;
        }
    });
    window.addEventListener('mouseup', () => { isDragging = false; canvas.style.cursor = 'grab'; });
}

function updateIdleMotion(vrm, t) {
    const humanoid = vrm.humanoid;
    if (!humanoid) return;
    const breath = Math.sin(t * 1.1);
    const chest = humanoid.getNormalizedBoneNode('chest') || humanoid.getNormalizedBoneNode('spine');
    if (chest) chest.rotation.x = breath * 0.025;
    
    const lShoulder = humanoid.getRawBoneNode('leftShoulder');
    const rShoulder = humanoid.getRawBoneNode('rightShoulder');
    if (lShoulder) lShoulder.rotation.z = breath * 0.02;
    if (rShoulder) rShoulder.rotation.z = -breath * 0.02;

    const lArm = humanoid.getRawBoneNode('leftUpperArm');
    const rArm = humanoid.getRawBoneNode('rightUpperArm');
    if (lArm) lArm.rotation.x = breath * 0.015;
    if (rArm) rArm.rotation.x = breath * 0.015;

    const hips = humanoid.getNormalizedBoneNode('hips');
    if (hips) {
        hips.rotation.z = Math.sin(t * 0.4) * 0.015;
        hips.rotation.y = Math.sin(t * 0.27) * 0.02;
    }

    if (!window.__lookX) window.__lookX = 0;
    if (!window.__lookY) window.__lookY = 0;
    if (!window.__nextLook) window.__nextLook = 0;
    if (!window.__currX) window.__currX = 0;
    if (!window.__currY) window.__currY = 0;

    if (t > window.__nextLook) {
        window.__lookX = (Math.random() - 0.5) * 0.5;
        window.__lookY = (Math.random() - 0.5) * 0.25;
        window.__nextLook = t + 2.5 + Math.random() * 3;
    }
    window.__currX += (window.__lookX - window.__currX) * 0.02;
    window.__currY += (window.__lookY - window.__currY) * 0.02;

    const head = humanoid.getNormalizedBoneNode('head');
    if (head) {
        head.rotation.y = window.__currX;
        head.rotation.x = window.__currY;
        head.rotation.z = Math.sin(t * 0.18) * 0.01;
    }

    const em = vrm.expressionManager;
    if (em?.expressionMap?.lookLeft) {
        em.setValue('lookRight', Math.min(Math.max(window.__currX, 0) * 1.3, 1));
        em.setValue('lookLeft', Math.min(Math.max(-window.__currX, 0) * 1.3, 1));
        em.setValue('lookUp', Math.min(Math.max(-window.__currY, 0) * 1.3, 1));
        em.setValue('lookDown', Math.min(Math.max(window.__currY, 0) * 1.3, 1));
    }
}

function ourAnimate() {
    requestAnimationFrame(ourAnimate);
    if (window.__myVRM) updateIdleMotion(window.__myVRM, performance.now() / 1000);
}
ourAnimate();