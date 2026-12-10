/**
 * Ripple - Phase 1 Core Engine
 * Pure Black EMO-Style Eyes, 3D Perspective Gaze, Random Blinking,
 * 12-Frame Morphing Digital Clock & Synthesized Web Audio Chirps.
 */

const canvas = document.getElementById("rippleCanvas");
const ctx = canvas.getContext("2d");

// Configuration & State
const CYAN = "#00E5FF";
const state = {
  width: 0,
  height: 0,
  dpr: Math.min(window.devicePixelRatio || 1, 2),

  // Mode: 'eyes' | 'morphToClock' | 'clock' | 'morphToEyes' | 'alarm' | 'reminder'
  mode: "eyes",
  morphProgress: 0, // 0 = full eyes, 1 = full clock
  morphSpeed: 0.022,

  // Expression: 'normal' | 'happy' | 'curious' | 'listening' | 'sleepy' | 'angry'
  expression: "normal",
  expressionTimer: 0,

  // Gaze (Smoothly interpolated between -1 and 1)
  lookX: 0,
  lookY: 0,
  targetLookX: 0,
  targetLookY: 0,

  // Blinking
  blinkValue: 0, // 0 = open, 1 = closed
  isBlinking: false,
  blinkPhase: 0,
  nextBlinkTime: performance.now() + 4000,

  // Idle Gaze & Auto Clock Timers
  nextGazeTime: performance.now() + 3000,
  nextClockTime: performance.now() + 28000,
  clockHoldTimer: null,
  alertTimeout: null,

  // User Settings
  autoClock: true,
  soundEnabled: true,

  // Particle sparks for Clock AM/PM pop (Frames 8-10)
  sparks: []
};

// ==========================================
// 1. WEB AUDIO SYNTHESIZER (EMO Chirps/Beeps)
// ==========================================
let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

function playSound(type) {
  if (!state.soundEnabled) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  if (type === "chirp") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (type === "morph") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.22);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.start(now);
    osc.stop(now + 0.24);
  } else if (type === "angry") {
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.linearRampToValueAtTime(150, now + 0.22);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.start(now);
    osc.stop(now + 0.24);
  } else if (type === "alarm") {
    // Double digital EMO beep-chirp
    [0, 0.18, 0.36].forEach((offset, idx) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g);
      g.connect(audioCtx.destination);
      o.type = "square";
      o.frequency.setValueAtTime(idx === 2 ? 1320 : 980, now + offset);
      g.gain.setValueAtTime(0.07, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
      o.start(now + offset);
      o.stop(now + offset + 0.14);
    });
  }
}

// ==========================================
// 2. CANVAS RESIZE & WAKE LOCK
// ==========================================
function resizeCanvas() {
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = state.width * state.dpr;
  canvas.height = state.height * state.dpr;
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator) {
      wakeLock = await navigator.wakeLock.request("screen");
    }
  } catch (err) {
    // Fallback silent ignore if battery saver blocks wakeLock
  }
}

// ==========================================
// 3. HELPER DRAWING FUNCTIONS
// ==========================================
function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Draws an EMO-style squircle eye with optional pinch (for Clock Morph Frames 2-4)
 */
function drawSquircleEye(cx, cy, w, h, radius, pinch = 0, skewY = 0, topCut = 0, bottomCut = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  if (skewY !== 0) {
    ctx.transform(1, skewY, 0, 1, 0, 0);
  }

  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(radius, hw, hh);
  const p = pinch * hh * 0.42; // inward pinch for morphing

  ctx.beginPath();
  // Top edge (with optional pinch)
  ctx.moveTo(-hw + r, -hh + topCut);
  if (pinch > 0.01) {
    ctx.quadraticCurveTo(0, -hh + p + topCut, hw - r, -hh + topCut);
  } else {
    ctx.lineTo(hw - r, -hh + topCut);
  }
  // Top-right corner
  ctx.quadraticCurveTo(hw, -hh + topCut, hw, -hh + r + topCut);
  // Right edge
  ctx.lineTo(hw, hh - r - bottomCut);
  // Bottom-right corner
  ctx.quadraticCurveTo(hw, hh - bottomCut, hw - r, hh - bottomCut);
  // Bottom edge (with optional pinch)
  if (pinch > 0.01) {
    ctx.quadraticCurveTo(0, hh - p - bottomCut, -hw + r, hh - bottomCut);
  } else {
    ctx.lineTo(-hw + r, hh - bottomCut);
  }
  // Bottom-left corner
  ctx.quadraticCurveTo(-hw, hh - bottomCut, -hw, hh - r - bottomCut);
  // Left edge
  ctx.lineTo(-hw, -hh + r + topCut);
  // Top-left corner
  ctx.quadraticCurveTo(-hw, -hh + topCut, -hw + r, -hh + topCut);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws crisp 7-Segment LED Digit (Frames 6-12)
 */
function drawSevenSegmentDigit(char, x, y, w, h, alpha = 1, roundness = 0.2) {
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
    "9": [1, 1, 1, 1, 0, 1, 1],
    "A": [1, 1, 1, 0, 1, 1, 1],
    "P": [1, 1, 0, 0, 1, 1, 1],
    "M": [1, 1, 1, 0, 1, 1, 0] // Stylized M for compact 7-seg look
  };

  const active = segMap[char];
  if (!active) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const t = Math.max(4, w * 0.17); // segment thickness
  const gap = t * 0.28;
  const halfH = h / 2;

  function drawHSeg(sx, sy, sw) {
    ctx.beginPath();
    ctx.roundRect(sx + gap, sy - t / 2, sw - gap * 2, t, t * roundness);
    ctx.fill();
  }

  function drawVSeg(sx, sy, sh) {
    ctx.beginPath();
    ctx.roundRect(sx - t / 2, sy + gap, t, sh - gap * 2, t * roundness);
    ctx.fill();
  }

  // Top (a)
  if (active[0]) drawHSeg(x, y, w);
  // Top-Right (b)
  if (active[1]) drawVSeg(x + w, y, halfH);
  // Bottom-Right (c)
  if (active[2]) drawVSeg(x + w, y + halfH, halfH);
  // Bottom (d)
  if (active[3]) drawHSeg(x, y + h, w);
  // Bottom-Left (e)
  if (active[4]) drawVSeg(x, y + halfH, halfH);
  // Top-Left (f)
  if (active[5]) drawVSeg(x, y, halfH);
  // Middle (g)
  if (active[6]) drawHSeg(x, y + halfH, w);

  ctx.restore();
}

// ==========================================
// 4. EXPRESSIONS & EMO PERSPECTIVE RENDERER
// ==========================================
function renderEyes(time) {
  const cx = state.width / 2;
  const cy = state.height / 2;

  // Base eye size proportional to landscape screen height
  const baseSize = Math.min(state.height * 0.44, state.width * 0.24, 195);
  const baseGap = baseSize * 0.34;

  // Gaze offset & 3D Perspective scaling (matches 20954.jpg & 20955.jpg)
  const offsetX = state.lookX * (baseSize * 0.48);
  const offsetY = state.lookY * (baseSize * 0.26);

  // When looking left (lookX < 0), left eye gets larger & right eye smaller
  const leftScale = 1 - state.lookX * 0.16;
  const rightScale = 1 + state.lookX * 0.16;

  // Breathing subtle scale
  const breath = 1 + Math.sin(time * 0.0022) * 0.015;

  // Alarm Shake
  let shakeX = 0;
  let shakeY = 0;
  if (state.mode === "alarm" || state.mode === "reminder") {
    shakeX = Math.sin(time * 0.06) * 7;
    shakeY = Math.cos(time * 0.05) * 3;
  }

  const leftCenterX = cx - (baseSize / 2 + baseGap / 2) + offsetX + shakeX;
  const rightCenterX = cx + (baseSize / 2 + baseGap / 2) + offsetX + shakeX;
  const eyesCenterY = cy + offsetY + shakeY;

  ctx.save();
  ctx.fillStyle = CYAN;
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 24;

  // Special Mode: ALARM (Matches 20953.png)
  if (state.mode === "alarm") {
    const aw = baseSize * 0.92;
    const ah = baseSize * 1.18;
    drawSquircleEye(leftCenterX, eyesCenterY, aw, ah, ah * 0.48);
    drawSquircleEye(rightCenterX, eyesCenterY, aw, ah, ah * 0.48);

    // Exclamation marks & vibration arcs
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

    // Vibration arcs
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

  // Special Mode: REMINDER (Matches 20953.png with Bell Icon above eyes)
  if (state.mode === "reminder") {
    const rw = baseSize * 0.95;
    const rh = baseSize * 0.95;
    drawSquircleEye(leftCenterX, eyesCenterY + 18, rw, rh, rw * 0.28);
    drawSquircleEye(rightCenterX, eyesCenterY + 18, rw, rh, rw * 0.28);

    // Bouncing Bell Icon on Top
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

  // Blink height multiplier
  const openRatio = Math.max(0.04, 1 - state.blinkValue);

  // Expression Variations
  if (state.expression === "happy") {
    // Happy curved arches (Matches 20945.png row 2 col 2)
    ctx.lineWidth = Math.max(10, baseSize * 0.11);
    ctx.lineCap = "round";
    ctx.strokeStyle = CYAN;
    [leftCenterX, rightCenterX].forEach((ex, i) => {
      const sc = i === 0 ? leftScale : rightScale;
      ctx.beginPath();
      ctx.arc(ex, eyesCenterY + baseSize * 0.12, baseSize * 0.38 * sc, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    });
  } else if (state.expression === "listening") {
    // Half-moon listening eyes + side sound waves (Matches 20953.png)
    [leftCenterX, rightCenterX].forEach((ex, i) => {
      const sc = (i === 0 ? leftScale : rightScale) * 1.06;
      const r = baseSize * 0.46 * sc;
      ctx.beginPath();
      ctx.arc(ex, eyesCenterY + r * 0.22, r, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
    });

    // Animated Sound Wave Bars on Left & Right
    ctx.strokeStyle = CYAN;
    ctx.lineCap = "round";
    ctx.lineWidth = 3.5;
    [1, 2, 3].forEach((bar) => {
      const waveH = (12 + Math.sin(time * 0.015 + bar) * 10) * (1 - bar * 0.15);
      const dist = baseSize * 0.65 + bar * 12;
      // Left wave
      ctx.beginPath();
      ctx.moveTo(leftCenterX - dist, eyesCenterY - waveH);
      ctx.lineTo(leftCenterX - dist, eyesCenterY + waveH);
      ctx.stroke();
      // Right wave
      ctx.beginPath();
      ctx.moveTo(rightCenterX + dist, eyesCenterY - waveH);
      ctx.lineTo(rightCenterX + dist, eyesCenterY + waveH);
      ctx.stroke();
    });
  } else if (state.expression === "curious") {
    // One eye bigger, tilted brow + '?' mark (Matches 20953.png)
    const lw = baseSize * 0.98 * breath;
    const lh = baseSize * 1.04 * openRatio * breath;
    const rw = baseSize * 0.86 * breath;
    const rh = baseSize * 0.82 * openRatio * breath;

    drawSquircleEye(leftCenterX, eyesCenterY + 6, lw, lh, lw * 0.28, 0, -0.06);
    drawSquircleEye(rightCenterX, eyesCenterY - 4, rw, rh, rw * 0.28, 0, 0.08);

    ctx.font = `bold ${Math.round(baseSize * 0.34)}px sans-serif`;
    ctx.fillText("?", rightCenterX + rw * 0.58, eyesCenterY - rh * 0.62);
  } else if (state.expression === "sleepy") {
    // Half-closed relaxed lids (Matches 20945.png row 1 col 1)
    const w = baseSize * 1.02;
    const h = baseSize * 0.32 * openRatio;
    drawSquircleEye(leftCenterX, eyesCenterY + 10, w * leftScale, h, h * 0.35);
    drawSquircleEye(rightCenterX, eyesCenterY + 10, w * rightScale, h, h * 0.35);
  } else if (state.expression === "angry") {
    // Slanted narrowed eyes + red anger mark (Matches 20945.png row 2 col 1 & row 3 col 3)
    const w = baseSize * 0.98;
    const h = baseSize * 0.42 * openRatio;
    drawSquircleEye(leftCenterX, eyesCenterY, w * leftScale, h, h * 0.3, 0, 0.14);
    drawSquircleEye(rightCenterX, eyesCenterY, w * rightScale, h, h * 0.3, 0, -0.14);

    // Small red anger vein icon
    ctx.save();
    ctx.strokeStyle = "#FF5252";
    ctx.shadowColor = "#FF5252";
    ctx.lineWidth = 3;
    const ax = rightCenterX + w * 0.42;
    const ay = eyesCenterY - baseSize * 0.38;
    ctx.beginPath();
    ctx.arc(ax - 7, ay - 7, 6, 0, Math.PI * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax + 7, ay - 7, 6, Math.PI * 0.5, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax - 7, ay + 7, 6, -Math.PI * 0.5, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax + 7, ay + 7, 6, Math.PI, Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();
  } else {
    // NORMAL IDLE EMO EYES (with 3D perspective & natural blink)
    const lw = baseSize * leftScale * breath;
    const lh = baseSize * leftScale * openRatio * breath;
    const rw = baseSize * rightScale * breath;
    const rh = baseSize * rightScale * openRatio * breath;

    drawSquircleEye(leftCenterX, eyesCenterY, lw, lh, lw * 0.28);
    drawSquircleEye(rightCenterX, eyesCenterY, rw, rh, rw * 0.28);
  }

  ctx.restore();
}

// ==========================================
// 5. 12-FRAME EYE-TO-CLOCK MORPH RENDERER
// ==========================================
function getFormattedTime() {
  const now = new Date();
  let hours = now.getHours();
  const minutes = now.getMinutes();
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  hours = hours ? hours : 12; // 12-hour format
  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  return { hh, mm, ampm, colonVisible: now.getMilliseconds() < 550 };
}

function renderMorphingClock(time, p) {
  const cx = state.width / 2;
  const cy = state.height / 2;
  const baseSize = Math.min(state.height * 0.44, state.width * 0.24, 195);
  const baseGap = baseSize * 0.34;

  // Target Clock Dimensions
  const digitW = Math.min(state.width * 0.115, state.height * 0.24, 96);
  const digitH = digitW * 1.72;
  const digitGap = digitW * 0.26;
  const colonW = digitW * 0.38;

  const totalClockW = digitW * 4 + digitGap * 2 + colonW;
  const startX = cx - totalClockW / 2 - digitW * 0.22; // slight left shift to balance AM/PM
  const startY = cy - digitH / 2;

  const { hh, mm, ampm, colonVisible } = getFormattedTime();

  ctx.save();
  ctx.fillStyle = CYAN;
  ctx.shadowColor = CYAN;
  ctx.shadowBlur = 22;

  // STAGE A (Frames 1–4: p from 0.0 to 0.38) -> Eyes pinch & stretch horizontally
  if (p < 0.38) {
    const t = easeInOutCubic(p / 0.38);
    const stretchW = lerp(baseSize, digitW * 2 + digitGap, t);
    const stretchH = lerp(baseSize, digitH * 0.85, t);
    const gap = lerp(baseGap, colonW + digitGap * 0.5, t);
    const pinch = Math.sin(t * Math.PI) * 0.95; // maximum pinch at midpoint

    const leftX = cx - stretchW / 2 - gap / 2;
    const rightX = cx + stretchW / 2 + gap / 2;

    drawSquircleEye(leftX, cy, stretchW, stretchH, stretchH * 0.28, pinch);
    drawSquircleEye(rightX, cy, stretchW, stretchH, stretchH * 0.28, pinch);

    // Subtle outer energy arcs (Frame 2-4 effect)
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.75;
    ctx.strokeRect(leftX - stretchW * 0.54, cy - stretchH * 0.54, stretchW * 1.08, stretchH * 1.08);
    ctx.strokeRect(rightX - stretchW * 0.54, cy - stretchH * 0.54, stretchW * 1.08, stretchH * 1.08);
  }
  // STAGE B (Frames 5–6: p from 0.38 to 0.65) -> Split into 4 rounded blobs morphing to 7-segment
  else if (p < 0.65) {
    const t = easeInOutCubic((p - 0.38) / 0.27);
    const positions = [
      startX,
      startX + digitW + digitGap,
      startX + digitW * 2 + digitGap + colonW,
      startX + digitW * 3 + digitGap * 2 + colonW
    ];
    const chars = [hh[0], hh[1], mm[0], mm[1]];

    // Fade out rounded blobs while fading in 7-segment digits
    ctx.save();
    ctx.globalAlpha = 1 - t;
    positions.forEach((px) => {
      drawSquircleEye(px + digitW / 2, cy, digitW * 0.94, digitH * 0.92, digitW * 0.42);
    });
    ctx.restore();

    positions.forEach((px, idx) => {
      drawSevenSegmentDigit(chars[idx], px, startY, digitW, digitH, t, lerp(0.5, 0.18, t));
    });

    // Colon dots appearing
    ctx.globalAlpha = t;
    const colonX = startX + digitW * 2 + digitGap + colonW / 2;
    const dotR = Math.max(4, digitW * 0.08);
    ctx.beginPath();
    ctx.arc(colonX, cy - digitH * 0.2, dotR, 0, Math.PI * 2);
    ctx.arc(colonX, cy + digitH * 0.2, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
  // STAGE C (Frames 7–12: p from 0.65 to 1.0) -> Full 7-Segment Time + Spark + AM/PM Pop
  else {
    const t = Math.min(1, (p - 0.65) / 0.35);
    const positions = [
      startX,
      startX + digitW + digitGap,
      startX + digitW * 2 + digitGap + colonW,
      startX + digitW * 3 + digitGap * 2 + colonW
    ];
    const chars = [hh[0], hh[1], mm[0], mm[1]];

    positions.forEach((px, idx) => {
      drawSevenSegmentDigit(chars[idx], px, startY, digitW, digitH, 1, 0.18);
    });

    // Blinking Colon when fully settled
    const showColon = p < 0.98 ? true : colonVisible;
    if (showColon) {
      const colonX = startX + digitW * 2 + digitGap + colonW / 2;
      const dotR = Math.max(4, digitW * 0.08);
      ctx.beginPath();
      ctx.arc(colonX, cy - digitH * 0.2, dotR, 0, Math.PI * 2);
      ctx.arc(colonX, cy + digitH * 0.2, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    // AM / PM Small 7-Segment Pop (Frames 8-12)
    const ampmW = digitW * 0.38;
    const ampmH = digitH * 0.36;
    const ampmX = positions[3] + digitW + digitGap * 0.9;
    const ampmY = startY + digitH - ampmH;

    // Spark particles burst around Frame 8 (t between 0.15 and 0.65)
    if (t > 0.15 && t < 0.7) {
      const sparkProgress = (t - 0.15) / 0.55;
      ctx.save();
      ctx.globalAlpha = 1 - sparkProgress;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const dist = 10 + sparkProgress * 28;
        const sx = ampmX + ampmW + Math.cos(angle) * dist;
        const sy = ampmY + ampmH / 2 + Math.sin(angle) * dist;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const ampmAlpha = Math.max(0, Math.min(1, (t - 0.25) / 0.5));
    if (ampmAlpha > 0) {
      drawSevenSegmentDigit(ampm[0], ampmX, ampmY, ampmW, ampmH, ampmAlpha, 0.2);
      drawSevenSegmentDigit(ampm[1], ampmX + ampmW * 1.28, ampmY, ampmW, ampmH, ampmAlpha, 0.2);
    }
  }

  ctx.restore();
}

// ==========================================
// 6. MAIN ANIMATION & BEHAVIOR LOOP
// ==========================================
function triggerClockMorph(durationMs = 5000) {
  if (state.mode !== "eyes") return;
  clearTimeout(state.clockHoldTimer);
  state.mode = "morphToClock";
  playSound("morph");

  state.clockHoldTimer = setTimeout(() => {
    if (state.mode === "clock" || state.mode === "morphToClock") {
      state.mode = "morphToEyes";
    }
  }, durationMs + 750);
}

function triggerTemporaryExpression(expr, durationMs = 2600) {
  state.expression = expr;
  state.expressionTimer = performance.now() + durationMs;
}

function triggerAlert(type, durationMs = 4500) {
  clearTimeout(state.alertTimeout);
  state.morphProgress = 0;
  state.mode = type; // 'alarm' or 'reminder'
  playSound("alarm");

  state.alertTimeout = setTimeout(() => {
    state.mode = "eyes";
    state.expression = "normal";
  }, durationMs);
}

function updateLoop(time) {
  // Clear pure black canvas
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, state.width, state.height);

  // 1. Natural Random Blinking (every 6-13 seconds)
  if (!state.isBlinking && time >= state.nextBlinkTime && state.mode === "eyes") {
    state.isBlinking = true;
    state.blinkPhase = 0;
  }
  if (state.isBlinking) {
    state.blinkPhase += 0.16;
    state.blinkValue = Math.sin(state.blinkPhase);
    if (state.blinkPhase >= Math.PI) {
      state.isBlinking = false;
      state.blinkValue = 0;
      state.nextBlinkTime = time + 6000 + Math.random() * 7000;
    }
  }

  // 2. Idle Curious Gaze Movement (when no camera/touch override)
  if (time >= state.nextGazeTime && state.mode === "eyes") {
    const r = Math.random();
    if (r < 0.45) {
      state.targetLookX = 0;
      state.targetLookY = 0;
    } else {
      state.targetLookX = (Math.random() - 0.5) * 1.7;
      state.targetLookY = (Math.random() - 0.5) * 0.9;
    }
    state.nextGazeTime = time + 2800 + Math.random() * 4200;
  }

  // Smooth Gaze Interpolation
  state.lookX = lerp(state.lookX, state.targetLookX, 0.08);
  state.lookY = lerp(state.lookY, state.targetLookY, 0.08);

  // 3. Reset temporary expressions
  if (state.expression !== "normal" && state.expressionTimer > 0 && time >= state.expressionTimer) {
    state.expression = "normal";
    state.expressionTimer = 0;
  }

  // 4. Auto Clock Morph Schedule
  if (state.autoClock && state.mode === "eyes" && time >= state.nextClockTime) {
    triggerClockMorph(4800);
    state.nextClockTime = time + 32000 + Math.random() * 12000;
  }

  // 5. Handle Morphing State Transitions
  if (state.mode === "morphToClock") {
    state.morphProgress = Math.min(1, state.morphProgress + state.morphSpeed);
    if (state.morphProgress >= 1) {
      state.mode = "clock";
    }
    renderMorphingClock(time, state.morphProgress);
  } else if (state.mode === "clock") {
    renderMorphingClock(time, 1);
  } else if (state.mode === "morphToEyes") {
    state.morphProgress = Math.max(0, state.morphProgress - state.morphSpeed);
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
// 7. INTERACTIONS & HIDDEN SETTINGS UI
// ==========================================
canvas.addEventListener("click", (e) => {
  initAudio();
  requestWakeLock();

  // If alarm/reminder active, dismiss on tap
  if (state.mode === "alarm" || state.mode === "reminder") {
    clearTimeout(state.alertTimeout);
    state.mode = "eyes";
    triggerTemporaryExpression("happy", 1800);
    playSound("chirp");
    return;
  }

  // If currently showing clock, morph back to eyes
  if (state.mode === "clock") {
    clearTimeout(state.clockHoldTimer);
    state.mode = "morphToEyes";
    return;
  }

  // Look where tapped, and react with happy/annoyed expression
  const normX = ((e.clientX / state.width) - 0.5) * 2;
  const normY = ((e.clientY / state.height) - 0.5) * 2;
  state.targetLookX = Math.max(-1, Math.min(1, normX));
  state.targetLookY = Math.max(-1, Math.min(1, normY));

  if (Math.abs(normX) < 0.35 && Math.abs(normY) < 0.35) {
    // Tapped directly on eyes -> cute annoyed or happy reaction
    if (Math.random() < 0.35) {
      triggerTemporaryExpression("angry", 2200);
      playSound("angry");
    } else {
      triggerTemporaryExpression("happy", 2000);
      playSound("chirp");
    }
  } else {
    triggerTemporaryExpression("curious", 2000);
    playSound("chirp");
  }
});

// Double-tap top-left invisible corner to open Settings
let lastCornerTap = 0;
const secretCorner = document.getElementById("secretCorner");
const settingsModal = document.getElementById("settingsModal");

secretCorner.addEventListener("click", () => {
  const now = Date.now();
  if (now - lastCornerTap < 400) {
    settingsModal.classList.remove("hidden");
  }
  lastCornerTap = now;
});

document.getElementById("closeSettings").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
});

// Expression Test Buttons
document.querySelectorAll("[data-expr]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.mode = "eyes";
    state.morphProgress = 0;
    state.expression = btn.getAttribute("data-expr");
    state.expressionTimer = 0; // hold until changed in test mode
    playSound("chirp");
    settingsModal.classList.add("hidden");
  });
});

document.getElementById("btnMorphClock").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  state.mode = "eyes";
  triggerClockMorph(5000);
});

document.getElementById("btnTestAlarm").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  triggerAlert("alarm", 5000);
});

document.getElementById("btnTestReminder").addEventListener("click", () => {
  settingsModal.classList.add("hidden");
  triggerAlert("reminder", 5000);
});

document.getElementById("btnLookLeft").addEventListener("click", () => {
  state.targetLookX = -0.9;
  state.targetLookY = 0;
  settingsModal.classList.add("hidden");
});

document.getElementById("btnLookRight").addEventListener("click", () => {
  state.targetLookX = 0.9;
  state.targetLookY = 0;
  settingsModal.classList.add("hidden");
});

document.getElementById("btnLookCenter").addEventListener("click", () => {
  state.targetLookX = 0;
  state.targetLookY = 0;
  settingsModal.classList.add("hidden");
});

document.getElementById("toggleAutoClock").addEventListener("change", (e) => {
  state.autoClock = e.target.checked;
});

document.getElementById("toggleSound").addEventListener("change", (e) => {
  state.soundEnabled = e.target.checked;
});

document.getElementById("btnFullscreen").addEventListener("click", async () => {
  initAudio();
  await requestWakeLock();
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  settingsModal.classList.add("hidden");
});
