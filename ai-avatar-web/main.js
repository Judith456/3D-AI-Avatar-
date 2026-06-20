import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import './style.css'; 
import {
    connectLiveTranslation,
    disconnectLiveTranslation,
    startLiveRecording,
    stopLiveRecording,
    isCurrentlyRecording,
    getMyRole
} from './liveTranslation.js';

// ==========================================
// 🔄 MODE SWITCHING LOGIC
// ==========================================
const avatarModeBtn = document.getElementById('avatarModeBtn');
const liveModeBtn = document.getElementById('liveModeBtn');
const avatarMode = document.getElementById('avatarMode');
const liveMode = document.getElementById('liveMode');
const oldModeToggle = document.querySelector('.mode-toggle');

avatarModeBtn.addEventListener('click', () => {
    avatarModeBtn.classList.add('active');
    liveModeBtn.classList.remove('active');
    avatarMode.classList.add('active');
    liveMode.classList.remove('active');
    if (oldModeToggle) oldModeToggle.classList.remove('hidden');
    console.log('🤖 Switched to Avatar Chat Mode');
});

liveModeBtn.addEventListener('click', async () => {
    liveModeBtn.classList.add('active');
    avatarModeBtn.classList.remove('active');
    liveMode.classList.add('active');
    avatarMode.classList.remove('active');
    if (oldModeToggle) oldModeToggle.classList.add('hidden');
    console.log('📹 Switched to Live Communication Mode');
    
    if (!localStream) {
        await initializeLiveMode();
    }

    connectLiveTranslation();
});

// ==========================================
// 📹 LIVE MODE INITIALIZATION
// ==========================================
let localStream = null;
let isMicMuted = false;
let isCamOff = false;

async function initializeLiveMode() {
    try {
        console.log('📹 Requesting camera and microphone access...');
        
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('Your browser does not support camera access.');
        }
        
        localStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        
        const localVideo = document.getElementById('localVideo');
        const hrPlaceholder = document.getElementById('hrPlaceholder');
        
        if (localVideo) {
            localVideo.srcObject = localStream;
            localVideo.onloadedmetadata = () => {
                localVideo.play();
                localVideo.style.display = 'block';
                if (hrPlaceholder) hrPlaceholder.style.display = 'none';
            };
        }
        
        console.log('✅ Camera initialized');
    } catch (error) {
        console.error('❌ Camera error:', error);
        alert('📹 Camera access denied or not available');
    }
}

// ==========================================
// 🎤 LIVE MODE CONTROLS
// ==========================================
const toggleMicBtn = document.getElementById('toggleMicBtn');
const toggleCamBtn = document.getElementById('toggleCamBtn');
const startTranslationBtn = document.getElementById('startTranslationBtn');
const endCallBtn = document.getElementById('endCallBtn');

toggleMicBtn.addEventListener('click', () => {
    if (!localStream) return;
    isMicMuted = !isMicMuted;
    localStream.getAudioTracks().forEach(track => track.enabled = !isMicMuted);
    toggleMicBtn.innerText = isMicMuted ? '🎤 Unmute' : '🎤 Mute';
});

toggleCamBtn.addEventListener('click', () => {
    if (!localStream) return;
    isCamOff = !isCamOff;
    localStream.getVideoTracks().forEach(track => track.enabled = !isCamOff);
    toggleCamBtn.innerText = isCamOff ? '📹 Turn On Camera' : '📹 Turn Off Camera';
    
    const localVideo = document.getElementById('localVideo');
    const hrPlaceholder = document.getElementById('hrPlaceholder');
    if (localVideo && hrPlaceholder) {
        localVideo.style.display = isCamOff ? 'none' : 'block';
        hrPlaceholder.style.display = isCamOff ? 'flex' : 'none';
    }
});

startTranslationBtn.addEventListener('click', () => {
    startTranslationBtn.innerText = '🌐 Translation Active';
    startTranslationBtn.classList.add('active');
    startTranslationBtn.disabled = true;
});

endCallBtn.addEventListener('click', () => {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }
    document.getElementById('localVideo').srcObject = null;
    
    const hrPlaceholder = document.getElementById('hrPlaceholder');
    if (hrPlaceholder) hrPlaceholder.style.display = 'flex';
    document.getElementById('localVideo').style.display = 'none';
    
    startTranslationBtn.innerText = '🌐 Start Live Translation';
    startTranslationBtn.classList.remove('active');
    startTranslationBtn.disabled = false;
    
    disconnectLiveTranslation();
    
    avatarModeBtn.click();
});

// Track conversation history for quiz generation
let conversationHistory = [];

const urlParams = new URLSearchParams(window.location.search);

const personaConfigs = {
    Tutor: {
        bg: "./images/pexels-caffeine-34283792.jpg"
    },
    Business: {
        bg: "./images/pexels-cottonbro-8453800.jpg"
    },
    Casual: {
        bg: "./images/pexels-cottonbro-cg-studio-8830979.jpg"
    },
    Teacher: {
        bg: "./images/pexels-ann-h-45017-33802243.jpg"
    }
};

const currentPersona = urlParams.get("persona") || "Tutor";
const config = personaConfigs[currentPersona];

if (config) {
    document.body.style.backgroundImage = `url('${config.bg}')`;
    console.log("Background applied:", config.bg);
}

// ==========================================
// 1. SCENE, CAMERA, RENDERER, LIGHTING
// ==========================================
const scene = new THREE.Scene();
//<<<<<<< HEAD
//const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 20);
//camera.position.set(0, 1.3, 3); 
//const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });

scene.background = null;
const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 20);
camera.position.set(0, 1.4, 2);
camera.lookAt(0, 1.2, 0);

let cameraTarget = new THREE.Vector3(0, 1.2, 0);
let zoomDistance = camera.position.distanceTo(cameraTarget);
let minZoomDistance = 0.5;
let maxZoomDistance = 6;

const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true
});
renderer.setSize(window.innerWidth, window.innerHeight);

renderer.setPixelRatio(window.devicePixelRatio);

document.getElementById('canvas-container').appendChild(renderer.domElement);

/*
//const canvasContainer = document.getElementById('canvas-container');
//renderer.setSize(canvasContainer.clientWidth, canvasContainer.clientHeight);
//camera.aspect = canvasContainer.clientWidth / canvasContainer.clientHeight;
//camera.updateProjectionMatrix();

const light = new THREE.DirectionalLight(0xffffff, 1);
light.position.set(1, 1, 1).normalize();
scene.add(light);
scene.add(new THREE.AmbientLight(0xffffff, 0.5));
=======
*/
scene.add(new THREE.AmbientLight(0xffffff, 1.2));

const light1 = new THREE.DirectionalLight(0xffffff, 1.1);
light1.position.set(1, 1, 1);
scene.add(light1);

const light2 = new THREE.DirectionalLight(0xffffff, 0.8);
light2.position.set(-1, 1, 1);
scene.add(light2);
//>>>>>>> main

// ==========================================
// 2. WEB AUDIO API SETUP
// ==========================================
let audioContext, analyser, dataArray;
let isAudioSetup = false, isSpeaking = false;
let avatarMediaRecorder = null;
let avatarAudioChunks = [];
let isAvatarRecording = false;

function initAudioContext() {
    if (isAudioSetup) return;
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 32; 
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    isAudioSetup = true;
}

async function submitAvatarAudio(blob) {
    const userVoiceMsg = document.createElement('div');
    userVoiceMsg.className = 'msg-user';
    userVoiceMsg.innerText = '🎙️ Voice message recorded. Processing...';
    chatContainer.appendChild(userVoiceMsg);
    scrollToBottom();

    const formData = new FormData();
    formData.append('audio', blob, 'avatar_voice.webm');
    formData.append('persona', personaSelect.value || 'Tutor');
    formData.append('model_id', modelSelect.value || '');

    try {
        const response = await fetch('http://localhost:8000/ask_audio', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();

        if (data.error) {
            throw new Error(data.error);
        }

        if (data.transcribed_text) {
            const voiceTextMsg = document.createElement('div');
            voiceTextMsg.className = 'msg-user';
            voiceTextMsg.innerText = `🎤 ${data.transcribed_text}`;
            chatContainer.appendChild(voiceTextMsg);
            scrollToBottom();
        }

        const avatarMsg = document.createElement('div');
        avatarMsg.className = 'msg-avatar';
        avatarMsg.innerHTML = `<div class="text-en">🇬🇧 ${data.text_en}</div><div class="text-ja">🇯 ${data.text_ja}</div>`;
        chatContainer.appendChild(avatarMsg);
        scrollToBottom();

        initAudioContext();
        if (audioContext.state === 'suspended') await audioContext.resume();
        await playAudioSequentially(data.audio_url_en);
        await playAudioSequentially(data.audio_url_ja);
    } catch (error) {
        console.error('❌ Avatar audio submit failed:', error);
        alert('Failed to process voice input.');
    } finally {
        recordBtn.innerText = '🎙️';
        recordBtn.classList.remove('recording');
    }
}

async function startAvatarRecording() {
    if (isAvatarRecording) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert('Your browser does not support microphone access.');
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 }
        });

        avatarAudioChunks = [];
        avatarMediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });

        avatarMediaRecorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) {
                avatarAudioChunks.push(event.data);
            }
        };

        avatarMediaRecorder.onstop = async () => {
            stream.getTracks().forEach((track) => track.stop());
            isAvatarRecording = false;
            recordBtn.classList.remove('recording');
            recordBtn.innerText = '🎙️';

            if (avatarAudioChunks.length === 0) {
                return;
            }

            const blob = new Blob(avatarAudioChunks, { type: 'audio/webm;codecs=opus' });
            await submitAvatarAudio(blob);
        };

        avatarMediaRecorder.start();
        isAvatarRecording = true;
        recordBtn.classList.add('recording');
        recordBtn.innerText = '⏹️ Stop';
    } catch (error) {
        console.error('❌ Failed to start avatar recording:', error);
        alert('Unable to access microphone. Please allow microphone permission.');
    }
}

function stopAvatarRecording() {
    if (avatarMediaRecorder && isAvatarRecording) {
        avatarMediaRecorder.stop();
    }
}

// ==========================================
// 3. LOAD THE VRM AVATAR
// ==========================================
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));
/*

loader.load('/avatar.vrm', (gltf) => {
    const vrm = gltf.userData.vrm;
    VRMUtils.rotateVRM0(vrm);
    scene.add(vrm.scene);
    currentVrm = vrm;
    document.getElementById('loading').classList.add('hidden');
    updateCharacterVisuals('Tutor'); 
});

*/
let currentVrm = null;
let armBones = {};

loader.load(
    "/avatar.vrm",
    (gltf) => {
        const vrm = gltf.userData.vrm;
        VRMUtils.rotateVRM0(vrm);
        scene.add(vrm.scene);

        vrm.scene.position.set(0, 0, 0);
        vrm.scene.scale.set(1, 1, 1);

        armBones = {
            leftUpperArm: vrm.humanoid?.getRawBoneNode('leftUpperArm'),
            rightUpperArm: vrm.humanoid?.getRawBoneNode('rightUpperArm'),
            leftLowerArm: vrm.humanoid?.getRawBoneNode('leftLowerArm'),
            rightLowerArm: vrm.humanoid?.getRawBoneNode('rightLowerArm'),
            leftShoulder: vrm.humanoid?.getRawBoneNode('leftShoulder'),
            rightShoulder: vrm.humanoid?.getRawBoneNode('rightShoulder'),
        };

        if (armBones.leftUpperArm) armBones.leftUpperArm.rotation.z = 1.15;
        if (armBones.rightUpperArm) armBones.rightUpperArm.rotation.z = -1.15;
        if (armBones.leftLowerArm) armBones.leftLowerArm.rotation.y = -0.15;
        if (armBones.rightLowerArm) armBones.rightLowerArm.rotation.y = 0.15;

        const box = new THREE.Box3().setFromObject(vrm.scene);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());

        const fitHeightDistance = size.y / (2 * Math.tan((Math.PI * camera.fov) / 360));
        const distance = fitHeightDistance * 1.4; 

        camera.position.set(center.x, center.y, center.z + distance);
        cameraTarget.copy(center);
        camera.lookAt(cameraTarget);

        zoomDistance = distance;
        minZoomDistance = distance * 0.35;
        maxZoomDistance = distance * 2.5;

        currentVrm = vrm;
        document.getElementById("loading").style.display = "none";
        console.log("✅ VRM loaded");
    },
    (progress) => {
        if (progress.total > 0) {
            console.log(`Loading: ${(progress.loaded / progress.total) * 100}%`);
        }
    },
    (error) => {
        console.error("❌ VRM failed:", error);
    }
);


// ==========================================
// 4. ANIMATION LOOP
// ==========================================
const clock = new THREE.Clock();
let elapsedTime = 0;

let nextLookChangeAt = 0;
let lookTargetX = 0, lookTargetY = 0;
let currentLookX = 0, currentLookY = 0;

function updateIdleMotion(vrm, t) {
    const humanoid = vrm.humanoid;
    if (!humanoid) return;

    const breathSpeed = 1.1; 
    const breath = Math.sin(t * breathSpeed);

    const chest = humanoid.getNormalizedBoneNode('chest') || humanoid.getNormalizedBoneNode('spine');
    if (chest) {
        chest.rotation.x = breath * 0.025; 
    }

    const shoulderLift = breath * 0.02;
    if (armBones.leftShoulder) armBones.leftShoulder.rotation.z = shoulderLift;
    if (armBones.rightShoulder) armBones.rightShoulder.rotation.z = -shoulderLift;

    const armSway = breath * 0.015;
    if (armBones.leftUpperArm) armBones.leftUpperArm.rotation.x = armSway;
    if (armBones.rightUpperArm) armBones.rightUpperArm.rotation.x = armSway;

    const hips = humanoid.getNormalizedBoneNode('hips');
    if (hips) {
        hips.rotation.z = Math.sin(t * 0.4) * 0.015;
        hips.rotation.y = Math.sin(t * 0.27) * 0.02;
    }

    if (t > nextLookChangeAt) {
        lookTargetX = (Math.random() - 0.5) * 0.5;  
        lookTargetY = (Math.random() - 0.5) * 0.25; 
        nextLookChangeAt = t + 2.5 + Math.random() * 3; 
    }
    currentLookX += (lookTargetX - currentLookX) * 0.02;
    currentLookY += (lookTargetY - currentLookY) * 0.02;

    const head = humanoid.getNormalizedBoneNode('head');
    if (head) {
        head.rotation.y = currentLookX;
        head.rotation.x = currentLookY;
        head.rotation.z = Math.sin(t * 0.18) * 0.01; 
    }

    const em = vrm.expressionManager;
    if (em?.expressionMap?.lookLeft) {
        em.setValue('lookRight', Math.min(Math.max(currentLookX, 0) * 1.3, 1));
        em.setValue('lookLeft', Math.min(Math.max(-currentLookX, 0) * 1.3, 1));
        em.setValue('lookUp', Math.min(Math.max(-currentLookY, 0) * 1.3, 1));
        em.setValue('lookDown', Math.min(Math.max(currentLookY, 0) * 1.3, 1));
    }
}

function animate() {
  requestAnimationFrame(animate);
  const deltaTime = clock.getDelta();
  elapsedTime += deltaTime;
/* 

  if (currentVrm && !canvasContainer.classList.contains('hidden')) {

*/
  if (currentVrm && document.getElementById('canvas-container').style.display !== 'none') {
    updateIdleMotion(currentVrm, elapsedTime);

    currentVrm.update(deltaTime);
    
    if (!isSpeaking && Math.random() < 0.01) {
        currentVrm.expressionManager.setValue('blink', 1.0);
        setTimeout(() => { if(currentVrm) currentVrm.expressionManager.setValue('blink', 0); }, 150);
    }

    if (analyser && isSpeaking) {
        const freqData = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(freqData);
        
        let lowSum = 0, highSum = 0;
        const lowRange = Math.floor(freqData.length * 0.2); 
        for (let i = 0; i < lowRange; i++) lowSum += freqData[i];
        for (let i = lowRange; i < freqData.length; i++) highSum += freqData[i];
        
        const lowAvg = lowSum / lowRange;
        const highAvg = highSum / (freqData.length - lowRange);

        currentVrm.expressionManager.setValue('aa', Math.min((lowAvg / 128) * 1.5, 1.0));
        currentVrm.expressionManager.setValue('ih', Math.min((highAvg / 128) * 1.2, 1.0));
    } else {
        currentVrm.expressionManager.setValue('aa', 0);
        currentVrm.expressionManager.setValue('ih', 0);
    }
  }
  
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  const container = document.getElementById('canvas-container');
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
});

// ==========================================

// 5. AUDIO PLAYBACK

// 4b. AVATAR ZOOM (wheel + pinch)
// ==========================================
function applyZoom(distance) {
    zoomDistance = THREE.MathUtils.clamp(distance, minZoomDistance, maxZoomDistance);
    const direction = new THREE.Vector3()
        .subVectors(camera.position, cameraTarget)
        .normalize();
    camera.position.copy(cameraTarget).addScaledVector(direction, zoomDistance);
    camera.lookAt(cameraTarget);
}

renderer.domElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomSpeed = 0.0015;
    applyZoom(zoomDistance + e.deltaY * zoomSpeed * zoomDistance);
}, { passive: false });

let pinchStartDistance = null;
let pinchStartZoom = null;

function getTouchDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
}

renderer.domElement.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
        e.preventDefault();
        isDraggingAvatar = false; 
        pinchStartDistance = getTouchDistance(e.touches);
        pinchStartZoom = zoomDistance;
    } else if (e.touches.length === 1) {
        e.preventDefault();
        isDraggingAvatar = true;
        lastPointerX = e.touches[0].clientX;
        lastPointerY = e.touches[0].clientY;
    }
}, { passive: false });

renderer.domElement.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchStartDistance) {
        e.preventDefault();
        const currentDistance = getTouchDistance(e.touches);
        const scale = pinchStartDistance / currentDistance; 
        applyZoom(pinchStartZoom * scale);
    } else if (e.touches.length === 1 && isDraggingAvatar) {
        e.preventDefault();
        panAvatar(e.touches[0].clientX, e.touches[0].clientY);
    }
}, { passive: false });

renderer.domElement.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) {
        pinchStartDistance = null;
        pinchStartZoom = null;
    }
    if (e.touches.length === 0) {
        isDraggingAvatar = false;
    }
});

renderer.domElement.style.touchAction = 'none';

// ==========================================
// 4c. AVATAR PAN (drag to move up/down/left/right)
// ==========================================
let isDraggingAvatar = false;
let lastPointerX = 0;
let lastPointerY = 0;

function getPanFactor() {
    const vFov = camera.fov * Math.PI / 180;
    const visibleHeight = 2 * Math.tan(vFov / 2) * zoomDistance;
    return visibleHeight / renderer.domElement.clientHeight;
}

function panAvatar(clientX, clientY) {
    if (!currentVrm) return;
    const panFactor = getPanFactor();
    const dx = (clientX - lastPointerX) * panFactor;
    const dy = (clientY - lastPointerY) * panFactor;
    currentVrm.scene.position.x += dx;
    currentVrm.scene.position.y -= dy; 
    lastPointerX = clientX;
    lastPointerY = clientY;
}

renderer.domElement.style.cursor = 'grab';

renderer.domElement.addEventListener('mousedown', (e) => {
    isDraggingAvatar = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    renderer.domElement.style.cursor = 'grabbing';
});

window.addEventListener('mousemove', (e) => {
    if (isDraggingAvatar) panAvatar(e.clientX, e.clientY);
});

window.addEventListener('mouseup', () => {
    isDraggingAvatar = false;
    renderer.domElement.style.cursor = 'grab';
});

// ==========================================
// 5. SEQUENTIAL AUDIO (WITH 2D JAW-BOB LIP-SYNC)

// ==========================================
async function playAudioSequentially(url) {
    // FIX: Safety check in case the backend didn't generate an audio file
    if (!url) {
        console.warn("No audio URL provided, skipping playback.");
        return;
    }



    console.log("Requesting audio:", url);

    return new Promise((resolve) => {
        /*

        const source = audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(analyser);
        analyser.connect(audioContext.destination);
        
        isSpeaking = true;
        source.start(0);
        
        const faceImg = document.getElementById('uploaded-face');
        const faceContainer = document.getElementById('face-container');
        
        if (!faceContainer.classList.contains('hidden') && faceImg.src) {
            const animateFace = () => {
                if (!isSpeaking) {
                    faceImg.style.transform = 'scale(1) translateY(0)';
                    return;
                }
                const freqData = new Uint8Array(analyser.frequencyBinCount);
                analyser.getByteFrequencyData(freqData);
                let sum = 0;
                for (let i = 0; i < freqData.length; i++) sum += freqData[i];
                const avg = sum / freqData.length;
                
                const jawDrop = (avg / 255) * 15; 
                const scale = 1 + (avg / 255) * 0.05; 
                faceImg.style.transform = `scale(${scale}) translateY(${jawDrop}px)`;
                requestAnimationFrame(animateFace);
            };
            animateFace();
        }
        
        source.onended = () => {
            isSpeaking = false;
            if(currentVrm) {
                currentVrm.expressionManager.setValue('aa', 0);
                currentVrm.expressionManager.setValue('ih', 0);
            }
            resolve(); 

*/
        const audio = new Audio(url + "?t=" + Date.now());

        audio.onplay = () => {
            console.log("Started:", url);
            isSpeaking = true;

        };

        audio.onended = () => {
            console.log("Finished:", url);
            isSpeaking = false;
            resolve();
        };

        audio.onerror = (e) => {
            console.error("Audio playback error:", url, e);
            resolve();
        };

        audio.play();
    });
}

// ==========================================
// 🧠 LOAD MODELS
// ==========================================
async function loadModels() {
    try {
        const response = await fetch('http://localhost:8000/models');
        const data = await response.json();
        
        const modelSelect = document.getElementById('modelSelect');
        modelSelect.innerHTML = ''; 
        
        data.models.forEach(model => {
            const option = document.createElement('option');
            option.value = model.id;
            option.innerText = model.name;
            if (model.id === data.default) option.selected = true;
            modelSelect.appendChild(option);
        });
    } catch (error) {
        console.error("❌ Failed to load models:", error);
    }
}
loadModels();

// ==========================================
// 6. UI CONTROLS & CHAT LOGIC
// ==========================================
const speakBtn = document.getElementById('speakBtn');
const userInput = document.getElementById('userInput');
const chatContainer = document.getElementById('chat-container'); 
const imageUploadBtn = document.getElementById('imageUploadBtn');
const recordBtn = document.getElementById('recordBtn');
const personaSelect = document.getElementById('personaSelect');
const modelSelect = document.getElementById('modelSelect');

function scrollToBottom() {
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

function updateCharacterVisuals(persona) {
    const aura = document.getElementById('face-aura');
    const badge = document.getElementById('mode-badge');
    /*

    const body = document.body;

    body.classList.remove('bg-tutor', 'bg-business', 'bg-casual');
    if (aura) aura.classList.remove('aura-tutor', 'aura-business', 'aura-casual');

    if (persona === 'Tutor') {
        body.classList.add('bg-tutor');
        if(aura) aura.classList.add('aura-tutor');
        if(badge) badge.innerText = '📚';
        if(currentVrm) currentVrm.expressionManager.setValue('happy', 0.8);
    } else if (persona === 'Business') {
        body.classList.add('bg-business');
        if(aura) aura.classList.add('aura-business');
        if(badge) badge.innerText = '💼';
        if(currentVrm) currentVrm.expressionManager.setValue('happy', 0);
    } else {
        body.classList.add('bg-casual');
        if(aura) aura.classList.add('aura-casual');
        if(badge) badge.innerText = '😎';
        if(currentVrm) currentVrm.expressionManager.setValue('happy', 1.0);
    }
}    

*/
    
    if (persona === 'Tutor') {
        if(aura) aura.style.background = 'rgba(255, 193, 7, 0.5)'; 
        if(badge) badge.innerText = '📚';
        if(currentVrm) currentVrm.expressionManager.setValue('happy', 0.8); 
    } else if (persona === 'Business') {
        if(aura) aura.style.background = 'rgba(0, 123, 255, 0.5)'; 
        if(badge) badge.innerText = '💼';
        if(currentVrm) currentVrm.expressionManager.setValue('happy', 0); 
    } else { 
        if(aura) aura.style.background = 'rgba(255, 0, 128, 0.5)'; 
        if(badge) badge.innerText = '😎';
        if(currentVrm) currentVrm.expressionManager.setValue('happy', 1.0); 
    }
}


personaSelect.addEventListener('change', (e) => {
    updateCharacterVisuals(e.target.value);
});

speakBtn.addEventListener('click', async () => {
    const text = userInput.value.trim();
    // After getting the response

    if (!text) return;

    initAudioContext();
    if (audioContext.state === 'suspended') audioContext.resume();

    const userMsg = document.createElement('div');
    userMsg.className = 'msg-user';
    userMsg.innerText = text;
    chatContainer.appendChild(userMsg);
    scrollToBottom();

    speakBtn.innerText = "Thinking...";
    speakBtn.disabled = true;
    userInput.value = ""; 

    try {
      const selectedPersona = personaSelect.value;
      /*

      const selectedModel = modelSelect.value; 

      updateCharacterVisuals(selectedPersona); 

      const response = await fetch('http://localhost:8000/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, persona: selectedPersona, model_id: selectedModel })

*/
      const language = document.getElementById("languageSelect")?.value || "Japanese";

      console.log("Text:", text);
      console.log("Persona:", selectedPersona);
      console.log("Language:", language);

      const response = await fetch("http://localhost:8000/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            text: text,
            persona: selectedPersona,
            language: currentLanguage,
            tutormode: currentTutorMode,
            learninglang: currentLearningLang
           
        })

      });

      const data = await response.json();
      /*

      
      const avatarMsg = document.createElement('div');
      avatarMsg.className = 'msg-avatar';
      avatarMsg.innerHTML = `<div class="text-en">🇬🇧 ${data.text_en}</div><div class="text-ja">🇯 ${data.text_ja}</div>`;
      chatContainer.appendChild(avatarMsg);
      scrollToBottom();

      speakBtn.innerText = "🔊 Speaking...";
      await playAudioSequentially(data.audio_url_en); 
      await playAudioSequentially(data.audio_url_ja); 
      
      speakBtn.innerText = "Send";

*/
      console.log("Backend response:", data);
      if (data.error) {
        throw new Error(data.error);
      }

      // ==========================================
      // TRACK CONVERSATION HISTORY (MOVED HERE)
      // ==========================================
      conversationHistory.push({ role: 'user', content: text });
      conversationHistory.push({ 
        role: 'assistant', 
        content: data.text_en || data.text_ja 
      });

      // Keep only last 20 messages
      if (conversationHistory.length > 20) {
        conversationHistory = conversationHistory.slice(-20);
      }
      

      // ==========================================
      // SMART DISPLAY & AUDIO LOGIC
      // ==========================================
      // Check if the backend returned the same text for both (Mixed Language Mode)
      const isMixedMode = (data.text_en === data.text_ja);

      if (isMixedMode) {
          // Display the mixed text only once, without language flags
          textEn.innerText = data.text_en;
          textJa.innerText = ""; // Clear the duplicate box
      } else {
          // Standard mode: display both with flags
          textEn.innerText = "🇬🇧 " + data.text_en;
          textJa.innerText = "🇯🇵 " + data.text_ja;
      }
      
      responseArea.style.display = 'block';

      // Audio Playback Logic
      if (isMixedMode) {
          // In mixed mode, only play the code-switched audio (Japanese URL)
          // Playing both would repeat the exact same audio twice!
          speakBtn.innerText = "🔊 Speaking...";
          try {
              console.log("Playing mixed code-switched audio");
              await playAudioSequentially(data.audio_url_ja);
          } catch (e) {
              console.error("Audio playback failed:", e);
          }
      } else {
          // Standard mode: play English, then Japanese
          speakBtn.innerText = "🔊 Speaking English...";
          try {
              console.log("Playing English");
              await playAudioSequentially(data.audio_url_en);
          } catch (e) {
              console.error("English playback failed:", e);
          }
          
          speakBtn.innerText = "🔊 Speaking Japanese...";
          try {
              console.log("Playing Japanese");
              await playAudioSequentially(data.audio_url_ja);
          } catch (e) {
               console.error("Japanese playback failed:", e);
          }
      }
    
      speakBtn.innerText = "Ask & Speak";

      speakBtn.disabled = false;

    } catch (error) {
      console.error("❌ Error:", error);
      speakBtn.innerText = "Error!";
      speakBtn.disabled = false;
    }
});

imageUploadBtn.addEventListener('click', () => imageFileInput.click());

if (recordBtn) {
    recordBtn.addEventListener('click', async () => {
        if (!avatarMode.classList.contains('active')) return;
        if (isAvatarRecording) {
            stopAvatarRecording();
        } else {
            await startAvatarRecording();
        }
    });
}

// ==========================================
// 7. 2D IMAGE UPLOAD & MODE TOGGLE
// ==========================================
const imageFileInput = document.getElementById('imageFile');
const faceContainer = document.getElementById('face-container');
const mode3dBtn = document.getElementById('mode3dBtn');
const mode2dBtn = document.getElementById('mode2dBtn');

imageFileInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    /*

    if (!file) return;
    
    if (!file.type.startsWith('image/')) {
        alert('❌ Please select a valid image file');
        imageFileInput.value = '';
        return;

*/
    if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            document.getElementById('uploaded-face').src = e.target.result;
            mode2dBtn.click(); 
        };
        reader.readAsDataURL(file);

    }
    
    if (file.size > 5 * 1024 * 1024) {
        alert('❌ Image too large (max 5MB)');
        imageFileInput.value = '';
        return;
    }
    
    const reader = new FileReader();
    reader.onload = (e) => {
        document.getElementById('uploaded-face').src = e.target.result;
        mode2dBtn.click(); 
    };
    reader.readAsDataURL(file);
});

mode3dBtn.addEventListener('click', () => {
    canvasContainer.classList.remove('hidden');
    faceContainer.classList.add('hidden');
    mode3dBtn.classList.add('active');
    mode2dBtn.classList.remove('active');
});

mode2dBtn.addEventListener('click', () => {
    if (!document.getElementById('uploaded-face').src) {
        alert("Please upload an image first!");
        return;
    }
    /*

    canvasContainer.classList.add('hidden');
    faceContainer.classList.remove('hidden');
    mode2dBtn.classList.add('active');
    mode3dBtn.classList.remove('active');

*/
    canvasContainer.style.display = 'block';
    faceContainer.style.display = 'none';
    mode2dBtn.style.backgroundColor = '#007bff';
    mode3dBtn.style.backgroundColor = '#6c757d';

});

// ==========================================
// 🎙️ LIVE MODE - START INTERVIEW BUTTON (now backed by liveTranslation.js)
// ==========================================
const micBtn = document.getElementById('micBtn');

if (micBtn) {
    micBtn.addEventListener('click', async () => {
        if (!isCurrentlyRecording()) {
            const success = await startLiveRecording();
            if (success) {
                micBtn.innerText = '🛑 Stop & Submit';
                micBtn.classList.add('danger');
                micBtn.classList.remove('primary');
            }
        } else {
            stopLiveRecording();
            micBtn.innerText = '🎙️ Start Interview';
            micBtn.classList.add('primary');
            micBtn.classList.remove('danger');
        }
    });
}