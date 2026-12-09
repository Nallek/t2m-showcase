import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/SkeletonUtils.js';
import { MannequinRetargeter, HML_PARENTS } from './retarget.js?v=4';

// ---- Scene Setup ----
const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c1018');
scene.fog = new THREE.Fog('#0c1018', 14, 34);

const camera = new THREE.PerspectiveCamera(42, viewport.clientWidth / viewport.clientHeight, 0.05, 100);
camera.position.set(0, 2.4, 10.8);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 1.4;
controls.maxDistance = 20;
controls.target.set(0, 0.95, 0);

// Studio Lighting
const hemi = new THREE.HemisphereLight('#c8dcff', '#1e2433', 0.9);
scene.add(hemi);

const keyLight = new THREE.DirectionalLight('#fff5e8', 2.2);
keyLight.position.set(4, 9, 6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 26;
keyLight.shadow.camera.left = -8;
keyLight.shadow.camera.right = 8;
keyLight.shadow.camera.top = 6;
keyLight.shadow.camera.bottom = -6;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#60a5fa', 1.1);
rimLight.position.set(-5, 5, -6);
scene.add(rimLight);

// Ground Plane + Grid
const floorGeo = new THREE.PlaneGeometry(60, 60);
const floorMat = new THREE.MeshStandardMaterial({ color: '#0f141f', roughness: 0.85, metalness: 0.1 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(32, 32, '#243044', '#172030');
grid.position.y = 0.002;
scene.add(grid);

// ---- Helpers ----
function drawLabelCanvas(canvas, title, subtitle, accentHex, audit, score) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const isWinner = !!(score && score.is_winner);

  // Pill background (gold border glow for #1 winner!)
  ctx.fillStyle = isWinner ? 'rgba(26, 23, 14, 0.94)' : 'rgba(13, 18, 28, 0.90)';
  ctx.strokeStyle = isWinner ? '#facc15' : accentHex;
  ctx.lineWidth = isWinner ? 5 : 4;
  ctx.beginPath();
  ctx.roundRect(14, 14, 484, 112, 24);
  ctx.fill();
  ctx.stroke();

  // Accent dot or crown
  if (isWinner) {
    ctx.font = '30px Segoe UI Emoji, Apple Color Emoji, sans-serif';
    ctx.fillText('👑', 34, 66);
  } else {
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(54, 58, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Title
  ctx.fillStyle = isWinner ? '#fef08a' : '#f1f5f9';
  ctx.font = 'bold 34px Inter, Segoe UI, sans-serif';
  ctx.fillText(title, 80, 66);

  // Score pill (top-right)
  if (score) {
    const s = score.total;
    const scoreText = `${s}/100`;
    ctx.font = 'bold 24px Inter, Segoe UI, sans-serif';
    const tw = ctx.measureText(scoreText).width;
    const bw = tw + 26;
    const bx = 482 - bw;
    const tier = s >= 78 ? 'high' : s >= 62 ? 'mid' : 'low';
    ctx.fillStyle = tier === 'high' ? 'rgba(16, 185, 129, 0.25)' : tier === 'mid' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(244, 63, 94, 0.26)';
    ctx.strokeStyle = tier === 'high' ? '#34d399' : tier === 'mid' ? '#fbbf24' : '#fb7185';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx, 28, bw, 38, 19);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = tier === 'high' ? '#6ee7b7' : tier === 'mid' ? '#fde68a' : '#fda4af';
    ctx.fillText(scoreText, bx + 13, 55);
  }

  // Subtitle + compact audit tag
  const auditTag = audit ? (audit.passed ? '✓ PASS' : `✗ FAIL (${audit.num_violations})`) : '';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '21px Inter, Segoe UI, sans-serif';
  const scoreSub = score
    ? (score.record
        ? `👁️ ${score.record} · Match ${Math.round(score.accuracy)} · Qual ${Math.round(score.naturalness)}`
        : `Acc ${Math.round(score.accuracy)}/50 · Nat ${Math.round(score.naturalness)}/50`)
    : subtitle;
  ctx.fillText(scoreSub, 80, 103);

  if (auditTag) {
    ctx.font = 'bold 19px Inter, Segoe UI, sans-serif';
    const aw = ctx.measureText(auditTag).width;
    ctx.fillStyle = audit.passed ? '#34d399' : '#fb7185';
    ctx.fillText(auditTag, 478 - aw, 103);
  }
}

function makeLabelSprite(title, subtitle, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  drawLabelCanvas(canvas, title, subtitle, accentHex, null, null);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.58, 0.43, 1);
  sprite.userData = { canvas, tex, title, subtitle, accentHex };
  return sprite;
}

function updateLabelAudit(sprite, audit, score) {
  const { canvas, tex, title, subtitle, accentHex } = sprite.userData;
  drawLabelCanvas(canvas, title, subtitle, accentHex, audit, score);
  tex.needsUpdate = true;
}

function createSkeletonVisual(colorHex) {
  const group = new THREE.Group();
  const pairs = [];
  for (let i = 1; i < 22; i++) {
    pairs.push(HML_PARENTS[i], i);
  }
  const posArr = new Float32Array(pairs.length * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: colorHex, linewidth: 2, depthTest: false });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.renderOrder = 10;
  group.add(lines);

  const sphereGeo = new THREE.SphereGeometry(0.028, 10, 10);
  const sphereMat = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false });
  const spheres = [];
  for (let i = 0; i < 22; i++) {
    const s = new THREE.Mesh(sphereGeo, sphereMat);
    s.renderOrder = 11;
    group.add(s);
    spheres.push(s);
  }
  group.visible = false;

  return {
    group,
    updateFromPoints(pts) {
      for (let i = 0; i < 22; i++) {
        spheres[i].position.set(pts[i][0], pts[i][1], pts[i][2]);
      }
      const attr = lineGeo.attributes.position;
      for (let e = 0; e < pairs.length; e++) {
        const j = pairs[e];
        attr.setXYZ(e, pts[j][0], pts[j][1], pts[j][2]);
      }
      attr.needsUpdate = true;
    },
  };
}

// ---- App State ----
const state = {
  batch: 'batch2', // 'batch2' (20 New) | 'batch1' (10 Classic)
  manifests: {},
  manifest: null,
  baseGltf: null,
  mode: 'compare', // 'compare' | 'spotlight'
  variant: 'strict', // 'strict' | 'tuned' | 'raw'
  activePromptId: null,
  spotlightModelId: null,
  playing: true,
  speed: 1.0,
  inPlace: true,
  sortByScore: true,
  showSkeleton: false,
  showMesh: true,
  currentTime: 0,
  maxDuration: 5.0,
  clipCache: new Map(), // `${batch}/${variant}/${modelId}/${promptId}` -> clipData
  actors: new Map(),    // modelId -> { meta, container, model, retargeter, pedestal, label, skelVis }
};

let camTargetGoal = new THREE.Vector3(0, 0.95, 0);
let camPosGoal = new THREE.Vector3(0, 2.7, 8.6);
let camLerping = false;

function isMobileView() {
  return window.innerWidth <= 900;
}

function setCameraPreset(preset) {
  const isSpot = state.mode === 'spotlight';
  const focusX = 0;
  const aspect = Math.max(0.4, viewport.clientWidth / Math.max(1, viewport.clientHeight));
  const isPortrait = aspect < 0.95;
  const dist = isSpot
    ? (isPortrait ? 4.15 : 3.2)
    : (isPortrait ? Math.max(13.2, state.actors.size * 2.95) : Math.max(8.8, state.actors.size * 2.18));

  if (preset === 'front') {
    camPosGoal.set(focusX, isSpot ? 1.42 : 2.35, dist);
    camTargetGoal.set(focusX, isSpot && isPortrait ? 0.88 : 0.95, 0);
  } else if (preset === 'threeQuarter') {
    camPosGoal.set(focusX + dist * 0.45, isSpot ? 1.62 : 2.7, dist * 0.82);
    camTargetGoal.set(focusX, isSpot && isPortrait ? 0.88 : 0.92, 0);
  } else if (preset === 'side') {
    camPosGoal.set(focusX + dist * 0.95, isSpot ? 1.35 : 2.0, 0.2);
    camTargetGoal.set(focusX, 0.92, 0);
  } else if (preset === 'top') {
    camPosGoal.set(focusX, dist * 1.05, 0.6);
    camTargetGoal.set(focusX, 0.2, 0);
  }
  camLerping = true;
}

controls.addEventListener('start', () => { camLerping = false; });

// ---- Actors Creation ----
function buildActors(models) {
  const spacing = 2.05;
  const n = models.length;
  models.forEach((meta, idx) => {
    const container = new THREE.Group();
    const compareX = (idx - (n - 1) / 2) * spacing;
    container.position.set(compareX, 0, 0);
    container.userData.modelId = meta.id;
    container.userData.compareX = compareX;

    // Pedestal ring
    const pedGeo = new THREE.CylinderGeometry(0.68, 0.74, 0.04, 48);
    const pedMat = new THREE.MeshStandardMaterial({
      color: '#151c29', roughness: 0.4, metalness: 0.5,
    });
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.position.y = -0.02;
    ped.receiveShadow = true;
    ped.userData.modelId = meta.id;
    container.add(ped);

    const ringGeo = new THREE.RingGeometry(0.66, 0.72, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: meta.color, side: THREE.DoubleSide, transparent: true, opacity: 0.85,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    container.add(ring);

    // Clone rigged CC0 mannequin cleanly
    const clone = SkeletonUtils.clone(state.baseGltf.scene);
    clone.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
        obj.userData.modelId = meta.id;
        // Clone materials so each mannequin gets its model's subtle accent on joints
        if (obj.material) {
          const mat = obj.material.clone();
          if (mat.name === 'M_Joints') {
            mat.color.set(meta.color);
            mat.roughness = 0.35;
            mat.metalness = 0.25;
          } else if (mat.name === 'M_Main') {
            mat.color.set('#dce3ef');
            mat.roughness = 0.48;
            mat.metalness = 0.08;
          }
          obj.material = mat;
        }
      }
    });
    container.add(clone);

    const retargeter = new MannequinRetargeter(clone);

    // Floating nameplate above pedestal
    const label = makeLabelSprite(meta.name, meta.short_arch, meta.color);
    label.position.set(0, 2.28, 0);
    container.add(label);

    // Raw skeleton visualizer
    const skelVis = createSkeletonVisual(meta.color);
    container.add(skelVis.group);

    scene.add(container);
    state.actors.set(meta.id, {
      meta, container, model: clone, retargeter, pedestal: ped, ring, label, skelVis,
    });
  });
}

// ---- Clip Loading ----
function getClipMap(variant) {
  return state.manifest.variants?.[variant] || state.manifest.clips || {};
}

async function loadClip(modelId, promptId, variant = state.variant) {
  const key = `${state.batch}/${variant}/${modelId}/${promptId}`;
  if (state.clipCache.has(key)) return state.clipCache.get(key);
  const map = getClipMap(variant);
  const entry = map?.[modelId]?.[promptId];
  if (!entry) {
    state.clipCache.set(key, null);
    return null;
  }
  const resp = await fetch(`./data/${entry.file}?v=11`);
  if (!resp.ok) {
    state.clipCache.set(key, null);
    return null;
  }
  const data = await resp.json();
  data._meta = entry;
  state.clipCache.set(key, data);
  return data;
}

async function selectPrompt(promptId, { keepTime = false } = {}) {
  state.activePromptId = promptId;
  const p = state.manifest.prompts.find((x) => x.id === promptId);
  if (!p) return;

  const isStrict = state.variant === 'strict';
  const isTuned = state.variant === 'tuned';
  const vPrefix = isStrict ? '🛡️ Strict' : isTuned ? '✦ Tuned' : 'Raw';
  document.getElementById('promptCategory').textContent = `${vPrefix} · ${p.category}`;
  const displayPrompt = (isStrict || isTuned) && p.tuned_prompt ? p.tuned_prompt : p.prompt;
  document.getElementById('promptText').textContent = `"${displayPrompt}"`;

  // Highlight sidebar item
  document.querySelectorAll('.prompt-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.promptId === promptId);
  });

  // Load clips for all models in parallel
  const overlay = document.getElementById('loadingOverlay');
  document.getElementById('loadingText').textContent = `Loading "${p.title}" (${state.variant})...`;
  overlay.classList.remove('hidden');

  const modelIds = state.manifest.models.map((m) => m.id);
  const clips = await Promise.all(modelIds.map((mid) => loadClip(mid, promptId, state.variant)));

  let maxDur = 0;
  clips.forEach((c) => {
    if (!c) return;
    const dur = (c.num_frames || c.joints?.length || 1) / (c.fps || 20);
    if (dur > maxDur) maxDur = dur;
  });
  state.maxDuration = maxDur > 0 ? maxDur : 4.0;
  if (!keepTime) state.currentTime = 0;
  else state.currentTime = state.currentTime % state.maxDuration;

  updateAuditBadges();
  updateSpotlightCard();
  updateActorFrames(state.currentTime);
  overlay.classList.add('hidden');
}

function updateAuditBadges() {
  const map = getClipMap(state.variant);
  const models = state.manifest.models;
  const n = models.length;
  const spacing = 2.05;

  // Determine pedestal & sidebar order (ranked by 0-100 score when sortByScore is active)
  const ordered = [...models];
  if (state.sortByScore) {
    ordered.sort((a, b) => {
      const sa = map?.[a.id]?.[state.activePromptId]?.score?.total ?? -1;
      const sb = map?.[b.id]?.[state.activePromptId]?.score?.total ?? -1;
      return sb - sa;
    });
  }

  state.orderedModelIds = ordered.map((m) => m.id);
  // On mobile spotlight, auto-focus #1 winner when switching prompts if current model isn't set
  if (isMobileView() && state.mode === 'spotlight' && state.orderedModelIds.length && (!state.spotlightModelId || !state.orderedModelIds.includes(state.spotlightModelId))) {
    state.spotlightModelId = state.orderedModelIds[0];
  }

  const listEl = document.getElementById('modelList');
  const mobBar = document.getElementById('mobileModelBar');
  if (mobBar) mobBar.innerHTML = '';

  ordered.forEach((m, idx) => {
    const mid = m.id;
    const actor = state.actors.get(mid);
    if (!actor) return;
    const entry = map?.[mid]?.[state.activePromptId];
    const audit = entry?.audit || null;
    const score = entry?.score || null;

    // Update compareX position dynamically
    const targetX = (idx - (n - 1) / 2) * spacing;
    actor.container.userData.compareX = targetX;
    if (state.mode === 'compare') {
      actor.container.position.x = targetX;
    }

    // Highlight #1 winner ring in gold!
    const isWin = !!(score && score.is_winner);
    actor.ring.material.color.set(isWin ? '#facc15' : m.color);
    actor.ring.material.opacity = isWin ? 1.0 : 0.78;
    updateLabelAudit(actor.label, audit, score);

    // Update & reorder sidebar card
    const btn = listEl.querySelector(`.model-item[data-model-id="${mid}"]`);
    if (btn) {
      btn.classList.toggle('winner', isWin);
      const pill = btn.querySelector('.score-pill');
      const sub = btn.querySelector('.model-sub');
      if (pill && score) {
        const tier = score.total >= 78 ? 'high' : score.total >= 62 ? 'mid' : 'low';
        pill.textContent = (isWin ? '👑 ' : '') + `${score.total}/100`;
        pill.className = `score-pill ${tier}`;
      }
      if (sub && score && audit) {
        const icon = audit.passed ? '✓' : '✗';
        sub.textContent = score.record
          ? `${icon} ${score.record} · M${Math.round(score.accuracy)} Q${Math.round(score.naturalness)} · ${m.short_arch}`
          : `${icon} Acc ${Math.round(score.accuracy)} · Nat ${Math.round(score.naturalness)} · ${m.short_arch}`;
      }
      listEl.appendChild(btn);
    }

    // Build mobile horizontal 1-tap ranked model pill
    if (mobBar) {
      const mp = document.createElement('button');
      const isAct = state.mode === 'spotlight' && state.spotlightModelId === mid;
      mp.className = 'm-model-pill' + (isWin ? ' winner' : '') + (isAct ? ' active' : '');
      mp.dataset.modelId = mid;
      mp.innerHTML = `<span class="m-dot" style="background:${m.color}"></span>${isWin ? '👑 ' : ''}${m.name}${score ? ` <span class="m-sc">${score.total}</span>` : ''}`;
      mp.onclick = () => {
        state.mode = 'spotlight';
        state.spotlightModelId = mid;
        updateLayout();
      };
      mobBar.appendChild(mp);
    }
  });

  if (mobBar) {
    const allBtn = document.createElement('button');
    allBtn.className = 'm-model-pill' + (state.mode === 'compare' ? ' active' : '');
    allBtn.textContent = 'All 5';
    allBtn.onclick = () => {
      state.mode = 'compare';
      updateLayout();
    };
    mobBar.appendChild(allBtn);
  }
  updateMobileInfoBar();
}

function updateMobileInfoBar() {
  const titleEl = document.getElementById('mInfoTitle');
  const subEl = document.getElementById('mInfoSub');
  const mobBar = document.getElementById('mobileModelBar');
  if (mobBar) {
    mobBar.querySelectorAll('.m-model-pill').forEach((el) => {
      if (el.dataset.modelId) {
        el.classList.toggle('active', state.mode === 'spotlight' && state.spotlightModelId === el.dataset.modelId);
      } else {
        el.classList.toggle('active', state.mode === 'compare');
      }
    });
  }
  if (!titleEl || !subEl || !state.manifest) return;
  if (state.mode === 'compare') {
    titleEl.textContent = 'Side-by-Side (All 5 Models)';
    subEl.textContent = 'Tap any model pill above for full-screen focus';
    return;
  }
  const mid = state.spotlightModelId || state.orderedModelIds?.[0];
  const m = state.manifest.models.find((x) => x.id === mid);
  const entry = getClipMap(state.variant)?.[mid]?.[state.activePromptId];
  const sc = entry?.score;
  const au = entry?.audit;
  if (!m) return;
  const rk = sc ? (sc.is_winner ? '👑 #1' : `#${sc.rank}`) : '';
  const scTxt = sc ? `${sc.total}/100` : '';
  const passTxt = au ? (au.passed ? '✓ PASS' : `✗ FAIL (${au.num_violations})`) : '';
  titleEl.textContent = `${rk} ${m.name} · ${scTxt} · ${passTxt}`.trim();
  subEl.textContent = sc?.critique ? `${sc.critique}` : 'Tap for score & anatomy breakdown ⓘ';
}

function updateLayout() {
  const isSpot = state.mode === 'spotlight';
  document.getElementById('btnCompare').classList.toggle('active', !isSpot);
  document.getElementById('btnSpotlight').classList.toggle('active', isSpot);

  for (const [mid, actor] of state.actors.entries()) {
    if (isSpot) {
      const visible = mid === state.spotlightModelId;
      actor.container.visible = visible;
      actor.container.position.x = 0;
      actor.label.visible = false;
    } else {
      actor.container.visible = true;
      actor.container.position.x = actor.container.userData.compareX;
      actor.label.visible = true;
    }
  }

  document.querySelectorAll('.model-item').forEach((el) => {
    el.classList.toggle('active', isSpot && el.dataset.modelId === state.spotlightModelId);
  });

  updateSpotlightCard();
  updateMobileInfoBar();
  syncMobileDrawerButtons();
  setCameraPreset(isSpot ? 'threeQuarter' : 'front');
}

function syncMobileDrawerButtons() {
  const mIn = document.getElementById('mBtnInPlace');
  const mSk = document.getElementById('mBtnSkeleton');
  const mSR = document.getElementById('mBtnStrictRaw');
  const mA5 = document.getElementById('mBtnAll5');
  if (mIn) mIn.textContent = `In-Place: ${state.inPlace ? 'ON' : 'OFF'}`;
  if (mSk) mSk.textContent = `Skeleton: ${state.showSkeleton ? 'ON' : 'OFF'}`;
  const hasRaw = !!(state.manifest?.variants?.raw && Object.keys(state.manifest.variants.raw).length);
  if (mSR) {
    mSR.style.display = hasRaw ? '' : 'none';
    mSR.textContent = `Mode: ${state.variant === 'strict' ? 'Strict' : 'Raw'}`;
  }
  if (mA5) mA5.textContent = state.mode === 'spotlight' ? 'View: 1 Model' : 'View: All 5';
}

function updateSpotlightCard() {
  const card = document.getElementById('spotlightCard');
  if (state.mode !== 'spotlight' || !state.spotlightModelId) {
    card.classList.add('hidden');
    return;
  }
  const actor = state.actors.get(state.spotlightModelId);
  if (!actor) return;
  const m = actor.meta;
  const clip = state.clipCache.get(`${state.batch}/${state.variant}/${m.id}/${state.activePromptId}`);

  document.getElementById('cardDot').style.background = m.color;
  document.getElementById('cardName').textContent = m.name;
  document.getElementById('cardArch').textContent = m.architecture;
  document.getElementById('cardDesc').textContent = m.description;

  const statsEl = document.getElementById('cardStats');
  const fps = clip?.fps || '—';
  const frames = clip ? (clip.num_frames || clip.joints?.length || 0) : '—';
  const genTime = clip?._meta?.gen_sec != null ? `${clip._meta.gen_sec.toFixed(2)}s` : '—';
  const modeStr =
    clip?.type === 'native_world_deltas' ? 'Native 52-Bone' :
    clip?.type === 'native_bones' ? 'Native Rig' : 'Retargeted 22J';
  const audit = clip?._meta?.audit || clip?.audit;
  const score = clip?._meta?.score;
  let scoreHtml = '';
  if (score) {
    const accPct = Math.round((score.accuracy / 50) * 100);
    const natPct = Math.round((score.naturalness / 50) * 100);
    const recTag = score.record ? ` · ${score.record}` : '';
    const rankStr = score.is_winner ? `👑 #1 Visual Pick${recTag}` : `Rank #${score.rank} of 5${recTag}`;
    const bd = score.breakdown || {};
    const isVlm = !!score.record;
    const judgeTag = score.judge ? `<div class="judge-tag">👁️ ${score.judge}</div>` : '';
    const critHtml = score.critique ? `<div class="vlm-critique">“${score.critique}”</div>` : '';
    const accLabel = isVlm ? 'Visual Prompt Match' : `Prompt Accuracy (Match #${score.prompt_rank}/10)`;
    const natLabel = isVlm ? 'Visual Quality & Naturalness' : 'Physical Naturalness';
    const subGridHtml = isVlm
      ? `<span>VLM Match: ${bd.vlm_match ?? '—'}/50</span>
         <span>VLM Quality: ${bd.vlm_quality ?? '—'}/50</span>
         <span>A/B Strength: ${bd.bt_strength ?? '—'}%</span>
         <span>Anatomy: ${bd.anatomy ?? '—'}/18</span>`
      : `<span>Anatomy: ${bd.anatomy ?? '—'}/18</span>
         <span>Foot Contact: ${bd.foot_contact ?? '—'}/12</span>
         <span>Smoothness: ${bd.smoothness ?? '—'}/10</span>
         <span>Balance: ${bd.balance ?? '—'}/10</span>`;
    scoreHtml = `
      <div class="score-panel">
        <div class="score-top">
          <div class="score-big">${score.total}<span>/100</span></div>
          <div class="score-rank">${rankStr}</div>
        </div>
        ${judgeTag}
        ${critHtml}
        <div class="bar-row">
          <div class="bar-head"><span>${accLabel}</span><strong>${score.accuracy.toFixed(1)} / 50</strong></div>
          <div class="bar-track"><div class="bar-fill acc" style="width:${accPct}%"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-head"><span>${natLabel}</span><strong>${score.naturalness.toFixed(1)} / 50</strong></div>
          <div class="bar-track"><div class="bar-fill nat" style="width:${natPct}%"></div></div>
        </div>
        <div class="sub-grid">
          ${subGridHtml}
        </div>
      </div>
    `;
  }
  let auditHtml = '';
  if (audit) {
    if (audit.passed) {
      auditHtml = `<div class="card-audit pass" style="grid-column: 1 / -1"><strong>✓ STRICT CHECK PASSED</strong> · 0 violations · ${audit.max_clip_cm.toFixed(1)}cm max clip</div>`;
    } else {
      const items = (audit.violations || []).slice(0, 3).map((v) => `<li>${v.detail}</li>`).join('');
      auditHtml = `<div class="card-audit fail" style="grid-column: 1 / -1"><strong>✗ FAILED (${audit.num_violations} violations)</strong><ul>${items}</ul></div>`;
    }
  }
  const noteHtml = clip?.tuning_note
    ? `<div class="card-tuning" style="grid-column: 1 / -1">✦ ${clip.tuning_note}</div>`
    : '';

  statsEl.innerHTML = `
    ${scoreHtml}
    ${auditHtml}
    ${noteHtml}
    <div class="stat-box"><div class="stat-k">Frames / FPS</div><div class="stat-v">${frames} @ ${fps}</div></div>
    <div class="stat-box"><div class="stat-k">Gen Time</div><div class="stat-v">${genTime}</div></div>
    <div class="stat-box"><div class="stat-k">Rig Driving</div><div class="stat-v">${modeStr}</div></div>
    <div class="stat-box"><div class="stat-k">Text Enc.</div><div class="stat-v">${m.text_encoder}</div></div>
  `;
  card.classList.remove('hidden');
}

function updateActorFrames(timeSec) {
  for (const [mid, actor] of state.actors.entries()) {
    const clip = state.clipCache.get(`${state.batch}/${state.variant}/${mid}/${state.activePromptId}`);
    actor.model.visible = state.showMesh && !!clip;
    actor.skelVis.group.visible = state.showSkeleton && !!clip;

    if (!clip) {
      actor.retargeter.resetToBindPose();
      continue;
    }

    const fps = clip.fps || 20;
    const totalFrames = clip.num_frames || clip.joints?.length || 1;
    const clipDur = totalFrames / fps;
    const localTime = clipDur > 0 ? (timeSec % clipDur) : 0;
    const frameFloat = Math.min(totalFrames - 1, localTime * fps);

    if (clip.type === 'native_world_deltas') {
      actor.retargeter.applyNativeWorldDeltasFrame(clip, frameFloat, { inPlace: state.inPlace });
      if (state.showSkeleton) {
        const pts = [];
        const tmpV = new THREE.Vector3();
        const boneKeys = [
          'hips','thighL','thighR','spine1','shinL','shinR','spine2','footL','footR',
          'spine3','toeL','toeR','neck','shoulderL','shoulderR','head',
          'upperArmL','upperArmR','forearmL','forearmR','handL','handR'
        ];
        for (const k of boneKeys) {
          const b = actor.retargeter.bones[k];
          if (b) {
            b.getWorldPosition(tmpV);
            actor.container.worldToLocal(tmpV);
            pts.push([tmpV.x, tmpV.y, tmpV.z]);
          } else {
            pts.push([0, 0, 0]);
          }
        }
        actor.skelVis.updateFromPoints(pts);
      }
    } else if (clip.type === 'native_bones') {
      actor.retargeter.applyNativeBoneFrame(clip, frameFloat, { inPlace: state.inPlace });
      if (state.showSkeleton) {
        // Compute world joint positions from the 22 mannequin bones
        const pts = [];
        const tmpV = new THREE.Vector3();
        const boneKeys = [
          'hips','thighL','thighR','spine1','shinL','shinR','spine2','footL','footR',
          'spine3','toeL','toeR','neck','shoulderL','shoulderR','head',
          'upperArmL','upperArmR','forearmL','forearmR','handL','handR'
        ];
        for (const k of boneKeys) {
          const b = actor.retargeter.bones[k];
          if (b) {
            b.getWorldPosition(tmpV);
            actor.container.worldToLocal(tmpV);
            pts.push([tmpV.x, tmpV.y, tmpV.z]);
          } else {
            pts.push([0, 0, 0]);
          }
        }
        actor.skelVis.updateFromPoints(pts);
      }
    } else {
      actor.retargeter.applyHumanML3DFrame(clip, frameFloat, { inPlace: state.inPlace });
      if (state.showSkeleton && clip.joints) {
        const f0 = Math.floor(frameFloat);
        const f1 = Math.min(totalFrames - 1, f0 + 1);
        const a = frameFloat - f0;
        const scale = clip._scale || 1.0;
        const minY = clip._minY || 0;
        const sx = state.inPlace ? clip.joints[f0][0][0] + (clip.joints[f1][0][0] - clip.joints[f0][0][0]) * a : (clip._startX || 0);
        const sz = state.inPlace ? clip.joints[f0][0][2] + (clip.joints[f1][0][2] - clip.joints[f0][0][2]) * a : (clip._startZ || 0);
        const pts = new Array(22);
        for (let j = 0; j < 22; j++) {
          const p0 = clip.joints[f0][j];
          const p1 = clip.joints[f1][j];
          pts[j] = [
            ((p0[0] + (p1[0] - p0[0]) * a) - sx) * scale,
            ((p0[1] + (p1[1] - p0[1]) * a) - minY) * scale,
            ((p0[2] + (p1[2] - p0[2]) * a) - sz) * scale,
          ];
        }
        actor.skelVis.updateFromPoints(pts);
      }
    }
  }
}

// ---- UI Wiring ----
function buildSidebar() {
  const promptList = document.getElementById('promptList');
  promptList.innerHTML = '';
  for (const p of state.manifest.prompts) {
    const btn = document.createElement('button');
    btn.className = 'prompt-item';
    btn.dataset.promptId = p.id;
    btn.innerHTML = `
      <div class="p-top">
        <span class="p-title">${p.title}</span>
        <span class="p-cat cat-${p.category}">${p.category}</span>
      </div>
      <div class="p-sub">${p.prompt}</div>
    `;
    btn.onclick = async () => {
      document.getElementById('sidebar').classList.remove('open');
      await selectPrompt(p.id);
      if (isMobileView() && state.mode === 'spotlight' && state.orderedModelIds?.length) {
        state.spotlightModelId = state.orderedModelIds[0];
        updateLayout();
      }
    };
    promptList.appendChild(btn);
  }

  const modelList = document.getElementById('modelList');
  modelList.innerHTML = '';
  for (const m of state.manifest.models) {
    const hasAny = state.manifest.clips?.[m.id] && Object.keys(state.manifest.clips[m.id]).length > 0;
    const btn = document.createElement('button');
    btn.className = 'model-item' + (hasAny ? '' : ' unavailable');
    btn.dataset.modelId = m.id;
    btn.innerHTML = `
      <span class="model-swatch" style="background:${m.color}"></span>
      <div class="model-meta">
        <div class="model-name">${m.name} <span class="score-pill high">...</span></div>
        <div class="model-sub">${m.short_arch}</div>
      </div>
    `;
    btn.onclick = () => {
      if (state.mode === 'spotlight' && state.spotlightModelId === m.id) {
        state.mode = 'compare';
      } else {
        state.mode = 'spotlight';
        state.spotlightModelId = m.id;
      }
      updateLayout();
      document.getElementById('sidebar').classList.remove('open');
    };
    modelList.appendChild(btn);
  }
}

// Click 3D mannequin to spotlight
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', (e) => {
  const dx = e.clientX - pointerDownPos.x;
  const dy = e.clientY - pointerDownPos.y;
  if (Math.hypot(dx, dy) > 6) return; // drag, not click
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(scene.children, true);
  for (const h of hits) {
    let cur = h.object;
    while (cur) {
      if (cur.userData && cur.userData.modelId) {
        state.mode = 'spotlight';
        state.spotlightModelId = cur.userData.modelId;
        updateLayout();
        return;
      }
      cur = cur.parent;
    }
  }
});

document.getElementById('btnCompare').onclick = () => {
  state.mode = 'compare';
  updateLayout();
};
document.getElementById('btnSpotlight').onclick = () => {
  state.mode = 'spotlight';
  if (!state.spotlightModelId && state.manifest?.models?.length) {
    state.spotlightModelId = state.manifest.models[0].id;
  }
  updateLayout();
};

function setVariant(v) {
  if (state.variant === v) return;
  state.variant = v;
  const bStrict = document.getElementById('btnStrict');
  const bTuned = document.getElementById('btnTuned');
  const bRaw = document.getElementById('btnRaw');
  if (bStrict) bStrict.classList.toggle('active', v === 'strict');
  if (bTuned) bTuned.classList.toggle('active', v === 'tuned');
  if (bRaw) bRaw.classList.toggle('active', v === 'raw');
  if (state.activePromptId) {
    selectPrompt(state.activePromptId, { keepTime: true });
  }
}
const _bS = document.getElementById('btnStrict');
const _bT = document.getElementById('btnTuned');
const _bR = document.getElementById('btnRaw');
if (_bS) _bS.onclick = () => setVariant('strict');
if (_bT) _bT.onclick = () => setVariant('tuned');
if (_bR) _bR.onclick = () => setVariant('raw');

const btnSortScore = document.getElementById('btnSortScore');
if (btnSortScore) {
  btnSortScore.onclick = () => {
    state.sortByScore = !state.sortByScore;
    btnSortScore.classList.toggle('active', state.sortByScore);
    updateAuditBadges();
  };
}

const btnInPlace = document.getElementById('btnInPlace');
btnInPlace.onclick = () => {
  state.inPlace = !state.inPlace;
  btnInPlace.classList.toggle('active', state.inPlace);
  updateActorFrames(state.currentTime);
};

const btnSkeleton = document.getElementById('btnSkeleton');
btnSkeleton.onclick = () => {
  state.showSkeleton = !state.showSkeleton;
  btnSkeleton.classList.toggle('active', state.showSkeleton);
  updateActorFrames(state.currentTime);
};

const btnMesh = document.getElementById('btnMesh');
btnMesh.onclick = () => {
  state.showMesh = !state.showMesh;
  btnMesh.classList.toggle('active', state.showMesh);
  updateActorFrames(state.currentTime);
};

document.getElementById('btnMenu').onclick = () => {
  document.getElementById('sidebar').classList.toggle('open');
};

document.querySelectorAll('.cam-btn').forEach((b) => {
  b.onclick = () => setCameraPreset(b.dataset.cam);
});

const btnPlay = document.getElementById('btnPlay');
function togglePlay() {
  state.playing = !state.playing;
  btnPlay.textContent = state.playing ? '❚❚' : '▶';
}
btnPlay.onclick = togglePlay;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target.tagName !== 'INPUT') {
    e.preventDefault();
    togglePlay();
  }
});

const scrubber = document.getElementById('scrubber');
scrubber.addEventListener('input', () => {
  state.currentTime = (parseFloat(scrubber.value) / 100) * state.maxDuration;
  updateActorFrames(state.currentTime);
});

document.querySelectorAll('.speed-btn').forEach((b) => {
  b.onclick = () => {
    state.speed = parseFloat(b.dataset.speed);
    document.querySelectorAll('.speed-btn').forEach((x) => x.classList.toggle('active', x === b));
  };
});

window.addEventListener('resize', () => {
  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
});

// ---- Main Loop ----
let lastTs = performance.now();
function animate(ts) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  if (state.playing && state.manifest) {
    state.currentTime = (state.currentTime + dt * state.speed) % state.maxDuration;
    updateActorFrames(state.currentTime);
    scrubber.value = ((state.currentTime / state.maxDuration) * 100).toFixed(2);
  }

  document.getElementById('timeLabel').textContent =
    `${state.currentTime.toFixed(2)}s / ${state.maxDuration.toFixed(2)}s`;
  document.getElementById('frameLabel').textContent =
    `Frame ${Math.floor(state.currentTime * 20)}`;

  if (camLerping) {
    camera.position.lerp(camPosGoal, 0.08);
    controls.target.lerp(camTargetGoal, 0.08);
    if (camera.position.distanceTo(camPosGoal) < 0.03) camLerping = false;
  }

  controls.update();
  renderer.render(scene, camera);
}

function updateVariantControls() {
  const hasRaw = !!(state.manifest?.variants?.raw && Object.keys(state.manifest.variants.raw).length);
  const bRaw = document.getElementById('btnRaw');
  if (bRaw) bRaw.style.display = hasRaw ? '' : 'none';
  if (!hasRaw && state.variant !== 'strict') {
    state.variant = 'strict';
    const bStrict = document.getElementById('btnStrict');
    if (bStrict) bStrict.classList.add('active');
    if (bRaw) bRaw.classList.remove('active');
  }
}

async function switchBatch(batchId) {
  if (!state.manifests[batchId]) {
    const url = batchId === 'batch2' ? './data/manifest_batch2.json?v=11' : './data/manifest.json?v=11';
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Missing ${url}`);
    state.manifests[batchId] = await resp.json();
  }
  state.batch = batchId;
  state.manifest = state.manifests[batchId];
  const b2 = document.getElementById('btnBatch2');
  const b1 = document.getElementById('btnBatch1');
  if (b2) b2.classList.toggle('active', batchId === 'batch2');
  if (b1) b1.classList.toggle('active', batchId === 'batch1');
  updateVariantControls();
  buildSidebar();
  if (state.manifest.prompts.length > 0) {
    await selectPrompt(state.manifest.prompts[0].id);
    if (isMobileView() && state.orderedModelIds?.length) {
      state.mode = 'spotlight';
      state.spotlightModelId = state.orderedModelIds[0];
    }
  }
  updateLayout();
}

const _bB2 = document.getElementById('btnBatch2');
const _bB1 = document.getElementById('btnBatch1');
if (_bB2) _bB2.onclick = () => switchBatch('batch2');
if (_bB1) _bB1.onclick = () => switchBatch('batch1');

// Mobile prev/next model, prev/next prompt, details drawer & view toggles
function stepModel(delta) {
  const arr = state.orderedModelIds || state.manifest?.models?.map((m) => m.id) || [];
  if (!arr.length) return;
  if (state.mode !== 'spotlight') {
    state.mode = 'spotlight';
    state.spotlightModelId = arr[0];
  } else {
    const cur = Math.max(0, arr.indexOf(state.spotlightModelId));
    state.spotlightModelId = arr[(cur + delta + arr.length) % arr.length];
  }
  updateLayout();
}
function stepPrompt(delta) {
  const arr = state.manifest?.prompts || [];
  if (!arr.length) return;
  const cur = Math.max(0, arr.findIndex((p) => p.id === state.activePromptId));
  const next = arr[(cur + delta + arr.length) % arr.length];
  selectPrompt(next.id).then(() => {
    if (isMobileView() && state.mode === 'spotlight' && state.orderedModelIds?.length) {
      state.spotlightModelId = state.orderedModelIds[0];
      updateLayout();
    }
  });
}
document.getElementById('btnPrevModel')?.addEventListener('click', () => stepModel(-1));
document.getElementById('btnNextModel')?.addEventListener('click', () => stepModel(1));
document.getElementById('btnPrevPrompt')?.addEventListener('click', () => stepPrompt(-1));
document.getElementById('btnNextPrompt')?.addEventListener('click', () => stepPrompt(1));
document.getElementById('promptText')?.addEventListener('click', () => {
  if (isMobileView()) document.getElementById('sidebar').classList.toggle('open');
});
document.getElementById('btnMobileDetails')?.addEventListener('click', () => {
  if (state.mode !== 'spotlight' && state.orderedModelIds?.length) {
    state.mode = 'spotlight';
    state.spotlightModelId = state.orderedModelIds[0];
    updateLayout();
  }
  document.getElementById('spotlightCard')?.classList.toggle('mobile-expanded');
});
document.getElementById('btnCloseCard')?.addEventListener('click', () => {
  document.getElementById('spotlightCard')?.classList.remove('mobile-expanded');
});
document.getElementById('mBtnInPlace')?.addEventListener('click', () => {
  state.inPlace = !state.inPlace;
  btnInPlace?.classList.toggle('active', state.inPlace);
  syncMobileDrawerButtons();
  updateActorFrames(state.currentTime);
});
document.getElementById('mBtnSkeleton')?.addEventListener('click', () => {
  state.showSkeleton = !state.showSkeleton;
  btnSkeleton?.classList.toggle('active', state.showSkeleton);
  syncMobileDrawerButtons();
  updateActorFrames(state.currentTime);
});
document.getElementById('mBtnStrictRaw')?.addEventListener('click', () => {
  setVariant(state.variant === 'strict' ? 'raw' : 'strict');
  syncMobileDrawerButtons();
});
document.getElementById('mBtnAll5')?.addEventListener('click', () => {
  state.mode = state.mode === 'spotlight' ? 'compare' : 'spotlight';
  if (state.mode === 'spotlight' && !state.spotlightModelId && state.orderedModelIds?.length) {
    state.spotlightModelId = state.orderedModelIds[0];
  }
  updateLayout();
  document.getElementById('sidebar').classList.remove('open');
});

// ---- Boot ----
async function init() {
  try {
    const loader = new GLTFLoader();
    const [gltf, m2Resp] = await Promise.all([
      loader.loadAsync('./assets/mannequin_cc0.glb'),
      fetch('./data/manifest_batch2.json?v=11'),
    ]);
    state.baseGltf = gltf;
    if (m2Resp.ok) {
      state.manifests.batch2 = await m2Resp.json();
      state.batch = 'batch2';
      state.manifest = state.manifests.batch2;
    } else {
      const m1Resp = await fetch('./data/manifest.json?v=11');
      state.manifests.batch1 = await m1Resp.json();
      state.batch = 'batch1';
      state.manifest = state.manifests.batch1;
    }

    buildActors(state.manifest.models);
    updateVariantControls();
    buildSidebar();
    if (isMobileView()) {
      state.mode = 'spotlight';
    }
    state.spotlightModelId = state.manifest.models[0]?.id || null;

    if (state.manifest.prompts.length > 0) {
      await selectPrompt(state.manifest.prompts[0].id);
      if (isMobileView() && state.orderedModelIds?.length) {
        state.spotlightModelId = state.orderedModelIds[0];
      }
    }
    updateLayout();
    requestAnimationFrame(animate);
  } catch (err) {
    document.getElementById('loadingText').textContent = `Failed to load showcase: ${err.message}`;
    console.error(err);
  }
}

init();
