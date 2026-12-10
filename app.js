/**
 * Ripple - Phase 1 (v2 HD Polish)
 * Crisp HD Cyan Eyes (Reduced Glow), Ultra-Smooth Spring-Based Liquid
 * Eye-to-Clock Morphing, Beveled 7-Segment LED Time & Date Display.
 */

const canvas = document.getElementById("rippleCanvas");
const ctx = canvas.getContext("2d");

const CYAN = "#00E5FF";
const GLOW_BLUR = 9;

const state = {
  width: 0,
  height: 0,
  dpr: Math.min(window.devicePixelRatio || 1, 2.5),

  mode: "eyes",
  morphProgress: 0,
  morphStartTime: 0,
  morphDuration: 1150,

  expression: "normal",
  expressionTimer: 0,

  lookX: 0,
  lookY: 0,
  targetLookX: 0,
  targetLookY: 0,

  blinkValue: 0,
  isBlinking: false,
  blinkPhase: 0,
  nextBlinkTime: performance.now() + 4000,

  nextGazeTime: performance.now() + 3000,
  nextClockTime: performance.now() + 28000,
  clockHoldTimer: null,
  alertTimeout: null,

  autoClock: true,
  soundEnabled: true
};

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
    osc.type = "sine";
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.24);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.start(now);
    osc.stop(now + 0.26);
  } else if (type === "angry") {
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.linearRampToValueAtTime(150, now + 0.22);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.start(now);
    osc.stop(now + 0.24);
  } else if (type === "alarm") {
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
  } catch (err) {}
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeInOutQuint(t) {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

function easeOutBack(t) {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function drawSquircleEye(cx, cy, w, h, radius, pinch = 0, skewY = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  if (skewY !== 0) {
    ctx.transform(1, skewY, 0, 1, 0, 0);
  }

  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(radius, hw, hh);
  const p = pinch * hh * 0.46;

  ctx.beginPath();
  ctx.moveTo(-hw + r, -hh);
  if (pinch > 0.005) {
    ctx.bezierCurveTo(-hw * 0.25, -hh, -hw * 0.18, -hh + p, 0, -hh + p);
    ctx.bezierCurveTo(hw * 0.18, -hh + p, hw * 0.25, -hh, hw - r, -hh);
  } else {
    ctx.lineTo(hw - r, -hh);
  }
  ctx.quadraticCurveTo(hw, -hh, hw, -hh + r);
  ctx.lineTo(hw, hh - r);
  ctx.quadraticCurveTo(hw, hh, hw - r, hh);

  if (pinch > 0.005) {
    ctx.bezierCurveTo(hw * 0.25, hh, hw * 0.18, hh - p, 0, hh - p);
    ctx.bezierCurveTo(-hw * 0.18, hh - p, -hw * 0.25, hh, -hw + r, hh);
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
    "M": [1, 1, 1, 0, 1, 1, 0]
  };

  const active = segMap[char] || [0, 0, 0, 0, 0, 0, 0];
  ctx.save();

  const t = Math.max(4, w * 0.155);
  const gap = t * 0.42;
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
      ctx.globalAlpha = alpha * 0.08;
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

function renderEyes(time) {
  const cx = state.width / 2;
  const cy = state.height / 2;

  const baseSize = Math.min(state.height * 0.44, state.width * 0.24, 195);
  const baseGap = baseSize * 0.34;

  const offsetX = state.lookX * (baseSize * 0.48);
  const offsetY = state.lookY * (baseSize * 0.26);

  const leftScale = 1 - state.lookX * 0.16;
  const rightScale = 1 + state.lookX * 0.16;
  const breath = 1 + Math.sin(time * 0.0022) * 0.012;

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
  ctx.shadowBlur = GLOW_BLUR;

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

  const openRatio = Math.max(0.04, 1 - state.blinkValue);

  if (state.expression === "happy") {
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
    [leftCenterX, rightCenterX].forEach((ex, i) => {
      const sc = (i === 0 ? leftScale : rightScale) * 1.06;
      const r = baseSize * 0.46 * sc;
      ctx.beginPath();
      ctx.arc(ex, eyesCenterY + r * 0.22, r, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
    });

    ctx.strokeStyle = CYAN;
    ctx.lineCap = "round";
    ctx.lineWidth = 3.5;
    [1, 2, 3].forEach((bar) => {
      const waveH = (12 + Math.sin(time * 0.015 + bar) * 10) * (1 - bar * 0.15);
      const dist = baseSize * 0.65 + bar * 12;
      ctx.beginPath();
      ctx.moveTo(leftCenterX - dist, eyesCenterY - waveH);
      ctx.lineTo(leftCenterX - dist, eyesCenterY + waveH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rightCenterX + dist, eyesCenterY - waveH);
      ctx.lineTo(rightCenterX + dist, eyesCenterY + waveH);
      ctx.stroke();
    });
  } else if (state.expression === "curious") {
    const lw = baseSize * 0.98 * breath;
    const lh = baseSize * 1.04 * openRatio * breath;
    const rw = baseSize * 0.86 * breath;
    const rh = baseSize * 0.82 * openRatio * breath;

    drawSquircleEye(leftCenterX, eyesCenterY + 6, lw, lh, lw * 0.28, 0, -0.06);
    drawSquircleEye(rightCenterX, eyesCenterY - 4, rw, rh, rw * 0.28, 0, 0.08);

    ctx.font = `bold ${Math.round(baseSize * 0.34)}px sans-serif`;
    ctx.fillText("?", rightCenterX + rw * 0.58, eyesCenterY - rh * 0.62);
  } else if (state.expression === "sleepy") {
    const w = baseSize * 1.02;
    const h = baseSize * 0.32 * openRatio;
    drawSquircleEye(leftCenterX, eyesCenterY + 10, w * leftScale, h, h * 0.35);
    drawSquircleEye(rightCenterX, eyesCenterY + 10, w * rightScale, h, h * 0.35);
  } else if (state.expression === "angry") {
    const w = baseSize * 0.98;
    const h = baseSize * 0.42 * openRatio;
    drawSquircleEye(leftCenterX, eyesCenterY, w * leftScale, h, h * 0.3, 0, 0.14);
    drawSquircleEye(rightCenterX, eyesCenterY, w * rightScale, h, h * 0.3, 0, -0.14);

    ctx.save();
    ctx.strokeStyle = "#FF5252";
    ctx.shadowColor = "#FF5252";
    ctx.shadowBlur = 6;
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
    const lw = baseSize * leftScale * breath;
    const lh = baseSize * leftScale * openRatio * breath;
    const rw = baseSize * rightScale * breath;
    const rh = baseSize * rightScale * openRatio * breath;

    drawSquircleEye(leftCenterX, eyesCenterY, lw, lh, lw * 0.28);
    drawSquircleEye(rightCenterX, eyesCenterY, rw, rh, rw * 0.28);
  }

  ctx.restore();
}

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

  const baseSize = Math.min(state.height * 0.44, state.width * 0.24, 195);
  const baseGap = baseSize * 0.34;

  const digitW = Math.min(state.width * 0.11, state.height * 0.24, 92);
  const digitH = digitW * 1.76;
  const digitGap = digitW * 0.28;
  const colonW = digitW * 0.42;

  const totalMainW = digitW * 4 + digitGap * 2 + colonW;
  const startX = cx - totalMainW / 2 - digitW * 0.25;
  const startY = cy - digitH / 2 - 8;

  const { hh, mm, ss, ampm, dateStr, colonVisible } = getFormattedDateTime();

  const gazeReturn = 1 - clamp01(rawP / 0.25);
  const curLookX = state.lookX * gazeReturn;
  const curLookY = state.lookY * gazeReturn;
  const eyeLeftX = cx - (baseSize / 2 + baseGap / 2) + curLookX * (baseSize * 0.48);
  const eyeRightX = cx + (baseSize / 2 + baseGap / 2) + curLookX * (baseSize * 0.48);
  const eyeY = cy + curLookY * (baseSize * 0.26);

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

  if (rawP < 0.42) {
    const t = easeInOutQuint(rawP / 0.42);
    const stretchW = lerp(baseSize, digitW * 2 + digitGap * 0.9, t);
    const stretchH = lerp(baseSize, digitH * 0.96, t);
    const pinch = Math.sin(t * Math.PI) * 1.05;

    const leftPairCenter = lerp(eyeLeftX, (targetCentersX[0] + targetCentersX[1]) / 2, t);
    const rightPairCenter = lerp(eyeRightX, (targetCentersX[2] + targetCentersX[3]) / 2, t);
    const curY = lerp(eyeY, cy - 8, t);

    if (t < 0.62) {
      drawSquircleEye(leftPairCenter, curY, stretchW, stretchH, stretchH * 0.28, pinch);
      drawSquircleEye(rightPairCenter, curY, stretchW, stretchH, stretchH * 0.28, pinch);
    } else {
      const splitT = easeInOutQuint((t - 0.62) / 0.38);
      const capW = lerp(stretchW * 0.48, digitW * 0.96, splitT);
      const capH = lerp(stretchH, digitH * 0.98, splitT);

      const c0 = lerp(leftPairCenter - stretchW * 0.24, targetCentersX[0], splitT);
      const c1 = lerp(leftPairCenter + stretchW * 0.24, targetCentersX[1], splitT);
      const c2 = lerp(rightPairCenter - stretchW * 0.24, targetCentersX[2], splitT);
      const c3 = lerp(rightPairCenter + stretchW * 0.24, targetCentersX[3], splitT);

      [c0, c1, c2, c3].forEach((px) => {
        drawSquircleEye(px, curY, capW, capH, capW * 0.38, 0);
      });
    }
  } else {
    const t = clamp01((rawP - 0.42) / 0.58);
    const morphT = easeInOutQuint(clamp01(t / 0.55));
    const chars = [hh[0], hh[1], mm[0], mm[1]];

    if (morphT < 0.99) {
      ctx.save();
      ctx.globalAlpha = (1 - morphT) * 0.85;
      targetCentersX.forEach((px) => {
        drawSquircleEye(px, cy - 8, digitW * 0.96, digitH * 0.98, digitW * 0.38);
      });
      ctx.restore();
    }

    digitX.forEach((px, idx) => {
      drawStylishSevenSegment(chars[idx], px, startY, digitW, digitH, morphT, morphT > 0.7);
    });

    const colonT = easeOutBack(clamp01((t - 0.2) / 0.45));
    if (colonT > 0.01) {
      const showColon = rawP < 0.98 ? true : colonVisible;
      if (showColon) {
        const colonX = startX + digitW * 2 + digitGap + colonW / 2;
        const r = Math.max(4, digitW * 0.075) * colonT;
        ctx.save();
        ctx.globalAlpha = clamp01(colonT);
        [cy - 8 - digitH * 0.21, cy - 8 + digitH * 0.21].forEach((dy) => {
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

    const sideT = clamp01((t - 0.35) / 0.55);
    const sideEase = easeOutBack(sideT);
    if (sideT > 0.01) {
      const ampmW = digitW * 0.34;
      const ampmH = digitH * 0.32;
      const sideX = digitX[3] + digitW + digitGap * 0.95;
      const topY = startY + 2;
      const botY = startY + digitH - ampmH;

      if (sideT > 0.05 && sideT < 0.65) {
        const sp = (sideT - 0.05) / 0.6;
        ctx.save();
        ctx.globalAlpha = (1 - sp) * 0.85;
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const dist = 6 + sp * 22;
          ctx.beginPath();
          ctx.arc(sideX + ampmW + Math.cos(ang) * dist, topY + ampmH / 2 + Math.sin(ang) * dist, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      const popScale = lerp(0.75, 1, sideEase);
      ctx.save();
      ctx.translate(sideX, topY);
      ctx.scale(popScale, popScale);
      drawStylishSevenSegment(ampm[0], 0, 0, ampmW, ampmH, sideT, false);
      drawStylishSevenSegment(ampm[1], ampmW * 1.32, 0, ampmW, ampmH, sideT, false);
      ctx.restore();

      ctx.save();
      ctx.translate(sideX, botY);
      ctx.scale(popScale, popScale);
      drawStylishSevenSegment(ss[0], 0, 0, ampmW, ampmH, sideT * 0.78, false);
      drawStylishSevenSegment(ss[1], ampmW * 1.32, 0, ampmW, ampmH, sideT * 0.78, false);
      ctx.restore();
    }

    const footerT = clamp01((t - 0.5) / 0.5);
    if (footerT > 0.01) {
      ctx.save();
      ctx.globalAlpha = footerT * 0.78;
      const lineY = startY + digitH + 22;
      const lineW = totalMainW * 0.55 * easeInOutQuint(footerT);

      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - lineW / 2, lineY);
      ctx.lineTo(cx + lineW / 2, lineY);
      ctx.stroke();

      ctx.font = `600 ${Math.max(12, Math.round(digitW * 0.17))}px "Courier New", monospace`;
      ctx.textAlign = "center";
      ctx.letterSpacing = "3px";
      ctx.fillText(dateStr, cx, lineY + 22);
      ctx.restore();
    }
  }

  ctx.restore();
}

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

function triggerTemporaryExpression(expr, durationMs = 2600) {
  state.expression = expr;
  state.expressionTimer = performance.now() + durationMs;
}

function triggerAlert(type, durationMs = 4500) {
  clearTimeout(state.alertTimeout);
  state.morphProgress = 0;
  state.mode = type;
  playSound("alarm");

  state.alertTimeout = setTimeout(() => {
    state.mode = "eyes";
    state.expression = "normal";
  }, durationMs);
}

function updateLoop(time) {
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, state.width, state.height);

  if (!state.isBlinking && time >= state.nextBlinkTime && state.mode === "eyes") {
    state.isBlinking = true;
    state.blinkPhase = 0;
  }
  if (state.isBlinking) {
    state.blinkPhase += 0.17;
    state.blinkValue = Math.sin(state.blinkPhase);
    if (state.blinkPhase >= Math.PI) {
      state.isBlinking = false;
      state.blinkValue = 0;
      state.nextBlinkTime = time + 6000 + Math.random() * 7000;
    }
  }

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

  state.lookX = lerp(state.lookX, state.targetLookX, 0.085);
  state.lookY = lerp(state.lookY, state.targetLookY, 0.085);

  if (state.expression !== "normal" && state.expressionTimer > 0 && time >= state.expressionTimer) {
    state.expression = "normal";
    state.expressionTimer = 0;
  }

  if (state.autoClock && state.mode === "eyes" && time >= state.nextClockTime) {
    triggerClockMorph(5000);
    state.nextClockTime = time + 32000 + Math.random() * 12000;
  }

  if (state.mode === "morphToClock") {
    const elapsed = time - state.morphStartTime;
    state.morphProgress = clamp01(elapsed / state.morphDuration);
    if (state.morphProgress >= 1) {
      state.mode = "clock";
    }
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

canvas.addEventListener("click", (e) => {
  initAudio();
  requestWakeLock();

  if (state.mode === "alarm" || state.mode === "reminder") {
    clearTimeout(state.alertTimeout);
    state.mode = "eyes";
    triggerTemporaryExpression("happy", 1800);
    playSound("chirp");
    return;
  }

  if (state.mode === "clock") {
    clearTimeout(state.clockHoldTimer);
    state.mode = "morphToEyes";
    state.morphStartTime = performance.now();
    return;
  }

  const normX = ((e.clientX / state.width) - 0.5) * 2;
  const normY = ((e.clientY / state.height) - 0.5) * 2;
  state.targetLookX = Math.max(-1, Math.min(1, normX));
  state.targetLookY = Math.max(-1, Math.min(1, normY));

  if (Math.abs(normX) < 0.35 && Math.abs(normY) < 0.35) {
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

document.querySelectorAll("[data-expr]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.mode = "eyes";
    state.morphProgress = 0;
    state.expression = btn.getAttribute("data-expr");
    state.expressionTimer = 0;
    playSound("chirp");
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
