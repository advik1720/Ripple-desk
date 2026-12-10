/**
 * Ripple - Fast Wake Word ("Hey Ripple") + Instant Command Execution & Reply
 * Focused purely on fast, reliable wake-word detection and voice reply:
 * 1. Instant Interim Wake Detection: As soon as you say "Hey Ripple" (or phonetically close words),
 *    eyes enlarge into 'listening' mode IMMEDIATELY with a chirp—zero lag.
 * 2. One-Shot Command Extraction: When you say "Hey Ripple <command>" (e.g. "Hey Ripple what time is it",
 *    "Hey Ripple tell me a joke", "Hey Ripple who are you"), it captures the command right away,
 *    queries Gemini (gemini-2.5-flash), and speaks the reply fast—without waiting 8 seconds!
 * 3. Silent/Fast Restart: Restarts cleanly on Android without blocking on getUserMedia when mic permission
 *    is already granted.
 */

const canvas = document.getElementById("rippleCanvas");
const ctx = canvas.getContext("2d");

const quickMenuBtn = document.getElementById("quickMenuBtn");
const settingsModal = document.getElementById("settingsModal");
const closeSettings = document.getElementById("closeSettings");
const micPill = document.getElementById("micPill");
const micPillText = document.getElementById("micPillText");
const geminiKeyInput = document.getElementById("geminiKeyInput");
const btnSaveKey = document.getElementById("btnSaveKey");
const btnToggleMic = document.getElementById("btnToggleMic");
const voiceStatusText = document.getElementById("voiceStatusText");
const micStateDebug = document.getElementById("micStateDebug");
const lastHeardText = document.getElementById("lastHeardText");
const lastReplyText = document.getElementById("lastReplyText");

const CYAN = "#00E5FF";
const GLOW_BLUR = 7;
const STORAGE_KEY_API = "ripple_gemini_api_key";

const state = {
  width: 0,
  height: 0,
  dpr: Math.min(window.devicePixelRatio || 1, 2.5),

  mode: "eyes", // 'eyes' | 'morphToClock' | 'clock' | 'morphToEyes'
  morphProgress: 0,
  morphStartTime: 0,
  morphDuration: 1150,

  expression: "normal", // 'normal' | 'listening' | 'curious' | 'happy'
  expressionTimer: 0,

  lookX: 0,
  lookY: 0,
  velX: 0,
  velY: 0,
  targetLookX: 0,
  targetLookY: 0,

  blinkValue: 0,
  isBlinking: false,
  blinkProgress: 0,
  nextBlinkTime: performance.now() + 4500,

  geminiApiKey: localStorage.getItem(STORAGE_KEY_API) || "",
  micEnabled: false,
  isAwakeListening: false,
  awakeUntil: 0,
  isSpeaking: false,
  isFetchingAI: false,
  recognition: null,
  restartTimer: null,
  lastHandledCommand: "",
  lastHandledAt: 0,

  lastFrameTime: performance.now(),
  nextClockTime: performance.now() + 30000,
  clockHoldTimer: null,
  autoClock: true
};

if (state.geminiApiKey) {
  geminiKeyInput.value = state.geminiApiKey;
}

// ==========================================
// 1. FAST AUDIO CHIRP & ENGLISH TTS REPLY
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

function playChirp(type = "wake") {
  initAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.type = "sine";
  if (type === "wake") {
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1420, now + 0.075);
  } else {
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.12);
  }
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
  osc.start(now);
  osc.stop(now + 0.15);
}

function speakReply(text) {
  if (!text) return;
  lastReplyText.textContent = text;
  if (!("speechSynthesis" in window)) {
    state.expression = "happy";
    state.expressionTimer = performance.now() + 2200;
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.pitch = 1.2;
    utter.rate = 1.08; // Crisp, fast response pacing

    utter.onstart = () => {
      state.isSpeaking = true;
      if (state.mode === "eyes") state.expression = "happy";
    };
    utter.onend = () => {
      state.isSpeaking = false;
      if (state.mode === "eyes") state.expression = "normal";
    };
    utter.onerror = () => {
      state.isSpeaking = false;
      if (state.mode === "eyes") state.expression = "normal";
    };

    window.speechSynthesis.speak(utter);
  } catch (_) {
    state.isSpeaking = false;
    if (state.mode === "eyes") state.expression = "normal";
  }
}

// ==========================================
// 2. FAST PHONETIC WAKE-WORD MATCHER ("HEY RIPPLE")
// ==========================================
const RIPPLE_VARIANTS = new Set([
  "ripple", "ripples", "rippl", "riple", "rippel", "ripal", "ripul", "repal", "repel",
  "rebel", "rebels", "triple", "triples", "nipple", "nipples", "cripple", "cripples",
  "ripper", "ripley", "people", "apple", "purple", "riddle", "riddles", "riffle",
  "rip", "repo", "reeple", "rippal", "ripel", "ripol", "rapple", "rupple", "simple", "dimple"
]);

const WAKE_GREETINGS = new Set([
  "hey", "hi", "hello", "ok", "okay", "yo", "a", "he", "hay", "hoy", "oye", "listen"
]);

function editDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function looksLikeRipple(token) {
  const clean = token.replace(/[^a-z]/g, "");
  if (clean.length < 3 || clean.length > 9) return false;
  if (RIPPLE_VARIANTS.has(clean)) return true;
  return editDistance(clean, "ripple") <= 2 && /^[rtnpachsd]/.test(clean);
}

function parseWakeAndCommand(transcript) {
  const words = transcript.toLowerCase().trim().split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i].replace(/[^a-z]/g, "");
    if (WAKE_GREETINGS.has(w) && i + 1 < words.length) {
      const next = words[i + 1].replace(/[^a-z]/g, "");
      if (looksLikeRipple(next)) {
        return { woke: true, command: words.slice(i + 2).join(" ").trim() };
      }
    }
    if (i <= 1 && looksLikeRipple(w) && w.length >= 4) {
      return { woke: true, command: words.slice(i + 1).join(" ").trim() };
    }
    if (w.includes("ripple") || w.includes("riple")) {
      return { woke: true, command: words.slice(i + 1).join(" ").trim() };
    }
  }
  return { woke: false, command: "" };
}

// ==========================================
// 3. FAST COMMAND ROUTER & GEMINI RESPONSE
// ==========================================
async function handleVoiceCommand(rawCommand) {
  const cmd = rawCommand.trim();
  if (!cmd) return;

  const now = Date.now();
  if (cmd.toLowerCase() === state.lastHandledCommand && now - state.lastHandledAt < 1800) {
    return;
  }
  state.lastHandledCommand = cmd.toLowerCase();
  state.lastHandledAt = now;

  state.isAwakeListening = false;
  micPillText.textContent = "HEY RIPPLE";

  const lower = cmd.toLowerCase();

  // Instant local time command
  if (lower.includes("what time") || lower.includes("current time") || lower === "time") {
    triggerClockMorph(5000);
    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    speakReply(`It is ${timeStr}.`);
    return;
  }

  if (!state.geminiApiKey) {
    state.expression = "curious";
    state.expressionTimer = performance.now() + 2000;
    speakReply("Please save your Gemini API key in Controls first.");
    return;
  }

  if (state.isFetchingAI) return;
  state.isFetchingAI = true;
  state.expression = "curious";

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.geminiApiKey)}`;
    const payload = {
      system_instruction: {
        parts: [
          {
            text: "You are Ripple, a fast, cute desktop AI companion. Answer in 1 to 2 short, direct English sentences. No emojis, no markdown, no bullet points."
          }
        ]
      },
      contents: [{ parts: [{ text: cmd }] }]
    };

    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const json = await resp.json();
    const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (reply) {
      speakReply(reply);
    } else {
      state.expression = "normal";
      speakReply("Sorry, please say that again.");
    }
  } catch (_) {
    state.expression = "normal";
    speakReply("Connection issue while reaching Gemini.");
  } finally {
    state.isFetchingAI = false;
  }
}

// ==========================================
// 4. FAST SPEECH RECOGNITION LOOP
// ==========================================
function enterListeningVisual() {
  if (state.mode === "clock") {
    clearTimeout(state.clockHoldTimer);
    state.mode = "morphToEyes";
    state.morphStartTime = performance.now();
  }
  state.isAwakeListening = true;
  state.awakeUntil = performance.now() + 6500;
  state.expression = "listening";
  state.expressionTimer = state.awakeUntil;
  state.targetLookX = 0;
  state.targetLookY = 0;
  micPill.classList.remove("hidden");
  micPillText.textContent = "LISTENING...";
  playChirp("wake");
}

function scheduleRestart(delay = 140) {
  clearTimeout(state.restartTimer);
  if (!state.micEnabled) return;
  state.restartTimer = setTimeout(() => {
    if (!state.micEnabled) return;
    if (state.isSpeaking || state.isFetchingAI) {
      scheduleRestart(300);
      return;
    }
    try {
      if (state.recognition) state.recognition.start();
    } catch (_) {
      scheduleRestart(450);
    }
  }, delay);
}

function buildSpeechRecognizer() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const rec = new SpeechRec();
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.lang = "en-US";

  rec.onstart = () => {
    micStateDebug.textContent = "LISTENING";
    micPill.classList.remove("hidden");
    micPillText.textContent = state.isAwakeListening ? "COMMAND..." : "HEY RIPPLE";
  };

  rec.onresult = (event) => {
    if (state.isSpeaking || state.isFetchingAI) return;

    let fullUtterance = "";
    let hasFinal = false;

    for (let i = 0; i < event.results.length; i++) {
      const r = event.results[i];
      if (r.isFinal) hasFinal = true;
      if (r[0] && r[0].transcript) {
        fullUtterance += (fullUtterance ? " " : "") + r[0].transcript.trim();
      }
    }

    if (!fullUtterance) return;
    lastHeardText.textContent = fullUtterance;

    let wakeInfo = { woke: false, command: "" };
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const r = event.results[i];
      for (let a = 0; a < r.length; a++) {
        const altText = (r[a].transcript || "").trim();
        const check = parseWakeAndCommand(altText);
        if (check.woke) {
          wakeInfo = check;
          break;
        }
      }
      if (wakeInfo.woke) break;
    }

    if (wakeInfo.woke) {
      if (!state.isAwakeListening) {
        enterListeningVisual();
      }
      // Execute immediately as soon as final command words arrive (no extra wait!)
      if (hasFinal && wakeInfo.command.length > 1) {
        handleVoiceCommand(wakeInfo.command);
      } else if (hasFinal && wakeInfo.command.length <= 1) {
        speakReply("Yes?");
      }
    } else if (state.isAwakeListening && hasFinal) {
      handleVoiceCommand(fullUtterance);
    }
  };

  rec.onerror = (e) => {
    const err = e && e.error ? e.error : "error";
    micStateDebug.textContent = err === "no-speech" ? "LISTENING" : `ERR: ${err}`;
    if (err === "not-allowed" || err === "service-not-allowed") {
      state.micEnabled = false;
      btnToggleMic.textContent = '🎙 Start "Hey Ripple" Mic';
      btnToggleMic.classList.remove("active");
      voiceStatusText.textContent = "Mic: Permission denied. Allow mic in browser settings.";
      micPill.classList.add("hidden");
    } else if (state.micEnabled) {
      scheduleRestart(300);
    }
  };

  rec.onend = () => {
    if (state.micEnabled) {
      scheduleRestart(120);
    } else {
      micStateDebug.textContent = "IDLE";
    }
  };

  return rec;
}

async function startMic() {
  initAudio();
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    voiceStatusText.textContent = "Mic: SpeechRecognition not supported on this browser.";
    micStateDebug.textContent = "UNSUPPORTED";
    return;
  }

  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch (err) {
      voiceStatusText.textContent = `Mic blocked: ${err && err.name ? err.name : "Permission denied"}`;
      micStateDebug.textContent = "DENIED";
      return;
    }
  }

  state.micEnabled = true;
  btnToggleMic.textContent = '⏹ Stop "Hey Ripple" Mic';
  btnToggleMic.classList.add("active");
  voiceStatusText.textContent = 'Mic: Active — Say "Hey Ripple" + your question';
  micPill.classList.remove("hidden");
  micPillText.textContent = "HEY RIPPLE";

  state.recognition = buildSpeechRecognizer();
  scheduleRestart(40);
}

function stopMic() {
  state.micEnabled = false;
  state.isAwakeListening = false;
  clearTimeout(state.restartTimer);
  if (state.recognition) {
    try { state.recognition.abort(); } catch (_) {}
    state.recognition = null;
  }
  btnToggleMic.textContent = '🎙 Start "Hey Ripple" Mic';
  btnToggleMic.classList.remove("active");
  micPill.classList.add("hidden");
  micStateDebug.textContent = "IDLE";
  voiceStatusText.textContent = "Mic: Off";
}

// ==========================================
// 5. CANVAS EYE & CLOCK RENDERER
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
if (window.visualViewport) window.visualViewport.addEventListener("resize", resizeCanvas);
resizeCanvas();

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
  } catch (_) {}
}

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeInOutQuint(t) { return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2; }
function easeOutBack(t) {
  const c1 = 1.35, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function drawSquircleEye(cx, cy, w, h, radius, pinch = 0, skewY = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  if (skewY !== 0) ctx.transform(1, skewY, 0, 1, 0, 0);

  const hw = w / 2, hh = h / 2;
  const r = Math.min(radius, hw, hh);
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

function drawStylishSevenSegment(char, x, y, w, h, alpha = 1, showGhost = true) {
  const segMap = {
    "0": [1, 1, 1, 1, 1, 1, 0], "1": [0, 1, 1, 0, 0, 0, 0], "2": [1, 1, 0, 1, 1, 0, 1],
    "3": [1, 1, 1, 1, 0, 0, 1], "4": [0, 1, 1, 0, 0, 1, 1], "5": [1, 0, 1, 1, 0, 1, 1],
    "6": [1, 0, 1, 1, 1, 1, 1], "7": [1, 1, 1, 0, 0, 0, 0], "8": [1, 1, 1, 1, 1, 1, 1],
    "9": [1, 1, 1, 1, 0, 1, 1]
  };
  const active = segMap[char] || [0, 0, 0, 0, 0, 0, 0];
  ctx.save();

  const t = Math.max(3.5, w * 0.155);
  const gap = t * 0.4, halfH = h / 2, bevel = t * 0.48;

  function drawHexH(sx, sy, sw) {
    const x1 = sx + gap, x2 = sx + sw - gap, ht = t / 2;
    ctx.beginPath();
    ctx.moveTo(x1, sy); ctx.lineTo(x1 + bevel, sy - ht); ctx.lineTo(x2 - bevel, sy - ht);
    ctx.lineTo(x2, sy); ctx.lineTo(x2 - bevel, sy + ht); ctx.lineTo(x1 + bevel, sy + ht);
    ctx.closePath(); ctx.fill();
  }

  function drawHexV(sx, sy, sh) {
    const y1 = sy + gap, y2 = sy + sh - gap, ht = t / 2;
    ctx.beginPath();
    ctx.moveTo(sx, y1); ctx.lineTo(sx + ht, y1 + bevel); ctx.lineTo(sx + ht, y2 - bevel);
    ctx.lineTo(sx, y2); ctx.lineTo(sx - ht, y2 - bevel); ctx.lineTo(sx - ht, y1 + bevel);
    ctx.closePath(); ctx.fill();
  }

  const renderPass = (isGhost) => {
    ctx.globalAlpha = isGhost ? alpha * 0.07 : alpha;
    ctx.shadowBlur = isGhost ? 0 : GLOW_BLUR;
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
  ctx.strokeStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = GLOW_BLUR * 0.8;
  ctx.lineWidth = Math.max(2.6, h * 0.13); ctx.lineCap = "round"; ctx.lineJoin = "round";

  const charW = w, gap = w * 0.36;
  if (ampm[0] === "A") {
    ctx.beginPath();
    ctx.moveTo(x, y + h); ctx.lineTo(x + charW * 0.5, y); ctx.lineTo(x + charW, y + h);
    ctx.moveTo(x + charW * 0.18, y + h * 0.64); ctx.lineTo(x + charW * 0.82, y + h * 0.64);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x, y + h); ctx.lineTo(x, y); ctx.lineTo(x + charW * 0.72, y);
    ctx.quadraticCurveTo(x + charW, y, x + charW, y + h * 0.27);
    ctx.quadraticCurveTo(x + charW, y + h * 0.54, x + charW * 0.72, y + h * 0.54);
    ctx.lineTo(x, y + h * 0.54);
    ctx.stroke();
  }

  const mx = x + charW + gap;
  ctx.beginPath();
  ctx.moveTo(mx, y + h); ctx.lineTo(mx, y); ctx.lineTo(mx + charW * 0.5, y + h * 0.56);
  ctx.lineTo(mx + charW, y); ctx.lineTo(mx + charW, y + h);
  ctx.stroke();
  ctx.restore();
}

function renderEyes(time) {
  const cx = state.width / 2, cy = state.height / 2;
  const baseSize = Math.min(state.height * 0.44, state.width * 0.23, 195);
  const baseGap = baseSize * 0.34;
  const gx = state.lookX, gy = state.lookY;

  const offsetX = gx * (baseSize * 0.42), offsetY = gy * (baseSize * 0.34);
  const leftScaleX = gx < 0 ? 1 + Math.abs(gx) * 0.24 : 1 - gx * 0.13;
  const rightScaleX = gx > 0 ? 1 + gx * 0.24 : 1 - Math.abs(gx) * 0.13;
  const verticalScale = 1 - gy * 0.08;

  const talkPulse = state.isSpeaking ? 1 + Math.sin(time * 0.028) * 0.06 : 1;
  const breath = (1 + Math.sin(time * 0.0022) * 0.01) * talkPulse;

  const halfSpan = (baseSize + baseGap) / 2;
  const leftCenterX = cx - halfSpan + offsetX;
  const rightCenterX = cx + halfSpan + offsetX;
  const eyesCenterY = cy + offsetY;

  ctx.save();
  ctx.fillStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = GLOW_BLUR;

  const openRatio = Math.max(0.035, 1 - state.blinkValue);

  if (state.expression === "listening") {
    const listenGrow = 1.18 + Math.sin(time * 0.01) * 0.025;
    const lw = baseSize * listenGrow, lh = baseSize * (listenGrow + 0.04) * openRatio;
    const rw = baseSize * listenGrow, rh = baseSize * (listenGrow + 0.04) * openRatio;
    const wideSpan = halfSpan * 1.07;
    const lX = cx - wideSpan, rX = cx + wideSpan, lY = cy - 4;

    drawSquircleEye(lX, lY, lw, lh, lw * 0.32);
    drawSquircleEye(rX, lY, rw, rh, rw * 0.32);

    ctx.strokeStyle = CYAN; ctx.lineCap = "round"; ctx.lineWidth = 3;
    [1, 2].forEach((ring) => {
      const waveAlpha = 0.35 + 0.45 * Math.sin(time * 0.012 - ring * 0.8);
      ctx.save(); ctx.globalAlpha = Math.max(0.15, waveAlpha);
      const rad = lw * 0.56 + ring * 13;
      ctx.beginPath(); ctx.arc(lX, lY, rad, Math.PI * 0.82, Math.PI * 1.18); ctx.stroke();
      ctx.beginPath(); ctx.arc(rX, lY, rad, -Math.PI * 0.18, Math.PI * 0.18); ctx.stroke();
      ctx.restore();
    });
  } else if (state.expression === "curious") {
    const lw = baseSize * 1.02 * breath, lh = baseSize * 1.08 * openRatio * breath;
    const rw = baseSize * 0.88 * breath, rh = baseSize * 0.84 * openRatio * breath;
    drawSquircleEye(leftCenterX, eyesCenterY + 5, lw, lh, lw * 0.28, 0, -0.06);
    drawSquircleEye(rightCenterX, eyesCenterY - 5, rw, rh, rw * 0.28, 0, 0.08);
    ctx.font = `bold ${Math.round(baseSize * 0.34)}px sans-serif`;
    ctx.fillText("?", rightCenterX + rw * 0.58, eyesCenterY - rh * 0.62);
  } else if (state.expression === "happy") {
    if (state.isSpeaking) {
      drawSquircleEye(leftCenterX, eyesCenterY, baseSize * leftScaleX * breath, baseSize * leftScaleX * openRatio * breath, baseSize * 0.3);
      drawSquircleEye(rightCenterX, eyesCenterY, baseSize * rightScaleX * breath, baseSize * rightScaleX * openRatio * breath, baseSize * 0.3);
    } else {
      ctx.lineWidth = Math.max(10, baseSize * 0.11); ctx.lineCap = "round"; ctx.strokeStyle = CYAN;
      [leftCenterX, rightCenterX].forEach((ex, i) => {
        const sc = i === 0 ? leftScaleX : rightScaleX;
        ctx.beginPath(); ctx.arc(ex, eyesCenterY + baseSize * 0.12, baseSize * 0.38 * sc, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      });
    }
  } else {
    drawSquircleEye(leftCenterX, eyesCenterY, baseSize * leftScaleX * breath, baseSize * leftScaleX * verticalScale * openRatio * breath, baseSize * 0.28);
    drawSquircleEye(rightCenterX, eyesCenterY, baseSize * rightScaleX * breath, baseSize * rightScaleX * verticalScale * openRatio * breath, baseSize * 0.28);
  }

  ctx.restore();
}

function getFormattedDateTime() {
  const now = new Date();
  let hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const dateStr = `${days[now.getDay()]} • ${String(now.getDate()).padStart(2, "0")} ${months[now.getMonth()]}`;
  return { hh, mm, ss, ampm, dateStr, colonVisible: now.getMilliseconds() < 550 };
}

function renderMorphingClock(time, rawP) {
  const cx = state.width / 2, cy = state.height / 2;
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
  const eyeLeftX = cx - halfSpan;
  const eyeRightX = cx + halfSpan;

  const digitX = [
    startX,
    startX + digitW + digitGap,
    startX + digitW * 2 + digitGap + colonW,
    startX + digitW * 3 + digitGap * 2 + colonW
  ];
  const targetCentersX = digitX.map((x) => x + digitW / 2);

  ctx.save();
  ctx.fillStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = GLOW_BLUR;

  if (rawP < 0.46) {
    const t = easeInOutCubic(rawP / 0.46);
    const leftPairCenter = lerp(eyeLeftX, (targetCentersX[0] + targetCentersX[1]) / 2, t);
    const rightPairCenter = lerp(eyeRightX, (targetCentersX[2] + targetCentersX[3]) / 2, t);
    const curY = lerp(cy, clockMidY, t);

    if (t < 0.55) {
      const subT = easeInOutCubic(t / 0.55);
      const targetPairW = digitW * 2 + digitGap * 0.92, targetPairH = digitH * 0.96;
      const pinch = Math.sin(subT * Math.PI) * 1.08;
      drawSquircleEye(leftPairCenter, curY, lerp(baseSize, targetPairW, subT), lerp(baseSize, targetPairH, subT), lerp(baseSize * 0.28, targetPairH * 0.26, subT), pinch);
      drawSquircleEye(rightPairCenter, curY, lerp(baseSize, targetPairW, subT), lerp(baseSize, targetPairH, subT), lerp(baseSize * 0.28, targetPairH * 0.26, subT), pinch);
    } else {
      const splitT = easeInOutQuint((t - 0.55) / 0.45);
      const pairW = digitW * 2 + digitGap * 0.92;
      const capW = lerp(pairW * 0.48, digitW * 0.96, splitT);
      const capH = lerp(digitH * 0.96, digitH * 0.98, splitT);
      const c0 = lerp(leftPairCenter - pairW * 0.24, targetCentersX[0], splitT);
      const c1 = lerp(leftPairCenter + pairW * 0.24, targetCentersX[1], splitT);
      const c2 = lerp(rightPairCenter - pairW * 0.24, targetCentersX[2], splitT);
      const c3 = lerp(rightPairCenter + pairW * 0.24, targetCentersX[3], splitT);
      [c0, c1, c2, c3].forEach((px) => drawSquircleEye(px, curY, capW, capH, capW * 0.36, 0));
    }
  } else {
    const t = clamp01((rawP - 0.46) / 0.54);
    const morphT = easeInOutCubic(clamp01(t / 0.52));
    const chars = [hh[0], hh[1], mm[0], mm[1]];

    if (morphT < 0.99) {
      ctx.save(); ctx.globalAlpha = (1 - morphT) * 0.85;
      targetCentersX.forEach((px) => drawSquircleEye(px, clockMidY, digitW * 0.96, digitH * 0.98, digitW * 0.36));
      ctx.restore();
    }

    digitX.forEach((px, idx) => drawStylishSevenSegment(chars[idx], px, startY, digitW, digitH, morphT, morphT > 0.65));

    const colonT = easeOutBack(clamp01((t - 0.18) / 0.42));
    if (colonT > 0.01 && (rawP < 0.98 || colonVisible)) {
      const colonX = startX + digitW * 2 + digitGap + colonW / 2;
      const r = Math.max(4, digitW * 0.075) * colonT;
      ctx.save(); ctx.globalAlpha = clamp01(colonT);
      [clockMidY - digitH * 0.21, clockMidY + digitH * 0.21].forEach((dy) => {
        ctx.beginPath(); ctx.moveTo(colonX, dy - r); ctx.lineTo(colonX + r, dy);
        ctx.lineTo(colonX, dy + r); ctx.lineTo(colonX - r, dy); ctx.closePath(); ctx.fill();
      });
      ctx.restore();
    }

    const sideT = clamp01((t - 0.32) / 0.55);
    const sideEase = easeOutBack(sideT);
    if (sideT > 0.01) {
      const sideX = digitX[3] + digitW + sideGap;
      const popScale = lerp(0.75, 1, sideEase);
      ctx.save(); ctx.translate(sideX, startY + 3); ctx.scale(popScale, popScale);
      drawCrispAmPm(ampm, 0, 0, badgeW, badgeH, clamp01(sideT)); ctx.restore();

      ctx.save(); ctx.translate(sideX, startY + digitH - badgeH); ctx.scale(popScale, popScale);
      drawStylishSevenSegment(ss[0], 0, 0, badgeW, badgeH, clamp01(sideT) * 0.78, false);
      drawStylishSevenSegment(ss[1], badgeW * 1.32, 0, badgeW, badgeH, clamp01(sideT) * 0.78, false);
      ctx.restore();
    }

    const footerT = clamp01((t - 0.48) / 0.52);
    if (footerT > 0.01) {
      ctx.save(); ctx.globalAlpha = footerT * 0.8;
      const lineY = startY + digitH + 20;
      const lineW = fullBlockW * 0.48 * easeInOutCubic(footerT);
      ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - lineW / 2, lineY); ctx.lineTo(cx + lineW / 2, lineY); ctx.stroke();
      ctx.font = `600 ${Math.max(12, Math.round(digitW * 0.17))}px "Courier New", monospace`;
      ctx.textAlign = "center"; ctx.fillText(dateStr, cx, lineY + 21);
      ctx.restore();
    }
  }
  ctx.restore();
}

function triggerClockMorph(durationMs = 5000) {
  if (state.mode !== "eyes") return;
  clearTimeout(state.clockHoldTimer);
  state.mode = "morphToClock";
  state.morphStartTime = performance.now();
  playChirp("clock");
  state.clockHoldTimer = setTimeout(() => {
    if (state.mode === "clock" || state.mode === "morphToClock") {
      state.mode = "morphToEyes";
      state.morphStartTime = performance.now();
    }
  }, durationMs + state.morphDuration);
}

function updateLoop(time) {
  const dt = Math.min((time - state.lastFrameTime) / 1000, 0.05);
  state.lastFrameTime = time;

  if (state.isAwakeListening && time >= state.awakeUntil) {
    state.isAwakeListening = false;
    if (state.micEnabled) micPillText.textContent = "HEY RIPPLE";
    if (state.expression === "listening") state.expression = "normal";
  }

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, state.width, state.height);

  if (!state.isBlinking && time >= state.nextBlinkTime && state.mode === "eyes") {
    state.isBlinking = true; state.blinkProgress = 0;
  }
  if (state.isBlinking) {
    state.blinkProgress += dt / 0.24;
    if (state.blinkProgress >= 1) {
      state.isBlinking = false; state.blinkValue = 0;
      state.nextBlinkTime = time + 8000 + Math.random() * 6000;
    } else {
      const wave = Math.sin(state.blinkProgress * Math.PI);
      state.blinkValue = wave * wave;
    }
  }

  const stiffness = 38, damping = 13.5;
  state.velX += ((state.targetLookX - state.lookX) * stiffness - state.velX * damping) * dt;
  state.velY += ((state.targetLookY - state.lookY) * stiffness - state.velY * damping) * dt;
  state.lookX += state.velX * dt;
  state.lookY += state.velY * dt;

  if (state.expression !== "normal" && state.expressionTimer > 0 && time >= state.expressionTimer) {
    state.expression = "normal"; state.expressionTimer = 0;
  }

  if (state.autoClock && state.mode === "eyes" && !state.isAwakeListening && !state.isSpeaking && !state.isFetchingAI && time >= state.nextClockTime) {
    triggerClockMorph(5000);
    state.nextClockTime = time + 35000;
  }

  if (state.mode === "morphToClock") {
    state.morphProgress = clamp01((time - state.morphStartTime) / state.morphDuration);
    if (state.morphProgress >= 1) state.mode = "clock";
    renderMorphingClock(time, state.morphProgress);
  } else if (state.mode === "clock") {
    renderMorphingClock(time, 1);
  } else if (state.mode === "morphToEyes") {
    state.morphProgress = clamp01(1 - (time - state.morphStartTime) / state.morphDuration);
    if (state.morphProgress <= 0) { state.mode = "eyes"; state.nextClockTime = time + 35000; }
    renderMorphingClock(time, state.morphProgress);
  } else {
    renderEyes(time);
  }

  requestAnimationFrame(updateLoop);
}
requestAnimationFrame(updateLoop);

// ==========================================
// 6. UI CONTROLS WIRING
// ==========================================
quickMenuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  initAudio();
  requestWakeLock();
  settingsModal.classList.remove("hidden");
});

closeSettings.addEventListener("click", () => {
  settingsModal.classList.add("hidden");
});

btnSaveKey.addEventListener("click", () => {
  const key = geminiKeyInput.value.trim();
  state.geminiApiKey = key;
  localStorage.setItem(STORAGE_KEY_API, key);
  voiceStatusText.textContent = key ? "API Key saved!" : "API Key cleared.";
  playChirp("wake");
});

btnToggleMic.addEventListener("click", () => {
  if (state.micEnabled) stopMic();
  else startMic();
});

document.querySelectorAll("[data-expr]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.mode = "eyes";
    state.morphProgress = 0;
    state.expression = btn.getAttribute("data-expr");
    state.expressionTimer = state.expression === "normal" ? 0 : performance.now() + 5000;
    playChirp("wake");
    settingsModal.classList.add("hidden");
  });
});

document.getElementById("btnMorphClock").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  state.mode = "eyes";
  triggerClockMorph(5000);
});

document.getElementById("btnFullscreen").addEventListener("click", async () => {
  initAudio();
  await requestWakeLock();
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  settingsModal.classList.add("hidden");
});
