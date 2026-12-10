/**
 * Ripple - Phase 3 ("Hey Ripple" Voice + Big Attentive Listening Eyes + Gemini API + Smart Alarms/Reminders + Vision Mimicry)
 * - Listening Expression: Eyes noticeably enlarge (+18% scale) and perk up attentively with subtle pulse & sound waves
 *   so it genuinely feels like Ripple is listening closely to you!
 * - Wake Word ("Hey Ripple"): Continuous Web SpeechRecognition listener + manual "Listen Now" trigger
 * - Gemini API Brain (gemini-2.5-flash): Answers questions naturally in Hindi/English with talking eye motion & TTS voice
 * - Voice & Scheduled Alarms/Reminders: Persistent localStorage alarms/reminders with 12-second continuous sound loop
 *   and voice stop command ("Hey Ripple, stop alarm" / "band karo")
 * - Smart Vision Activity Mimicry: Uses camera snapshot + Gemini Vision to detect Reading 📖 or Music 🎧
 */

const canvas = document.getElementById("rippleCanvas");
const ctx = canvas.getContext("2d");

const camVideo = document.getElementById("camVideo");
const motionCanvas = document.getElementById("motionCanvas");
const motionCtx = motionCanvas.getContext("2d", { willReadFrequently: true });
const visionCanvas = document.getElementById("visionCanvas");
const visionCtx = visionCanvas.getContext("2d");

const quickMenuBtn = document.getElementById("quickMenuBtn");
const settingsModal = document.getElementById("settingsModal");
const closeSettings = document.getElementById("closeSettings");
const btnToggleCam = document.getElementById("btnToggleCam");
const camStatusText = document.getElementById("camStatusText");
const camPill = document.getElementById("camPill");
const camPillText = document.getElementById("camPillText");

const micPill = document.getElementById("micPill");
const micPillText = document.getElementById("micPillText");
const geminiKeyInput = document.getElementById("geminiKeyInput");
const btnSaveKey = document.getElementById("btnSaveKey");
const btnToggleMic = document.getElementById("btnToggleMic");
const btnListenNow = document.getElementById("btnListenNow");
const voiceStatusText = document.getElementById("voiceStatusText");
const lastHeardText = document.getElementById("lastHeardText");
const lastReplyText = document.getElementById("lastReplyText");
const scheduleList = document.getElementById("scheduleList");
const toggleAutoVision = document.getElementById("toggleAutoVision");

const CYAN = "#00E5FF";
const GLOW_BLUR = 7;
const SLEEP_TIMEOUT_MS = 330000; // 5.5 minutes
const ALERT_DURATION_MS = 12000; // 12 seconds continuous alert
const STORAGE_KEY_API = "ripple_gemini_api_key";
const STORAGE_KEY_SCHEDULES = "ripple_schedules_v1";

const state = {
  width: 0,
  height: 0,
  dpr: Math.min(window.devicePixelRatio || 1, 2.5),

  // Mode: 'eyes' | 'morphToClock' | 'clock' | 'morphToEyes' | 'alarm' | 'reminder'
  mode: "eyes",
  morphProgress: 0,
  morphStartTime: 0,
  morphDuration: 1250,

  // Expression: 'normal' | 'listening' | 'curious' | 'excited' | 'happy' | 'reading' | 'music' | 'sleepy'
  expression: "normal",
  expressionTimer: 0,

  // Smooth Gaze
  lookX: 0,
  lookY: 0,
  velX: 0,
  velY: 0,
  targetLookX: 0,
  targetLookY: 0,
  touchHoldUntil: 0,

  // Proximity Squeeze
  proximityFactor: 0,
  targetProximityFactor: 0,

  // Blinking
  blinkValue: 0,
  isBlinking: false,
  blinkProgress: 0,
  nextBlinkTime: performance.now() + 4500,

  // Camera tracking
  cameraEnabled: false,
  cameraStream: null,
  prevFrameData: null,
  lastMotionProcessTime: 0,
  smoothCentroidX: 32,
  smoothCentroidY: 24,
  lastPresenceTime: performance.now(),
  wasAway: false,
  lastExcitedTime: 0,
  camTrackingActiveUntil: 0,
  autoVisionEnabled: false,
  lastVisionCheckTime: 0,

  // Voice & AI State
  geminiApiKey: localStorage.getItem(STORAGE_KEY_API) || "",
  micEnabled: false,
  isAwakeListening: false, // True when "Hey Ripple" triggered active command capture
  awakeUntil: 0,
  isSpeaking: false,
  recognition: null,

  // Scheduled Alarms & Reminders
  schedules: [],
  alertIntervalId: null,
  alertTimeoutId: null,

  // Timers
  lastFrameTime: performance.now(),
  nextGazeTime: performance.now() + 5000,
  nextClockTime: performance.now() + 28000,
  clockHoldTimer: null,

  autoClock: true,
  soundEnabled: true
};

if (state.geminiApiKey) {
  geminiKeyInput.value = state.geminiApiKey;
}

// ==========================================
// 1. AUDIO SYNTHESIZER & CONTINUOUS ALARM LOOP
// ==========================================
let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

function playSingleAlertBurst(type = "alarm") {
  if (!state.soundEnabled) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const freqs = type === "alarm" ? [980, 1240, 1480, 1120] : [760, 1020, 880, 1180];
  freqs.forEach((f, idx) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.connect(g);
    g.connect(audioCtx.destination);
    o.type = type === "alarm" ? "square" : "triangle";
    const t0 = now + idx * 0.14;
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(f * 1.12, t0 + 0.09);
    g.gain.setValueAtTime(0.07, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
    o.start(t0);
    o.stop(t0 + 0.12);
  });
}

function playSound(type) {
  if (!state.soundEnabled) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  if (type === "chirp" || type === "listen") {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.type = "sine";
    osc.frequency.setValueAtTime(type === "listen" ? 720 : 640, now);
    osc.frequency.exponentialRampToValueAtTime(type === "listen" ? 1360 : 1220, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.16);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (type === "excited") {
    [600, 900, 760, 1320].forEach((freq, idx) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g);
      g.connect(audioCtx.destination);
      o.type = "sine";
      const t0 = now + idx * 0.07;
      o.frequency.setValueAtTime(freq, t0);
      o.frequency.exponentialRampToValueAtTime(freq * 1.2, t0 + 0.06);
      g.gain.setValueAtTime(0.08, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.07);
      o.start(t0);
      o.stop(t0 + 0.072);
    });
  } else if (type === "morph") {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.type = "sine";
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(820, now + 0.25);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.start(now);
    osc.stop(now + 0.28);
  }
}

function stopActiveAlert() {
  clearInterval(state.alertIntervalId);
  clearTimeout(state.alertTimeoutId);
  state.alertIntervalId = null;
  state.alertTimeoutId = null;
  if (state.mode === "alarm" || state.mode === "reminder") {
    state.mode = "eyes";
    state.expression = "happy";
    state.expressionTimer = performance.now() + 1800;
  }
}
window.stopRippleAlert = stopActiveAlert;

function triggerAlert(type, durationMs = ALERT_DURATION_MS, label = "") {
  stopActiveAlert();
  state.morphProgress = 0;
  state.mode = type;
  playSingleAlertBurst(type);

  state.alertIntervalId = setInterval(() => {
    if (state.mode === "alarm" || state.mode === "reminder") {
      playSingleAlertBurst(type);
    }
  }, 1150);

  state.alertTimeoutId = setTimeout(() => {
    stopActiveAlert();
    state.expression = "normal";
  }, durationMs);

  if (label) {
    speakText(type === "alarm" ? `Alarm! ${label}` : `Reminder! ${label}`);
  }
}

// ==========================================
// 2. ALARMS & REMINDERS SCHEDULER (LOCALSTORAGE)
// ==========================================
function loadSchedules() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SCHEDULES);
    state.schedules = raw ? JSON.parse(raw) : [];
  } catch (_) {
    state.schedules = [];
  }
  renderScheduleList();
}

function saveSchedules() {
  localStorage.setItem(STORAGE_KEY_SCHEDULES, JSON.stringify(state.schedules));
  renderScheduleList();
}

function addScheduleItem(type, triggerTimestamp, label) {
  state.schedules.push({
    id: Date.now() + Math.random(),
    type, // 'alarm' | 'reminder'
    time: triggerTimestamp,
    label: label || (type === "alarm" ? "Wake up" : "Task reminder"),
    triggered: false
  });
  saveSchedules();
}

function renderScheduleList() {
  if (!scheduleList) return;
  const upcoming = state.schedules.filter((s) => !s.triggered);
  if (upcoming.length === 0) {
    scheduleList.innerHTML = `<li class="empty-item">No active alarms or reminders</li>`;
    return;
  }
  scheduleList.innerHTML = upcoming
    .map((item) => {
      const d = new Date(item.time);
      const tStr = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const icon = item.type === "alarm" ? "⏰" : "🔔";
      return `<li>
        <span>${icon} <strong>${tStr}</strong> — ${item.label}</span>
        <button class="del-sched-btn" data-del-id="${item.id}" type="button">✕</button>
      </li>`;
    })
    .join("");

  scheduleList.querySelectorAll("[data-del-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.getAttribute("data-del-id"));
      state.schedules = state.schedules.filter((s) => s.id !== id);
      saveSchedules();
    });
  });
}

function checkDueSchedules() {
  const now = Date.now();
  let changed = false;
  for (const item of state.schedules) {
    if (!item.triggered && now >= item.time) {
      item.triggered = true;
      changed = true;
      triggerAlert(item.type, ALERT_DURATION_MS, item.label);
    }
  }
  if (changed) {
    state.schedules = state.schedules.filter((s) => !s.triggered);
    saveSchedules();
  }
}

loadSchedules();

// ==========================================
// 3. TEXT-TO-SPEECH (WITH TALKING EYE MOTION)
// ==========================================
function speakText(text) {
  if (!text) return;
  lastReplyText.textContent = text;
  if (!("speechSynthesis" in window)) return;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    // Detect Hindi Devanagari or Hinglish/English
    const hasHindi = /[ऀ-ॿ]/.test(text);
    utter.lang = hasHindi ? "hi-IN" : "en-IN";
    utter.pitch = 1.22; // Slightly higher cute companion tone
    utter.rate = 1.03;

    utter.onstart = () => {
      state.isSpeaking = true;
      if (state.mode === "eyes") state.expression = "happy";
    };
    utter.onend = () => {
      state.isSpeaking = false;
      if (state.mode === "eyes" && state.expression === "happy") {
        state.expression = "normal";
      }
    };
    utter.onerror = () => {
      state.isSpeaking = false;
    };

    window.speechSynthesis.speak(utter);
  } catch (_) {
    state.isSpeaking = false;
  }
}

// ==========================================
// 4. GEMINI API BRAIN & VISION ACTIVITY MIMICRY
// ==========================================
function captureCameraBase64() {
  if (!state.cameraEnabled || !state.cameraStream || camVideo.videoWidth === 0) return null;
  visionCtx.drawImage(camVideo, 0, 0, visionCanvas.width, visionCanvas.height);
  const dataUrl = visionCanvas.toDataURL("image/jpeg", 0.65);
  return dataUrl.split(",")[1];
}

async function detectUserActivityWithVision() {
  if (!state.geminiApiKey) {
    speakText("Please save your Gemini API key in controls first.");
    return;
  }
  if (!state.cameraEnabled) {
    speakText("Please turn on the front camera first so I can see you.");
    return;
  }

  const base64Img = captureCameraBase64();
  if (!base64Img) return;

  state.expression = "curious";
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.geminiApiKey)}`;
    const body = {
      contents: [
        {
          parts: [
            {
              text: "Look at the user in front of the desk camera. Classify their primary activity into ONE word only: READING (if holding/reading a book, notebook, or studying), MUSIC (if wearing headphones/earbuds or vibing to music), or IDLE (anything else). Reply with ONLY that single uppercase word."
            },
            {
              inline_data: {
                mime_type: "image/jpeg",
                data: base64Img
              }
            }
          ]
        }
      ]
    };

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    const raw = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim().toUpperCase();

    if (raw.includes("READING")) {
      state.mode = "eyes";
      state.expression = "reading";
      state.expressionTimer = performance.now() + 25000;
      playSound("chirp");
      speakText("Padhai chal rahi hai! Main bhi book padhta hoon.");
    } else if (raw.includes("MUSIC")) {
      state.mode = "eyes";
      state.expression = "music";
      state.expressionTimer = performance.now() + 25000;
      playSound("excited");
      speakText("Music vibe! Main bhi headphones laga leta hoon.");
    } else {
      state.expression = "normal";
      speakText("Aap desk par baithe hain, main yahin hoon!");
    }
  } catch (err) {
    state.expression = "normal";
  }
}

function parseLocalVoiceCommand(transcript) {
  const text = transcript.toLowerCase().trim();

  // 1. Stop active alarm / reminder
  if (
    text.includes("stop alarm") ||
    text.includes("stop reminder") ||
    text.includes("alarm band") ||
    text.includes("band karo") ||
    text.includes("chup") ||
    text.includes("dismiss")
  ) {
    stopActiveAlert();
    playSound("chirp");
    speakText("Theek hai, band kar diya.");
    return true;
  }

  // 2. Show time (morph to clock)
  if (
    text.includes("what time") ||
    text.includes("time kya") ||
    text.includes("kitne baje") ||
    text.includes("samay") ||
    text.includes("clock")
  ) {
    triggerClockMorph(5500);
    const now = new Date();
    speakText(`Abhi ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} hue hain.`);
    return true;
  }

  // 3. Check activity mimicry
  if (
    text.includes("kya kar raha") ||
    text.includes("dekho") ||
    text.includes("what am i doing") ||
    text.includes("watch me")
  ) {
    detectUserActivityWithVision();
    return true;
  }

  // 4. Relative Alarm / Reminder ("in X minutes")
  const inMinMatch = text.match(/(alarm|remind|reminder).*?(\d+)\s*(minute|minutes|min|मिनट)/i);
  if (inMinMatch) {
    const isAlarm = inMinMatch[1].toLowerCase().includes("alarm");
    const mins = parseInt(inMinMatch[2], 10);
    if (mins > 0 && mins <= 720) {
      const targetTs = Date.now() + mins * 60000;
      addScheduleItem(isAlarm ? "alarm" : "reminder", targetTs, `${mins} min ${isAlarm ? "alarm" : "reminder"}`);
      playSound("excited");
      speakText(`${mins} minute baad ke liye ${isAlarm ? "alarm" : "reminder"} set kar diya hai.`);
      return true;
    }
  }

  // 5. Specific clock time Alarm/Reminder ("set alarm for 7:30 am" / "7 baje")
  const timeMatch = text.match(/(alarm|remind|reminder).*?(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)?/i);
  if (timeMatch) {
    const isAlarm = timeMatch[1].toLowerCase().includes("alarm");
    let hr = parseInt(timeMatch[2], 10);
    const min = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
    const meridiem = (timeMatch[4] || "").toLowerCase();

    if (hr >= 1 && hr <= 23 && min >= 0 && min <= 59) {
      if (meridiem === "pm" && hr < 12) hr += 12;
      if (meridiem === "am" && hr === 12) hr = 0;

      const target = new Date();
      target.setHours(hr, min, 0, 0);
      if (target.getTime() <= Date.now()) {
        target.setDate(target.getDate() + 1); // Next day if time already passed today
      }
      addScheduleItem(isAlarm ? "alarm" : "reminder", target.getTime(), `${hr}:${String(min).padStart(2, "0")}`);
      playSound("excited");
      speakText(`${target.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ka ${isAlarm ? "alarm" : "reminder"} set ho gaya.`);
      return true;
    }
  }

  return false;
}

async function askGeminiAssistant(userQuery) {
  if (parseLocalVoiceCommand(userQuery)) return;

  if (!state.geminiApiKey) {
    state.expression = "curious";
    state.expressionTimer = performance.now() + 2500;
    speakText("Pehle Controls mein apni Gemini API key save kijiye Sir.");
    return;
  }

  state.expression = "curious";
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.geminiApiKey)}`;
    const body = {
      system_instruction: {
        parts: [
          {
            text: "You are Ripple, a cute, expressive desktop AI pet created by Dheeraj Sir. Reply in 1 to 2 short, warm, conversational sentences in the same language the user spoke (Hindi, Hinglish, or English). Never use markdown, emojis, or bullet points because your reply will be spoken aloud via Text-to-Speech."
          }
        ]
      },
      contents: [{ parts: [{ text: userQuery }] }]
    };

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (reply) {
      speakText(reply);
    } else {
      state.expression = "normal";
      speakText("Mujhe samajh nahi aaya, ek baar phir boliye.");
    }
  } catch (err) {
    state.expression = "normal";
    speakText("Network ya API key mein kuch dikkat aa rahi hai.");
  }
}

// ==========================================
// 5. "HEY RIPPLE" WAKE WORD & LISTENING MODE
// ==========================================
function activateListeningMode(durationMs = 7000) {
  initAudio();
  state.lastPresenceTime = performance.now();

  if (state.mode === "clock") {
    clearTimeout(state.clockHoldTimer);
    state.mode = "morphToEyes";
    state.morphStartTime = performance.now();
  }

  state.isAwakeListening = true;
  state.awakeUntil = performance.now() + durationMs;
  state.expression = "listening";
  state.expressionTimer = state.awakeUntil;
  state.targetLookX = 0;
  state.targetLookY = 0;

  micPill.classList.remove("hidden");
  micPillText.textContent = "LISTENING...";
  playSound("listen");
}

function startVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceStatusText.textContent = "Voice: SpeechRecognition not supported in this browser";
    return;
  }

  if (state.recognition) {
    try {
      state.recognition.stop();
    } catch (_) {}
  }

  const rec = new SpeechRecognition();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = "en-IN";

  rec.onstart = () => {
    state.micEnabled = true;
    btnToggleMic.textContent = '⏹ Stop "Hey Ripple" Mic';
    btnToggleMic.classList.add("active");
    micPill.classList.remove("hidden");
    micPillText.textContent = "HEY RIPPLE";
    voiceStatusText.textContent = 'Voice: Active — Say "Hey Ripple" to wake me!';
  };

  rec.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const transcript = res[0].transcript.trim();
      if (!transcript) continue;

      lastHeardText.textContent = transcript;
      const lower = transcript.toLowerCase();

      // Wake word check ("Hey Ripple", "Hi Ripple", "Ripple")
      const wakeMatch = lower.match(/(?:hey|hi|hello|ok|okay)?\s*ripple[,!\s]*(.*)/i);
      if (wakeMatch) {
        const afterWake = (wakeMatch[1] || "").trim();
        if (!state.isAwakeListening) {
          activateListeningMode(7500);
        }
        // If user spoke command in same breath ("Hey Ripple set alarm for 7 am") and it's final
        if (res.isFinal && afterWake.length > 2) {
          state.isAwakeListening = false;
          micPillText.textContent = "HEY RIPPLE";
          askGeminiAssistant(afterWake);
        }
      } else if (state.isAwakeListening && res.isFinal) {
        // User already said "Hey Ripple" and now spoke their question/command
        state.isAwakeListening = false;
        micPillText.textContent = "HEY RIPPLE";
        askGeminiAssistant(transcript);
      } else if (
        (state.mode === "alarm" || state.mode === "reminder") &&
        (lower.includes("stop") || lower.includes("band") || lower.includes("dismiss"))
      ) {
        // Direct voice stop during active alarm even without saying wake word
        stopActiveAlert();
        playSound("chirp");
      }
    }
  };

  rec.onerror = (e) => {
    if (e.error === "not-allowed") {
      state.micEnabled = false;
      voiceStatusText.textContent = "Voice: Microphone permission denied";
      micPill.classList.add("hidden");
    }
  };

  rec.onend = () => {
    // Auto-restart continuous listening if mic toggle is still ON
    if (state.micEnabled) {
      setTimeout(() => {
        try {
          rec.start();
        } catch (_) {}
      }, 250);
    }
  };

  state.recognition = rec;
  try {
    rec.start();
  } catch (err) {
    voiceStatusText.textContent = "Voice: Could not start microphone";
  }
}

function stopVoiceRecognition() {
  state.micEnabled = false;
  state.isAwakeListening = false;
  if (state.recognition) {
    try {
      state.recognition.stop();
    } catch (_) {}
    state.recognition = null;
  }
  btnToggleMic.textContent = '🎙 Start "Hey Ripple" Mic';
  btnToggleMic.classList.remove("active");
  micPill.classList.add("hidden");
  voiceStatusText.textContent = "Voice: Off";
}

// ==========================================
// 6. CALM & STABLE CAMERA MOTION TRACKER
// ==========================================
function setCamUI(active, msg, pill = "CAM TRACK") {
  state.cameraEnabled = active;
  if (active) {
    btnToggleCam.textContent = "⏹ Stop Front Camera";
    btnToggleCam.classList.add("active");
    camPill.classList.remove("hidden");
    camPillText.textContent = pill;
  } else {
    btnToggleCam.textContent = "📷 Start Front Camera";
    btnToggleCam.classList.remove("active");
    camPill.classList.add("hidden");
  }
  if (msg) camStatusText.textContent = msg;
}

async function startCamera() {
  initAudio();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setCamUI(false, "Camera: API not supported in this browser");
    return;
  }

  setCamUI(false, "Camera: Requesting permission...");
  const tries = [
    { video: { facingMode: { ideal: "user" }, width: { ideal: 320 }, height: { ideal: 240 } }, audio: false },
    { video: { facingMode: "user" }, audio: false },
    { video: true, audio: false }
  ];

  let stream = null;
  for (const c of tries) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(c);
      if (stream) break;
    } catch (_) {}
  }

  if (!stream) {
    setCamUI(false, "Camera: Permission denied or busy");
    return;
  }

  state.cameraStream = stream;
  camVideo.srcObject = stream;
  try {
    await camVideo.play();
  } catch (_) {}

  state.prevFrameData = null;
  state.smoothCentroidX = motionCanvas.width / 2;
  state.smoothCentroidY = motionCanvas.height / 2;
  state.lastPresenceTime = performance.now();
  state.wasAway = false;
  setCamUI(true, "Camera: Active (Tracking + Vision ready)", "CAM TRACK");
  playSound("chirp");
}

function stopCamera() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((t) => t.stop());
    state.cameraStream = null;
  }
  camVideo.srcObject = null;
  state.prevFrameData = null;
  state.targetProximityFactor = 0;
  setCamUI(false, "Camera: Off");
}

function processCameraMotion(now) {
  if (!state.cameraEnabled || !state.cameraStream) return;
  if (now - state.lastMotionProcessTime < 110) return;
  state.lastMotionProcessTime = now;

  if (camVideo.videoWidth === 0 || camVideo.videoHeight === 0) return;

  const w = motionCanvas.width;
  const h = motionCanvas.height;
  motionCtx.drawImage(camVideo, 0, 0, w, h);
  const frame = motionCtx.getImageData(0, 0, w, h).data;

  if (!state.prevFrameData) {
    state.prevFrameData = new Uint8ClampedArray(frame);
    return;
  }

  let sumX = 0, sumY = 0, weight = 0, changedPx = 0, lumaSum = 0;
  let minX = w, maxX = 0, minY = h, maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const cLuma = (frame[idx] * 2 + frame[idx + 1] * 5 + frame[idx + 2]) >> 3;
      const pLuma = (state.prevFrameData[idx] * 2 + state.prevFrameData[idx + 1] * 5 + state.prevFrameData[idx + 2]) >> 3;
      lumaSum += cLuma;

      const diff = Math.abs(cLuma - pLuma);
      if (diff > 20) {
        const sx = w - 1 - x;
        const wgt = diff - 16;
        sumX += sx * wgt;
        sumY += y * wgt;
        weight += wgt;
        changedPx++;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  state.prevFrameData.set(frame);
  const avgLuma = lumaSum / (w * h);

  if (avgLuma < 10 || now - state.lastPresenceTime > SLEEP_TIMEOUT_MS) {
    state.wasAway = true;
    state.targetProximityFactor = 0;
    camPillText.textContent = "CAM SLEEP";
    if (state.mode === "eyes" && state.expression === "normal") {
      state.expression = "sleepy";
    }
    return;
  }

  camPillText.textContent = "CAM TRACK";

  if (weight > 950 && changedPx > 24) {
    const rawCx = sumX / weight;
    const rawCy = sumY / weight;
    state.smoothCentroidX = lerp(state.smoothCentroidX, rawCx, 0.22);
    state.smoothCentroidY = lerp(state.smoothCentroidY, rawCy, 0.22);

    let nx = ((state.smoothCentroidX / w) - 0.5) * 1.9;
    let ny = ((state.smoothCentroidY / h) - 0.5) * 1.85;
    if (Math.abs(nx) < 0.14) nx = 0;
    if (Math.abs(ny) < 0.14) ny = 0;

    const spreadW = Math.max(0, (maxX - minX) / w);
    const spreadH = Math.max(0, (maxY - minY) / h);
    const closeness = Math.min(1, Math.max(0, ((spreadW + spreadH) * 0.5 - 0.34) / 0.55));
    state.targetProximityFactor = closeness * 0.24;

    if (state.wasAway || state.expression === "sleepy") {
      state.wasAway = false;
      if (now - state.lastExcitedTime > 12000) {
        state.lastExcitedTime = now;
        if (state.mode === "clock") {
          clearTimeout(state.clockHoldTimer);
          state.mode = "morphToEyes";
          state.morphStartTime = now;
        }
        triggerTemporaryExpression("excited", 2600);
        playSound("excited");
      } else if (state.expression === "sleepy") {
        state.expression = "normal";
      }
    }

    state.lastPresenceTime = now;

    if (state.touchHoldUntil === 0 && !state.isAwakeListening && state.mode === "eyes") {
      state.targetLookX = Math.max(-0.85, Math.min(0.85, nx));
      state.targetLookY = Math.max(-0.8, Math.min(0.8, ny));
      state.camTrackingActiveUntil = now + 1500;
      state.nextGazeTime = now + 4500;
    }
  } else {
    state.smoothCentroidX = lerp(state.smoothCentroidX, w / 2, 0.15);
    state.smoothCentroidY = lerp(state.smoothCentroidY, h / 2, 0.15);
    if (state.camTrackingActiveUntil > 0 && now >= state.camTrackingActiveUntil) {
      state.camTrackingActiveUntil = 0;
      state.targetLookX = 0;
      state.targetLookY = 0;
      state.targetProximityFactor = 0;
    }
  }

  // Optional periodic Vision Activity Mimicry (every 2 minutes when enabled)
  if (
    state.autoVisionEnabled &&
    state.geminiApiKey &&
    state.mode === "eyes" &&
    !state.isAwakeListening &&
    now - state.lastVisionCheckTime > 120000
  ) {
    state.lastVisionCheckTime = now;
    detectUserActivityWithVision();
  }
}

// ==========================================
// 7. CANVAS RESIZE & WAKE LOCK
// ==========================================
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  state.width = rect.width || (window.visualViewport ? window.visualViewport.width : window.innerWidth);
  state.height = rect.height || (window.visualViewport ? window.visualViewport.height : window.innerHeight);
  canvas.width = Math.round(state.width * state.dpr);
  canvas.height = Math.round(state.height * state.dpr);
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}

window.addEventListener("resize", resizeCanvas);
window.addEventListener("orientationchange", () => {
  setTimeout(resizeCanvas, 80);
  setTimeout(resizeCanvas, 300);
});
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", resizeCanvas);
}
resizeCanvas();

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator) {
      wakeLock = await navigator.wakeLock.request("screen");
    }
  } catch (_) {}
}

// ==========================================
// 8. MATH & DRAWING HELPERS
// ==========================================
function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInOutQuint(t) {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

function easeOutBack(t) {
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function drawSquircleEye(cx, cy, w, h, radius, pinch = 0, skewY = 0, squeeze = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  if (skewY !== 0) {
    ctx.transform(1, skewY, 0, 1, 0, 0);
  }

  const effH = h * (1 - squeeze * 0.42);
  const hw = w / 2;
  const hh = effH / 2;
  const r = Math.min(radius + squeeze * 18, hw, hh);
  const p = pinch * hh * 0.45;

  ctx.beginPath();
  ctx.moveTo(-hw + r, -hh);
  if (pinch > 0.004) {
    ctx.bezierCurveTo(-hw * 0.28, -hh, -hw * 0.16, -hh + p, 0, -hh + p);
    ctx.bezierCurveTo(hw * 0.16, -hh + p, hw * 0.28, -hh, hw - r, -hh);
  } else {
    ctx.lineTo(hw - r, -hh);
  }
  ctx.quadraticCurveTo(hw, -hh, hw, -hh + r);
  ctx.lineTo(hw, hh - r);
  ctx.quadraticCurveTo(hw, hh, hw - r, hh);

  if (pinch > 0.004) {
    ctx.bezierCurveTo(hw * 0.28, hh, hw * 0.16, hh - p, 0, hh - p);
    ctx.bezierCurveTo(-hw * 0.16, hh - p, -hw * 0.28, hh, -hw + r, hh);
  } else {
    ctx.lineTo(-hw + r, hh);
  }
  ctx.quadraticCurveTo(-hw, hh, -hw, hh - r);
  ctx.lineTo(-hw, -hh + r);
  ctx.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSparkleStar(x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(0, 0, size, 0);
  ctx.quadraticCurveTo(0, 0, 0, size);
  ctx.quadraticCurveTo(0, 0, -size, 0);
  ctx.quadraticCurveTo(0, 0, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStylishSevenSegment(char, x, y, w, h, alpha = 1, showGhost = true) {
  const segMap = {
    "0": [1, 1, 1, 1, 1, 1, 0],
    "1": [0, 1, 1, 0, 0, 0, 0],
    "2": [1, 1, 0, 1, 1, 0, 1],
    "3": [1, 1, 1, 1, 0, 0, 1],
    "4": [0, 1, 1, 0, 0, 1, 1],
    "5": [1, 0, 1, 1, 0, 1, 1],
    "6": [1, 0, 1, 1, 1, 1, 1],
    "7": [1, 1, 1, 0, 0, 0, 0],
    "8": [1, 1, 1, 1, 1, 1, 1],
    "9": [1, 1, 1, 1, 0, 1, 1]
  };
  const active = segMap[char] || [0, 0, 0, 0, 0, 0, 0];
  ctx.save();

  const t = Math.max(3.5, w * 0.155);
  const gap = t * 0.4;
  const halfH = h / 2;
  const bevel = t * 0.48;

  function drawHexH(sx, sy, sw) {
    const x1 = sx + gap;
    const x2 = sx + sw - gap;
    const ht = t / 2;
    ctx.beginPath();
    ctx.moveTo(x1, sy);
    ctx.lineTo(x1 + bevel, sy - ht);
    ctx.lineTo(x2 - bevel, sy - ht);
    ctx.lineTo(x2, sy);
    ctx.lineTo(x2 - bevel, sy + ht);
    ctx.lineTo(x1 + bevel, sy + ht);
    ctx.closePath();
    ctx.fill();
  }

  function drawHexV(sx, sy, sh) {
    const y1 = sy + gap;
    const y2 = sy + sh - gap;
    const ht = t / 2;
    ctx.beginPath();
    ctx.moveTo(sx, y1);
    ctx.lineTo(sx + ht, y1 + bevel);
    ctx.lineTo(sx + ht, y2 - bevel);
    ctx.lineTo(sx, y2);
    ctx.lineTo(sx - ht, y2 - bevel);
    ctx.lineTo(sx - ht, y1 + bevel);
    ctx.closePath();
    ctx.fill();
  }

  const renderPass = (isGhost) => {
    if (isGhost) {
      ctx.globalAlpha = alpha * 0.07;
      ctx.shadowBlur = 0;
    } else {
      ctx.globalAlpha = alpha;
      ctx.shadowBlur = GLOW_BLUR;
    }
    if (isGhost ? !active[0] : active[0]) drawHexH(x, y, w);
    if (isGhost ? !active[1] : active[1]) drawHexV(x + w, y, halfH);
    if (isGhost ? !active[2] : active[2]) drawHexV(x + w, y + halfH, halfH);
    if (isGhost ? !active[3] : active[3]) drawHexH(x, y + h, w);
    if (isGhost ? !active[4] : active[4]) drawHexV(x, y + halfH, halfH);
    if (isGhost ? !active[5] : active[5]) drawHexV(x, y, halfH);
    if (isGhost ? !active[6] : active[6]) drawHexH(x, y + halfH, w);
  };

  if (showGhost) renderPass(true);
  renderPass(false);
  ctx.restore();
}

function drawCrispAmPm(ampm, x, y, w, h, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = CYAN;
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = GLOW_BLUR * 0.8;
  ctx.lineWidth = Math.max(2.6, h * 0.13);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const charW = w;
  const gap = w * 0.36;

  if (ampm[0] === "A") {
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + charW * 0.5, y);
    ctx.lineTo(x + charW, y + h);
    ctx.moveTo(x + charW * 0.18, y + h * 0.64);
    ctx.lineTo(x + charW * 0.82, y + h * 0.64);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y);
    ctx.lineTo(x + charW * 0.72, y);
    ctx.quadraticCurveTo(x + charW, y, x + charW, y + h * 0.27);
    ctx.quadraticCurveTo(x + charW, y + h * 0.54, x + charW * 0.72, y + h * 0.54);
    ctx.lineTo(x, y + h * 0.54);
    ctx.stroke();
  }

  const mx = x + charW + gap;
  ctx.beginPath();
  ctx.moveTo(mx, y + h);
  ctx.lineTo(mx, y);
  ctx.lineTo(mx + charW * 0.5, y + h * 0.56);
  ctx.lineTo(mx + charW, y);
  ctx.lineTo(mx + charW, y + h);
  ctx.stroke();

  ctx.restore();
}

// ==========================================
// 9. EXPRESSIONS & ATTENTIVE LISTENING EYES
// ==========================================
function renderEyes(time) {
  const cx = state.width / 2;
  const cy = state.height / 2;

  const baseSize = Math.min(state.height * 0.44, state.width * 0.23, 195);
  const baseGap = baseSize * 0.34;

  const gx = state.lookX;
  const gy = state.lookY;

  const offsetX = gx * (baseSize * 0.42);
  const offsetY = gy * (baseSize * 0.34);

  const leftScaleX = gx < 0 ? 1 + Math.abs(gx) * 0.24 : 1 - gx * 0.13;
  const rightScaleX = gx > 0 ? 1 + gx * 0.24 : 1 - Math.abs(gx) * 0.13;
  const verticalScale = 1 - gy * 0.08;

  // Speaking subtle rhythmic bounce when Ripple talks
  const talkPulse = state.isSpeaking ? 1 + Math.sin(time * 0.028) * 0.06 : 1;
  const breath = (1 + Math.sin(time * 0.0022) * 0.01) * talkPulse;
  const squeeze = state.proximityFactor;

  let shakeX = 0;
  let shakeY = 0;
  if (state.mode === "alarm" || state.mode === "reminder") {
    shakeX = Math.sin(time * 0.065) * 7.5;
    shakeY = Math.cos(time * 0.055) * 3.5;
  }

  const halfSpan = (baseSize + baseGap) / 2;
  const leftCenterX = cx - halfSpan + offsetX + shakeX;
  const rightCenterX = cx + halfSpan + offsetX + shakeX;
  const eyesCenterY = cy + offsetY + shakeY;

  ctx.save();
  ctx.fillStyle = CYAN;
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = GLOW_BLUR;

  // ALARM
  if (state.mode === "alarm") {
    const aw = baseSize * 0.92;
    const ah = baseSize * 1.18;
    drawSquircleEye(leftCenterX, eyesCenterY, aw, ah, ah * 0.48);
    drawSquircleEye(rightCenterX, eyesCenterY, aw, ah, ah * 0.48);

    ctx.font = `bold ${Math.round(baseSize * 0.36)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.save();
    ctx.translate(leftCenterX - aw * 0.72, eyesCenterY - ah * 0.35);
    ctx.rotate(-0.22);
    ctx.fillText("!", 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(rightCenterX + aw * 0.72, eyesCenterY - ah * 0.35);
    ctx.rotate(0.22);
    ctx.fillText("!", 0, 0);
    ctx.restore();

    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(leftCenterX, eyesCenterY, aw * 0.68, Math.PI * 0.75, Math.PI * 1.25);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightCenterX, eyesCenterY, aw * 0.68, -Math.PI * 0.25, Math.PI * 0.25);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // REMINDER
  if (state.mode === "reminder") {
    const rw = baseSize * 0.95;
    const rh = baseSize * 0.95;
    drawSquircleEye(leftCenterX, eyesCenterY + 18, rw, rh, rw * 0.28);
    drawSquircleEye(rightCenterX, eyesCenterY + 18, rw, rh, rw * 0.28);

    const bellY = eyesCenterY - rh * 0.72 + Math.sin(time * 0.02) * 5;
    const bellR = baseSize * 0.16;
    ctx.beginPath();
    ctx.arc(cx + shakeX, bellY, bellR, Math.PI, 0);
    ctx.lineTo(cx + shakeX + bellR * 1.35, bellY + bellR * 1.1);
    ctx.lineTo(cx + shakeX - bellR * 1.35, bellY + bellR * 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + shakeX, bellY + bellR * 1.3, bellR * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const openRatio = Math.max(0.035, 1 - state.blinkValue);

  // LISTENING ("Hey Ripple" -> Eyes perk up +18% bigger, wide & attentive with soft sound-wave arcs!)
  if (state.expression === "listening") {
    const listenGrow = 1.18 + Math.sin(time * 0.01) * 0.025;
    const lw = baseSize * listenGrow;
    const lh = baseSize * (listenGrow + 0.04) * openRatio;
    const rw = baseSize * listenGrow;
    const rh = baseSize * (listenGrow + 0.04) * openRatio;

    const wideSpan = halfSpan * 1.07;
    const lX = cx - wideSpan;
    const rX = cx + wideSpan;
    const lY = cy - 4;

    drawSquircleEye(lX, lY, lw, lh, lw * 0.32);
    drawSquircleEye(rX, lY, rw, rh, rw * 0.32);

    // Subtle attentive listening sound arcs on outer sides
    ctx.strokeStyle = CYAN;
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    [1, 2].forEach((ring) => {
      const waveAlpha = 0.35 + 0.45 * Math.sin(time * 0.012 - ring * 0.8);
      ctx.save();
      ctx.globalAlpha = Math.max(0.15, waveAlpha);
      const rad = lw * 0.56 + ring * 13;
      ctx.beginPath();
      ctx.arc(lX, lY, rad, Math.PI * 0.82, Math.PI * 1.18);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rX, lY, rad, -Math.PI * 0.18, Math.PI * 0.18);
      ctx.stroke();
      ctx.restore();
    });
  }
  // CURIOUS / THINKING (When querying Gemini API)
  else if (state.expression === "curious") {
    const lw = baseSize * 1.02 * breath;
    const lh = baseSize * 1.08 * openRatio * breath;
    const rw = baseSize * 0.88 * breath;
    const rh = baseSize * 0.84 * openRatio * breath;

    drawSquircleEye(leftCenterX, eyesCenterY + 5, lw, lh, lw * 0.28, 0, -0.06);
    drawSquircleEye(rightCenterX, eyesCenterY - 5, rw, rh, rw * 0.28, 0, 0.08);

    ctx.font = `bold ${Math.round(baseSize * 0.34)}px sans-serif`;
    ctx.fillText("?", rightCenterX + rw * 0.58, eyesCenterY - rh * 0.62);
  }
  // EXCITED
  else if (state.expression === "excited") {
    const bounce = Math.abs(Math.sin(time * 0.014)) * 14;
    const pulse = 1.08 + Math.sin(time * 0.02) * 0.05;
    const ew = baseSize * pulse * leftScaleX;
    const eh = baseSize * pulse * 1.06 * leftScaleX;
    const rw = baseSize * pulse * rightScaleX;
    const rh = baseSize * pulse * 1.06 * rightScaleX;

    drawSquircleEye(leftCenterX, eyesCenterY - bounce, ew, eh, ew * 0.34, 0, 0, squeeze * 0.5);
    drawSquircleEye(rightCenterX, eyesCenterY - bounce, rw, rh, rw * 0.34, 0, 0, squeeze * 0.5);

    ctx.fillStyle = "#000000";
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(leftCenterX, eyesCenterY - bounce + eh * 0.56, ew * 0.38, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(rightCenterX, eyesCenterY - bounce + rh * 0.56, rw * 0.38, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = CYAN;
    ctx.shadowBlur = GLOW_BLUR;
    drawSparkleStar(leftCenterX - ew * 0.68, eyesCenterY - eh * 0.42 - bounce * 0.5, 8 + Math.sin(time * 0.015) * 4);
    drawSparkleStar(rightCenterX + rw * 0.68, eyesCenterY - rh * 0.38 - bounce * 0.5, 8 + Math.cos(time * 0.015) * 4);
  }
  // READING MIMICRY
  else if (state.expression === "reading") {
    const scanX = Math.sin(time * 0.004) * (baseSize * 0.16);
    const rw = baseSize * 0.88;
    const rh = baseSize * 0.66 * openRatio;
    const eyeY = eyesCenterY - baseSize * 0.14;

    drawSquircleEye(leftCenterX + scanX, eyeY, rw, rh, rw * 0.26, 0, 0.06, squeeze);
    drawSquircleEye(rightCenterX + scanX, eyeY, rw, rh, rw * 0.26, 0, -0.06, squeeze);

    const bookY = eyesCenterY + baseSize * 0.46;
    const pageW = baseSize * 0.56;
    const pageH = baseSize * 0.26;
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.beginPath();
    ctx.moveTo(cx, bookY);
    ctx.quadraticCurveTo(cx - pageW * 0.5, bookY - pageH * 0.45, cx - pageW, bookY - pageH * 0.15);
    ctx.lineTo(cx - pageW, bookY + pageH * 0.65);
    ctx.quadraticCurveTo(cx - pageW * 0.5, bookY + pageH * 0.35, cx, bookY + pageH * 0.8);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, bookY);
    ctx.quadraticCurveTo(cx + pageW * 0.5, bookY - pageH * 0.45, cx + pageW, bookY - pageH * 0.15);
    ctx.lineTo(cx + pageW, bookY + pageH * 0.65);
    ctx.quadraticCurveTo(cx + pageW * 0.5, bookY + pageH * 0.35, cx, bookY + pageH * 0.8);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, bookY);
    ctx.lineTo(cx, bookY + pageH * 0.8);
    ctx.stroke();
  }
  // MUSIC PLAYING MIMICRY
  else if (state.expression === "music") {
    const bob = Math.sin(time * 0.009) * 7;
    const tilt = Math.sin(time * 0.0045) * 0.06;

    ctx.save();
    ctx.translate(cx, eyesCenterY + bob);
    ctx.rotate(tilt);

    const mw = baseSize * 0.84;
    const mh = baseSize * 0.84;
    const span = (mw + baseSize * 0.3) / 2;

    drawSquircleEye(-span, 8, mw, mh, mw * 0.28, 0, 0, squeeze);
    drawSquircleEye(span, 8, mw, mh, mw * 0.28, 0, 0, squeeze);

    ctx.strokeStyle = "#000000";
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(7, mw * 0.11);
    ctx.lineCap = "round";
    [-span, span].forEach((ex) => {
      ctx.beginPath();
      ctx.arc(ex, 16, mw * 0.26, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    });

    ctx.strokeStyle = CYAN;
    ctx.fillStyle = CYAN;
    ctx.shadowColor = CYAN;
    ctx.shadowBlur = GLOW_BLUR;
    ctx.lineWidth = Math.max(7, baseSize * 0.065);

    const bandR = span + mw * 0.58;
    ctx.beginPath();
    ctx.arc(0, 6, bandR, Math.PI * 1.04, Math.PI * 1.96);
    ctx.stroke();

    const cupW = baseSize * 0.16;
    const cupH = mh * 0.72;
    ctx.beginPath();
    ctx.roundRect(-bandR - cupW * 0.55, 8 - cupH / 2, cupW, cupH, 8);
    ctx.roundRect(bandR - cupW * 0.45, 8 - cupH / 2, cupW, cupH, 8);
    ctx.fill();

    const noteFloat = (time * 0.03) % 24;
    ctx.font = `bold ${Math.round(baseSize * 0.24)}px sans-serif`;
    ctx.fillText("♪", -bandR - 14, -mh * 0.5 - noteFloat * 0.6);
    ctx.fillText("♫", bandR + 6, -mh * 0.42 - ((noteFloat + 12) % 24) * 0.6);

    ctx.restore();
  }
  // HAPPY / TALKING
  else if (state.expression === "happy") {
    if (state.isSpeaking) {
      // Rhythmic bouncy eyes when speaking
      const lw = baseSize * leftScaleX * breath;
      const lh = baseSize * leftScaleX * openRatio * breath;
      const rw = baseSize * rightScaleX * breath;
      const rh = baseSize * rightScaleX * openRatio * breath;
      drawSquircleEye(leftCenterX, eyesCenterY, lw, lh, lw * 0.3);
      drawSquircleEye(rightCenterX, eyesCenterY, rw, rh, rw * 0.3);
    } else {
      ctx.lineWidth = Math.max(10, baseSize * 0.11);
      ctx.lineCap = "round";
      ctx.strokeStyle = CYAN;
      [leftCenterX, rightCenterX].forEach((ex, i) => {
        const sc = i === 0 ? leftScaleX : rightScaleX;
        ctx.beginPath();
        ctx.arc(ex, eyesCenterY + baseSize * 0.12, baseSize * 0.38 * sc, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      });
    }
  }
  // SLEEPY
  else if (state.expression === "sleepy") {
    const w = baseSize * 1.02;
    const h = baseSize * 0.32 * openRatio;
    drawSquircleEye(leftCenterX, eyesCenterY + 10, w * leftScaleX, h, h * 0.35);
    drawSquircleEye(rightCenterX, eyesCenterY + 10, w * rightScaleX, h, h * 0.35);
  }
  // NORMAL IDLE
  else {
    const lw = baseSize * leftScaleX * breath;
    const lh = baseSize * leftScaleX * verticalScale * openRatio * breath;
    const rw = baseSize * rightScaleX * breath;
    const rh = baseSize * rightScaleX * verticalScale * openRatio * breath;

    drawSquircleEye(leftCenterX, eyesCenterY, lw, lh, lw * 0.28, 0, 0, squeeze);
    drawSquircleEye(rightCenterX, eyesCenterY, rw, rh, rw * 0.28, 0, 0, squeeze);
  }

  ctx.restore();
}

// ==========================================
// 10. DIGITAL CLOCK MORPH
// ==========================================
function getFormattedDateTime() {
  const now = new Date();
  let hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  hours = hours ? hours : 12;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const dateStr = `${days[now.getDay()]} • ${String(now.getDate()).padStart(2, "0")} ${months[now.getMonth()]}`;

  return { hh, mm, ss, ampm, dateStr, colonVisible: now.getMilliseconds() < 550 };
}

function renderMorphingClock(time, rawP) {
  const cx = state.width / 2;
  const cy = state.height / 2;

  const baseSize = Math.min(state.height * 0.44, state.width * 0.23, 195);
  const baseGap = baseSize * 0.34;
  const halfSpan = (baseSize + baseGap) / 2;

  const digitW = Math.min(state.width * 0.105, state.height * 0.23, 90);
  const digitH = digitW * 1.76;
  const digitGap = digitW * 0.28;
  const colonW = digitW * 0.42;
  const badgeW = digitW * 0.34;
  const badgeH = digitH * 0.31;
  const sideGap = digitGap * 0.9;
  const sideTotalW = badgeW * 2.32;

  const mainDigitsW = digitW * 4 + digitGap * 2 + colonW;
  const fullBlockW = mainDigitsW + sideGap + sideTotalW;
  const startX = cx - fullBlockW / 2;

  const footerHeight = 34;
  const startY = cy - (digitH + footerHeight) / 2;
  const clockMidY = startY + digitH / 2;

  const { hh, mm, ss, ampm, dateStr, colonVisible } = getFormattedDateTime();

  const gazeReturn = 1 - easeInOutCubic(clamp01(rawP / 0.30));
  const curLookX = state.lookX * gazeReturn;
  const curLookY = state.lookY * gazeReturn;
  const leftScaleX = curLookX < 0 ? 1 + Math.abs(curLookX) * 0.24 : 1 - curLookX * 0.13;
  const rightScaleX = curLookX > 0 ? 1 + curLookX * 0.24 : 1 - Math.abs(curLookX) * 0.13;

  const eyeLeftX = cx - halfSpan + curLookX * (baseSize * 0.42);
  const eyeRightX = cx + halfSpan + curLookX * (baseSize * 0.42);
  const eyeY = cy + curLookY * (baseSize * 0.34);

  const digitX = [
    startX,
    startX + digitW + digitGap,
    startX + digitW * 2 + digitGap + colonW,
    startX + digitW * 3 + digitGap * 2 + colonW
  ];
  const targetCentersX = digitX.map((x) => x + digitW / 2);

  ctx.save();
  ctx.fillStyle = CYAN;
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = GLOW_BLUR;

  if (rawP < 0.46) {
    const t = easeInOutCubic(rawP / 0.46);
    const leftPairCenter = lerp(eyeLeftX, (targetCentersX[0] + targetCentersX[1]) / 2, t);
    const rightPairCenter = lerp(eyeRightX, (targetCentersX[2] + targetCentersX[3]) / 2, t);
    const curY = lerp(eyeY, clockMidY, t);

    if (t < 0.55) {
      const subT = easeInOutCubic(t / 0.55);
      const lStartW = baseSize * leftScaleX;
      const rStartW = baseSize * rightScaleX;
      const lStartH = baseSize * leftScaleX;
      const rStartH = baseSize * rightScaleX;

      const targetPairW = digitW * 2 + digitGap * 0.92;
      const targetPairH = digitH * 0.96;
      const pinch = Math.sin(subT * Math.PI) * 1.08;

      drawSquircleEye(
        leftPairCenter,
        curY,
        lerp(lStartW, targetPairW, subT),
        lerp(lStartH, targetPairH, subT),
        lerp(lStartH * 0.28, targetPairH * 0.26, subT),
        pinch
      );
      drawSquircleEye(
        rightPairCenter,
        curY,
        lerp(rStartW, targetPairW, subT),
        lerp(rStartH, targetPairH, subT),
        lerp(rStartH * 0.28, targetPairH * 0.26, subT),
        pinch
      );
    } else {
      const splitT = easeInOutQuint((t - 0.55) / 0.45);
      const pairW = digitW * 2 + digitGap * 0.92;
      const capW = lerp(pairW * 0.48, digitW * 0.96, splitT);
      const capH = lerp(digitH * 0.96, digitH * 0.98, splitT);

      const c0 = lerp(leftPairCenter - pairW * 0.24, targetCentersX[0], splitT);
      const c1 = lerp(leftPairCenter + pairW * 0.24, targetCentersX[1], splitT);
      const c2 = lerp(rightPairCenter - pairW * 0.24, targetCentersX[2], splitT);
      const c3 = lerp(rightPairCenter + pairW * 0.24, targetCentersX[3], splitT);

      [c0, c1, c2, c3].forEach((px) => {
        drawSquircleEye(px, curY, capW, capH, capW * 0.36, 0);
      });
    }
  } else {
    const t = clamp01((rawP - 0.46) / 0.54);
    const morphT = easeInOutCubic(clamp01(t / 0.52));
    const chars = [hh[0], hh[1], mm[0], mm[1]];

    if (morphT < 0.99) {
      ctx.save();
      ctx.globalAlpha = (1 - morphT) * 0.85;
      targetCentersX.forEach((px) => {
        drawSquircleEye(px, clockMidY, digitW * 0.96, digitH * 0.98, digitW * 0.36);
      });
      ctx.restore();
    }

    digitX.forEach((px, idx) => {
      drawStylishSevenSegment(chars[idx], px, startY, digitW, digitH, morphT, morphT > 0.65);
    });

    const colonT = easeOutBack(clamp01((t - 0.18) / 0.42));
    if (colonT > 0.01) {
      const showColon = rawP < 0.98 ? true : colonVisible;
      if (showColon) {
        const colonX = startX + digitW * 2 + digitGap + colonW / 2;
        const r = Math.max(4, digitW * 0.075) * colonT;
        ctx.save();
        ctx.globalAlpha = clamp01(colonT);
        [clockMidY - digitH * 0.21, clockMidY + digitH * 0.21].forEach((dy) => {
          ctx.beginPath();
          ctx.moveTo(colonX, dy - r);
          ctx.lineTo(colonX + r, dy);
          ctx.lineTo(colonX, dy + r);
          ctx.lineTo(colonX - r, dy);
          ctx.closePath();
          ctx.fill();
        });
        ctx.restore();
      }
    }

    const sideT = clamp01((t - 0.32) / 0.55);
    const sideEase = easeOutBack(sideT);
    if (sideT > 0.01) {
      const sideX = digitX[3] + digitW + sideGap;
      const topY = startY + 3;
      const botY = startY + digitH - badgeH;

      const popScale = lerp(0.75, 1, sideEase);
      ctx.save();
      ctx.translate(sideX, topY);
      ctx.scale(popScale, popScale);
      drawCrispAmPm(ampm, 0, 0, badgeW, badgeH, clamp01(sideT));
      ctx.restore();

      ctx.save();
      ctx.translate(sideX, botY);
      ctx.scale(popScale, popScale);
      drawStylishSevenSegment(ss[0], 0, 0, badgeW, badgeH, clamp01(sideT) * 0.78, false);
      drawStylishSevenSegment(ss[1], badgeW * 1.32, 0, badgeW, badgeH, clamp01(sideT) * 0.78, false);
      ctx.restore();
    }

    const footerT = clamp01((t - 0.48) / 0.52);
    if (footerT > 0.01) {
      ctx.save();
      ctx.globalAlpha = footerT * 0.8;
      const lineY = startY + digitH + 20;
      const lineW = fullBlockW * 0.48 * easeInOutCubic(footerT);

      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - lineW / 2, lineY);
      ctx.lineTo(cx + lineW / 2, lineY);
      ctx.stroke();

      ctx.font = `600 ${Math.max(12, Math.round(digitW * 0.17))}px "Courier New", monospace`;
      ctx.textAlign = "center";
      ctx.fillText(dateStr, cx, lineY + 21);
      ctx.restore();
    }
  }

  ctx.restore();
}

// ==========================================
// 11. ANIMATION LOOP
// ==========================================
function triggerClockMorph(durationMs = 5200) {
  if (state.mode !== "eyes") return;
  clearTimeout(state.clockHoldTimer);
  state.mode = "morphToClock";
  state.morphStartTime = performance.now();
  playSound("morph");

  state.clockHoldTimer = setTimeout(() => {
    if (state.mode === "clock" || state.mode === "morphToClock") {
      state.mode = "morphToEyes";
      state.morphStartTime = performance.now();
    }
  }, durationMs + state.morphDuration);
}

function triggerTemporaryExpression(expr, durationMs = 2400) {
  state.expression = expr;
  state.expressionTimer = performance.now() + durationMs;
}

function updateLoop(time) {
  const dt = Math.min((time - state.lastFrameTime) / 1000, 0.05);
  state.lastFrameTime = time;

  processCameraMotion(time);
  checkDueSchedules();

  // Check if active awake-listening window expired
  if (state.isAwakeListening && time >= state.awakeUntil) {
    state.isAwakeListening = false;
    if (state.micEnabled) micPillText.textContent = "HEY RIPPLE";
    if (state.expression === "listening") state.expression = "normal";
  }

  if (!state.cameraEnabled && state.mode === "eyes" && state.expression === "normal") {
    if (time - state.lastPresenceTime > SLEEP_TIMEOUT_MS) {
      state.expression = "sleepy";
    }
  }

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, state.width, state.height);

  if (!state.isBlinking && time >= state.nextBlinkTime && state.mode === "eyes") {
    state.isBlinking = true;
    state.blinkProgress = 0;
  }
  if (state.isBlinking) {
    state.blinkProgress += dt / 0.24;
    if (state.blinkProgress >= 1) {
      state.isBlinking = false;
      state.blinkValue = 0;
      state.nextBlinkTime = time + 8000 + Math.random() * 6000;
    } else {
      const wave = Math.sin(state.blinkProgress * Math.PI);
      state.blinkValue = wave * wave;
    }
  }

  if (state.touchHoldUntil > 0 && time >= state.touchHoldUntil) {
    state.touchHoldUntil = 0;
    state.targetLookX = 0;
    state.targetLookY = 0;
    state.targetProximityFactor = 0;
    state.nextGazeTime = time + 4000;
  }

  if (
    state.touchHoldUntil === 0 &&
    state.camTrackingActiveUntil === 0 &&
    !state.isAwakeListening &&
    time >= state.nextGazeTime &&
    state.mode === "eyes"
  ) {
    const r = Math.random();
    if (r < 0.72) {
      state.targetLookX = 0;
      state.targetLookY = 0;
      state.targetProximityFactor = 0;
    } else {
      state.targetLookX = (Math.random() - 0.5) * 1.1;
      state.targetLookY = (Math.random() - 0.5) * 0.8;
    }
    state.nextGazeTime = time + 4200 + Math.random() * 4500;
  }

  const stiffness = 36;
  const damping = 13.5;
  const forceX = (state.targetLookX - state.lookX) * stiffness - state.velX * damping;
  const forceY = (state.targetLookY - state.lookY) * stiffness - state.velY * damping;
  state.velX += forceX * dt;
  state.velY += forceY * dt;
  state.lookX += state.velX * dt;
  state.lookY += state.velY * dt;

  state.proximityFactor = lerp(state.proximityFactor, state.targetProximityFactor, Math.min(1, dt * 6));

  if (state.targetLookX === 0 && Math.abs(state.lookX) < 0.0005 && Math.abs(state.velX) < 0.002) {
    state.lookX = 0;
    state.velX = 0;
  }
  if (state.targetLookY === 0 && Math.abs(state.lookY) < 0.0005 && Math.abs(state.velY) < 0.002) {
    state.lookY = 0;
    state.velY = 0;
  }

  if (state.expression !== "normal" && state.expressionTimer > 0 && time >= state.expressionTimer) {
    state.expression = "normal";
    state.expressionTimer = 0;
  }

  if (state.autoClock && state.mode === "eyes" && !state.isAwakeListening && !state.isSpeaking && time >= state.nextClockTime) {
    triggerClockMorph(5000);
    state.nextClockTime = time + 32000 + Math.random() * 12000;
  }

  if (state.mode === "morphToClock") {
    const elapsed = time - state.morphStartTime;
    state.morphProgress = clamp01(elapsed / state.morphDuration);
    if (state.morphProgress >= 1) state.mode = "clock";
    renderMorphingClock(time, state.morphProgress);
  } else if (state.mode === "clock") {
    renderMorphingClock(time, 1);
  } else if (state.mode === "morphToEyes") {
    const elapsed = time - state.morphStartTime;
    state.morphProgress = clamp01(1 - elapsed / state.morphDuration);
    if (state.morphProgress <= 0) {
      state.mode = "eyes";
      state.nextClockTime = time + 32000;
    }
    renderMorphingClock(time, state.morphProgress);
  } else {
    renderEyes(time);
  }

  requestAnimationFrame(updateLoop);
}

requestAnimationFrame(updateLoop);

// ==========================================
// 12. INTERACTIONS & CONTROLS WIRING
// ==========================================
canvas.addEventListener("pointerdown", (e) => {
  initAudio();
  requestWakeLock();
  state.lastPresenceTime = performance.now();

  if (state.mode === "alarm" || state.mode === "reminder") {
    stopActiveAlert();
    playSound("chirp");
    return;
  }

  if (state.mode === "clock") {
    clearTimeout(state.clockHoldTimer);
    state.mode = "morphToEyes";
    state.morphStartTime = performance.now();
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const normX = (((e.clientX - rect.left) / state.width) - 0.5) * 2;
  const normY = (((e.clientY - rect.top) / state.height) - 0.5) * 2;

  if (Math.abs(normX) < 0.25 && Math.abs(normY) < 0.25) {
    state.targetLookX = 0;
    state.targetLookY = 0;
    state.targetProximityFactor = 0;
    state.touchHoldUntil = 0;
    triggerTemporaryExpression("excited", 2200);
    playSound("excited");
  } else {
    state.targetLookX = Math.max(-1, Math.min(1, normX * 1.15));
    state.targetLookY = Math.max(-1, Math.min(1, normY * 1.15));
    state.touchHoldUntil = performance.now() + 2000;
    state.nextGazeTime = performance.now() + 6000;
    playSound("chirp");
  }
});

quickMenuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  settingsModal.classList.remove("hidden");
});

closeSettings.addEventListener("click", () => {
  settingsModal.classList.add("hidden");
});

btnSaveKey.addEventListener("click", () => {
  const val = geminiKeyInput.value.trim();
  state.geminiApiKey = val;
  localStorage.setItem(STORAGE_KEY_API, val);
  voiceStatusText.textContent = val ? "Gemini API Key saved!" : "API Key cleared.";
  playSound("chirp");
});

btnToggleMic.addEventListener("click", () => {
  if (state.micEnabled) stopVoiceRecognition();
  else startVoiceRecognition();
});

btnListenNow.addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  if (!state.micEnabled) startVoiceRecognition();
  activateListeningMode(7500);
});

document.getElementById("btnQuickAlarm1m").addEventListener("click", () => {
  addScheduleItem("alarm", Date.now() + 60000, "1-minute test alarm");
  playSound("chirp");
});

document.getElementById("btnQuickRem1m").addEventListener("click", () => {
  addScheduleItem("reminder", Date.now() + 60000, "1-minute test reminder");
  playSound("chirp");
});

document.getElementById("btnStopAlarmNow").addEventListener("click", () => {
  stopActiveAlert();
  settingsModal.classList.add("hidden");
});

btnToggleCam.addEventListener("click", () => {
  if (state.cameraEnabled) stopCamera();
  else startCamera();
});

document.getElementById("btnCheckActivity").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  detectUserActivityWithVision();
});

toggleAutoVision.addEventListener("change", (e) => {
  state.autoVisionEnabled = e.target.checked;
  state.lastVisionCheckTime = performance.now();
});

document.querySelectorAll("[data-expr]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.mode = "eyes";
    state.morphProgress = 0;
    state.expression = btn.getAttribute("data-expr");
    state.expressionTimer = 0;
    playSound(state.expression === "listening" ? "listen" : "chirp");
    settingsModal.classList.add("hidden");
  });
});

document.getElementById("btnMorphClock").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  state.mode = "eyes";
  triggerClockMorph(5200);
});

document.getElementById("btnTestAlarm").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  triggerAlert("alarm", ALERT_DURATION_MS);
});

document.getElementById("btnLookCenter").addEventListener("click", () => {
  state.mode = "eyes";
  state.morphProgress = 0;
  state.expression = "normal";
  state.targetLookX = 0;
  state.targetLookY = 0;
  state.targetProximityFactor = 0;
  state.touchHoldUntil = 0;
  settingsModal.classList.add("hidden");
});

document.getElementById("btnFullscreen").addEventListener("click", async () => {
  initAudio();
  await requestWakeLock();
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  settingsModal.classList.add("hidden");
});
