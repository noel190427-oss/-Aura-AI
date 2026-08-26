// Auth & App State
let authToken = localStorage.getItem("gemini_auth_token") || null;
let currentUser = null;
let isRegisterMode = false;

let sessions = JSON.parse(localStorage.getItem("gemini_sessions") || "[]");
let currentSessionId = localStorage.getItem("gemini_current_session_id") || null;
let currentImageBase64 = null;
let isRecording = false;
let speechRecognition = null;
let currentAudio = null;
let activeAudioButton = null;

// DOM Elements
const authModal = document.getElementById("auth-modal");
const authModalTitle = document.getElementById("auth-modal-title");
const authModalSub = document.getElementById("auth-modal-sub");
const authUsernameInput = document.getElementById("auth-username");
const authPasswordInput = document.getElementById("auth-password");
const authSubmitBtn = document.getElementById("auth-submit-btn");
const authToggleBtn = document.getElementById("auth-toggle-btn");
const authTogglePrompt = document.getElementById("auth-toggle-prompt");
const authErrorMsg = document.getElementById("auth-error-msg");

const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const toggleSidebarBtn = document.getElementById("toggle-sidebar-btn");
const closeSidebarBtn = document.getElementById("close-sidebar-btn");
const newChatBtn = document.getElementById("new-chat-btn");
const chatHistoryList = document.getElementById("chat-history-list");
const chatMessages = document.getElementById("chat-messages");
const emptyState = document.getElementById("empty-state");
const chatInput = document.getElementById("chat-input");
const sendBtn = document.getElementById("send-btn");
const micBtn = document.getElementById("mic-btn");
const micIcon = document.getElementById("mic-icon");
const micWaveContainer = document.getElementById("mic-wave-container");
const uploadImageBtn = document.getElementById("upload-image-btn");
const imageFileInput = document.getElementById("image-file-input");
const imagePreviewContainer = document.getElementById("image-preview-container");
const imagePreview = document.getElementById("image-preview");
const removeImageBtn = document.getElementById("remove-image-btn");
const voiceSelect = document.getElementById("voice-select");
const autoPlayToggle = document.getElementById("auto-play-toggle");
const headerChatTitle = document.getElementById("header-chat-title");
const sidebarUsername = document.getElementById("sidebar-username");
const sidebarUserAvatar = document.getElementById("sidebar-user-avatar");
const sidebarPlanBadge = document.getElementById("sidebar-plan-badge");
const logoutBtn = document.getElementById("logout-btn");

// --- AUTH LOGIC ---
function showAuthModal() {
  authModal.classList.remove("hidden");
  authErrorMsg.classList.add("hidden");
}

function hideAuthModal() {
  authModal.classList.add("hidden");
}

authToggleBtn.addEventListener("click", () => {
  isRegisterMode = !isRegisterMode;
  if (isRegisterMode) {
    authModalTitle.innerText = "Konto erstellen";
    authModalSub.innerText = "Registriere dich für deinen Gemini Workspace";
    authSubmitBtn.innerText = "Registrieren";
    authTogglePrompt.innerText = "Bereits registriert?";
    authToggleBtn.innerText = "Jetzt anmelden";
  } else {
    authModalTitle.innerText = "Willkommen bei Gemini";
    authModalSub.innerText = "Melde dich an, um mit deinem Workspace zu starten";
    authSubmitBtn.innerText = "Anmelden";
    authTogglePrompt.innerText = "Noch kein Konto?";
    authToggleBtn.innerText = "Jetzt registrieren";
  }
  authErrorMsg.classList.add("hidden");
});

async function handleAuthSubmit() {
  const username = authUsernameInput.value.trim();
  const password = authPasswordInput.value.trim();
  if (!username || !password) {
    showAuthError("Bitte Benutzername und Passwort eingeben.");
    return;
  }

  const endpoint = isRegisterMode ? "/api/auth/register" : "/api/auth/login";
  authSubmitBtn.disabled = true;
  authSubmitBtn.innerText = "Verarbeite...";

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Authentifizierung fehlgeschlagen");

    authToken = data.access_token;
    localStorage.setItem("gemini_auth_token", authToken);
    await checkAuthStatus();
  } catch (err) {
    showAuthError(err.message);
  } finally {
    authSubmitBtn.disabled = false;
    authSubmitBtn.innerText = isRegisterMode ? "Registrieren" : "Anmelden";
  }
}

function showAuthError(msg) {
  authErrorMsg.innerText = msg;
  authErrorMsg.classList.remove("hidden");
}

authSubmitBtn.addEventListener("click", handleAuthSubmit);
authPasswordInput.addEventListener("keydown", (e) => { if (e.key === "Enter") handleAuthSubmit(); });

logoutBtn.addEventListener("click", () => {
  localStorage.removeItem("gemini_auth_token");
  authToken = null;
  currentUser = null;
  showAuthModal();
});

async function checkAuthStatus() {
  if (!authToken) {
    showAuthModal();
    return;
  }

  try {
    const res = await fetch("/api/auth/me", {
      headers: { "Authorization": `Bearer ${authToken}` }
    });

    if (!res.ok) throw new Error("Ungültige Session");
    currentUser = await res.json();

    hideAuthModal();
    const formattedName = currentUser.username.charAt(0).toUpperCase() + currentUser.username.slice(1);
    sidebarUsername.innerText = formattedName;
    sidebarUserAvatar.innerText = currentUser.username.charAt(0).toUpperCase();

    const emptyStateHeading = document.querySelector("#empty-state h1 span");
    if (emptyStateHeading) {
      emptyStateHeading.innerText = `Hallo, ${formattedName}`;
    }

    if (currentUser.is_pro) {
      sidebarPlanBadge.className = "text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r from-[#9B72CB] to-[#D96570] text-white shadow";
      sidebarPlanBadge.innerText = "PRO";
    } else {
      sidebarPlanBadge.className = "text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#333538] text-[#8e918f]";
      sidebarPlanBadge.innerText = "FREE";
    }

  } catch (err) {
    localStorage.removeItem("gemini_auth_token");
    authToken = null;
    showAuthModal();
  }
}

// --- VOICE SETTINGS STORAGE ---
if (localStorage.getItem("gemini_voice")) voiceSelect.value = localStorage.getItem("gemini_voice");
if (localStorage.getItem("gemini_auto_play")) autoPlayToggle.checked = localStorage.getItem("gemini_auto_play") === "true";

voiceSelect.addEventListener("change", (e) => localStorage.setItem("gemini_voice", e.target.value));
autoPlayToggle.addEventListener("change", (e) => localStorage.setItem("gemini_auto_play", e.target.checked));

// --- MARKED & HIGHLIGHT JS ---
marked.setOptions({
  highlight: function(code, lang) {
    const validLanguage = hljs.getLanguage(lang) ? lang : "plaintext";
    return hljs.highlight(code, { language: validLanguage }).value;
  }
});

const renderer = new marked.Renderer();
renderer.code = function({ text, lang }) {
  const language = lang || "code";
  const highlighted = hljs.getLanguage(language)
    ? hljs.highlight(text, { language }).value
    : hljs.highlightAuto(text).value;

  const id = "code-" + Math.random().toString(36).substr(2, 9);
  return `
    <div class="code-container">
      <div class="code-header">
        <span>${language}</span>
        <button class="copy-btn" onclick="copyCode('${id}')">
          <span class="material-symbols-rounded text-sm">content_copy</span>
          <span class="copy-text">Code kopieren</span>
        </button>
      </div>
      <pre><code id="${id}" class="hljs ${language}">${highlighted}</code></pre>
    </div>
  `;
};
marked.use({ renderer });

window.copyCode = function(id) {
  const codeEl = document.getElementById(id);
  if (!codeEl) return;
  navigator.clipboard.writeText(codeEl.innerText).then(() => {
    const btn = codeEl.closest(".code-container").querySelector(".copy-text");
    btn.innerText = "Kopiert!";
    setTimeout(() => { btn.innerText = "Code kopieren"; }, 2000);
  });
};

// --- TEXT-TO-SPEECH (TTS) ---
window.toggleTTS = async function(buttonEl, text) {
  if (currentAudio && !currentAudio.paused) {
    currentAudio.pause();
    currentAudio = null;
    if (activeAudioButton) {
      activeAudioButton.innerHTML = getTTSButtonHTML(false);
      activeAudioButton.classList.remove("speaking-pulse");
    }
    if (activeAudioButton === buttonEl) {
      activeAudioButton = null;
      return;
    }
  }

  activeAudioButton = buttonEl;
  buttonEl.innerHTML = `
    <span class="material-symbols-rounded text-sm animate-spin text-[#7ca5f5]">progress_activity</span>
    <span class="text-xs text-[#8e918f]">Lade...</span>
  `;

  try {
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: { 
        "Content-Type": "application/json",
        "Authorization": `Bearer ${authToken}`
      },
      body: JSON.stringify({
        text: text,
        voice: voiceSelect.value
      })
    });

    if (!response.ok) throw new Error("TTS Fehler");

    const audioBlob = await response.blob();
    const audioUrl = URL.createObjectURL(audioBlob);
    
    currentAudio = new Audio(audioUrl);
    currentAudio.play();

    buttonEl.innerHTML = getTTSButtonHTML(true);
    buttonEl.classList.add("speaking-pulse");

    currentAudio.onended = () => {
      buttonEl.innerHTML = getTTSButtonHTML(false);
      buttonEl.classList.remove("speaking-pulse");
      currentAudio = null;
      activeAudioButton = null;
    };
  } catch (err) {
    if ('speechSynthesis' in window) {
      const clean = text.replace(/```[\s\S]*?```/g, "").replace(/[*_#>`-]/g, "");
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = "de-DE";
      speechSynthesis.speak(utterance);
      buttonEl.innerHTML = getTTSButtonHTML(false);
    }
  }
};

function getTTSButtonHTML(isPlaying) {
  if (isPlaying) {
    return `
      <span class="material-symbols-rounded text-base text-[#ff8a80]">stop_circle</span>
      <span class="text-xs text-[#ff8a80]">Stopp</span>
    `;
  }
  return `
    <span class="material-symbols-rounded text-base text-[#8e918f] group-hover:text-white">volume_up</span>
  `;
}

// --- SIDEBAR TOGGLE ---
toggleSidebarBtn.addEventListener("click", () => {
  sidebar.classList.remove("-translate-x-full");
  sidebarBackdrop.classList.remove("hidden");
});
closeSidebarBtn.addEventListener("click", () => {
  sidebar.classList.add("-translate-x-full");
  sidebarBackdrop.classList.add("hidden");
});
sidebarBackdrop.addEventListener("click", () => {
  sidebar.classList.add("-translate-x-full");
  sidebarBackdrop.classList.add("hidden");
});

// Auto-Resize Textarea
chatInput.addEventListener("input", function() {
  this.style.height = "auto";
  this.style.height = Math.min(this.scrollHeight, 140) + "px";
  sendBtn.disabled = !this.value.trim() && !currentImageBase64;
  if (this.value.trim() || currentImageBase64) {
    sendBtn.classList.add("text-white", "bg-white/10");
    sendBtn.classList.remove("text-[#8e918f]");
  } else {
    sendBtn.classList.remove("text-white", "bg-white/10");
    sendBtn.classList.add("text-[#8e918f]");
  }
});

// Image Upload
uploadImageBtn.addEventListener("click", () => imageFileInput.click());
imageFileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(evt) {
    currentImageBase64 = evt.target.result;
    imagePreview.src = currentImageBase64;
    imagePreviewContainer.classList.remove("hidden");
    sendBtn.disabled = false;
    sendBtn.classList.add("text-white", "bg-white/10");
  };
  reader.readAsDataURL(file);
});
removeImageBtn.addEventListener("click", () => {
  currentImageBase64 = null;
  imageFileInput.value = "";
  imagePreviewContainer.classList.add("hidden");
  if (!chatInput.value.trim()) {
    sendBtn.disabled = true;
    sendBtn.classList.remove("text-white", "bg-white/10");
  }
});

// Speech Recognition (STT)
if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  speechRecognition = new SpeechRec();
  speechRecognition.continuous = false;
  speechRecognition.interimResults = true;
  speechRecognition.lang = "de-DE";

  speechRecognition.onstart = () => {
    isRecording = true;
    micBtn.classList.add("mic-active");
    micIcon.classList.add("opacity-0");
    micWaveContainer.classList.remove("hidden");
  };

  speechRecognition.onresult = (event) => {
    let transcript = "";
    for (let i = event.resultIndex; i < event.results.length; ++i) {
      transcript += event.results[i][0].transcript;
    }
    chatInput.value = transcript;
    chatInput.dispatchEvent(new Event('input'));
  };

  speechRecognition.onerror = () => stopRecording();
  speechRecognition.onend = () => {
    stopRecording();
    if (chatInput.value.trim().length > 0) sendMessage();
  };
}

function stopRecording() {
  isRecording = false;
  micBtn.classList.remove("mic-active");
  micIcon.classList.remove("opacity-0");
  micWaveContainer.classList.add("hidden");
}

micBtn.addEventListener("click", () => {
  if (!speechRecognition) {
    alert("Speech-to-Text wird in diesem Browser leider nicht unterstützt.");
    return;
  }
  if (isRecording) speechRecognition.stop();
  else speechRecognition.start();
});

// --- SESSION MANAGEMENT ---
function getCurrentSession() { return sessions.find(s => s.id === currentSessionId); }

function createNewSession() {
  const newSession = { id: "session_" + Date.now(), title: "Neuer Chat", messages: [] };
  sessions.unshift(newSession);
  currentSessionId = newSession.id;
  saveSessions();
  renderSessionList();
  renderCurrentChat();
  if (window.innerWidth < 768) {
    sidebar.classList.add("-translate-x-full");
    sidebarBackdrop.classList.add("hidden");
  }
}

function saveSessions() {
  localStorage.setItem("gemini_sessions", JSON.stringify(sessions));
  localStorage.setItem("gemini_current_session_id", currentSessionId);
}

function renderSessionList() {
  chatHistoryList.innerHTML = "";
  sessions.forEach(session => {
    const isActive = session.id === currentSessionId;
    const item = document.createElement("div");
    item.className = `group flex items-center justify-between py-2 px-3 rounded-full cursor-pointer text-xs font-medium transition-all ${
      isActive ? "bg-[#282a2c] text-white" : "text-[#c4c7c5] hover:bg-[#282a2c]/60 hover:text-white"
    }`;
    
    item.innerHTML = `
      <div class="flex items-center gap-2.5 truncate flex-1" onclick="switchSession('${session.id}')">
        <span class="material-symbols-rounded text-sm text-[#8e918f]">chat_bubble</span>
        <span class="truncate">${session.title}</span>
      </div>
      <button class="opacity-0 group-hover:opacity-100 p-1 hover:text-[#ff8a80] text-[#8e918f] rounded-full transition-opacity" onclick="deleteSession(event, '${session.id}')">
        <span class="material-symbols-rounded text-xs">delete</span>
      </button>
    `;
    chatHistoryList.appendChild(item);
  });
}

window.switchSession = function(id) {
  currentSessionId = id;
  saveSessions();
  renderSessionList();
  renderCurrentChat();
  if (window.innerWidth < 768) {
    sidebar.classList.add("-translate-x-full");
    sidebarBackdrop.classList.add("hidden");
  }
};

window.deleteSession = function(event, id) {
  event.stopPropagation();
  sessions = sessions.filter(s => s.id !== id);
  if (currentSessionId === id) currentSessionId = sessions.length > 0 ? sessions[0].id : null;
  if (!currentSessionId) { createNewSession(); return; }
  saveSessions();
  renderSessionList();
  renderCurrentChat();
};

newChatBtn.addEventListener("click", createNewSession);

// --- RENDERING CHAT ---
function renderCurrentChat() {
  const session = getCurrentSession();
  if (!session || session.messages.length === 0) {
    emptyState.classList.remove("hidden");
    chatMessages.querySelectorAll(".chat-message-row").forEach(el => el.remove());
    headerChatTitle.innerText = "Gemini";
    return;
  }

  emptyState.classList.add("hidden");
  chatMessages.querySelectorAll(".chat-message-row").forEach(el => el.remove());
  headerChatTitle.innerText = session.title;

  session.messages.forEach(msg => appendMessageToDOM(msg.role, msg.content, msg.image, false));
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendMessageToDOM(role, text, imageBase64 = null, scroll = true) {
  emptyState.classList.add("hidden");
  const isUser = role === "user";

  const row = document.createElement("div");
  row.className = `chat-message-row flex gap-4 ${isUser ? "justify-end" : "justify-start"} animate-fadeIn`;

  const htmlContent = isUser ? `<p class="whitespace-pre-wrap">${escapeHtml(text)}</p>` : marked.parse(text || "");
  let imageTag = imageBase64 ? `<img src="${imageBase64}" class="max-w-xs max-h-56 rounded-2xl mb-3 border border-[#333538] object-cover shadow">` : "";

  const avatar = isUser
    ? `<div class="w-8 h-8 rounded-full bg-[#4285F4] flex items-center justify-center text-xs font-semibold text-white shadow">${currentUser ? currentUser.username.charAt(0).toUpperCase() : "U"}</div>`
    : `<div class="w-8 h-8 rounded-full bg-gradient-to-tr from-[#4285F4] via-[#9B72CB] to-[#D96570] flex items-center justify-center text-white shadow"><span class="material-symbols-rounded text-base">spark</span></div>`;

  const speechBtn = !isUser
    ? `<button class="tts-action-btn mt-2 p-1.5 rounded-full hover:bg-white/5 inline-flex items-center gap-1.5 transition group" title="Vorlesen">
        ${getTTSButtonHTML(false)}
      </button>`
    : "";

  row.innerHTML = `
    ${!isUser ? avatar : ""}
    <div class="flex flex-col max-w-[88%] md:max-w-[80%] ${isUser ? "items-end" : "items-start"}">
      <div class="${
        isUser
          ? "bg-[#282a2c] text-white px-5 py-3.5 rounded-3xl rounded-tr-sm text-sm"
          : "text-[#e3e3e3] px-1 py-1 markdown-body w-full"
      }">
        ${imageTag}
        <div class="message-text-container">${htmlContent}</div>
      </div>
      ${speechBtn}
    </div>
    ${isUser ? avatar : ""}
  `;

  if (!isUser) {
    const btn = row.querySelector(".tts-action-btn");
    if (btn) btn.addEventListener("click", () => toggleTTS(btn, text));
  }

  chatMessages.appendChild(row);
  if (scroll) chatMessages.scrollTop = chatMessages.scrollHeight;
  return row;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.innerText = text;
  return div.innerHTML;
}

document.querySelectorAll(".preset-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const prompt = btn.querySelector("span").innerText.trim();
    chatInput.value = prompt;
    chatInput.dispatchEvent(new Event('input'));
    sendMessage();
  });
});

// --- SEND MESSAGE ---
async function sendMessage() {
  const prompt = chatInput.value.trim();
  if (!prompt && !currentImageBase64) return;

  const session = getCurrentSession();
  if (!session) return;

  if (session.messages.length === 0 && prompt) {
    session.title = prompt.substring(0, 26) + (prompt.length > 26 ? "..." : "");
    headerChatTitle.innerText = session.title;
    renderSessionList();
  }

  const imgToSend = currentImageBase64;
  chatInput.value = "";
  chatInput.style.height = "auto";
  removeImageBtn.click();

  session.messages.push({ role: "user", content: prompt, image: imgToSend });
  saveSessions();
  appendMessageToDOM("user", prompt, imgToSend);

  const botRow = appendMessageToDOM("model", "");
  const textContainer = botRow.querySelector(".message-text-container");
  textContainer.innerHTML = '<div class="flex items-center gap-2 text-sm text-[#7ca5f5] py-2"><span class="material-symbols-rounded animate-spin text-lg">progress_activity</span><span>Gemini denkt nach...</span></div>';

  sendBtn.disabled = true;

  const engineModeSelect = document.getElementById("engine-mode-select");
  const selectedMode = engineModeSelect ? engineModeSelect.value : "turbo";

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { 
        "Content-Type": "application/json",
        "Authorization": `Bearer ${authToken}`
      },
      body: JSON.stringify({
        prompt: prompt,
        history: session.messages.slice(0, -1),
        mode: selectedMode,
        image_base64: imgToSend
      })
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || "Serverfehler");
    }

    const data = await response.json();
    const fullResponseText = data.text || "Keine Antwort erhalten.";
    
    // Markdown Text rendern
    textContainer.innerHTML = marked.parse(fullResponseText);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    // In Session speichern
    session.messages.push({ role: "model", content: fullResponseText });
    saveSessions();

    // Vorlese-Button binden
    const botTTSBtn = botRow.querySelector(".tts-action-btn");
    if (botTTSBtn) {
      botTTSBtn.onclick = () => toggleTTS(botTTSBtn, fullResponseText);
    }

    // Auto-Play falls aktiviert
    if (autoPlayToggle.checked && fullResponseText) {
      toggleTTS(botTTSBtn, fullResponseText);
    }

  } catch (error) {
    textContainer.innerHTML = `<div class="text-[#ff8a80] p-3 rounded-2xl bg-[#ff8a80]/10 border border-[#ff8a80]/20 text-xs">⚠️ ${error.message}</div>`;
  } finally {
    sendBtn.disabled = false;
  }
}

sendBtn.addEventListener("click", sendMessage);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// App Start
checkAuthStatus();
if (!currentSessionId || sessions.length === 0) createNewSession();
else { renderSessionList(); renderCurrentChat(); }
