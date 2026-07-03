import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

let conversationHistory = [];

const urlParams = new URLSearchParams(window.location.search);

const PERSONAS = {
    Tutor: { 
        label: '🎓 Friendly Tutor', 
        bg: "url('images/pexels-caffeine-34283792.jpg')", 
        aura: 'rgba(255, 193, 7, 0.5)', 
        badge: '📚' 
    },
    Business: { 
        label: '💼 Business Guide', 
        bg: "url('images/pexels-cottonbro-8453800.jpg')", 
        aura: 'rgba(0, 123, 255, 0.5)', 
        badge: '' 
    },
    Casual: { 
        label: '😎 Casual Friend', 
        bg: "url('images/pexels-cottonbro-cg-studio-8830979.jpg')", 
        aura: 'rgba(255, 0, 128, 0.5)', 
        badge: '😎' 
    }
};

const personaConfigs = {
    Tutor: { bg: "./images/pexels-caffeine-34283792.jpg" },
    Business: { bg: "./images/pexels-cottonbro-8453800.jpg" },
    Casual: { bg: "./images/pexels-cottonbro-cg-studio-8830979.jpg" }
};

let currentPersona = urlParams.get("persona") || "Tutor";
const config = personaConfigs[currentPersona];

if (config) {
    document.body.style.backgroundImage = `url('${config.bg}')`;
    console.log("Background applied:", config.bg);
}

// ==========================================
// 1. SCENE, CAMERA, RENDERER, LIGHTING
// ==========================================
const scene = new THREE.Scene();
scene.background = null;
const canvasContainerEl = document.getElementById('canvas-container');
const camera = new THREE.PerspectiveCamera(
  30,
  canvasContainerEl.clientWidth / canvasContainerEl.clientHeight,
  0.1,
  20
);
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
renderer.setSize(canvasContainerEl.clientWidth, canvasContainerEl.clientHeight);
renderer.setPixelRatio(window.devicePixelRatio);
document.getElementById('canvas-container').appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 1.2));

const light1 = new THREE.DirectionalLight(0xffffff, 1.1);
light1.position.set(1, 1, 1);
scene.add(light1);

const light2 = new THREE.DirectionalLight(0xffffff, 0.8);
light2.position.set(-1, 1, 1);
scene.add(light2);

// ==========================================
// 2. WEB AUDIO API SETUP
// ==========================================
let audioContext, analyser, dataArray;
let isAudioSetup = false, isSpeaking = false; 

function initAudioContext() {
    if (isAudioSetup) return;
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 32; 
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    isAudioSetup = true;
}

// ==========================================
// 3. LOAD THE VRM AVATAR
// ==========================================
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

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
        
        applyPersona(currentPersona);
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

function resizeRendererToContainer() {
  const width = canvasContainerEl.clientWidth;
  const height = canvasContainerEl.clientHeight;
  if (width === 0 || height === 0) return;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

const resizeObserver = new ResizeObserver(resizeRendererToContainer);
resizeObserver.observe(canvasContainerEl);

window.addEventListener('resize', resizeRendererToContainer);

// ==========================================
// 4b. AVATAR ZOOM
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
// 4c. AVATAR PAN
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
// 5. SEQUENTIAL AUDIO PLAYBACK
// ==========================================
async function playAudioSequentially(url) {
    if (!url) {
        console.warn("No audio URL provided, skipping playback.");
        return;
    }

    console.log("Requesting audio:", url);

    return new Promise((resolve) => {
        const audio = new Audio(url + "?t=" + Date.now());
        window.__currentAudio = audio;

        audio.onplay = () => {
            console.log("Started:", url);
            isSpeaking = true;
        };

        audio.onended = () => {
            console.log("Finished:", url);
            isSpeaking = false;
            window.__currentAudio = null;
            resolve();
        };

        audio.onerror = (e) => {
            console.error("Audio playback error:", url, e);
            isSpeaking = false;
            window.__currentAudio = null;
            resolve();
        };

        audio.play();
    });
}

// ==========================================
// 6. UI CONTROLS & CHAT LOGIC
// ==========================================
const speakBtn = document.getElementById('speakBtn');
const userInput = document.getElementById('userInput');
const uploadBtn = document.getElementById('uploadBtn');
const audioFileInput = document.getElementById('audioFile');
const personaSelect = document.getElementById('personaSelect');

function applyPersona(key) {
    currentPersona = key;
    const p = PERSONAS[key];
    
    if (!p) {
        console.warn(`Persona "${key}" not found, defaulting to Tutor`);
        key = 'Tutor';
        currentPersona = key;
        return applyPersona(key);
    }
    
    console.log(`🎭 Applying persona: ${key}`);
    
    document.body.style.backgroundImage = p.bg;
    document.body.style.backgroundSize = 'cover';
    document.body.style.backgroundPosition = 'center';
    document.body.style.backgroundRepeat = 'no-repeat';
    document.body.style.backgroundAttachment = "fixed";

    const aura = document.getElementById('face-aura');
    const badge = document.getElementById('mode-badge');
    if (aura) aura.style.background = p.aura;
    if (badge) badge.innerText = p.badge;

    const personaPill = document.getElementById('personaPill');
    if (personaPill) personaPill.textContent = p.label;

    document.querySelectorAll('.persona-btn').forEach(btn =>
        btn.classList.toggle('active', btn.dataset.persona === key)
    );

    const personaSelectEl = document.getElementById('personaSelect');
    if (personaSelectEl) {
        personaSelectEl.value = key;
        personaSelectEl.dispatchEvent(new Event('change'));
    }

    const tutorModeSelect = document.getElementById('tutorModeSelect');
    const learningLangSelect = document.getElementById('learningLangSelect');
    const quizBtn = document.getElementById('quizBtn');
    const scenarioRow = document.getElementById('scenarioRow');
    
    if (key === 'Tutor') {
        if (tutorModeSelect) tutorModeSelect.style.display = 'block';
        if (quizBtn) quizBtn.classList.add('show');
        if (tutorModeSelect && tutorModeSelect.value === 'language') {
            if (learningLangSelect) learningLangSelect.style.display = 'block';
            if (scenarioRow) scenarioRow.style.display = 'flex';
        }
    } else {
        if (tutorModeSelect) tutorModeSelect.style.display = 'none';
        if (learningLangSelect) learningLangSelect.style.display = 'none';
        if (quizBtn) quizBtn.classList.remove('show');
        if (scenarioRow) scenarioRow.style.display = 'none';
        currentScenario = 'none';
    }
    
    updateCharacterVisuals(key);
}

function updateCharacterVisuals(persona) {
    if (!currentVrm) return;
    
    if (persona === 'Tutor') {
        currentVrm.expressionManager.setValue('happy', 0.8); 
    } else if (persona === 'Business') {
        currentVrm.expressionManager.setValue('happy', 0); 
    } else { 
        currentVrm.expressionManager.setValue('happy', 1.0); 
    }
}

document.querySelectorAll('.persona-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const persona = btn.dataset.persona;
        console.log(`🖱️ Persona button clicked: ${persona}`);
        applyPersona(persona);
    });
});

let allMessages = []; // Store all messages for display

// ==========================================
// AUDIO / TEXT TOGGLES
// ==========================================
let isAudioMuted = false;
let isTextHidden = false;

const audioToggleBtn = document.getElementById('audioToggleBtn');
const textToggleBtn = document.getElementById('textToggleBtn');

audioToggleBtn.addEventListener('click', () => {
    isAudioMuted = !isAudioMuted;
    audioToggleBtn.classList.toggle('active', !isAudioMuted);
    audioToggleBtn.classList.toggle('muted', isAudioMuted);
    audioToggleBtn.textContent = isAudioMuted ? '🔇' : '🔊';
    audioToggleBtn.title = isAudioMuted ? 'Audio muted — click to unmute' : 'Audio on — click to mute';

    if (isAudioMuted && window.__currentAudio) {
        window.__currentAudio.pause();
        isSpeaking = false;
    }
});

textToggleBtn.addEventListener('click', () => {
    isTextHidden = !isTextHidden;
    textToggleBtn.classList.toggle('active', !isTextHidden);
    textToggleBtn.classList.toggle('muted', isTextHidden);
    document.getElementById('chatMessages').style.display = isTextHidden ? 'none' : 'flex';
});

// ==========================================
// SCENARIO STATE (used by speakBtn handler below)
// ==========================================
let currentScenario = 'none';

// Replace the speakBtn event listener with this:
speakBtn.addEventListener('click', async () => {
    const text = userInput.value.trim();
    if (!text) return;

    // Add user message to chat
    addMessageToChat('user', text);

    initAudioContext();
    if (audioContext.state === 'suspended') audioContext.resume();

    speakBtn.innerText = "Thinking...";
    speakBtn.disabled = true;

    try {
      const selectedPersona = personaSelect.value;
      const selectedLanguage = document.getElementById('languageSelect').value;
      const selectedTutorMode = document.getElementById('tutorModeSelect').value;
      const selectedLearningLang = document.getElementById('learningLangSelect').value;

      console.log("Text:", text);
      console.log("Persona:", selectedPersona);
      console.log("Language:", selectedLanguage);
      console.log("Tutor Mode:", selectedTutorMode);
      console.log("Learning:", selectedLearningLang);
      console.log("Scenario:", currentScenario);

      const response = await fetch("http://localhost:8000/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            text: text,
            persona: selectedPersona,
            language: selectedLanguage,
            tutormode: selectedTutorMode,
            learninglang: selectedLearningLang,
            scenario: currentScenario,
            conversation_history: conversationHistory
        })
      });

      const data = await response.json();
      console.log("Backend response:", data);
      
      if (data.error) {
        throw new Error(data.error);
      }

      // <--- REPLACE THE MANUAL PUSHING WITH THIS:
      if (data.conversation_history) {
          conversationHistory = data.conversation_history;
      }

      // Display the response in chat bubbles
      const responseText = data.text_en || data.text_ja;
      
      // Determine which audio URL to attach for the Replay button
      let replyAudioUrl = null;
      if (data.response_language === "mixed") {
          replyAudioUrl = data.audio_url_ja; // Code-switched audio
      } else if (data.audio_url_en) {
          replyAudioUrl = data.audio_url_en;
      } else if (data.audio_url_ja) {
          replyAudioUrl = data.audio_url_ja;
      }

      // Pass the audio URL to the chat bubble!
      addMessageToChat('assistant', responseText, replyAudioUrl);

      // Audio playback
      if (!isAudioMuted) {
        if (data.response_language === "mixed") {
            speakBtn.innerText = "🔊 Speaking...";
            try {
                console.log("Playing mixed code-switched audio");
                await playAudioSequentially(data.audio_url_ja);
            } catch (e) {
                console.error("Audio playback failed:", e);
            }
        } else {
            speakBtn.innerText = "🔊 Speaking...";
            try {
                if (data.audio_url_en) {
                    console.log("Playing English");
                    await playAudioSequentially(data.audio_url_en);
                }
                if (data.audio_url_ja) {
                    console.log("Playing Japanese");
                    await playAudioSequentially(data.audio_url_ja);
                }
            } catch (e) {
                console.error("Audio playback failed:", e);
            }
        }
     } else {
        console.log("🔇 Audio muted, skipping playback");
     }
    
      speakBtn.innerText = "Ask & Speak";
      speakBtn.disabled = false;
      userInput.value = "";

    } catch (error) {
      console.error("❌ Error:", error);
      addMessageToChat('assistant', 'Sorry, I encountered an error. Please try again.');
      speakBtn.innerText = "Ask & Speak";
      speakBtn.disabled = false;
    }
});

// Add this new function to render messages
function addMessageToChat(role, content, audioUrl = null) {
    const chatMessages = document.getElementById('chatMessages');
    if (!chatMessages) return;

    const messageDiv = document.createElement('div');
    messageDiv.className = `message-bubble ${role}`;
    
    const label = role === 'user' ? 'You' : PERSONAS[currentPersona]?.badge || 'Assistant';
    
    messageDiv.innerHTML = `
        <div class="message-label">${label}</div>
        <div class="message-content">${escapeHtml(content)}</div>
    `;
    
    // Add Replay button if audio is available and it's an assistant message
    if (audioUrl && role === 'assistant') {
        const replayBtn = document.createElement('button');
        replayBtn.className = 'replay-btn';
        replayBtn.textContent = '🔊 Replay';
        replayBtn.addEventListener('click', () => {
            if (!isSpeaking) {
                playAudioSequentially(audioUrl);
            }
        });
        messageDiv.appendChild(replayBtn);
    }
    
    chatMessages.appendChild(messageDiv);

    requestAnimationFrame(() => {
        chatMessages.scrollTop = chatMessages.scrollHeight;
    });

    allMessages.push({ role, content, audioUrl });
}

// Helper function to escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Add restart chat functionality
function restartChat() {
    conversationHistory = []; // Clear the array completely
    allMessages = [];
    currentScenario = 'none';

    document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
    
    const chatMessages = document.getElementById('chatMessages');
    if (chatMessages) {
        chatMessages.innerHTML = '';
    }
    
    // Clear input
    userInput.value = '';
    
    console.log('Chat restarted');
}

// Add event listener for restart button (add this after other event listeners)
const restartBtn = document.getElementById('restartChatBtn'); // Changed ID to match HTML
if (restartBtn) {
    restartBtn.addEventListener('click', restartChat);
}

audioFileInput.addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    uploadBtn.innerText = "⏳"; 
    uploadBtn.disabled = true;
    
    const formData = new FormData();
    formData.append('audio', file);
    
    try {
        const response = await fetch('http://localhost:8000/transcribe', { 
            method: 'POST', 
            body: formData 
        });
        const data = await response.json();
        userInput.value = data.text;
    } catch (error) { 
        console.error("❌ Transcription error:", error); 
    } finally { 
        uploadBtn.innerText = "📁"; 
        uploadBtn.disabled = false; 
        audioFileInput.value = ""; 
    }
});

// ==========================================
// MICROPHONE RECORDING → TRANSCRIBE → AUTO-SEND
// ==========================================
const micBtn = document.getElementById('micBtn');
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;

micBtn.addEventListener('click', async () => {
    if (!isRecording) {
        await startRecording();
    } else {
        stopRecording();
    }
});

async function startRecording() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recordedChunks = [];

        const mimeType = MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';

        mediaRecorder = mimeType
            ? new MediaRecorder(stream, { mimeType })
            : new MediaRecorder(stream);

        mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) recordedChunks.push(e.data);
        };

        mediaRecorder.onstop = async () => {
            stream.getTracks().forEach(track => track.stop());
            const audioBlob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
            await sendRecordingForTranscription(audioBlob);
        };

        mediaRecorder.start();
        isRecording = true;
        micBtn.classList.add('recording');
        micBtn.textContent = '⏹️';
        micBtn.title = 'Stop recording';

    } catch (error) {
        console.error('❌ Microphone access denied or unavailable:', error);
        alert('Could not access your microphone. Please check browser permissions and try again.');
    }
}

function stopRecording() {
    if (mediaRecorder && isRecording) {
        mediaRecorder.stop();
        isRecording = false;
        micBtn.classList.remove('recording');
        micBtn.textContent = '⏳';
        micBtn.title = 'Transcribing...';
    }
}

function isoLangCode(langName) {
    return langName === 'Japanese' ? 'ja' : 'en';
}

async function sendRecordingForTranscription(audioBlob) {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'recording.webm');

    // Use the language actively being practiced as the hint
    const tutorMode = document.getElementById('tutorModeSelect').value;
    const hintLang = tutorMode === 'language'
        ? document.getElementById('learningLangSelect').value
        : document.getElementById('languageSelect').value;
    formData.append('language', isoLangCode(hintLang));

    try {
        const response = await fetch('http://localhost:8000/transcribe', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();

        if (data.text && data.text.trim()) {
            userInput.value = data.text.trim();
            // Auto-submit — mirrors clicking "Ask & Speak"
            speakBtn.click();
        } else {
            console.warn('⚠️ No transcription text returned:', data);
        }
    } catch (error) {
        console.error('❌ Transcription request failed:', error);
        alert('Sorry, transcription failed. Please try again.');
    } finally {
        micBtn.textContent = '🎤';
        micBtn.title = 'Record voice';
    }
}

// ==========================================
// 7. 2D IMAGE UPLOAD & MODE TOGGLE
// ==========================================
const imageFileInput = document.getElementById('imageFile');
const faceContainer = document.getElementById('face-container');
const canvasContainer = document.getElementById('canvas-container');
const mode3dBtn = document.getElementById('mode3dBtn');
const mode2dBtn = document.getElementById('mode2dBtn');

imageFileInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            document.getElementById('uploaded-face').src = e.target.result;
            mode2dBtn.click(); 
        };
        reader.readAsDataURL(file);
    }
});

mode3dBtn.addEventListener('click', () => {
    canvasContainer.style.display = 'block';
    faceContainer.style.display = 'none';
    mode3dBtn.style.backgroundColor = '#007bff';
    mode2dBtn.style.backgroundColor = '#6c757d';
});

mode2dBtn.addEventListener('click', () => {
    if (!document.getElementById('uploaded-face').src) {
        alert("Please upload an image first using the 🖼️ button!");
        return;
    }
    canvasContainer.style.display = 'block';
    faceContainer.style.display = 'none';
    mode2dBtn.style.backgroundColor = '#007bff';
    mode3dBtn.style.backgroundColor = '#6c757d';
});

console.log("🚀 Initializing with persona:", currentPersona);

// ==========================================
// 8. QUIZ FEATURE
// ==========================================
let quizQuestions = [];
let quizIndex = 0;
let quizScoreCount = 0;

const quizBtn = document.getElementById('quizBtn');
const quizModal = document.getElementById('quizModal');
const quizClose = document.getElementById('quizClose');
const quizQuestionEl = document.getElementById('quizQuestion');
const quizOptionsEl = document.getElementById('quizOptions');
const quizFeedbackEl = document.getElementById('quizFeedback');
const quizNextBtn = document.getElementById('quizNext');
const quizScoreEl = document.getElementById('quizScore');

quizBtn.addEventListener('click', async () => {
    if (conversationHistory.length < 2) {
        alert("Chat with me a bit first, then I can quiz you on what we talked about!");
        return;
    }
    quizBtn.disabled = true;
    quizBtn.innerText = '⏳ Generating...';

    try {
        const response = await fetch('http://localhost:8000/quiz', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                persona: currentPersona,
                language: document.getElementById('languageSelect').value,
                tutormode: document.getElementById('tutorModeSelect').value,
                learninglang: document.getElementById('learningLangSelect').value,
                conversation_history: conversationHistory
            })
        });

        const data = await response.json();

        if (!data.questions || data.questions.length === 0) {
            alert("Couldn't generate a quiz right now. Try chatting a bit more first, then try again.");
            return;
        }

        quizQuestions = data.questions;
        quizIndex = 0;
        quizScoreCount = 0;

        renderQuizQuestion();
        quizModal.classList.add('active');

    } catch (error) {
        console.error('❌ Quiz generation failed:', error);
        alert('Failed to generate quiz. Please check your connection and try again.');
    } finally {
        quizBtn.disabled = false;
        quizBtn.innerText = '📝 Quiz Me';
    }
});

function renderQuizQuestion() {
    const q = quizQuestions[quizIndex];
    q.correct = Number(q.correct); // normalize type
    quizQuestionEl.textContent = `Q${quizIndex + 1}: ${q.question}`;
    quizFeedbackEl.textContent = '';
    quizFeedbackEl.style.color = '';
    quizNextBtn.classList.remove('show');
    quizScoreEl.textContent = `Score: ${quizScoreCount}/${quizIndex}`;

    quizOptionsEl.innerHTML = '';
    q.options.forEach((optionText, i) => {
        const optBtn = document.createElement('button');
        optBtn.className = 'quiz-option';
        optBtn.textContent = optionText;
        optBtn.addEventListener('click', () => handleQuizAnswer(i, optBtn));
        quizOptionsEl.appendChild(optBtn);
    });
}

function handleQuizAnswer(selectedIndex, selectedBtn) {
    const q = quizQuestions[quizIndex];
    const correctIndex = q.correct;

    document.querySelectorAll('.quiz-option').forEach((btn, i) => {
        btn.disabled = true;
        if (i === correctIndex) {
            btn.style.borderColor = '#4CAF50';
            btn.style.background = 'rgba(76,175,80,0.2)';
        } else if (i === selectedIndex) {
            btn.style.borderColor = '#F44336';
            btn.style.background = 'rgba(244,67,54,0.2)';
        }
    });

    if (selectedIndex === correctIndex) {
        quizScoreCount++;
        quizFeedbackEl.textContent = `✅ Correct! ${q.explanation || ''}`;
        quizFeedbackEl.style.color = '#8bd98f';
    } else {
        quizFeedbackEl.textContent = `❌ Not quite. ${q.explanation || ''}`;
        quizFeedbackEl.style.color = '#ff9999';
    }

    quizScoreEl.textContent = `Score: ${quizScoreCount}/${quizIndex + 1}`;
    quizNextBtn.classList.add('show');
    quizNextBtn.textContent = (quizIndex < quizQuestions.length - 1) ? 'Next Question →' : 'Finish Quiz';
}

quizNextBtn.addEventListener('click', () => {
    quizIndex++;
    if (quizIndex < quizQuestions.length) {
        renderQuizQuestion();
    } else {
        quizQuestionEl.textContent = `🎉 Quiz complete! Final score: ${quizScoreCount}/${quizQuestions.length}`;
        quizOptionsEl.innerHTML = '';
        quizFeedbackEl.textContent = '';
        quizNextBtn.classList.remove('show');
    }
});

quizClose.addEventListener('click', () => {
    quizModal.classList.remove('active');
});

// ==========================================
// 9. SCENARIO ROLEPLAY
// ==========================================
document.querySelectorAll('.scenario-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
        const scenario = btn.dataset.scenario;
        currentScenario = scenario;

        document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Reset chat for a clean scenario start
        conversationHistory = [];
        allMessages = [];
        document.getElementById('chatMessages').innerHTML = '';

        const learningLang = document.getElementById('learningLangSelect').value;

        try {
            const response = await fetch('http://localhost:8000/scenario/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ scenario, learninglang: learningLang })
            });
            const data = await response.json();

            if (data.error) {
                console.error('❌ Scenario start error:', data.error);
                return;
            }

                        // Pass the audio URL to the chat bubble for the Replay button
            addMessageToChat('assistant', data.text_en || data.text_ja, data.audio_url_ja);
            
            // <--- UPDATE HISTORY FROM BACKEND
            if (data.conversation_history) {
                conversationHistory = data.conversation_history;
            }

            if (!isAudioMuted && data.audio_url_ja) {
                await playAudioSequentially(data.audio_url_ja);
            }

        } catch (error) {
            console.error('❌ Scenario start failed:', error);
            alert('Could not start scenario. Please try again.');
        }
    });
});