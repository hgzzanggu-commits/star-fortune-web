import { createFortune } from "./fortune_example.mjs";

const MEDIAPIPE_MODULE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs";
const MEDIAPIPE_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm";
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const elements = {
  video: document.querySelector("#webcam"),
  canvas: document.querySelector("#landmarkCanvas"),
  frame: document.querySelector("#videoFrame"),
  placeholder: document.querySelector("#scannerPlaceholder"),
  status: document.querySelector("#scannerStatus"),
  statusText: document.querySelector("#statusText"),
  statusIndicator: document.querySelector("#statusIndicator"),
  startCamera: document.querySelector("#startCameraButton"),
  fortune: document.querySelector("#fortuneButton"),
  demo: document.querySelector("#demoButton"),
  cameraMode: document.querySelector("#cameraModeLabel"),
  landmarkCount: document.querySelector("#landmarkCount"),
  analysisOverlay: document.querySelector("#analysisOverlay"),
  analysisTitle: document.querySelector("#analysisTitle"),
  analysisSubTitle: document.querySelector("#analysisSubTitle"),
  analysisProgress: document.querySelector("#analysisProgress"),
  analysisPercent: document.querySelector("#analysisPercent"),
  results: document.querySelector("#resultsSection"),
  fortuneGrid: document.querySelector("#fortuneGrid"),
  luckyGrid: document.querySelector("#luckyGrid"),
  notice: document.querySelector("#resultNotice"),
  totalScore: document.querySelector("#totalScore"),
  download: document.querySelector("#downloadButton"),
  copy: document.querySelector("#copyButton"),
  retry: document.querySelector("#retryButton"),
  sound: document.querySelector("#soundToggle"),
  toast: document.querySelector("#toast"),
};

const context = elements.canvas.getContext("2d");
let dataset = null;
let faceLandmarker = null;
let landmarkerPromise = null;
let cameraStream = null;
let animationFrameId = 0;
let lastVideoTime = -1;
let faceDetected = false;
let currentFortune = null;
let soundEnabled = true;
let toastTimer = 0;
let analysisInProgress = false;

const faceOutline = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10];
const eyeLeft = [33, 160, 158, 133, 153, 144, 33];
const eyeRight = [362, 385, 387, 263, 373, 380, 362];
const mouthLine = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291];

function setStatus(message, kind = "") {
  elements.statusText.textContent = message;
  elements.status.classList.remove("good", "warn");
  if (kind) elements.status.classList.add(kind);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("show"), 2800);
}

function playChime() {
  if (!soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const audio = new AudioContextClass();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((frequency, index) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, audio.currentTime + index * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.09, audio.currentTime + index * 0.12 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + index * 0.12 + 0.32);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(audio.currentTime + index * 0.12);
      oscillator.stop(audio.currentTime + index * 0.12 + 0.34);
    });
    window.setTimeout(() => audio.close().catch(() => {}), 900);
  } catch (error) {
    // Sound is an optional enhancement; the app works without it.
  }
}

async function loadDataset() {
  try {
    const response = await fetch("./fortune_dataset.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    validateDataset(data);
    dataset = data;
    elements.startCamera.disabled = false;
    elements.demo.disabled = false;
  } catch (error) {
    console.error("Dataset loading failed:", error);
    setStatus("운세 데이터 파일을 불러오지 못했어요. fortune_dataset.json 위치를 확인해 주세요.", "warn");
    elements.startCamera.disabled = true;
    elements.fortune.disabled = true;
    elements.demo.disabled = true;
    showToast("데이터 파일을 불러오지 못했습니다.");
  }
}

function validateDataset(data) {
  const requiredArrays = ["categories", "fortunes", "lucky_colors", "lucky_numbers", "lucky_items", "characters"];
  if (!data || requiredArrays.some((key) => !Array.isArray(data[key]) || data[key].length === 0)) {
    throw new Error("The fortune dataset is missing required arrays.");
  }
  if (data.categories.length !== 5) throw new Error("The dataset should contain five fortune categories.");
  for (const category of data.categories) {
    const hasMessages = data.fortunes.some((item) => item.category === category.id);
    if (!hasMessages) throw new Error(`No fortune messages found for ${category.id}.`);
  }
}

async function createLandmarker() {
  if (faceLandmarker) return faceLandmarker;
  if (landmarkerPromise) return landmarkerPromise;

  landmarkerPromise = (async () => {
    const { FilesetResolver, FaceLandmarker } = await import(MEDIAPIPE_MODULE);
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    const commonOptions = {
      baseOptions: { modelAssetPath: FACE_MODEL },
      runningMode: "VIDEO",
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    };

    try {
      faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
        ...commonOptions,
        baseOptions: { ...commonOptions.baseOptions, delegate: "GPU" },
      });
    } catch (gpuError) {
      console.warn("GPU delegate unavailable; trying CPU:", gpuError);
      faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
        ...commonOptions,
        baseOptions: { ...commonOptions.baseOptions, delegate: "CPU" },
      });
    }
    return faceLandmarker;
  })();

  try {
    return await landmarkerPromise;
  } catch (error) {
    landmarkerPromise = null;
    throw error;
  }
}

async function startCamera() {
  if (!dataset || analysisInProgress) return;
  if (cameraStream) {
    stopCamera();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("이 브라우저에서는 카메라를 사용할 수 없어요. HTTPS 또는 localhost에서 접속해 주세요.", "warn");
    showToast("카메라는 HTTPS 또는 localhost에서만 사용할 수 있어요.");
    return;
  }

  elements.startCamera.disabled = true;
  setStatus("얼굴 스캐너를 준비하고 있어요... 잠시만 기다려 주세요.");
  elements.cameraMode.textContent = "LOADING";

  try {
    await createLandmarker();
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
    } catch (firstError) {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    elements.video.srcObject = cameraStream;
    await elements.video.play();
    elements.frame.classList.add("is-active");
    elements.cameraMode.textContent = "TRACKING";
    elements.startCamera.innerHTML = "■ 카메라 종료";
    elements.startCamera.classList.remove("button-primary");
    elements.startCamera.classList.add("button-secondary");
    elements.fortune.disabled = true;
    faceDetected = false;
    lastVideoTime = -1;
    setStatus("화면 중앙에 얼굴을 맞춰 주세요. 랜드마크를 찾는 중이에요.");
    detectLoop();
  } catch (error) {
    console.error("Camera initialization failed:", error);
    stopCamera();
    elements.cameraMode.textContent = "STANDBY";
    elements.startCamera.innerHTML = "◎ 카메라 다시 시작";
    elements.startCamera.disabled = false;
    if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
      setStatus("카메라 권한이 허용되지 않았어요. 브라우저 권한을 확인하거나 카메라 없이 체험해 주세요.", "warn");
      showToast("카메라 권한을 허용해야 스캔할 수 있어요.");
    } else if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
      setStatus("사용할 수 있는 카메라를 찾지 못했어요. 카메라 없이 체험할 수 있습니다.", "warn");
    } else {
      setStatus("스캐너를 시작하지 못했어요. 인터넷 연결 또는 브라우저를 확인해 주세요.", "warn");
      showToast("스캐너 준비에 실패했습니다. 랜덤 체험을 이용해 주세요.");
    }
  } finally {
    if (!cameraStream) elements.startCamera.disabled = false;
  }
}

function detectLoop(timestamp = 0) {
  if (!cameraStream || !faceLandmarker) return;
  if (elements.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && elements.video.currentTime !== lastVideoTime) {
    lastVideoTime = elements.video.currentTime;
    try {
      const result = faceLandmarker.detectForVideo(elements.video, timestamp || performance.now());
      const landmarks = result.faceLandmarks?.[0] || null;
      faceDetected = Boolean(landmarks);
      drawLandmarks(landmarks);
      if (landmarks) {
        elements.landmarkCount.textContent = String(landmarks.length);
        elements.fortune.disabled = false;
        setStatus("얼굴 랜드마크를 찾았어요! 준비가 끝났습니다.", "good");
      } else {
        elements.landmarkCount.textContent = "0";
        elements.fortune.disabled = true;
        setStatus("얼굴이 잘 보이도록 카메라 정면을 바라봐 주세요.");
      }
    } catch (error) {
      console.warn("Frame detection skipped:", error);
    }
  }
  animationFrameId = requestAnimationFrame(detectLoop);
}

function drawLandmarks(landmarks) {
  const videoWidth = elements.video.videoWidth;
  const videoHeight = elements.video.videoHeight;
  if (!videoWidth || !videoHeight) return;
  if (elements.canvas.width !== videoWidth || elements.canvas.height !== videoHeight) {
    elements.canvas.width = videoWidth;
    elements.canvas.height = videoHeight;
  }
  context.clearRect(0, 0, videoWidth, videoHeight);
  if (!landmarks) return;

  const point = (index) => ({ x: landmarks[index].x * videoWidth, y: landmarks[index].y * videoHeight });
  context.save();
  context.lineJoin = "round";
  context.lineCap = "round";
  context.strokeStyle = "rgba(94, 232, 255, .88)";
  context.lineWidth = Math.max(1.1, videoWidth / 850);

  [faceOutline, eyeLeft, eyeRight, mouthLine].forEach((path) => {
    context.beginPath();
    path.forEach((index, position) => {
      const p = point(index);
      if (position === 0) context.moveTo(p.x, p.y);
      else context.lineTo(p.x, p.y);
    });
    context.stroke();
  });

  context.globalCompositeOperation = "lighter";
  landmarks.forEach((landmark, index) => {
    const x = landmark.x * videoWidth;
    const y = landmark.y * videoHeight;
    const radius = index % 7 === 0 ? 2.1 : 1.15;
    context.beginPath();
    context.fillStyle = index % 7 === 0 ? "rgba(255, 222, 139, .95)" : "rgba(119, 238, 255, .82)";
    context.shadowColor = index % 7 === 0 ? "#ffd66e" : "#58ddff";
    context.shadowBlur = index % 7 === 0 ? 8 : 4;
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  });
  context.restore();
}

function stopCamera() {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  animationFrameId = 0;
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
  elements.video.pause();
  elements.video.srcObject = null;
  context.clearRect(0, 0, elements.canvas.width, elements.canvas.height);
  elements.frame.classList.remove("is-active");
  elements.cameraMode.textContent = "STANDBY";
  elements.landmarkCount.textContent = "0";
  elements.startCamera.innerHTML = "◎ 카메라 시작";
  elements.startCamera.classList.add("button-primary");
  elements.startCamera.classList.remove("button-secondary");
  elements.startCamera.disabled = false;
  elements.fortune.disabled = true;
  faceDetected = false;
}

async function runAnalysis(mode) {
  if (!dataset || analysisInProgress) return;
  if (mode === "camera" && (!cameraStream || !faceDetected)) {
    showToast("먼저 카메라에서 얼굴 랜드마크를 찾아 주세요.");
    return;
  }

  analysisInProgress = true;
  elements.fortune.disabled = true;
  elements.demo.disabled = true;
  elements.startCamera.disabled = true;
  elements.analysisOverlay.hidden = false;
  elements.analysisTitle.textContent = "별빛 데이터 분석 중...";
  elements.analysisSubTitle.textContent = mode === "camera" ? "랜드마크 확인 완료 · 행운의 조각을 모으고 있어요" : "랜덤 운세 데이터를 불러오고 있어요";
  elements.analysisProgress.style.width = "0%";
  elements.analysisPercent.textContent = "0%";
  setStatus("오늘의 행운 카드를 준비하고 있어요...");

  const duration = 3200;
  const startedAt = performance.now();
  await new Promise((resolve) => {
    const update = (now) => {
      const progress = Math.min(100, Math.round(((now - startedAt) / duration) * 100));
      elements.analysisProgress.style.width = `${progress}%`;
      elements.analysisPercent.textContent = `${progress}%`;
      if (progress < 100) requestAnimationFrame(update);
      else resolve();
    };
    requestAnimationFrame(update);
  });

  try {
    // Scores and fortunes are random dataset picks; face landmarks are never passed into this function.
    currentFortune = createFortune(dataset);
    renderFortune(currentFortune);
    elements.analysisTitle.textContent = "운세 생성 완료!";
    elements.analysisSubTitle.textContent = "오늘의 행운 카드가 도착했어요.";
    playChime();
    elements.results.hidden = false;
    elements.results.scrollIntoView({ behavior: "smooth", block: "start" });
    setStatus("오늘의 행운 리포트가 완성됐어요!", "good");
    elements.retry.hidden = false;
    showToast("✨ 오늘의 행운 카드가 도착했어요!");
  } catch (error) {
    console.error("Fortune generation failed:", error);
    setStatus("운세를 만들지 못했어요. 데이터 파일을 확인해 주세요.", "warn");
    showToast("운세 생성 중 오류가 발생했습니다.");
  } finally {
    window.setTimeout(() => {
      elements.analysisOverlay.hidden = true;
      analysisInProgress = false;
      elements.demo.disabled = false;
      elements.startCamera.disabled = false;
      stopCamera();
    }, 500);
  }
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderFortune(fortune) {
  elements.fortuneGrid.replaceChildren();
  const scores = fortune.results.map((item) => item.score);
  const total = Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
  elements.totalScore.innerHTML = `${total}<em> / 100</em>`;

  fortune.results.forEach((item) => {
    const card = createElement("article", "fortune-card");
    const name = createElement("div", "fortune-name", item.category);
    const score = createElement("div", "fortune-score");
    score.append(document.createTextNode(String(item.score)), createElement("span", "", " / 100"));
    const meter = createElement("div", "fortune-meter");
    const bar = createElement("i");
    bar.style.width = `${item.score}%`;
    meter.append(bar);
    const band = createElement("span", "fortune-band", item.band);
    const message = createElement("p", "fortune-message", item.message);
    card.append(name, score, meter, band, message);
    elements.fortuneGrid.append(card);
  });

  elements.luckyGrid.replaceChildren();
  const luckyItems = [
    { icon: "🎨", label: "행운의 색상", value: fortune.color.name, sub: fortune.color.hex, color: fortune.color.hex },
    { icon: "🔢", label: "행운의 숫자", value: String(fortune.number), sub: "오늘의 포인트 숫자" },
    { icon: "🎁", label: "행운의 아이템", value: fortune.item, sub: "곁에 두면 기분 좋은 아이템" },
    { icon: "🧙", label: "오늘의 캐릭터", value: fortune.character, sub: "오늘의 나를 표현하는 캐릭터" },
  ];
  luckyItems.forEach((item) => {
    const card = createElement("div", "lucky-card");
    card.append(
      createElement("span", "lucky-icon", item.icon),
      createElement("small", "", item.label),
      createElement("strong", "", item.value),
      createElement("span", "lucky-sub", item.sub),
    );
    if (item.color) {
      const swatch = createElement("i");
      swatch.style.display = "block";
      swatch.style.width = "17px";
      swatch.style.height = "17px";
      swatch.style.borderRadius = "50%";
      swatch.style.margin = "0 auto 5px";
      swatch.style.background = item.color;
      swatch.style.border = "1px solid rgba(255,255,255,.45)";
      card.insertBefore(swatch, card.firstChild);
    }
    elements.luckyGrid.append(card);
  });
  elements.notice.textContent = fortune.notice || dataset.notice || "얼굴 특징과 무관하게 무작위로 선택하는 오락용 콘텐츠입니다.";
}

function buildResultText() {
  if (!currentFortune) return "";
  const lines = ["STAR FORTUNE | 오늘의 행운 리포트", ""];
  currentFortune.results.forEach((item) => lines.push(`${item.category}: ${item.score}점 (${item.band})`, item.message));
  lines.push("", `행운의 색상: ${currentFortune.color.name}`, `행운의 숫자: ${currentFortune.number}`, `행운의 아이템: ${currentFortune.item}`, `오늘의 캐릭터: ${currentFortune.character}`, "", currentFortune.notice);
  return lines.join("\n");
}

async function copyResult() {
  const text = buildResultText();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast("결과 내용을 복사했어요!");
  } catch (error) {
    showToast("복사 기능을 사용할 수 없어요. 결과 카드를 저장해 주세요.");
  }
}

function downloadResultCard() {
  if (!currentFortune) return;
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1500;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 1200, 1500);
  gradient.addColorStop(0, "#21184d");
  gradient.addColorStop(.55, "#101b4a");
  gradient.addColorStop(1, "#080d28");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Decorative stars and a glowing title badge; no camera frame or face image is included.
  for (let index = 0; index < 70; index += 1) {
    const x = (index * 173 + 67) % 1200;
    const y = (index * 239 + 41) % 1500;
    ctx.fillStyle = index % 4 === 0 ? "rgba(255,220,145,.8)" : "rgba(164,194,255,.48)";
    ctx.beginPath();
    ctx.arc(x, y, index % 5 === 0 ? 2.5 : 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#c6b4ff";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("✦ STAR FORTUNE ✦", 600, 92);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 60px sans-serif";
  ctx.fillText("오늘의 행운 리포트", 600, 180);
  const total = Math.round(currentFortune.results.reduce((sum, item) => sum + item.score, 0) / currentFortune.results.length);
  ctx.fillStyle = "#ffe59e";
  ctx.font = "bold 94px sans-serif";
  ctx.fillText(`${total}점`, 600, 300);
  ctx.fillStyle = "#adb9e2";
  ctx.font = "24px sans-serif";
  ctx.fillText("TODAY'S LUCK POWER", 600, 345);

  const startY = 410;
  currentFortune.results.forEach((item, index) => {
    const y = startY + index * 145;
    ctx.fillStyle = "rgba(255,255,255,.075)";
    roundedRect(ctx, 90, y, 1020, 118, 20);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = "#c5b5ff";
    ctx.font = "bold 27px sans-serif";
    ctx.fillText(item.category, 125, y + 42);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText(`${item.score}점`, 125, y + 88);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffe59e";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText(item.band, 1070, y + 43);
    ctx.textAlign = "left";
    ctx.fillStyle = "#c4cbe8";
    ctx.font = "20px sans-serif";
    ctx.fillText(item.message, 340, y + 82, 700);
  });

  ctx.fillStyle = "rgba(255,255,255,.07)";
  roundedRect(ctx, 90, 1160, 1020, 190, 20);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffdf99";
  ctx.font = "bold 27px sans-serif";
  ctx.fillText("오늘의 행운 아이템", 600, 1208);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 29px sans-serif";
  ctx.fillText(`🎨 ${currentFortune.color.name}   ·   🔢 ${currentFortune.number}   ·   🎁 ${currentFortune.item}`, 600, 1270);
  ctx.fillStyle = "#c6b8ff";
  ctx.font = "23px sans-serif";
  ctx.fillText(`오늘의 캐릭터: ${currentFortune.character}`, 600, 1315);
  ctx.fillStyle = "#8f9bc6";
  ctx.font = "17px sans-serif";
  ctx.fillText("오락용 랜덤 콘텐츠 · 얼굴 특징과 운세 결과는 무관합니다", 600, 1432);

  canvas.toBlob((blob) => {
    if (!blob) {
      showToast("카드 이미지를 만들지 못했어요.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "star-fortune-result.png";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("결과 카드를 저장했어요!");
  }, "image/png");
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function resetExperience() {
  stopCamera();
  currentFortune = null;
  elements.results.hidden = true;
  elements.fortuneGrid.replaceChildren();
  elements.luckyGrid.replaceChildren();
  elements.totalScore.innerHTML = "--<em> / 100</em>";
  elements.analysisOverlay.hidden = true;
  elements.demo.disabled = false;
  elements.retry.hidden = false;
  setStatus("카메라를 시작하거나 카메라 없이 체험할 수 있어요.");
  elements.startCamera.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

elements.startCamera.addEventListener("click", startCamera);
elements.fortune.addEventListener("click", () => runAnalysis("camera"));
elements.demo.addEventListener("click", () => runAnalysis("demo"));
elements.retry.addEventListener("click", resetExperience);
elements.download.addEventListener("click", downloadResultCard);
elements.copy.addEventListener("click", copyResult);
elements.sound.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  elements.sound.setAttribute("aria-pressed", String(soundEnabled));
  elements.sound.innerHTML = soundEnabled ? "♫ <span>효과음 ON</span>" : "♫ <span>효과음 OFF</span>";
  showToast(soundEnabled ? "효과음을 켰어요." : "효과음을 껐어요.");
});
window.addEventListener("pagehide", stopCamera);

// Disable dependent actions until the shared dataset has loaded successfully.
elements.startCamera.disabled = true;
elements.demo.disabled = true;
elements.fortune.disabled = true;
loadDataset();
