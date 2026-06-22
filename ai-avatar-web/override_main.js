// override_main.js - FINAL VERSION WITH HOME & RESET BUTTONS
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
    #responseArea {
        flex: 1; overflow-y: auto; padding: 15px; display: flex; flex-direction: column; gap: 10px;
        background: rgba(0,0,0,0.2); border-radius: 10px; margin-bottom: 10px;
    }
    #responseArea .msg-user {
        align-self: flex-end; background: #007bff; color: white; padding: 8px 12px; border-radius: 12px; max-width: 80%;
    }
    #responseArea .msg-avatar {
        align-self: flex-start; background: rgba(255,255,255,0.1); color: white; padding: 8px 12px; border-radius: 12px; max-width: 80%;
    }
    #responseArea .text-en { font-weight: 500; }
    #responseArea .text-ja { font-size: 0.9em; opacity: 0.8; margin-top: 4px; }
    .modal { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.8); z-index: 9999; align-items: center; justify-content: center; }
    .modal.active { display: flex; }
    .modal-content { background: #1a1a2e; padding: 20px; border-radius: 12px; width: 90%; max-width: 500px; color: white; position: relative; }
    .modal .close { position: absolute; top: 10px; right: 15px; font-size: 24px; cursor: pointer; }
    .material-item { background: rgba(255,255,255,0.05); padding: 10px; border-radius: 8px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }
    
    /* Ensure buttons have a little spacing if needed */
    .mode-switcher { gap: 8px; }
`;
const styleSheet = document.createElement('style');
styleSheet.textContent = injectedStyles;
document.head.appendChild(styleSheet);

// ==========================================
// 3. INJECT UI & BUTTONS
// ==========================================
function injectUI() {
    // 1. Inject Home and Reset Buttons into the top navigation
    const modeSwitcher = document.querySelector('.mode-switcher');
    if (modeSwitcher && !document.getElementById('app-home-btn')) {
        
        // HOME BUTTON
        const homeBtn = document.createElement('button');
        homeBtn.id = 'app-home-btn';
        homeBtn.className = 'mode-btn'; 
        homeBtn.innerHTML = ' Home';
        homeBtn.addEventListener('click', () => {
            if (window.showCoverPage) window.showCoverPage();
        });

        // RESET BUTTON
        const resetBtn = document.createElement('button');
        resetBtn.id = 'app-reset-btn';
        resetBtn.className = 'mode-btn';
        resetBtn.innerHTML = '🔄 Reset';
        resetBtn.addEventListener('click', () => {
            const chatContainer = document.getElementById('chat-container');
            const responseArea = document.getElementById('responseArea');
            if (chatContainer) chatContainer.innerHTML = '';
            if (responseArea) responseArea.innerHTML = '';
            
            const userInput = document.getElementById('userInput');
            if (userInput) userInput.value = '';
            
            // Also clear the backend conversation history if it exists globally
            if (window.conversation_history) window.conversation_history = [];
            
            console.log('🔄 Interface and history reset.');
        });

        // Insert at the beginning
        modeSwitcher.insertBefore(homeBtn, modeSwitcher.firstChild);
        modeSwitcher.insertBefore(resetBtn, homeBtn.nextSibling);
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

    // 3. Inject Dropdowns and Controls
    const inputRow = document.querySelector('.input-row');
    if (inputRow) {
        const langSelect = document.createElement('select');
        langSelect.id = 'languageSelect';
        langSelect.innerHTML = '<option value="English">English</option><option value="Japanese">Japanese</option>';
        
        const tutorModeSelect = document.createElement('select');
        tutorModeSelect.id = 'tutorModeSelect';
        tutorModeSelect.innerHTML = '<option value="general">General</option><option value="language">Language</option>';
        
        const learningLangSelect = document.createElement('select');
        learningLangSelect.id = 'learningLangSelect';
        learningLangSelect.innerHTML = '<option value="Japanese">Japanese</option><option value="English">English</option>';

        const audioToggle = document.createElement('button');
        audioToggle.id = 'audioToggleBtn';
        audioToggle.innerText = '🔊';
        audioToggle.className = 'control-btn active';
        audioToggle.style.marginLeft = '5px';

        const textToggle = document.createElement('button');
        textToggle.id = 'textToggleBtn';
        textToggle.innerText = '📝';
        textToggle.className = 'control-btn active';

        const materialUploadBtn = document.createElement('button');
        materialUploadBtn.id = 'materialUploadBtn';
        materialUploadBtn.innerText = '📚';
        materialUploadBtn.className = 'control-btn';

        const viewMaterialsBtn = document.createElement('button');
        viewMaterialsBtn.id = 'viewMaterialsBtn';
        viewMaterialsBtn.innerText = '📋';
        viewMaterialsBtn.className = 'control-btn';

        const materialFileInput = document.createElement('input');
        materialFileInput.type = 'file';
        materialFileInput.id = 'materialFile';
        materialFileInput.multiple = true;
        materialFileInput.style.display = 'none';
        materialFileInput.accept = '.pdf,.txt,.doc,.docx,.md';

        inputRow.insertBefore(langSelect, inputRow.firstChild);
        inputRow.insertBefore(tutorModeSelect, langSelect.nextSibling);
        inputRow.insertBefore(learningLangSelect, tutorModeSelect.nextSibling);
        
        inputRow.appendChild(audioToggle);
        inputRow.appendChild(textToggle);
        inputRow.appendChild(materialUploadBtn);
        inputRow.appendChild(viewMaterialsBtn);
        inputRow.appendChild(materialFileInput);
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
        if (data.text_en) html += `<div class="text-en">🇧 ${data.text_en}</div>`;
        if (data.text_ja) html += `<div class="text-ja">🇯 ${data.text_ja}</div>`;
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
// 5. EVENT LISTENERS
// ==========================================
document.getElementById('speakBtn').addEventListener('click', () => {
    const text = document.getElementById('userInput').value.trim();
    if (!text) return;
    const responseArea = document.getElementById('responseArea');
    const userMsg = document.createElement('div');
    userMsg.className = 'msg-user';
    userMsg.innerText = text;
    responseArea.appendChild(userMsg);
    responseArea.scrollTop = responseArea.scrollHeight;
});

window.audioEnabled = true;
document.getElementById('audioToggleBtn').addEventListener('click', (e) => {
    window.audioEnabled = !window.audioEnabled;
    e.target.innerText = window.audioEnabled ? '🔊' : '🔇';
});

document.getElementById('textToggleBtn').addEventListener('click', (e) => {
    const ra = document.getElementById('responseArea');
    ra.style.display = ra.style.display === 'none' ? 'flex' : 'none';
});

const PERSONAS = {
    'bg-tutor': "url('images/pexels-caffeine-34283792.jpg')",
    'bg-business': "url('images/pexels-cottonbro-8453800.jpg')",
    'bg-casual': "url('images/pexels-cottonbro-cg-studio-8830979.jpg')"
};
const observer = new MutationObserver(() => {
    const body = document.body;
    let bg = null;
    if (body.classList.contains('bg-tutor')) bg = PERSONAS['bg-tutor'];
    else if (body.classList.contains('bg-business')) bg = PERSONAS['bg-business'];
    else if (body.classList.contains('bg-casual')) bg = PERSONAS['bg-casual'];
    if (bg) {
        body.style.backgroundImage = bg;
        body.style.backgroundSize = 'cover';
        body.style.backgroundPosition = 'center';
        body.style.backgroundAttachment = "fixed";
    }
});
observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });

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
            <button onclick="deleteMaterial(${i})">🗑️</button>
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