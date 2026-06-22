// override.js - FINAL VERSION WITH HOME & RESET SUPPORT
(function() {
  document.body.classList.add('cover-active');

  const style = document.createElement('style');
  style.textContent = `
    body.cover-active > *:not(#injected-cover-page) {
      opacity: 0 !important;
      pointer-events: none !important;
      z-index: -999 !important;
      position: relative;
    }
    #injected-cover-page {
      --bg-cover: url('images/pexels-bruthethe-1910225.jpg');
      --primary: #7c6aff;
      --primary-hover: #8d7dff;
      --bg-dark: rgba(10, 10, 30, 0.65);
      --text-primary: #ffffff;
      --text-secondary: rgba(255, 255, 255, 0.55);
      --border: rgba(255, 255, 255, 0.12);
      position: fixed; inset: 0; z-index: 999999;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      min-height: 100vh; background: var(--bg-cover); background-size: cover;
      background-position: center; background-repeat: no-repeat; background-attachment: fixed;
      display: flex; align-items: center; justify-content: center; padding: 2rem; overflow-y: auto;
    }
    #injected-cover-page::before {
      content: ''; position: absolute; inset: 0;
      background: radial-gradient(ellipse at center, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0.45) 100%);
      z-index: 0; pointer-events: none;
    }
    #injected-cover-page *, #injected-cover-page *::before, #injected-cover-page *::after { box-sizing: border-box; margin: 0; padding: 0; }
    #injected-cover-page .cover-card { 
      position: relative; z-index: 1; width: 100%; max-width: 650px; max-height: 90vh; overflow-y: auto;
      background: var(--bg-dark); border: 1px solid var(--border); border-radius: 24px; padding: 3rem 2.5rem;
      backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); box-shadow: 0 40px 80px rgba(0, 0, 0, 0.5); margin: auto;
    }
    #injected-cover-page .cover-header { text-align: center; margin-bottom: 2.5rem; }
    #injected-cover-page .cover-eyebrow { font-size: 11px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: #a89fff; margin-bottom: 12px; }
    #injected-cover-page .cover-title { font-size: 42px; font-weight: 800; color: var(--text-primary); line-height: 1.1; margin-bottom: 10px; }
    #injected-cover-page .cover-sub { font-size: 15px; color: rgba(255, 255, 255, 0.5); }
    #injected-cover-page .section { margin-bottom: 2rem; }
    #injected-cover-page .section-label { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: rgba(255, 255, 255, 0.4); margin-bottom: 14px; }
    #injected-cover-page .section-label::before { content: ''; width: 3px; height: 12px; border-radius: 2px; background: var(--primary); }
    #injected-cover-page .options-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    #injected-cover-page .option-card { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 12px; border: 1.5px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.05); cursor: pointer; color: var(--text-secondary); font-size: 14px; font-weight: 500; transition: all 0.2s ease; user-select: none; }
    #injected-cover-page .option-card:hover { background: rgba(255, 255, 255, 0.1); border-color: rgba(255, 255, 255, 0.25); color: var(--text-primary); transform: translateY(-1px); }
    #injected-cover-page .option-card.selected { background: rgba(124, 106, 255, 0.2); border-color: var(--primary); color: var(--text-primary); box-shadow: 0 4px 16px rgba(124, 106, 255, 0.25); }
    #injected-cover-page .option-icon { width: 36px; height: 36px; border-radius: 10px; background: rgba(255, 255, 255, 0.08); display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0; transition: background 0.2s; }
    #injected-cover-page .option-card.selected .option-icon { background: rgba(124, 106, 255, 0.3); }
    #injected-cover-page .option-label { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #injected-cover-page .option-check { width: 18px; height: 18px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.2); display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.2s; }
    #injected-cover-page .option-card.selected .option-check { background: var(--primary); border-color: var(--primary); }
    #injected-cover-page .option-check::after { content: ''; display: none; width: 4px; height: 8px; border: 2px solid #fff; border-top: none; border-left: none; transform: rotate(45deg) translateY(-1px); }
    #injected-cover-page .option-card.selected .option-check::after { display: block; }
    #injected-cover-page .start-btn { width: 100%; padding: 16px; font-size: 16px; font-weight: 700; background: linear-gradient(135deg, var(--primary) 0%, #5b4ee0 100%); color: var(--text-primary); border: none; border-radius: 12px; cursor: pointer; transition: all 0.2s ease; letter-spacing: 0.02em; box-shadow: 0 4px 24px rgba(124, 106, 255, 0.4); display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 1rem; }
    #injected-cover-page .start-btn:hover { background: linear-gradient(135deg, var(--primary-hover) 0%, #6b5ef0 100%); transform: translateY(-2px); box-shadow: 0 8px 32px rgba(124, 106, 255, 0.5); }
    #injected-cover-page .start-btn:active { transform: translateY(0); }
    #injected-cover-page .arrow { font-size: 18px; transition: transform 0.2s; display: inline-block; }
    #injected-cover-page .start-btn:hover .arrow { transform: translateX(5px); }
    #injected-cover-page .cover-footer { text-align: center; margin-top: 1.5rem; font-size: 12px; color: rgba(255, 255, 255, 0.25); }
    #injected-cover-page::-webkit-scrollbar { width: 8px; }
    #injected-cover-page::-webkit-scrollbar-track { background: rgba(255,255,255,0.1); border-radius: 4px; }
    #injected-cover-page::-webkit-scrollbar-thumb { background: rgba(124, 106, 255, 0.6); border-radius: 4px; }
    #injected-cover-page .cover-card::-webkit-scrollbar { width: 6px; }
    #injected-cover-page .cover-card::-webkit-scrollbar-track { background: rgba(255,255,255,0.05); border-radius: 4px; }
    #injected-cover-page .cover-card::-webkit-scrollbar-thumb { background: rgba(124, 106, 255, 0.4); border-radius: 4px; }
    @media (max-width: 640px) {
      #injected-cover-page .cover-card { padding: 2rem 1.5rem; border-radius: 18px; }
      #injected-cover-page .cover-title { font-size: 32px; }
      #injected-cover-page .options-grid { grid-template-columns: 1fr; }
    }
  `;
  document.head.appendChild(style);

  const coverHTML = `
    <div id="injected-cover-page">
      <div class="cover-card">
        <div class="cover-header">
          <p class="cover-eyebrow">✦ AI-Powered Avatar</p>
          <h1 class="cover-title">My AI Avatar</h1>
          <p class="cover-sub">Choose your experience to get started</p>
        </div>
        <div class="section">
          <div class="section-label">Display Mode</div>
          <div class="options-grid" id="modeCards">
            <div class="option-card selected" data-mode="3d"><div class="option-icon">🧊</div><span class="option-label">3D Avatar</span><div class="option-check"></div></div>
            <div class="option-card" data-mode="2d"><div class="option-icon">🖼️</div><span class="option-label">2D Photo</span><div class="option-check"></div></div>
          </div>
        </div>
        <div class="section">
          <div class="section-label">Persona</div>
          <div class="options-grid" id="personaCards">
            <div class="option-card selected" data-persona="Tutor"><div class="option-icon">🎓</div><span class="option-label">Education Assistant</span><div class="option-check"></div></div>
            <div class="option-card" data-persona="Business"><div class="option-icon">💼</div><span class="option-label">Business Guide</span><div class="option-check"></div></div>
            <div class="option-card" data-persona="Casual"><div class="option-icon">😎</div><span class="option-label">Casual Friend</span><div class="option-check"></div></div>
          </div>
        </div>
        <div class="section" id="tutorModeSection" style="display: none;">
          <div class="section-label">Mode</div>
          <div class="options-grid" id="tutorModeCards">
            <div class="option-card selected" data-tutormode="general"><div class="option-icon">📚</div><span class="option-label">General Knowledge</span><div class="option-check"></div></div>
            <div class="option-card" data-tutormode="language"><div class="option-icon">🌍</div><span class="option-label">Language Learning</span><div class="option-check"></div></div>
          </div>
        </div>
        <div class="section" id="learningLanguageSection" style="display: none;">
          <div class="section-label">Learning</div>
          <div class="options-grid" id="learningLanguageCards">
            <div class="option-card selected" data-learninglang="Japanese"><div class="option-icon">🇯</div><span class="option-label">Japanese</span><div class="option-check"></div></div>
            <div class="option-card" data-learninglang="English"><div class="option-icon">🇬🇧</div><span class="option-label">English</span><div class="option-check"></div></div>
          </div>
        </div>
        <div class="section">
          <div class="section-label">Response Language</div>
          <div class="options-grid" id="languageCards">
            <div class="option-card selected" data-language="English"><div class="option-icon">🇬🇧</div><span class="option-label">English</span><div class="option-check"></div></div>
            <div class="option-card" data-language="Japanese"><div class="option-icon">🇵</div><span class="option-label">Japanese</span><div class="option-check"></div></div>
          </div>
        </div>
        <button class="start-btn" id="startBtn">Launch Avatar <span class="arrow">→</span></button>
        <p class="cover-footer">Your selection is saved and applied automatically</p>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('afterbegin', coverHTML);

  let selectedMode = '3d', selectedPersona = 'Tutor', selectedLanguage = 'English';
  let selectedTutorMode = 'general', selectedLearningLang = 'Japanese';

  const tutorModeSection = document.getElementById('tutorModeSection');
  const learningLanguageSection = document.getElementById('learningLanguageSection');

  function updateTutorVisibility() {
    if (selectedPersona === 'Tutor') {
      tutorModeSection.style.display = 'block';
      learningLanguageSection.style.display = selectedTutorMode === 'language' ? 'block' : 'none';
    } else {
      tutorModeSection.style.display = 'none';
      learningLanguageSection.style.display = 'none';
    }
  }

  function bindClicks(selector, callback) {
    document.querySelectorAll(selector).forEach(card => {
      card.addEventListener('click', () => {
        document.querySelectorAll(selector).forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        callback(card);
      });
    });
  }

  bindClicks('#modeCards .option-card', c => selectedMode = c.dataset.mode);
  bindClicks('#personaCards .option-card', c => { selectedPersona = c.dataset.persona; updateTutorVisibility(); });
  bindClicks('#tutorModeCards .option-card', c => { selectedTutorMode = c.dataset.tutormode; updateTutorVisibility(); });
  bindClicks('#learningLanguageCards .option-card', c => selectedLearningLang = c.dataset.learninglang);
  bindClicks('#languageCards .option-card', c => selectedLanguage = c.dataset.language);

  document.getElementById('startBtn').addEventListener('click', () => {
    const btn = document.getElementById('startBtn');
    btn.innerHTML = 'Loading App... <span class="arrow">→</span>';
    btn.disabled = true;
    btn.style.opacity = '0.7';

    const launchApp = () => {
      setTimeout(() => {
        // Hide cover page instead of removing it
        document.getElementById('injected-cover-page').style.display = 'none';
        document.body.classList.remove('cover-active'); 
        applySettings();
      }, 300);
    };

    if (document.readyState === 'complete') launchApp();
    else window.addEventListener('load', launchApp);
  });

  // GLOBAL FUNCTION TO SHOW COVER PAGE AGAIN
  window.showCoverPage = function() {
    document.getElementById('injected-cover-page').style.display = 'flex';
    document.body.classList.add('cover-active');
    
    const startBtn = document.getElementById('startBtn');
    if (startBtn) {
      startBtn.innerHTML = 'Launch Avatar <span class="arrow">→</span>';
      startBtn.disabled = false;
      startBtn.style.opacity = '1';
    }
  };

  function applySettings() {
    const personaSelect = document.getElementById('personaSelect');
    if (personaSelect) {
      personaSelect.value = selectedPersona;
      personaSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const mode3dBtn = document.getElementById('mode3dBtn');
    const mode2dBtn = document.getElementById('mode2dBtn');
    const modeToggle = document.querySelector('.mode-toggle');
    
    if (modeToggle) modeToggle.classList.remove('hidden');
    if (selectedMode === '2d' && mode2dBtn) mode2dBtn.click();
    else if (selectedMode === '3d' && mode3dBtn) mode3dBtn.click();
    if (modeToggle) modeToggle.classList.add('hidden');
    
    window.APP_SETTINGS = {
      mode: selectedMode, persona: selectedPersona, language: selectedLanguage,
      tutormode: selectedTutorMode, learninglang: selectedLearningLang
    };
    window.dispatchEvent(new CustomEvent('appSettingsLoaded', { detail: window.APP_SETTINGS }));
  }

  updateTutorVisibility();
})();