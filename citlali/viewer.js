// Citlali 3D overlay for Open-LLM-VTuber (Genshin Impact anime cel-shading).
// Remove the citlali tags from index.html to restore the Live2D character.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_URL = new URL('./citlali.glb', import.meta.url).href;

// World-space key light: classic Genshin 3/4 upper-front-right anime lighting
const KEY_LIGHT_DIR = new THREE.Vector3(0.42, 0.56, 0.74).normalize();

// Materials that must NEVER receive an inverted-hull outline (face, eyes, mouth, nails, transparent overlays)
const NO_OUTLINE = new Set([
  '颜', '颜2', '眉', '睫', '白目', '目', '目2', '星目', '口舌', '齿', '指甲',
]);

// Material classification for Genshin-style cel-shading profiles
const FACE_MATS = new Set(['颜', '颜2', '口舌', '齿']);
const EYE_MATS = new Set(['目', '白目', '目2', '星目']);
const BROW_LASH_MATS = new Set(['眉', '睫']);
const SKIN_MATS = new Set(['肌', '指甲']);
const HAIR_MATS = new Set(['髮']);
const ORNAMENT_MATS = new Set(['头饰', '头饰2']);
// Remaining: '体', '裙', '裙2', '裙带', '领带' -> outfit

function getProfile(name) {
  if (FACE_MATS.has(name)) {
    return {
      key: 'face',
      type: 1,
      // Linear-space tints tuned so skin stays warm, peachy, and never clips to blown-out white
      litTint: new THREE.Color(0.84, 0.78, 0.77),
      shadowTint: new THREE.Color(0.68, 0.52, 0.54), // warm rosy-peach face shadow, never grey
      sssTint: new THREE.Color(0.95, 0.62, 0.60),
      rimColor: new THREE.Color(0.96, 0.88, 0.94),
      rimStrength: 0.14,
      rimPower: 3.6,
      threshold: -0.18,
      softness: 0.22,
      saturation: 1.08,
      specStrength: 0.0,
      outlineColor: null,
      outlineThickness: 0,
    };
  }
  if (EYE_MATS.has(name)) {
    return {
      key: 'eye',
      type: 2,
      litTint: new THREE.Color(0.98, 0.98, 1.00),
      shadowTint: new THREE.Color(0.88, 0.86, 0.95),
      sssTint: new THREE.Color(1.0, 1.0, 1.0),
      rimColor: new THREE.Color(1.0, 1.0, 1.0),
      rimStrength: 0.0,
      rimPower: 4.0,
      threshold: -0.5,
      softness: 0.3,
      saturation: name === '目' ? 1.18 : 1.04,
      specStrength: 0.0,
      outlineColor: null,
      outlineThickness: 0,
    };
  }
  if (BROW_LASH_MATS.has(name)) {
    return {
      key: 'brow',
      type: 2,
      litTint: new THREE.Color(0.94, 0.92, 0.96),
      shadowTint: new THREE.Color(0.82, 0.78, 0.88),
      sssTint: new THREE.Color(1.0, 1.0, 1.0),
      rimColor: new THREE.Color(1.0, 1.0, 1.0),
      rimStrength: 0.0,
      rimPower: 4.0,
      threshold: -0.5,
      softness: 0.3,
      saturation: 1.08,
      specStrength: 0.0,
      outlineColor: null,
      outlineThickness: 0,
    };
  }
  if (SKIN_MATS.has(name)) {
    return {
      key: 'skin',
      type: 3,
      litTint: new THREE.Color(0.84, 0.78, 0.77),
      shadowTint: new THREE.Color(0.66, 0.49, 0.52), // warm rosy-peach body skin shadow
      sssTint: new THREE.Color(0.98, 0.60, 0.58),
      rimColor: new THREE.Color(0.96, 0.88, 0.94),
      rimStrength: 0.22,
      rimPower: 3.4,
      threshold: 0.08,
      softness: 0.09,
      saturation: 1.08,
      specStrength: name === '指甲' ? 0.28 : 0.0,
      outlineColor: name === '指甲' ? null : new THREE.Color(0x8e5d62),
      outlineThickness: name === '指甲' ? 0 : 0.0008,
    };
  }
  if (HAIR_MATS.has(name)) {
    return {
      key: 'hair',
      type: 4,
      litTint: new THREE.Color(0.87, 0.84, 0.90),      // pearl-lavender white so strands stay crisp
      shadowTint: new THREE.Color(0.56, 0.50, 0.72),   // cool lavender-violet anime hair shadow
      sssTint: new THREE.Color(0.90, 0.68, 0.88),
      rimColor: new THREE.Color(0.95, 0.84, 1.00),
      rimStrength: 0.46,
      rimPower: 2.7,
      threshold: 0.14,
      softness: 0.065,
      saturation: 1.14,
      specStrength: 0.65,
      outlineColor: new THREE.Color(0x573f69),         // harmonious lavender-plum outline
      outlineThickness: 0.0011,
    };
  }
  if (ORNAMENT_MATS.has(name)) {
    return {
      key: 'ornament',
      type: 6,
      litTint: new THREE.Color(0.98, 0.96, 0.96),
      shadowTint: new THREE.Color(0.52, 0.48, 0.70),
      sssTint: new THREE.Color(0.88, 0.72, 0.56),
      rimColor: new THREE.Color(0.86, 0.92, 1.00),
      rimStrength: 0.50,
      rimPower: 2.5,
      threshold: 0.12,
      softness: 0.055,
      saturation: 1.16,
      specStrength: 0.75,
      outlineColor: new THREE.Color(0x2a2044),
      outlineThickness: 0.0010,
    };
  }
  // Outfit: 体, 裙, 裙2, 裙带, 领带
  return {
    key: 'outfit',
    type: 5,
    litTint: new THREE.Color(0.95, 0.94, 0.98),
    shadowTint: new THREE.Color(0.48, 0.46, 0.72),     // rich deep indigo-violet shadow, never muddy grey
    sssTint: new THREE.Color(0.72, 0.60, 0.94),
    rimColor: new THREE.Color(0.78, 0.84, 1.00),
    rimStrength: 0.42,
    rimPower: 2.7,
    threshold: 0.12,
    softness: 0.055,
    saturation: 1.16,
    specStrength: 0.62,
    outlineColor: new THREE.Color(0x211a38),           // deep navy-indigo outline
    outlineThickness: 0.00115,
  };
}

function makeGenshinMaterial(srcMat, profile) {
  const mat = new THREE.MeshToonMaterial({
    color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
    map: srcMat.map || null,
    transparent: Boolean(srcMat.transparent),
    opacity: srcMat.opacity !== undefined ? srcMat.opacity : 1,
    alphaTest: srcMat.alphaTest || (srcMat.transparent ? 0.02 : 0),
    side: srcMat.side !== undefined ? srcMat.side : THREE.DoubleSide,
    depthWrite: srcMat.transparent ? false : true,
  });
  if (mat.map) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.map.anisotropy = 4;
  }
  mat.name = srcMat.name;
  const blushEnabled = srcMat.name === '颜' || srcMat.name === '颜2';
  const blushUniform = { value: 0 };
  if (blushEnabled) mat.userData.blushUniform = blushUniform;
  mat.customProgramCacheKey = () => 'genshin-cel-v3-' + profile.key + '-' + (mat.transparent ? 't' : 'o') + (blushEnabled ? '-blush' : '');

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLightDir = { value: KEY_LIGHT_DIR };
    if (blushEnabled) {
      shader.uniforms.uBlush = blushUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFaceRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaceRest = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFaceRest;\nuniform float uBlush;');
    }
    shader.uniforms.uShaderType = { value: profile.type };
    shader.uniforms.uLitTint = { value: profile.litTint };
    shader.uniforms.uShadowTint = { value: profile.shadowTint };
    shader.uniforms.uSssTint = { value: profile.sssTint };
    shader.uniforms.uRimColor = { value: profile.rimColor };
    shader.uniforms.uRimStrength = { value: profile.rimStrength };
    shader.uniforms.uRimPower = { value: profile.rimPower };
    shader.uniforms.uThreshold = { value: profile.threshold };
    shader.uniforms.uSoftness = { value: profile.softness };
    shader.uniforms.uSaturation = { value: profile.saturation };
    shader.uniforms.uSpecStrength = { value: profile.specStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uLightDir;
uniform int uShaderType;
uniform vec3 uLitTint;
uniform vec3 uShadowTint;
uniform vec3 uSssTint;
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform float uRimPower;
uniform float uThreshold;
uniform float uSoftness;
uniform float uSaturation;
uniform float uSpecStrength;
varying vec3 vWorldPos;

vec3 adjustSat(vec3 c, float s) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(luma), c, s);
}`
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 baseCol = adjustSat(diffuseColor.rgb, uSaturation);
vec3 N = normalize(normal);
vec3 V = normalize(vViewPosition);
vec3 L = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
vec3 H = normalize(L + V);

vec3 outgoingLight = baseCol;

if (uShaderType == 2) {
  // Eyes, sclera, highlights, brows, lashes: crisp luminous anime look
  float subtleNdotL = dot(N, L) * 0.5 + 0.5;
  vec3 eyeLight = mix(uShadowTint, uLitTint, smoothstep(0.15, 0.75, subtleNdotL));
  outgoingLight = baseCol * eyeLight + totalEmissiveRadiance;
} else if (uShaderType == 1) {
  // Face: smooth front-biased Genshin anime face normal (zero muddy nose/chin shadows)
  vec3 smoothN = normalize(mix(N, normalize(vec3(N.x * 0.36, N.y * 0.24 + 0.10, 1.0)), 0.78));
  float ndl = dot(smoothN, L);
  float cel = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, ndl);
  // Subtle warm peach blush terminator
  float sssBand = smoothstep(uThreshold - uSoftness * 1.4, uThreshold, ndl) * (1.0 - cel);
  vec3 lightCol = mix(uShadowTint, uLitTint, cel) + uSssTint * (sssBand * 0.08);
  // Soft anime cheek rim
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimPower);
  float rimMask = smoothstep(0.20, 0.78, fresnel) * smoothstep(-0.3, 0.4, ndl);
  outgoingLight = baseCol * lightCol + uRimColor * (rimMask * uRimStrength * 0.28) + totalEmissiveRadiance;
  ${blushEnabled ? "\n  if (uBlush > 0.001) {\n    vec2 cheek = vec2((abs(vFaceRest.x) - 0.043) / 0.027, (vFaceRest.y - 1.428) / 0.014);\n    float cheekMask = (1.0 - smoothstep(0.15, 1.0, length(cheek))) * smoothstep(0.055, 0.085, vFaceRest.z);\n    float hatch = 1.0 - smoothstep(0.08, 0.20, abs(fract((vFaceRest.x + vFaceRest.y * 0.65) * 180.0) - 0.5));\n    float strength = clamp(uBlush, 0.0, 1.0) * cheekMask;\n    outgoingLight = mix(outgoingLight, vec3(0.95, 0.20, 0.30), strength * (0.62 + 0.18 * hatch * smoothstep(0.7, 1.0, uBlush)));\n  }\n" : ''}
} else {
  // Hair (4), Body Skin (3), Outfit (5), Ornaments (6)
  float ndl = dot(N, L);
  float cel = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, ndl);

  vec3 localShadow = uShadowTint;
  vec3 localLit = uLitTint;
  float goldMask = 0.0;
  float gemMask = 0.0;

  if (uShaderType == 5 || uShaderType == 6) {
    // Detect warm gold metallic trim & glowing cyan Cryo Vision/accents in linear space
    goldMask = smoothstep(0.16, 0.34, baseCol.r) *
               smoothstep(0.10, 0.26, baseCol.g) *
               smoothstep(1.22, 1.55, baseCol.r / (baseCol.b + 0.02)) *
               smoothstep(1.05, 1.38, baseCol.g / (baseCol.b + 0.02));
    gemMask = smoothstep(0.26, 0.52, baseCol.b) *
              smoothstep(0.24, 0.52, baseCol.g) *
              (1.0 - smoothstep(0.18, 0.40, baseCol.r));

    // Gold trim gets warm amber-gold shadow and luminous golden lit tone
    localShadow = mix(localShadow, vec3(0.72, 0.48, 0.26), goldMask);
    localLit = mix(localLit, vec3(1.16, 1.06, 0.88), goldMask);
  }

  // Subtle subsurface/terminator band for skin and hair
  float termBand = smoothstep(uThreshold - uSoftness * 1.6, uThreshold, ndl) * (1.0 - cel);
  float termWeight = (uShaderType == 3) ? 0.16 : ((uShaderType == 4) ? 0.12 : 0.06);

  // Soft cool bounce fill from bottom so shadows stay rich and luminous like Genshin
  float bounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * 0.04;
  vec3 lightCol = mix(localShadow, localLit, cel) + uSssTint * (termBand * termWeight) + vec3(bounce * 0.80, bounce * 0.85, bounce * 1.15);
  vec3 col = baseCol * lightCol;

  // Anime Hair Angel-Ring Specular Highlight
  if (uShaderType == 4) {
    vec3 hairH = normalize(L + V);
    // Horizontal halo band across crown & bangs + secondary crisp strand sheen
    float bandY = 1.0 - abs(N.y * 0.90 - 0.28);
    float specBase = pow(clamp(dot(N, hairH), 0.0, 1.0), 14.0);
    float angelRing = smoothstep(0.50, 0.90, bandY) * smoothstep(0.22, 0.56, specBase);
    float crispSheen = smoothstep(0.62, 0.82, pow(clamp(dot(N, hairH), 0.0, 1.0), 26.0));
    vec3 hairSpecCol = mix(vec3(1.0, 0.90, 0.98), vec3(1.0, 0.98, 1.0), 0.45);
    col += hairSpecCol * ((angelRing * 0.26 + crispSheen * 0.20) * uSpecStrength * (0.35 + 0.65 * cel));
  }

  // Metallic Gold & Cryo Gem Specular Sheen on Outfit & Ornaments
  if (uShaderType == 5 || uShaderType == 6) {
    float ndh = clamp(dot(N, H), 0.0, 1.0);
    float metalSpec = smoothstep(0.56, 0.76, pow(ndh, 16.0)) * 0.58 + pow(ndh, 48.0) * 0.80;
    float ornamentBoost = (uShaderType == 6) ? 0.45 : 0.0;
    float specMask = clamp(goldMask + ornamentBoost, 0.0, 1.0);
    vec3 specTint = mix(vec3(0.92, 0.95, 1.0), vec3(1.0, 0.92, 0.66), goldMask);
    col += specTint * (metalSpec * specMask * uSpecStrength * (0.35 + 0.65 * cel));

    // Luminous Cryo Vision & cyan gem glow
    if (gemMask > 0.01) {
      float gemSparkle = pow(ndh, 24.0) * 0.72;
      col += baseCol * (gemMask * 0.46) + vec3(0.76, 0.97, 1.0) * (gemSparkle * gemMask);
    }
  }

  // Crisp Anime Fresnel Rim Lighting
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimPower);
  float rimStep = smoothstep(0.28, 0.62, fresnel);
  float rimLightGate = smoothstep(-0.35, 0.35, ndl) * 0.75 + 0.25;
  vec3 rimTint = mix(uRimColor, vec3(1.0, 0.92, 0.70), goldMask);
  col += rimTint * (rimStep * rimLightGate * uRimStrength * 0.38);

  // Gentle highlight rolloff so whites stay detailed without clipping
  outgoingLight = col / (vec3(1.0) + max(col - vec3(0.88), vec3(0.0)) * 0.42) + totalEmissiveRadiance;
}`
      );
  };
  return mat;
}

function makeOutlineMaterial(color, thickness, footFadeMinY, footFadeMaxY) {
  const mat = new THREE.MeshBasicMaterial({
    color: color.clone(),
    side: THREE.BackSide,
    depthWrite: true,
  });
  mat.customProgramCacheKey = () => 'genshin-outline-v2-' + color.getHexString();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = { value: thickness };
    shader.uniforms.uFootFadeMinY = { value: footFadeMinY };
    shader.uniforms.uFootFadeMaxY = { value: footFadeMaxY };
    shader.vertexShader = `uniform float uOutlineThickness;
uniform float uFootFadeMinY;
uniform float uFootFadeMaxY;
` + shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec3 outlineWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
float footFade = smoothstep(uFootFadeMinY, uFootFadeMaxY, outlineWorldPos.y);
transformed += normalize(objectNormal) * (uOutlineThickness * footFade);
#include <project_vertex>`
    );
  };
  return mat;
}

// Citlali Motion & Expression Controller.
// Coordinates below are in the model's root space: +Y up, +Z forward,
// +X is Citlali's left, -X is her right.
const motionBridge = (() => {
  const queue = [];
  const media = new WeakMap();
  const now = () => performance.now();
  let current = null;
  let serial = 0;
  let lastReceived = null;
  let voiceOutputEnabled = true;
  function voiceSkipped() {
    try {
      return !voiceOutputEnabled || localStorage.getItem('voiceMuted') === 'true';
    } catch (_) {
      return !voiceOutputEnabled;
    }
  }
  const history = [];

  const known = new Set([
    'neutral', 'anger', 'disgust', 'fear', 'joy', 'smirk', 'sadness',
    'surprise', 'embarrassed', 'anger_strong', 'laugh', 'smile', 'wave',
    'nod', 'shake', 'think', 'shy', 'excited',
    'pout', 'curious', 'gentle', 'sleepy', 'explain', 'cheer', 'confident', 'touched', 'bow',
    'wink', 'peace', 'tsundere', 'proud', 'giggle', 'flustered', 'shrug', 'salute', 'point_you', 'pray', 'shock', 'yawn',
  ]);

  function resolve(payload) {
    const raw = payload.emotions || [];
    const tags = (Array.isArray(raw) ? raw : [raw])
      .map((e) => String(e || '').toLowerCase().trim())
      .filter((e) => known.has(e));
    let emotion = tags.find((e) => e !== 'neutral') || tags[0] || null;
    const text = payload.text.toLowerCase();
    if (!emotion || ['neutral', 'joy', 'smile'].includes(emotion)) {
      const negated = /(?:tidak|nggak|gak|ga|enggak|bukan|kurang)\s+(?:lucu|ngakak)/.test(text);
      if (!negated && /(?:w[k]+w?k|wkwk|(?:ha){2,}|(?:he){2,}|(?:hi){2,}|(?:xi){2,}|ngakak|ketawa|tertawa|kikik|😂|🤣|😆)/i.test(text)) {
        emotion = 'laugh';
      } else if (!negated && /(?:lucu|gemas|gemes|senang|bahagia|terima kasih|makasih|😊|😄|🥰)/i.test(text)) {
        emotion = emotion === 'joy' ? 'joy' : 'smile';
      }
    }
    if (!emotion && current && !current.manual && current.payload &&
        payload.requestId && current.payload.requestId === payload.requestId &&
        (current.endAt === null || now() - current.endAt < 1500)) {
      emotion = current.emotion;
    }
    return { emotion: emotion || 'neutral', tags };
  }

  function finish(state = current, immediate = false) {
    if (!state || state !== current) return;
    if (state.endAt === null || immediate) {
      state.endAt = now();
      state.hold = immediate ? 0 : 1200;
    }
  }

  function startPayload(payload, element = null) {
    const { emotion, tags } = resolve(payload);
    const t = now();
    const previous = current;
    const continuation = Boolean(
      previous && !previous.manual && previous.payload &&
      previous.emotion === emotion &&
      (previous.endAt === null || t - previous.endAt < 1500) &&
      payload.requestId && previous.payload.requestId === payload.requestId
    );
    current = {
      id: ++serial,
      emotion,
      tags,
      payload,
      element,
      startAt: t,
      gestureStart: continuation ? previous.gestureStart : t,
      endAt: null,
      hold: 1200,
      duration: element ? null : 3800,
      manual: false,
    };
    history.push({ id: current.id, emotion, tags, text: payload.text, source: element ? 'audio' : 'text', at: t });
    if (history.length > 20) history.shift();
  }

  function interrupt() {
    queue.length = 0;
    if (current) {
      current.element = null;
      finish(current, true);
    }
  }

  function receive(event) {
    try {
      if (typeof event.data !== 'string') return;
      const d = JSON.parse(event.data);
      if (!d || typeof d !== 'object') return;
      if (d.type === 'interrupt' || d.type === 'interrupt-signal' ||
          (d.type === 'control' && /^(interrupt|interrupted|stop)$/i.test(String(d.text || '')))) {
        interrupt();
        return;
      }
      if (d.type !== 'audio') return;
      const display = d.display_text;
      const payload = {
        audio: typeof d.audio === 'string' ? d.audio : '',
        emotions: d.actions && d.actions.emotions || [],
        text: typeof display === 'string' ? display : String(display && display.text || ''),
        volumes: Array.isArray(d.volumes) ? d.volumes : [],
        sliceLength: Number(d.slice_length) > 0 ? Number(d.slice_length) : 20,
        requestId: d.request_id ?? null,
        receivedAt: now(),
      };
      payload.vowels = [...payload.text.toLowerCase()].filter((c) => 'aiueo'.includes(c));
      lastReceived = payload;
      if (!payload.audio) {
        // Text-only replies are shown without an audio playback event.
        if (current && current.element && current.endAt === null && !current.element.ended && !current.element.paused) {
          payload.silent = true;
          queue.push(payload);
        } else if (queue.some((p) => p.audio)) {
          payload.silent = true;
          queue.push(payload);
        } else {
          startPayload(payload);
        }
        return;
      }
      queue.push(payload);
      if (queue.length > 40) queue.shift();
    } catch (err) {
      console.warn('Citlali motion message ignored', err);
    }
  }

  try {
    const NativeWebSocket = window.WebSocket;
    if (NativeWebSocket && !window.__citlaliMotionBridge) {
      class CitlaliWebSocket extends NativeWebSocket {
        constructor(...args) {
          super(...args);
          try {
            if (/\/client-ws\/?$/.test(new URL(this.url, location.href).pathname)) {
              this.addEventListener('message', receive);
              this.addEventListener('close', () => {
                // A disconnected session cannot deliver the rest of its audio.
              });
            }
          } catch (_) { /* Never interfere with the application's connection. */ }
        }
        send(data) {
          try {
            if (typeof data === 'string' &&
                (data.includes('interrupt-signal') || data.includes('voice-output-toggle'))) {
              const d = JSON.parse(data);
              if (d && d.type === 'interrupt-signal') interrupt();
              if (d && d.type === 'voice-output-toggle') voiceOutputEnabled = d.enabled !== false;
            }
          } catch (_) { /* Forward the original message regardless. */ }
          return super.send(data);
        }
      }
      window.WebSocket = CitlaliWebSocket;

      const nativePlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (...args) {
        try {
          const src = this.getAttribute('src') || this.currentSrc || this.src || '';
          const comma = src.startsWith('data:audio/') ? src.indexOf(',') : -1;
          if (comma >= 0) {
            const encoded = src.slice(comma + 1);
            const existing = media.get(this);
            if (existing && existing === current && current.endAt === null) {
              // Resuming the same element: keep its current expression.
            } else {
              const index = queue.findIndex((p) => p.audio && p.audio === encoded);
              if (index >= 0) {
                const payload = queue[index];
                queue.splice(0, index + 1);
                startPayload(payload, this);
                const state = current;
                media.set(this, state);
                const end = () => finish(state);
                this.addEventListener('ended', end, { once: true });
                this.addEventListener('error', end, { once: true });
                this.addEventListener('pause', () => {
                  if (this.paused) finish(state);
                });
              }
            }
          }
        } catch (err) {
          console.warn('Citlali audio synchronization ignored', err);
        }
        const result = nativePlay.apply(this, args);
        try {
          const state = media.get(this);
          if (state && result && typeof result.catch === 'function') {
            result.catch(() => finish(state));
          }
        } catch (_) { /* Preserve the original playback promise. */ }
        return result;
      };
      window.__citlaliMotionBridge = true;
    }
  } catch (err) {
    console.warn('Citlali motion bridge unavailable', err);
  }

  function tick() {
    const t = now();
    if (current) {
      if (current.element && current.endAt === null) {
        const el = current.element;
        if (el.ended) finish(current);
      }
      if (!current.element && current.endAt === null && current.duration !== null &&
          t - current.startAt >= current.duration) {
        finish(current, true);
      }
    }
    // Keep facial expressions and gestures working when voice output is muted.
    if (queue.length && queue[0].audio && !queue[0].silent && voiceSkipped()) {
      queue[0].silent = true;
    }
    // Preserve ordering when a text-only sentence follows spoken sentences.
    if (queue.length && queue[0].silent &&
        (!current || current.endAt !== null)) {
      startPayload(queue.shift());
    }
    // Discard stale entries left behind by skipped or failed playback.
    while (queue.length && t - queue[0].receivedAt > 120000) queue.shift();
  }

  function trigger(emotion, durationMs = 3500) {
    const e = String(emotion || 'neutral').toLowerCase();
    if (!known.has(e)) return false;
    const t = now();
    current = {
      id: ++serial, emotion: e, tags: [e], payload: null, element: null,
      startAt: t, gestureStart: t, endAt: null, hold: 0,
      duration: Math.max(100, Number(durationMs) || 3500), manual: true,
    };
    return true;
  }

  return {
    tick, trigger, interrupt, receive,
    get current() { return current; },
    get queueLength() { return queue.length; },
    history,
  };
})();


function createMocapController(root, mixer) {
  const manifestUrl = new URL('./citlali/motions/manifest.json', document.baseURI).href;
  let manifest = null;
  const clips = new Map();
  const actions = new Map();
  const loading = new Set();

  let currentName = null;
  let currentAction = null;
  let currentKind = 'none'; // 'idle' | 'talking' | 'reaction' | 'none'
  let clipElapsed = 0;
  let clipSwitchAt = 0;
  let lastIdle = null;
  let lastTalk = null;
  let activeReactionTag = null;
  let activeReactionId = -1;
  let fallbackProcedural = false;
  let ready = false;
  let builtinAction = null;

  // Capture existing built-in Idle action if present on mixer
  if (mixer && mixer._actions && mixer._actions.length) {
    builtinAction = mixer._actions[0];
  }

  function loadClip(name) {
    if (!name || clips.has(name) || loading.has(name) || !manifest) return Promise.resolve(clips.get(name) || null);
    loading.add(name);
    const url = new URL(name + '.json', new URL(manifest.baseUrl || './citlali/motions/', document.baseURI)).href;
    return fetch(url)
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((json) => {
        const clip = THREE.AnimationClip.parse(json);
        clip.uuid = 'mocap-' + name + '-' + Math.random().toString(36).slice(2);
        clips.set(name, clip);
        loading.delete(name);
        return clip;
      })
      .catch((err) => {
        console.warn('Mocap clip load failed:', name, err);
        loading.delete(name);
        return null;
      });
  }

  function getAction(name) {
    if (actions.has(name)) return actions.get(name);
    const clip = clips.get(name);
    if (!clip || !mixer) return null;
    const action = mixer.clipAction(clip);
    actions.set(name, action);
    return action;
  }

  function crossfadeTo(name, kind, fadeSec = 0.65, loopMode = THREE.LoopRepeat) {
    const next = getAction(name);
    if (!next) return false;
    if (currentAction === next && next.isRunning()) {
      currentKind = kind;
      return true;
    }
    next.enabled = true;
    next.setLoop(loopMode, loopMode === THREE.LoopOnce ? 1 : Infinity);
    next.clampWhenFinished = (loopMode === THREE.LoopOnce);
    next.reset();
    next.setEffectiveTimeScale(kind === 'idle' ? 0.92 : 1.0);
    next.setEffectiveWeight(1);
    next.play();

    if (currentAction && currentAction !== next) {
      currentAction.crossFadeTo(next, fadeSec, false);
    } else if (builtinAction && builtinAction !== next) {
      builtinAction.crossFadeTo(next, fadeSec, false);
      builtinAction = null;
    }
    currentName = name;
    currentAction = next;
    currentKind = kind;
    clipElapsed = 0;
    const dur = next.getClip().duration || 3.0;
    if (kind === 'idle') {
      // Play 1-2 loops of shorter idles or 1 loop of longer idles before smoothly switching
      const loops = dur < 2.2 ? 2 : 1;
      clipSwitchAt = Math.max(2.6, Math.min(4.8, dur * loops - fadeSec * 0.5));
    } else if (kind === 'talking') {
      clipSwitchAt = Math.max(2.6, dur - fadeSec * 0.5);
    } else {
      clipSwitchAt = Math.max(1.5, dur - fadeSec * 0.5);
    }
    fallbackProcedural = false;
    return true;
  }

  function pickRandom(list, last) {
    if (!list || !list.length) return null;
    const loaded = list.filter((n) => clips.has(n));
    const pool = loaded.length ? loaded : list;
    if (pool.length === 1) return pool[0];
    const choices = pool.filter((n) => n !== last);
    return choices[Math.floor(Math.random() * choices.length)] || pool[0];
  }

  // Bootstrap manifest and preload idle + talking clips, lazy-load reactions
  fetch(manifestUrl)
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(async (m) => {
      manifest = m;
      const idleList = m.idle || [];
      const talkList = m.talking || [];
      // Load first idle clip immediately so avatar switches right away
      if (idleList.length) {
        const first = await loadClip(idleList[0]);
        if (first) {
          ready = true;
          lastIdle = idleList[0];
          crossfadeTo(idleList[0], 'idle', 0.6, THREE.LoopRepeat);
        }
      }
      // Preload remaining idle & talking clips in background
      Promise.all([...idleList.slice(1), ...talkList].map((n) => loadClip(n))).catch(() => {});
      // Preload unique reaction clips lazily in small batches
      const reactNames = [...new Set(Object.values(m.reactions || {}))];
      setTimeout(() => {
        reactNames.forEach((n) => loadClip(n));
      }, 400);
    })
    .catch((err) => {
      console.warn('Mocap manifest load failed, using procedural fallback:', err);
    });

  function update(dt, info) {
    if (!manifest || !ready) return;
    clipElapsed += dt;
    const { emotion, active, speaking, state } = info;
    const reactMap = manifest.reactions || {};
    const stateId = state ? state.id : -1;

    // 1. Reaction clip triggered by Groq emotion/action tag
    const wantReaction = active && emotion && emotion !== 'neutral' && emotion !== 'smile' && emotion !== 'explain';
    if (wantReaction) {
      const mapped = reactMap[emotion];
      if (mapped) {
        if (stateId !== activeReactionId || activeReactionTag !== emotion) {
          activeReactionId = stateId;
          activeReactionTag = emotion;
          if (clips.has(mapped)) {
            crossfadeTo(mapped, 'reaction', 0.45, THREE.LoopOnce);
          } else {
            loadClip(mapped).then((c) => {
              if (c && activeReactionId === stateId) crossfadeTo(mapped, 'reaction', 0.45, THREE.LoopOnce);
            });
          }
        }
        // If reaction clip finished and still speaking, transition into talking clip!
        if (currentKind === 'reaction' && clipElapsed >= clipSwitchAt) {
          if (speaking && manifest.talking && manifest.talking.length) {
            const nextTalk = pickRandom(manifest.talking, lastTalk);
            if (nextTalk && clips.has(nextTalk)) {
              lastTalk = nextTalk;
              crossfadeTo(nextTalk, 'talking', 0.55, THREE.LoopRepeat);
            }
          } else if (!state || !state.manual) {
            const nextIdle = pickRandom(manifest.idle, lastIdle);
            if (nextIdle && clips.has(nextIdle)) {
              lastIdle = nextIdle;
              crossfadeTo(nextIdle, 'idle', 0.65, THREE.LoopRepeat);
            }
          }
        }
        return;
      } else if (Object.keys(reactMap).length > 0) {
        // Explicit tag with no mocap clip -> allow procedural fallback
        fallbackProcedural = true;
        return;
      }
    } else {
      activeReactionTag = null;
      activeReactionId = -1;
      fallbackProcedural = false;
    }

    // 2. Talking gesture clips while TTS audio is playing
    if (speaking && manifest.talking && manifest.talking.length) {
      if (currentKind !== 'talking' || clipElapsed >= clipSwitchAt) {
        const nextTalk = pickRandom(manifest.talking, lastTalk);
        if (nextTalk && clips.has(nextTalk)) {
          lastTalk = nextTalk;
          crossfadeTo(nextTalk, 'talking', 0.55, THREE.LoopRepeat);
        }
      }
      return;
    }

    // 3. Natural idle rotation (random, no immediate repeats, smooth crossfade)
    if (currentKind !== 'idle' || clipElapsed >= clipSwitchAt) {
      const nextIdle = pickRandom(manifest.idle, lastIdle);
      if (nextIdle && clips.has(nextIdle)) {
        lastIdle = nextIdle;
        crossfadeTo(nextIdle, 'idle', 0.70, THREE.LoopRepeat);
      }
    }
  }

  function playClip(name, fadeSec = 0.45, loop = false) {
    return loadClip(name).then((c) => {
      if (!c) return false;
      return crossfadeTo(name, loop ? 'idle' : 'reaction', fadeSec, loop ? THREE.LoopRepeat : THREE.LoopOnce);
    });
  }

  return {
    update,
    playClip,
    isDrivingBody: () => ready && Boolean(currentAction) && !fallbackProcedural,
    getState: () => ({
      ready,
      currentName,
      currentKind,
      clipElapsed: +clipElapsed.toFixed(2),
      clipSwitchAt: +clipSwitchAt.toFixed(2),
      loadedClips: [...clips.keys()],
      fallbackProcedural,
    }),
  };
}

function createCitlaliMotion(root, mocap) {
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => {
    t = clamp(t);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const D = THREE.MathUtils.DEG2RAD;

  const morphNames = {
    blink: 'まばたき', laugh: '笑い', gentle: 'なごみ', surprise: 'びっくり',
    half: 'じと目', sad: '悲しむ', angryEye: '怒り目',
    a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
    smirk: 'にやり', wa: 'ワ',
    up: '口角上げ', down: '口角下げ',
    troubled: '困る', smileBrow: 'にこり', angryBrow: '怒り', shyBrow: '恥ずかしい',
    closed: 'ん', wide: '口横広げ', narrow: '口横狭め',
    browUp: '上', browDown: '下', outerDown: '眼角下',
    sleepyEye: 'じと目2', cat: 'ω',
    wink: 'ウィンク', winkR: 'ウィンク右', wink2: 'ウィンク２',
    a2: 'あ２', i2: 'い２', smirk2: 'にやり２', smirk3: 'にやり３',
    tongue: 'てへぺろ', puff: 'もぐもぐ', puffMouth: 'もぐもぐ口',
    outerUp: '眼角上', lowerUp: '下眼上', mouthDown: '口下',
    browUpL: '上左', browUpR: '上右', angryL: '怒り左', angryR: '怒り右',
    troubledL: '困る左', troubledR: '困る右', browForward: '前',
  };
  const vowels = ['a', 'i', 'u', 'e', 'o'];
  const meshes = [];
  const bones = {};
  const boneNames = [
    '腰', '下半身', '上半身', '上半身1', '上半身2', '首', '頭',
    '左肩', '右肩', '左腕', '右腕', '左ひじ', '右ひじ',
    '左手首', '右手首', '両目', '左目', '右目',
  ];
  root.traverse((o) => {
    if (o.isMesh && o.morphTargetDictionary && o.morphTargetInfluences) {
      const bindings = [];
      for (const [key, name] of Object.entries(morphNames)) {
        const index = o.morphTargetDictionary[name];
        if (Number.isInteger(index)) bindings.push([key, index, o.morphTargetInfluences[index] || 0]);
      }
      if (bindings.length) meshes.push({ mesh: o, bindings });
    }
    if (boneNames.includes(o.name) && !bones[o.name]) bones[o.name] = o;
  });
  const finger = root.getObjectByName('右中指１');
  const indexFinger = root.getObjectByName('右人指１');
  const littleFinger = root.getObjectByName('右小指１');

  const saved = new Map();
  for (const name of boneNames) {
    if (bones[name]) saved.set(bones[name], {
      base: bones[name].quaternion.clone(), applied: false,
    });
  }

  // Keep the lower body, skirt and feet exactly on their original Idle motion.
  const lowerBranches = bones['腰']
    ? bones['腰'].children.filter((c) => c !== bones['上半身']) : [];
  for (const c of lowerBranches) {
    if (!saved.has(c)) saved.set(c, { base: c.quaternion.clone(), applied: false });
    saved.get(c).basePosition = c.position.clone();
  }

  for (const name of ['左手捩', '右手捩']) {
    const bone = root.getObjectByName(name);
    if (bone) {
      bones[name] = bone;
      saved.set(bone, { base: bone.quaternion.clone(), applied: false });
    }
  }
  const hipLegs = ['腰キャンセル左', '腰キャンセル右'].map((name) => root.getObjectByName(name)).filter(Boolean);
  for (const bone of hipLegs) saved.set(bone, {
    base: bone.quaternion.clone(), basePosition: bone.position.clone(), applied: false,
  });

  const handBones = {};
  for (const [side, sign] of [['R', -1], ['L', 1]]) {
    const jp = side === 'R' ? '右' : '左';
    handBones[side] = {
      sign, arm: jp + '腕', elbow: jp + 'ひじ', wrist: jp + '手首', twist: jp + '手捩',
      middle: root.getObjectByName(jp + '中指１'),
      index: root.getObjectByName(jp + '人指１'),
      little: root.getObjectByName(jp + '小指１'),
    };
  }

  // Finger axes are derived from the rig itself. In the bind pose both palms
  // face inward: left palm is -X, right palm is +X. Local +Y runs to the fingertip.
  const fingerRigs = {};
  root.updateMatrixWorld(true);
  for (const [side, jp, sign] of [['R', '右', -1], ['L', '左', 1]]) {
    const wrist = bones[jp + '手首'];
    const rig = { side, jp, sign, wrist, fingers: [], palm: new THREE.Vector3(0, 0, -sign) };
    if (wrist) {
      const wristQ = wrist.getWorldQuaternion(new THREE.Quaternion());
      const rq = root.getWorldQuaternion(new THREE.Quaternion());
      const palmWorld = new THREE.Vector3(-sign, 0, 0).applyQuaternion(rq);
      rig.palm.copy(palmWorld).applyQuaternion(wristQ.clone().invert()).normalize();
      for (const [fi, name] of ['親指', '人指', '中指', '薬指', '小指'].entries()) {
        const segments = fi === 0 ? ['０', '１', '２'] : ['１', '２', '３'];
        const joints = [];
        for (let j = 0; j < segments.length; j++) {
          const bone = root.getObjectByName(jp + name + segments[j]);
          if (!bone) continue;
          const next = root.getObjectByName(jp + name + (j < 2 ? segments[j + 1] : '先'));
          const bq = bone.getWorldQuaternion(new THREE.Quaternion());
          const direction = next
            ? next.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).normalize()
            : new THREE.Vector3(0, 1, 0).applyQuaternion(bq);
          let curlTarget = palmWorld.clone();
          if (fi === 0) {
            // Bring the thumb across the palm toward the middle/ring fingers.
            const across = new THREE.Vector3(0, -.15, -1).applyQuaternion(rq);
            curlTarget = palmWorld.clone().multiplyScalar(.55).add(across).normalize();
          }
          const axisWorld = new THREE.Vector3().crossVectors(direction, curlTarget).normalize();
          const axis = axisWorld.clone().applyQuaternion(bq.clone().invert()).normalize();
          const spreadWorld = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 0, 1).applyQuaternion(rq)).normalize();
          const spreadAxis = spreadWorld.applyQuaternion(bq.clone().invert()).normalize();
          saved.set(bone, { base: bone.quaternion.clone(), applied: false });
          joints.push({ bone, axis, spreadAxis, curl: 0, velocity: 0, spread: 0, j });
        }
        rig.fingers.push({ name, fi, joints });
      }
    }
    fingerRigs[side] = rig;
  }

  // Each row: thumb, index, middle, ring, little. Values are cumulative curl in radians.
  const handShapes = {
    relaxed:       { curl: [.35, .78, 1.00, 1.20, 1.38], spread: .25 },
    open_soft:     { curl: [.28, .48, .62, .76, .90], spread: 1.0 },
    fist_cheer:    { curl: [1.15, 4.45, 4.55, 4.60, 4.65], spread: -.15 },
    think_chin:    { curl: [.65, .32, 2.65, 3.05, 3.20], spread: .10 },
    heart_soft:    { curl: [.38, .48, .62, .78, .94], spread: .40 },
    point_explain: { curl: [.22, .25, 2.15, 2.65, 2.90], spread: .65 },
    peace_v:       { curl: [1.35, .18, .18, 4.35, 4.45], spread: 1, fingers: [0, .22, -.16, -.10, -.08] },
    point_index:   { curl: [1.30, .18, 4.35, 4.45, 4.50], spread: 0, fingers: [0, .02, 0, 0, 0] },
    salute_flat:   { curl: [.45, .28, .30, .32, .34], spread: 0, fingers: [0, -.025, 0, .025, .045] },
    pray_open:     { curl: [.30, .38, .40, .44, .48], spread: 0, fingers: [0, 0, 0, .015, .025] },
  };
  const handTargets = {};
  function resetHandTargets(side) {
    const shape = handShapes.relaxed;
    handTargets[side] = { curl: [...shape.curl], spread: shape.spread, fingers: null };
  }
  function applyHandShape(side, shape, weight = 1) {
    const target = handTargets[side];
    const spec = handShapes[shape];
    if (!target || !spec) return;
    const w = clamp(weight);
    for (let i = 0; i < 5; i++) target.curl[i] = lerp(target.curl[i], spec.curl[i], w);
    target.spread = lerp(target.spread, spec.spread, w);
  }
  const poseHands = {
    think: { R: 'think_chin', L: 'relaxed' },
    touched: { R: 'heart_soft', L: 'relaxed' },
    explain: { R: 'open_soft', L: 'heart_soft' },
    talkR: { R: 'point_explain', L: 'relaxed' },
    talkL: { R: 'relaxed', L: 'open_soft' },
    cheer: { R: 'fist_cheer', L: 'fist_cheer' },
    confident: { R: 'heart_soft', L: 'relaxed' },
    shy: { R: 'heart_soft', L: 'heart_soft' },
    embarrassed: { R: 'heart_soft', L: 'think_chin' },
    pout: { R: 'heart_soft', L: 'heart_soft' },
    curious: { R: 'think_chin', L: 'relaxed' },
    anger: { R: 'fist_cheer', L: 'fist_cheer' },
    surprise: { R: 'open_soft', L: 'open_soft' },
    laugh: { R: 'heart_soft', L: 'relaxed' },
    wave: { R: 'open_soft', L: 'relaxed' },
    sadness: { R: 'heart_soft', L: 'relaxed' },
    fear: { R: 'open_soft', L: 'heart_soft' },
    sleepy: { R: 'relaxed', L: 'relaxed' },
    wink: { R: 'peace_v', L: 'relaxed' },
    peace: { R: 'peace_v', L: 'open_soft' },
    tsundere: { R: 'heart_soft', L: 'heart_soft' },
    proud: { R: 'heart_soft', L: 'heart_soft' },
    giggle: { R: 'heart_soft', L: 'relaxed' },
    flustered: { R: 'open_soft', L: 'heart_soft' },
    shrug: { R: 'open_soft', L: 'open_soft' },
    salute: { R: 'salute_flat', L: 'heart_soft' },
    point_you: { R: 'point_index', L: 'heart_soft' },
    pray: { R: 'pray_open', L: 'pray_open' },
    idle_hip: { R: 'relaxed', L: 'heart_soft' },
    idle_clasp: { R: 'relaxed', L: 'relaxed' },
    shock: { R: 'open_soft', L: 'open_soft' },
    yawn: { R: 'heart_soft', L: 'relaxed' },
  };
  const fingerQ = new THREE.Quaternion();
  const spreadQ = new THREE.Quaternion();
  let fingerInitialized = false;
  function updateFingers(dt, weights, waving, emotion, speaking, volume) {
    for (const side of ['R', 'L']) {
      resetHandTargets(side);
      const t = handTargets[side];
      let total = 0;
      const sums = [0, 0, 0, 0, 0];
      let spreadSum = 0;
      const fingerSpreads = [0, 0, 0, 0, 0];
      let customSpread = false;
      for (const [name, weight] of Object.entries(weights)) {
        const shape = poseHands[name] && poseHands[name][side];
        if (!shape || weight <= .0001) continue;
        const spec = handShapes[shape];
        total += weight;
        for (let i = 0; i < 5; i++) sums[i] += spec.curl[i] * weight;
        spreadSum += spec.spread * weight;
        const spreads = spec.fingers || [0, .10, .025, -.055, -.12].map((v) => v * spec.spread);
        if (spec.fingers) customSpread = true;
        for (let i = 0; i < 5; i++) fingerSpreads[i] += spreads[i] * weight;
      }
      if (total > 0) {
        const amount = clamp(total);
        for (let i = 0; i < 5; i++) t.curl[i] = lerp(t.curl[i], sums[i] / total, amount);
        t.spread = lerp(t.spread, spreadSum / total, amount);
        if (customSpread) {
          t.fingers = [0, .10, .025, -.055, -.12].map((v, i) =>
            lerp(v * handShapes.relaxed.spread, fingerSpreads[i] / total, amount));
        }
      }
      if (side === 'R') applyHandShape(side, 'open_soft', waving);
      else if (waving > 0) applyHandShape(side, 'heart_soft', waving * .5);

      const rig = fingerRigs[side];
      for (const f of rig.fingers) {
        for (const joint of f.joints) {
          const fi = f.fi, j = joint.j;
          const distribution = fi === 0 ? [.35, .35, .30] : [.34, .40, .26];
          const phase = (side === 'L' ? 1.9 : .3) + fi * .55 + j * .45;
          const flutter = (speaking ? .10 + .10 * clamp(volume * 2) : .065) *
            Math.sin(time * (speaking ? 3.1 : 1.15) - phase);
          const goal = Math.max(.06, t.curl[fi] * distribution[j] + flutter * distribution[j]);
          if (!fingerInitialized) joint.curl = goal;
          else {
            // Underdamped follow-through; distal joints trail proximal ones.
            const frequency = 13 - j * 2.2 - fi * .35;
            const damping = .72;
            let remaining = Math.min(dt, .25);
            while (remaining > 1e-6) {
              const h = Math.min(remaining, 1 / 60);
              joint.velocity += (frequency * frequency * (goal - joint.curl) -
                2 * damping * frequency * joint.velocity) * h;
              joint.curl += joint.velocity * h;
              remaining -= h;
            }
          }
          const spreadGoal = j === 0 && fi > 0 ? (t.fingers ? t.fingers[fi] : [0, .10, .025, -.055, -.12][fi] * t.spread) : 0;
          joint.spread = fingerInitialized
            ? lerp(joint.spread, spreadGoal, 1 - Math.exp(-dt * 8)) : spreadGoal;
          fingerQ.setFromAxisAngle(joint.axis, Math.max(.03, joint.curl));
          if (j === 0 && fi > 0) {
            spreadQ.setFromAxisAngle(joint.spreadAxis, joint.spread);
            fingerQ.premultiply(spreadQ);
          }
          joint.bone.quaternion.copy(saved.get(joint.bone).base).multiply(fingerQ).normalize();
        }
      }
    }
    fingerInitialized = true;
  }

  const faces = {
    neutral: { up: .18, smileBrow: .20 },
    smile: { smileBrow: .85, up: .90, laugh: .20, gentle: .25, i: .12 },
    joy: { smileBrow: .90, up: .90, laugh: .45, wa: .42 },
    excited: { smileBrow: .80, up: .90, surprise: .85, browUp: .85, wa: .90 },
    wave: { smileBrow: .85, up: .90, laugh: .25, wa: .45, browUp: .35 },
    nod: { smileBrow: .70, up: .65, gentle: .30 },
    shake: { troubled: .75, half: .40, down: .55, narrow: .25 },
    think: { troubled: .35, half: .55, narrow: .65, browUpL: .90, angryR: .35, smirk3: .35 },
    laugh: { laugh: 1.0, smileBrow: .85, up: .90, wa: .85 },
    smirk: { smirk: .95, wink: .95, up: .55, browUpL: .65, angryR: .30 },
    sadness: { sad: .90, troubled: .95, down: .85, outerDown: .45, u: .18 },
    surprise: { surprise: 1.0, browUp: 1.0, o: .85 },
    anger: { angryBrow: 1.0, angryEye: .90, down: .85, a: .35, browForward: .35 },
    anger_strong: { angryBrow: 1.0, angryEye: .90, down: .55, a2: .85, browForward: .50 },
    shy: { shyBrow: 1.0, troubled: .85, outerDown: .65, gentle: .25, up: .45, cat: .55 },
    embarrassed: { shyBrow: 1.0, troubled: .85, gentle: .45, outerDown: .55, cat: .65, narrow: .30, up: .30 },
    disgust: { half: .85, troubled: .65, down: .85, wide: .40, angryBrow: .55 },
    fear: { surprise: .90, troubled: 1.0, wide: .35, browUp: .65, e: .55 },
    pout: { angryBrow: .85, half: .85, down: .85, puff: .65, puffMouth: .35, narrow: .35 },
    curious: { browUp: .90, smileBrow: .30, surprise: .75, o: .30, browUpR: .10 },
    gentle: { smileBrow: .70, gentle: .80, up: .80, outerDown: .20 },
    sleepy: { gentle: .15, troubled: .30, u: .30, o: .12 },
    explain: { smileBrow: .75, up: .75, browUp: .55, e: .35 },
    cheer: { smileBrow: .85, up: .90, surprise: .80, browUp: .90, wa: .90 },
    confident: { smirk: .95, half: .40, up: .45, browUpL: .70, smileBrow: .30 },
    touched: { smileBrow: .70, gentle: .80, up: .80, troubled: .15, outerDown: .20 },
    bow: { gentle: .85, smileBrow: .70, up: .65, closed: .20 },
    wink: { winkR: 1.0, up: 1.0, smirk: .80, smileBrow: .85, browUpL: .65 },
    peace: { wa: .95, up: 1.0, smileBrow: 1.0, surprise: .70, browUp: .80 },
    tsundere: { half: 1.0, angryBrow: 1.0, angryEye: .25, down: .65, smirk3: .55, narrow: .45, puff: .30 },
    proud: { smirk: 1.0, up: .85, browUp: 1.0, half: .30, smileBrow: .35 },
    giggle: { laugh: 1.0, smileBrow: 1.0, up: 1.0, wa: .65 },
    flustered: { troubled: 1.0, shyBrow: 1.0, surprise: 1.0, outerDown: .45, e: .55, wide: .45 },
    shrug: { troubled: .90, smirk: .85, up: .45, half: .35, browUpL: .55 },
    salute: { wink: 1.0, up: 1.0, wa: .75, smileBrow: .90, browUp: .65 },
    point_you: { smirk: 1.0, angryBrow: .95, up: .65, angryEye: .35, browUpL: .45 },
    pray: { gentle: .65, smileBrow: 1.0, troubled: .45, outerDown: .65, up: .85, cat: .35 },
    shock: { surprise: 1.0, a: 1.0, browUp: 1.0, outerUp: .65, wide: .30 },
    yawn: { gentle: .65, troubled: .65, outerDown: .45, o: .60, a: .40, narrow: .25 },
  };
  // No GLB morph colors the cheeks; 恥ずかしい only changes the eyebrows.
  const blushLevels = {
    laugh: .55, smile: .40, joy: .50, excited: .40, cheer: .40,
    shy: 1.0, embarrassed: 1.0, pout: .45, touched: .50, gentle: .40,
    smirk: .25, confident: .15, wave: .30, curious: .15,
    wink: .35, peace: .40, tsundere: .85, proud: .20, giggle: .80,
    flustered: 1.0, shrug: .20, salute: .30, point_you: .35,
    pray: .50, shock: .10, yawn: .25,
  };
  let blush = 0;
  let sleepyBlink = 0;
  const blushUniforms = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
      if (mat.userData && mat.userData.blushUniform && !blushUniforms.includes(mat.userData.blushUniform))
        blushUniforms.push(mat.userData.blushUniform);
    }
  });
  let nextWink = 5.5;
  let winkStart = -1;

  // pitch forward, yaw toward screen-right, roll toward screen-left.
  const postures = {
    neutral: { tilt: 1.5 },
    smile: { pitch: -1, tilt: 7, chest: -1, lean: 1.5 },
    joy: { pitch: -2, turn: -3, tilt: -8, chest: -1.5, lean: -2 },
    excited: { pitch: -3, turn: 4, tilt: 9, chest: -2, lean: 3 },
    wave: { tilt: 8, turn: -3, chest: -.5, lean: -2 },
    nod: { tilt: 3, lean: 1 },
    shake: { tilt: -4, lean: -1 },
    think: { pitch: -3, turn: 7, tilt: 10, lean: 2.5, chest: 1, gazeX: .8, gazeY: .65 },
    laugh: { pitch: -3, turn: -3, tilt: 9, chest: -1, lean: -2 },
    smirk: { pitch: -4, turn: -6, tilt: -10, lean: -3, chest: -2 },
    sadness: { pitch: 13, turn: -4, tilt: -6, chest: 6, lean: -1.5, gazeY: -.85, tuck: -1.5 },
    surprise: { pitch: -9, turn: 3, tilt: -5, chest: -7, lean: 2 },
    anger: { pitch: -3, turn: -3, tilt: -5, chest: 7, lean: 2.5, tuck: .6 },
    anger_strong: { pitch: -5, turn: 3, tilt: 6, chest: 9, lean: -3, tuck: 1 },
    shy: { pitch: 8, turn: -13, tilt: 10, tuck: 2.5, chest: 3, lean: 2, gazeX: -.95, gazeY: -.65 },
    embarrassed: { pitch: 9, turn: 14, tilt: -11, tuck: 2.8, chest: 3, lean: -2, gazeX: .95, gazeY: -.7 },
    disgust: { turn: -10, tilt: -6, chest: -3, lean: -2, gazeX: -.6 },
    fear: { pitch: -5, turn: 5, tilt: 5, chest: -6, tuck: 2.5, lean: -2 },
    pout: { pitch: -4, turn: -21, tilt: 7, lean: -3, chest: -1, gazeX: -.75 },
    curious: { pitch: 3, turn: 4, tilt: 13.75, chest: 5, lean: 2.5, gazeY: .08 },
    gentle: { pitch: 3, turn: -2, tilt: 8, chest: 1.5, lean: 1.5 },
    sleepy: { pitch: 10, turn: 3, tilt: -11, chest: 4, lean: -2, gazeY: -.4, tuck: -1.2 },
    explain: { pitch: -1, turn: -4, tilt: -7, chest: 2, lean: -2 },
    cheer: { pitch: -4, turn: 5, tilt: 10, chest: -2, lean: 3.5 },
    confident: { pitch: -5, turn: 5, tilt: 8, lean: 3, chest: -3 },
    touched: { pitch: 3, turn: -3, tilt: 9, chest: 2, lean: 2 },
    bow: { pitch: 5, tilt: 2, gazeY: -.5 },
    wink: { pitch: -3, turn: -4, tilt: -13, chest: -1, lean: -3, yaw: 5 },
    peace: { pitch: -2, turn: 4, tilt: 12, chest: 2, lean: 3, yaw: -5 },
    tsundere: { pitch: -5, turn: -22, tilt: 8, chest: -2, lean: -3, yaw: -15, gazeX: .85, gazeY: -.1 },
    proud: { pitch: -10, turn: 5, tilt: -8, chest: -6, lean: 3, yaw: 7 },
    giggle: { pitch: 6, turn: -3, tilt: 11, chest: 6, lean: 2.5, yaw: -4 },
    flustered: { pitch: 3, turn: 13, tilt: -10, chest: -6, lean: -2.5, tuck: 3.5, yaw: 9, gazeX: -1.0, gazeY: .1 },
    shrug: { pitch: -1, turn: -5, tilt: 13, chest: -1, lean: -2.5, tuck: 5.0, yaw: 4 },
    salute: { pitch: -3, turn: 3, tilt: -7, chest: -4, lean: 2, yaw: -5 },
    point_you: { pitch: -2, turn: -3, tilt: 9, chest: 7, lean: -2.5, yaw: 8 },
    pray: { pitch: 5, turn: -3, tilt: -11, chest: 2, lean: 1.5, yaw: -3, gazeY: .15 },
    shock: { pitch: -10, turn: 5, tilt: 6, chest: -10, lean: 2.5, tuck: 4.5, yaw: -6 },
    yawn: { pitch: 9, turn: 4, tilt: 14, chest: 3, lean: -3, tuck: -3.5, yaw: 4, gazeY: -.3 },
  };

  // Wrist targets relative to each shoulder, in meters:
  // [outward, upward, forward]. Left and right arms mirror automatically.
  const armPoses = {
    think: {
      R: { target: [-.025, -.040, .245], pole: [.65, -1, .15], palm: [-.65, .05, -.75], fingers: [-.05, 1, .05] },
      L: { target: [-.105, -.205, .235], pole: [1, -.65, -.1], palm: [-.2, .3, -.9], fingers: [-1, .15, .15] },
    },
    touched: {
      R: { target: [-.055, -.155, .225], pole: [1, -.85, -.1], palm: [.05, 0, -1], fingers: [-.65, .75, .05] },
      L: { target: [.115, -.315, .115], pole: [1, -.3, -.5], palm: [-.8, .2, .3], fingers: [.1, -1, .35] },
    },
    explain: {
      R: { target: [.175, -.075, .235], pole: [1, -1, -.25], palm: [-.1, 1, .45], fingers: [.65, .35, .65] },
      L: { target: [.015, -.205, .265], pole: [1, -.8, -.3], palm: [-.25, .85, .45], fingers: [.15, .65, .75] },
    },
    talkR: {
      R: { target: [.105, -.105, .265], pole: [1, -1, -.25], palm: [-.2, .85, .5], fingers: [.35, .65, .65] },
      L: { target: [.045, -.300, .155], pole: [1, -.5, -.5], palm: [-.6, .5, .4], fingers: [-.1, -.35, 1] },
    },
    talkL: {
      L: { target: [.135, -.090, .250], pole: [1, -1, -.25], palm: [-.25, .8, .5], fingers: [.4, .7, .55] },
      R: { target: [-.005, -.275, .195], pole: [1, -.5, -.5], palm: [-.6, .5, .3], fingers: [-.2, .1, 1] },
    },
    cheer: {
      R: { target: [.155, .195, .135], pole: [1, -.65, -.1], palm: [-.65, 0, .76], fingers: [.20, 1, -.05] },
      L: { target: [.135, -.025, .245], pole: [1, -1, -.15], palm: [-.8, .1, .55], fingers: [-.10, 1, .1] },
    },
    confident: {
      R: { target: [.125, -.265, .145], pole: [1, -.15, -.65], palm: [-1, .1, -.15], fingers: [-.35, -.85, .4] },
      L: { target: [.090, -.145, .255], pole: [1, -.8, -.3], palm: [-.2, .7, .7], fingers: [.45, .8, .35] },
    },
    shy: {
      R: { target: [-.060, -.145, .230], pole: [.8, -1, -.1], palm: [.1, 0, -1], fingers: [-.55, .8, .1] },
      L: { target: [-.015, -.285, .220], pole: [1, -.7, -.3], palm: [-1, .1, -.2], fingers: [-.35, -.6, .6] },
    },
    embarrassed: {
      R: { target: [-.015, -.035, .220], pole: [1, -1, -.1], palm: [-.5, .1, -.8], fingers: [-.1, 1, .1] },
      L: { target: [-.060, -.190, .225], pole: [1, -1, -.2], palm: [-.2, .1, -1], fingers: [-.7, .65, .1] },
    },
    pout: {
      L: { target: [.090, -.245, .175], pole: [1, -.10, -.65], palm: [-1, .1, -.25], fingers: [-.55, -.65, .50] },
      R: { target: [-.035, -.135, .285], pole: [1, -.65, .05], palm: [-.25, -.1, -.95], fingers: [-.85, .45, .15] },
    },
    curious: {
      R: { target: [.015, -.015, .245], pole: [1, -1, -.2], palm: [-.5, .2, -.8], fingers: [-.1, 1, .15] },
      L: { target: [.120, -.285, .130], pole: [1, -.3, -.6], palm: [-1, .1, 0], fingers: [-.2, -1, .3] },
    },
    anger: {
      R: { target: [.120, -.145, .275], pole: [1, -.6, -.4], palm: [-.5, 0, .8], fingers: [.1, .8, .6] },
      L: { target: [.125, -.285, .120], pole: [1, -.3, -.6], palm: [-1, 0, 0], fingers: [0, -1, .3] },
    },
    surprise: {
      R: { target: [.155, .015, .220], pole: [1, -1, -.2], palm: [0, .1, 1], fingers: [.35, 1, .1] },
      L: { target: [.105, -.120, .255], pole: [1, -1, -.2], palm: [-.2, .1, 1], fingers: [.45, .85, .2] },
    },
    laugh: {
      R: { target: [-.045, -.125, .235], pole: [1, -.8, -.1], palm: [0, 0, -1], fingers: [-.6, .8, .1] },
      L: { target: [.150, -.205, .220], pole: [1, -.6, -.4], palm: [-.2, .8, .5], fingers: [.6, .1, .8] },
    },
    sadness: {
      R: { target: [-.055, -.275, .220], pole: [1, -.7, -.3], palm: [-.5, 0, -.8], fingers: [-.6, -.5, .4] },
      L: { target: [.015, -.335, .245], pole: [1, -.7, -.3], palm: [-.8, 0, -.4], fingers: [-.3, -.85, .3] },
    },
    fear: {
      R: { target: [-.025, -.100, .255], pole: [1, -1, -.2], palm: [0, .1, 1], fingers: [-.2, 1, .1] },
      L: { target: [-.040, -.175, .245], pole: [1, -1, -.2], palm: [-.2, 0, -1], fingers: [-.7, .7, .1] },
    },
    wave: {
      L: { target: [.120, -.275, .145], pole: [1, -.3, -.6], palm: [-1, .1, 0], fingers: [-.25, -.9, .35] },
    },
    smile: {
      L: { target: [.065, -.285, .205], pole: [1, -.6, -.4], palm: [-.3, .8, .4], fingers: [.3, -.2, 1] },
      R: { target: [.075, -.350, .100], pole: [1, -.3, -.6], palm: [-1, 0, .1], fingers: [.05, -1, .25] },
    },
    sleepy: {
      R: { target: [.015, -.015, .230], pole: [1, -1, -.1], palm: [-.3, 0, -.9], fingers: [-.25, 1, 0] },
      L: { target: [.055, -.350, .120], pole: [1, -.3, -.6], palm: [-1, 0, .1], fingers: [0, -1, .3] },
    },
    bow: {
      R: { target: [-.055, -.315, .205], pole: [1, -.5, -.4], palm: [-.2, 0, -1], fingers: [-.5, -.8, .2] },
      L: { target: [-.035, -.345, .195], pole: [1, -.5, -.4], palm: [-.2, 0, -1], fingers: [-.5, -.8, .2] },
    },
    wink: {
      R: {target: [0.065, 0.015, 0.22], pole: [1, -1, -0.15], palm: [0, 0, 1], fingers: [0.05, 1, 0]},
      L: {target: [0.015, -0.15, 0.065], pole: [1, -0.3, -0.35], palm: [-1, 0, -0.1], fingers: [-0.2, -0.8, 0.55]},
    },
    peace: {
      R: {target: [0.08, 0.065, 0.19], pole: [1, -1, -0.15], palm: [0.1, 0, 1], fingers: [0.28, 1, 0]},
      L: {target: [0.235, -0.245, 0.1], pole: [1, -0.4, -0.5], palm: [-0.2, 0.35, 0.9], fingers: [0.65, -0.7, 0.2]},
    },
    tsundere: {
      R: {target: [-0.12, -0.125, 0.245], pole: [1, -0.65, 0.05], palm: [0, 0.1, -1], fingers: [-0.95, 0.25, -0.2]},
      L: {target: [-0.125, -0.185, 0.205], pole: [1, -0.75, -0.05], palm: [0, 0.15, -1], fingers: [-0.95, 0.25, -0.2]},
    },
    proud: {
      R: {target: [0.017, -0.16, 0.06], pole: [1, -0.3, -0.35], palm: [-1, 0, -0.1], fingers: [-0.2, -0.8, 0.55]},
      L: {target: [0.015, -0.15, 0.065], pole: [1, -0.3, -0.35], palm: [-1, 0, -0.1], fingers: [-0.2, -0.8, 0.55]},
    },
    giggle: {
      R: {target: [-0.02, -0.018, 0.24], pole: [1, -1, -0.15], palm: [0.05, 0, -1], fingers: [-0.55, 0.83, 0]},
      L: {target: [0.105, -0.285, 0.155], pole: [1, -0.4, -0.5], palm: [-1, 0.1, 0.1], fingers: [-0.1, -1, 0.3]},
    },
    flustered: {
      R: {target: [0.06, 0.015, 0.235], pole: [1, -1, -0.15], palm: [-0.15, 0.1, 1], fingers: [-0.2, 1, 0.05]},
      L: {target: [0.035, -0.055, 0.25], pole: [1, -1, -0.15], palm: [-0.2, 0.1, 1], fingers: [0.15, 1, 0.05]},
    },
    shrug: {
      R: {target: [0.08, -0.085, 0.235], pole: [1, -1, -0.35], palm: [0, 1, 0.55], fingers: [0.65, 0.25, 0.7]},
      L: {target: [0.07, -0.065, 0.245], pole: [1, -1, -0.35], palm: [0, 1, 0.55], fingers: [0.65, 0.3, 0.65]},
    },
    salute: {
      R: {target: [0.085, 0.155, 0.185], pole: [1, -0.15, 0.1], palm: [-0.35, -0.85, 0.35], fingers: [-0.75, 0.55, -0.2]},
      L: {target: [0.015, -0.15, 0.065], pole: [1, -0.3, -0.35], palm: [-1, 0, -0.1], fingers: [-0.2, -0.8, 0.55]},
    },
    point_you: {
      R: {target: [0.07, -0.025, 0.3], pole: [1, -0.8, -0.1], palm: [0, -0.8, 0.6], fingers: [-0.2, 0.58, 0.79]},
      L: {target: [0.015, -0.15, 0.065], pole: [1, -0.3, -0.35], palm: [-1, 0, -0.1], fingers: [-0.2, -0.8, 0.55]},
    },
    pray: {
      R: {target: [-0.077, -0.125, 0.255], pole: [1, -1, 0.05], palm: [-1, 0, 0.1], fingers: [-0.04, 1, 0.12]},
      L: {target: [-0.077, -0.125, 0.255], pole: [1, -1, 0.05], palm: [-1, 0, 0.1], fingers: [-0.04, 1, 0.12]},
    },
    shock: {
      R: {target: [0.145, 0.035, 0.22], pole: [1, -1, -0.15], palm: [0, 0.1, 1], fingers: [0.35, 1, 0.05]},
      L: {target: [0.115, -0.01, 0.245], pole: [1, -1, -0.15], palm: [-0.1, 0.1, 1], fingers: [0.2, 1, 0.05]},
    },
    idle_hip: {
      // Left hand resting lightly on the hip, right arm relaxed at the side.
      L: {target: [0.02, -0.15, 0.07], pole: [1, -0.3, -0.35], palm: [-1, 0, -0.1], fingers: [-0.2, -0.8, 0.55]},
    },
    idle_clasp: {
      R: {target: [-0.05, -0.30, 0.20], pole: [1, -0.5, -0.4], palm: [-0.2, 0, -1], fingers: [-0.5, -0.8, 0.2]},
      L: {target: [-0.03, -0.31, 0.20], pole: [1, -0.5, -0.4], palm: [-0.2, 0, -1], fingers: [-0.5, -0.8, 0.2]},
    },
    yawn: {
      R: {target: [-0.005, -0.022, 0.245], pole: [1, -1, -0.15], palm: [0.05, 0, -1], fingers: [-0.7, 0.7, 0]},
      L: {target: [0.065, -0.365, 0.105], pole: [1, -0.3, -0.6], palm: [-1, 0, 0.1], fingers: [0, -1, 0.15]},
    },
  };
  const armAliases = {
    think: 'think', touched: 'touched', gentle: 'touched',
    explain: 'explain', cheer: 'cheer', excited: 'cheer',
    confident: 'confident', smirk: 'confident',
    shy: 'shy', embarrassed: 'embarrassed', pout: 'pout', curious: 'curious',
    anger: 'anger', anger_strong: 'anger', disgust: 'pout',
    surprise: 'surprise', laugh: 'laugh', joy: 'laugh',
    sadness: 'sadness', fear: 'fear', wave: 'wave',
    smile: 'smile', nod: 'smile', shake: 'smile', sleepy: 'sleepy', bow: 'bow',
    wink: 'wink', peace: 'peace', tsundere: 'tsundere', proud: 'proud', giggle: 'giggle', flustered: 'flustered', shrug: 'shrug', salute: 'salute', point_you: 'point_you', pray: 'pray', shock: 'shock', yawn: 'yawn',
  };

  const values = Object.fromEntries(Object.keys(morphNames).map((k) => [k, 0]));
  const springs = {};
  function spring(key, target, dt, frequency = 5) {
    let s = springs[key];
    if (!s) s = springs[key] = { value: 0, velocity: 0 };
    const delta = s.value - target;
    const temp = (s.velocity + frequency * delta) * dt;
    const decay = Math.exp(-frequency * dt);
    s.velocity = (s.velocity - frequency * temp) * decay;
    s.value = target + (delta + temp) * decay;
    return s.value;
  }

  // Analytic underdamped spring: zero initial velocity, gentle overshoot, settle.
  function animeSpring(key, target, dt, frequency = 9, damping = .64) {
    let s = springs[key];
    if (!s) s = springs[key] = { value: 0, velocity: 0 };
    const x = s.value - target, v = s.velocity;
    const a = damping * frequency;
    const wd = frequency * Math.sqrt(1 - damping * damping);
    const b = (v + a * x) / wd;
    const e = Math.exp(-a * dt), c = Math.cos(wd * dt), sn = Math.sin(wd * dt);
    const q = x * c + b * sn;
    s.value = target + e * q;
    s.velocity = e * (-a * q - x * wd * sn + b * wd * c);
    return s.value;
  }

  let time = 0;
  let nextBlink = rand(1.5, 3.5);
  let blinkStart = -1;
  let doubleBlink = false;
  let nextGaze = rand(.8, 2);
  let gazeX = 0, gazeY = 0;
  let volume = 0;
  let activeEmotion = 'neutral';
  let waveWeight = 0;
  let lastStateId = 0;
  let nextMicro = rand(2.2, 3.6);
  let idleRestSide = 1;
  let idleGlanceDir = -1;
  let idleSigh = 0;
  let saccadeX = 0, saccadeY = 0, nextSaccade = rand(.4, 1.1);
  const gazeTrail = [];
  let microStart = -1;
  let microDuration = 4;
  let microKind = -1;
  let microWeight = 0;
  let microFade = 0;
  let nextAccent = 0;
  let averageVolume = 0;
  let accentPulse = 0;
  let talkTime = 0;
  let lastAudible = -10;
  let gestureEnergy = 0;
  let lastArmWeights = {};

  // Alive anime idle behaviours. Angles in degrees; face = additive morph targets.
  const microPoses = [
    { name: 'warm', pitch: -3.5, turn: 3, tilt: 8.5, lean: 1.2, chest: -2.5, hip: 1.5, smile: .8,
      blush: .45, arm: 'smile', armW: .55, face: { up: .8, smileBrow: .75, gentle: .3, laugh: .12 } },
    { name: 'glance', pitch: -1, turn: 0, tilt: -3, lean: -.4, chest: 0, hip: -1.5, smile: .2,
      blush: .15, arm: null, armW: 0, face: { browUp: .6, surprise: .25, browUpL: .25 } },
    { name: 'sassy', pitch: -2, turn: -6, tilt: 7, lean: -1.5, chest: -1.5, hip: 5.5, smile: .3,
      blush: .25, arm: 'idle_hip', armW: .9, face: { smirk: .8, up: .5, browUpL: .6, half: .25, smileBrow: .3 } },
    { name: 'daydream', pitch: 2, turn: 8, tilt: 9, lean: 1, chest: 1, hip: -2, smile: .1,
      blush: .2, arm: 'think', armW: .85, face: { half: .5, troubled: .3, narrow: .4, browUpL: .55, gentle: .3 } },
    { name: 'breath', pitch: 1.5, turn: -2, tilt: -4, lean: .5, chest: -1, hip: 1, smile: .4,
      blush: .3, arm: 'idle_clasp', armW: .8, face: { gentle: .75, smileBrow: .65, up: .7, outerDown: .2 } },
    { name: 'pout', pitch: -2, turn: -14, tilt: 6, lean: -1.5, chest: -1, hip: 3, smile: 0,
      blush: .4, arm: 'pout', armW: .6, face: { puff: .6, puffMouth: .3, down: .6, half: .55, angryBrow: .45 } },
  ];

  const rootQ = new THREE.Quaternion();
  const parentQ = new THREE.Quaternion();
  const inverseQ = new THREE.Quaternion();
  const deltaQ = new THREE.Quaternion();
  const tempQ = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const identity = new THREE.Quaternion();

  function restore() {
    for (const [bone, s] of saved) {
      if (s.applied) {
        bone.quaternion.copy(s.base);
        if (s.basePosition) bone.position.copy(s.basePosition);
        s.applied = false;
      }
    }
  }

  // Apply a rotation expressed in root space, independent of each bone's
  // imported local axes. Parents are always processed before their children.
  function rotateRoot(name, delta) {
    const bone = bones[name];
    if (!bone || !bone.parent) return;
    bone.parent.getWorldQuaternion(parentQ);
    root.getWorldQuaternion(rootQ);
    // local' = inverse(parent) * root * delta * inverse(root) * parent * local
    tempQ.copy(parentQ).invert().multiply(rootQ);
    inverseQ.copy(tempQ).invert();
    deltaQ.copy(tempQ).multiply(delta).multiply(inverseQ);
    bone.quaternion.premultiply(deltaQ).normalize();
    bone.updateMatrixWorld(true);
  }
  const rotation = new THREE.Quaternion();
  function rotate(name, pitch = 0, yaw = 0, roll = 0) {
    if (Math.abs(pitch) + Math.abs(yaw) + Math.abs(roll) < 1e-6) return;
    euler.set(pitch * D, yaw * D, roll * D, 'YXZ');
    rotation.setFromEuler(euler);
    rotateRoot(name, rotation);
  }

  const posA = new THREE.Vector3();
  const posB = new THREE.Vector3();
  const targetV = new THREE.Vector3();
  const aimQ = new THREE.Quaternion();
  const partialQ = new THREE.Quaternion();

  function aim(name, child, direction, weight) {
    const bone = bones[name];
    if (!bone || !child || weight <= .00001) return;
    bone.updateWorldMatrix(true, false);
    child.updateWorldMatrix(true, false);
    bone.getWorldPosition(posA);
    child.getWorldPosition(posB);
    posB.sub(posA);
    if (posB.lengthSq() < 1e-12) return;
    posB.normalize();
    root.getWorldQuaternion(rootQ);
    targetV.copy(direction).normalize().applyQuaternion(rootQ);
    aimQ.setFromUnitVectors(posB, targetV);
    partialQ.copy(identity).slerp(aimQ, clamp(weight));
    // Convert the world-space delta into root space.
    inverseQ.copy(rootQ).invert();
    const localRootDelta = inverseQ.clone().multiply(partialQ).multiply(rootQ);
    rotateRoot(name, localRootDelta);
  }

  // Orient both the finger direction and the actual palm side of each hand.
  function handBasis(along, palm) {
    const y = along.clone().normalize();
    const z = palm.clone().addScaledVector(y, -palm.dot(y));
    if (z.lengthSq() < 1e-8) {
      z.set(0, 0, 1).addScaledVector(y, -y.z);
      if (z.lengthSq() < 1e-8) z.set(1, 0, 0).addScaledVector(y, -y.x);
    }
    z.normalize();
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }
  function orientHand(side, fingers, palm, weight) {
    const h = handBones[side];
    const wrist = bones[h.wrist];
    const rig = fingerRigs[side];
    if (!wrist || !h.middle || !rig || weight <= .0001) return;
    wrist.updateWorldMatrix(true, true);
    const wp = wrist.getWorldPosition(new THREE.Vector3());
    const along = h.middle.getWorldPosition(new THREE.Vector3()).sub(wp).normalize();
    const wq = wrist.getWorldQuaternion(new THREE.Quaternion());
    const normal = rig.palm.clone().applyQuaternion(wq);
    root.getWorldQuaternion(rootQ);
    const desiredAlong = fingers.clone().normalize().applyQuaternion(rootQ);
    const desiredPalm = palm.clone().normalize().applyQuaternion(rootQ);

    // Share axial rotation with the forearm twist bone to reduce wrist pinching.
    const twist = bones[h.twist];
    if (twist) {
      const a = normal.clone().addScaledVector(along, -normal.dot(along)).normalize();
      const b = desiredPalm.clone().addScaledVector(along, -desiredPalm.dot(along));
      if (b.lengthSq() > .001) {
        b.normalize();
        const angle = Math.atan2(new THREE.Vector3().crossVectors(a, b).dot(along), a.dot(b));
        const q = new THREE.Quaternion().setFromAxisAngle(along, clamp(angle, -1.6, 1.6) * .55 * clamp(weight));
        rotateRoot(h.twist, rootQ.clone().invert().multiply(q).multiply(rootQ));
      }
    }
    wrist.updateWorldMatrix(true, true);
    const currentAlong = h.middle.getWorldPosition(new THREE.Vector3())
      .sub(wrist.getWorldPosition(new THREE.Vector3())).normalize();
    const currentPalm = rig.palm.clone().applyQuaternion(wrist.getWorldQuaternion(new THREE.Quaternion()));
    const current = handBasis(currentAlong, currentPalm);
    const desired = handBasis(desiredAlong, desiredPalm);
    const delta = desired.multiply(current.invert());
    const blended = new THREE.Quaternion().slerp(delta, clamp(weight));
    root.getWorldQuaternion(rootQ);
    rotateRoot(h.wrist, rootQ.clone().invert().multiply(blended).multiply(rootQ));
  }

  function audioVolume(state) {
    if (!state || !state.element || state.endAt !== null || !state.payload) return 0;
    const el = state.element;
    if (el.paused || el.ended) return 0;
    const p = state.payload;
    const f = el.currentTime * 1000 / p.sliceLength;
    const i = Math.floor(f);
    if (i < 0 || i >= p.volumes.length) return 0;
    const a = Number(p.volumes[i]) || 0;
    const b = Number(p.volumes[Math.min(i + 1, p.volumes.length - 1)]) || 0;
    return clamp(lerp(a, b, f - i));
  }

  function update(rawDt) {
    // Exact spring integration remains stable across slower frames.
    const dt = clamp(rawDt || 0, 0, 1);
    time += dt;
    motionBridge.tick();
    const t = performance.now();
    const state = motionBridge.current;
    let active = false;
    if (state) {
      active = state.endAt === null || t - state.endAt < state.hold;
    }
    const emotion = active ? state.emotion : 'neutral';
    activeEmotion = emotion;
    const elapsed = state ? Math.max(0, (t - state.gestureStart) / 1000) : 0;
    if (state && state.id !== lastStateId) lastStateId = state.id;

    const speaking = Boolean(state && state.element && state.endAt === null &&
      !state.element.paused && !state.element.ended);
    const rawVolume = audioVolume(state);
    volume += (rawVolume - volume) * (1 - Math.exp(-dt * (rawVolume > volume ? 28 : 18)));
    const speech = spring('speech', speaking ? 1 : 0, dt, 5);

    // Occasional idle variations; interrupt smoothly when a conversation starts.
    const freeIdle = !speaking && !active;
    if (microStart < 0 && time >= nextMicro && freeIdle) {
      microStart = time;
      microDuration = rand(3.2, 5.0);
      let pick = Math.floor(Math.random() * microPoses.length);
      if (pick === microKind) pick = (pick + 1 + Math.floor(Math.random() * (microPoses.length - 1))) % microPoses.length;
      microKind = pick;
      idleGlanceDir = Math.random() < .6 ? -1 : 1;
      microFade = 1;
    }
    let microEnvelope = 0;
    if (microStart >= 0) {
      const m = time - microStart;
      if (m >= microDuration) {
        microStart = -1;
        // Rest in a (possibly mirrored) relaxed stance, then pick the next behaviour after 4-7 s.
        nextMicro = time + rand(4, 7);
        if (Math.random() < .5) idleRestSide *= -1;
      } else {
        microEnvelope = smooth(m / 1.05) * smooth((microDuration - m) / 1.15);
      }
    }
    // Yield quickly and smoothly as soon as a chat expression / pose or speech arrives.
    if (!freeIdle) {
      microFade += (0 - microFade) * (1 - Math.exp(-dt * 7));
      if (microStart >= 0 && microFade < .05) { microStart = -1; nextMicro = time + rand(4, 7); }
    } else if (microStart < 0) microFade += (1 - microFade) * (1 - Math.exp(-dt * 4));
    microWeight = microEnvelope * microFade;
    const micro = microKind >= 0 ? microPoses[microKind] : microPoses[0];
    const mw = microWeight;

    averageVolume += (rawVolume - averageVolume) * (1 - Math.exp(-dt * 2.2));
    accentPulse *= Math.exp(-dt * 4.5);
    if (speaking && time >= nextAccent && rawVolume > .12 && rawVolume > averageVolume * 1.08) {
      accentPulse = Math.min(1, .45 + rawVolume * .8);
      nextAccent = time + rand(.48, .95);
    }
    if (speaking) talkTime += dt;

    // Facial targets.
    const target = Object.fromEntries(Object.keys(morphNames).map((k) => [k, 0]));
    Object.assign(target, faces[emotion] || faces.neutral);

    if (mw > 0 && micro.face) {
      let faceW = mw;
      if (micro.name === 'glance') {
        // Curious while looking away, then a cute tiny smile once she looks back at the user.
        const back = smooth((time - microStart - microDuration * .55) / .6);
        faceW = mw;
        target.up += .55 * back * mw;
        target.smileBrow += .5 * back * mw;
      }
      if (micro.name === 'pout') {
        // Soften the pout toward the end of the behaviour.
        faceW = mw * (1 - .7 * smooth((time - microStart - microDuration * .6) / (microDuration * .35)));
      }
      for (const [k, v] of Object.entries(micro.face)) target[k] = Math.min(1, (target[k] || 0) + v * faceW);
      if (micro.name === 'sassy' && time - microStart > microDuration * .35 && time - microStart < microDuration * .62) {
        const w = time - microStart - microDuration * .35;
        target.wink = Math.max(target.wink || 0, .9 * smooth(w / .12) * (1 - smooth((w - .5) / .3)));
      }
    }

    // Keep the laugh readable, with a lively rhythmic mouth movement.
    const laughBurst = emotion === 'laugh'
      ? 1 - .20 * smooth((elapsed - 4.5) / 1.5) : 0;
    const chuckle = .5 - .5 * Math.cos(elapsed * Math.PI * 2 * 3.1);
    if (emotion === 'laugh') {
      target.laugh = lerp(.85, 1, laughBurst);
      target.wa = .78 + .12 * chuckle;
    }
    if (emotion === 'giggle') target.wa = .48 + .25 * chuckle;
    if (emotion === 'yawn') {
      const yawnOpen = .72 + .28 * (.5 - .5 * Math.cos(Math.min(elapsed, 5) * Math.PI / 2.5));
      target.o *= yawnOpen;
      target.a *= yawnOpen;
    }
    if (freeIdle && winkStart < 0 && time >= nextWink) {
      winkStart = time;
      nextWink = time + rand(8, 13);
    }
    if (winkStart >= 0) {
      const w = time - winkStart;
      if (w > .85 || !freeIdle) winkStart = -1;
      else {
        const envelope = smooth(w / .12) * (1 - smooth((w - .55) / .30));
        target.wink = .95 * envelope;
        target.up = Math.max(target.up, .75 * envelope);
        target.smileBrow = Math.max(target.smileBrow, .65 * envelope);
      }
    }
    if (speaking) {
      const peak = clamp(accentPulse * .8 + volume * .65);
      if (!['anger', 'anger_strong', 'sadness', 'pout', 'sleepy', 'shy', 'embarrassed', 'tsundere', 'flustered', 'yawn', 'point_you'].includes(emotion)) {
        target.browUp = Math.max(target.browUp, .55 * peak);
      } else if (['sadness', 'shy', 'embarrassed'].includes(emotion)) {
        target.troubled = Math.min(1, target.troubled + .15 * peak);
      }
    }

    const smileAmount = clamp(Math.max(values.up, values.laugh));
    const mouthTarget = { a: 0, i: 0, u: 0, e: 0, o: 0 };
    if (speaking && volume > .025) {
      const p = state.payload;
      const list = p.vowels;
      let phase;
      if (list.length) {
        const duration = Number.isFinite(state.element.duration) && state.element.duration > 0
          ? state.element.duration : p.volumes.length * p.sliceLength / 1000;
        phase = duration > 0 ? clamp(state.element.currentTime / duration) * list.length : 0;
      } else {
        phase = elapsed * 7;
      }
      const idx = Math.floor(phase);
      const fraction = smooth(phase - idx);
      const fallback = ['a', 'e', 'i', 'o', 'u', 'a', 'e'];
      const get = (n) => list.length ? list[Math.min(n, list.length - 1)] : fallback[n % fallback.length];
      const openness = Math.min(1, Math.pow(clamp((volume - .025) / .70), .65)) * .98 * (1 - .08 * smileAmount);
      const rhythm = .88 + .12 * Math.sin(state.element.currentTime * Math.PI * 2 * 4.6);
      const currentVowel = get(idx);
      let nextVowel = get(idx + 1);
      // Repeated written vowels still form separate syllables in natural speech.
      if (nextVowel === currentVowel) {
        const alternatives = { a: 'e', e: 'i', i: 'e', o: 'u', u: 'o' };
        nextVowel = alternatives[currentVowel];
      }
      mouthTarget[currentVowel] += openness * rhythm * (1 - fraction);
      mouthTarget[nextVowel] += openness * rhythm * fraction;
      // Narrow vowels naturally open the jaw less than an open "a".
      mouthTarget.i *= .85;
      mouthTarget.u *= .90;
      mouthTarget.e *= .95;
    }
    if (speaking) {
      const speakingMouth = clamp(volume * 8);
      for (const k of [...vowels, 'wa', 'a2', 'closed', 'narrow', 'wide', 'cat',
        'puffMouth', 'tongue', 'smirk', 'smirk2', 'smirk3']) {
        target[k] *= 1 - speakingMouth;
      }
      for (const k of [...vowels, 'wa', 'a2']) target[k] *= .45;
      for (const k of vowels) target[k] += mouthTarget[k];
      for (const k of ['up', 'down']) target[k] *= 1 - .25 * speakingMouth;
      if (emotion === 'fear' && volume > .025) target.wide = Math.max(target.wide, .08);
    }

    for (const key of Object.keys(morphNames)) {
      if (key === 'blink') continue;
      const goal = target[key] || 0;
      const isMouth = vowels.includes(key) || key === 'wa' || key === 'a2';
      let rate;
      if (isMouth) rate = goal > values[key] ? 30 : 20;
      else rate = goal > values[key] ? 14 : 7;
      values[key] += (goal - values[key]) * (1 - Math.exp(-rate * dt));
      if (Math.abs(values[key]) < .0001) values[key] = 0;
    }
    const openMouthKeys = [...vowels, 'wa', 'a2'];
    const mouthSum = openMouthKeys.reduce((sum, k) => sum + values[k], 0);
    if (mouthSum > 1.0) {
      const scale = 1.0 / mouthSum;
      for (const k of openMouthKeys) values[k] *= scale;
    }

    // Natural blink: short closure and a slightly slower reopening.
    if (blinkStart < 0 && time >= nextBlink) {
      blinkStart = time;
      doubleBlink = Math.random() < .22;
    }
    let blink = 0;
    if (blinkStart >= 0) {
      const b = (time - blinkStart) / .14;
      if (b < 1) {
        blink = b < .42 ? smooth(b / .42) : 1 - smooth((b - .42) / .58);
      } else if (doubleBlink && b < 1.9) {
        blink = 0;
      } else if (doubleBlink && b < 2.9) {
        const c = b - 1.9;
        blink = c < .42 ? smooth(c / .42) : 1 - smooth((c - .42) / .58);
      } else {
        blinkStart = -1;
        nextBlink = time + rand(2.2, 4.8);
      }
    }
    values.blink = blink * (1 - smooth(values.laugh / .35));
    sleepyBlink += ((emotion === 'sleepy' ? .55 : emotion === 'yawn' ? .62 : 0) - sleepyBlink) * (1 - Math.exp(-dt * 8));

    for (const { mesh, bindings } of meshes) {
      for (const [key, index, initial] of bindings) {
        let value = key === 'blink' ? Math.max(values.blink, sleepyBlink) : values[key];
        if (key === 'wink' || key === 'winkR') value *= 1 - values.blink;
        mesh.morphTargetInfluences[index] = clamp(Math.max(initial, value));
      }
    }
    const blushGoal = Math.max(blushLevels[emotion] || 0, freeIdle ? .12 + ((micro.blush || .2) - .12) * mw : 0);
    blush += (blushGoal - blush) * (1 - Math.exp(-dt * (blushGoal > blush ? 9 : 4)));
    for (const uniform of blushUniforms) uniform.value = blush;

    // Capture the untouched Idle pose before layering procedural motion.
    for (const [bone, s] of saved) {
      s.base.copy(bone.quaternion);
      if (s.basePosition) s.basePosition.copy(bone.position);
      s.applied = true;
    }
    root.updateMatrixWorld(true);
    const torsoBone = bones['上半身2'] || bones['上半身'];
    const torsoBefore = torsoBone
      ? root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(torsoBone.getWorldQuaternion(new THREE.Quaternion()))
      : new THREE.Quaternion();

    const pose = postures[emotion] || postures.neutral;
    const chest = animeSpring('chest', pose.chest || 0, dt, 8.5, .68);
    const lean = animeSpring('lean', pose.lean || 0, dt, 8.0, .68);
    const shoulderLean = animeSpring('shoulderLean', lean, dt, 11, .72);
    const tuck = animeSpring('tuck', pose.tuck || 0, dt, 8.0, .7);
    const pitch = animeSpring('pitch', animeSpring('pitchLead', pose.pitch || 0, dt, 12, .8), dt, 8, .65);
    const turn = animeSpring('turn', animeSpring('turnLead', pose.turn || 0, dt, 12, .8), dt, 8, .65);
    const tilt = animeSpring('tilt', animeSpring('tiltLead', pose.tilt || 0, dt, 12, .8), dt, 8, .65);
    const bodyYawGoal = emotion === 'neutral' ? 0 : Number.isFinite(pose.yaw) ? pose.yaw :
      (['pout', 'smirk', 'shy', 'sadness', 'explain', 'anger'].includes(emotion) ? -7 : 7);
    const bodyYaw = animeSpring('bodyYaw', bodyYawGoal, dt, 7.5, .7);
    const laughW = spring('laughW', emotion === 'laugh' ? laughBurst : 0, dt, 5);

    // Brief glances away, followed by a longer return to eye contact.
    if (time >= nextGaze) {
      if (gazeX !== 0 || gazeY !== 0) {
        gazeX = 0;
        gazeY = 0;
        nextGaze = time + (speaking ? rand(1.8, 3.6) : rand(1.6, 3.4));
      } else {
        const side = Math.random() < .5 ? -1 : 1;
        gazeX = side * rand(.3, .62);
        gazeY = speaking ? rand(.02, .32) : rand(-.18, .32);
        nextGaze = time + rand(.45, 1.05);
      }
    }
    if (time >= nextSaccade) {
      saccadeX = rand(-.16, .16); saccadeY = rand(-.09, .09);
      nextSaccade = time + rand(.35, 1.3);
    }
    let behaviorGazeX = 0, behaviorGazeY = 0;
    if (mw > 0 && micro.name) {
      const m = time - microStart;
      if (micro.name === 'glance') {
        const away = smooth(m / .35) * (1 - smooth((m - microDuration * .5) / .45));
        behaviorGazeX = idleGlanceDir * .95 * away; behaviorGazeY = .45 * away;
      } else if (micro.name === 'daydream') {
        behaviorGazeX = .7; behaviorGazeY = .5;
      } else if (micro.name === 'pout') {
        behaviorGazeX = -.55 * (1 - smooth((m - microDuration * .6) / .8)); behaviorGazeY = .1;
      } else if (micro.name === 'sassy') {
        behaviorGazeX = .25;
      } else if (micro.name === 'warm') {
        behaviorGazeY = -.05;
      }
      behaviorGazeX *= mw; behaviorGazeY *= mw;
    }
    const idleGaze = freeIdle ? 1 : 0;
    const gx = spring('gazeX', gazeX * (emotion === 'neutral' ? 1 : .45) + (pose.gazeX || 0) + behaviorGazeX + saccadeX * idleGaze, dt, 16);
    const gy = spring('gazeY', gazeY * (emotion === 'neutral' ? 1 : .45) + (pose.gazeY || 0) + behaviorGazeY + saccadeY * idleGaze, dt, 16);
    // Head follows the eyes ~150 ms later.
    gazeTrail.push({ t: time, x: gx, y: gy });
    while (gazeTrail.length > 2 && gazeTrail[1].t < time - .15) gazeTrail.shift();
    const lagged = gazeTrail[0];
    const headLagX = freeIdle ? lagged.x : gx, headLagY = freeIdle ? lagged.y : gy;

    if (mocap) {
      mocap.update(dt, { emotion, active, speaking, volume, state });
      if (mocap.isDrivingBody()) {
        // Layer eye bone glances and subtle speech-rhythm head accent on top of real human mocap!
        const gazeLimitX = clamp(gx, -1.15, 1.15), gazeLimitY = clamp(gy, -1, 1);
        rotate('両目', -gazeLimitY * 3.5, gazeLimitX * 6, 0);
        rotate('左目', -gazeLimitY * 3.5, gazeLimitX * 6, 0);
        rotate('右目', -gazeLimitY * 3.5, gazeLimitX * 6, 0);
        if (speaking && volume > 0.02) {
          const spAccent = spring('mocapSpeechAccent', volume * 3.2, dt, 10);
          rotate('頭', spAccent * Math.sin(talkTime * 4.2), spAccent * 0.6 * Math.sin(talkTime * 2.1), spAccent * 0.7 * Math.sin(talkTime * 2.7));
        }
        return;
      }
    }

    // Smooth gesture envelopes with zero velocity at both ends.
    let nod = 0, neckNod = 0, shake = 0, neckShake = 0;
    if (state && (state.emotion === 'nod' || state.emotion === 'shake')) {
      const duration = state.emotion === 'nod' ? 1.65 : 1.8;
      const envelope = (x) => x <= 0 || x >= duration ? 0 :
        smooth(x / .22) * smooth((duration - x) / .35);
      if (state.emotion === 'nod') {
        const n = (x) => envelope(x) * (5.5 * (.5 - .5 * Math.cos(x / duration * Math.PI * 4)));
        nod = n(elapsed);
        neckNod = n(elapsed - .06);
      } else {
        const n = (x) => envelope(x) * 10 * Math.sin(x / duration * Math.PI * 4);
        shake = n(elapsed);
        neckShake = n(elapsed - .06);
      }
    }
    const nodS = spring('nod', nod, dt, 16);
    const neckNodS = spring('neckNod', neckNod, dt, 16);
    const shakeS = spring('shake', shake, dt, 16);
    const neckShakeS = spring('neckShake', neckShake, dt, 16);

    const restW = spring('idleRest', freeIdle ? 1 : 0, dt, 2.2);
    const restSide = spring('idleRestSide', idleRestSide, dt, 1.6);
    // Slow, slightly irregular breathing (two incommensurate rates, soft exhale).
    const breathRaw = Math.sin(time * Math.PI * 2 / 3.8) * .8 + Math.sin(time * Math.PI * 2 / 5.3 + 1.1) * .2;
    let sigh = 0;
    if (mw > 0 && micro.name === 'breath') {
      const m = (time - microStart) / microDuration;
      sigh = Math.sin(Math.PI * clamp(m)) * mw;
    }
    idleSigh = sigh;
    const breath = breathRaw + sigh * .9;
    const breathLag = Math.sin(time * Math.PI * 2 / 3.6 - .35);
    const sway = (.82 * Math.sin(time * Math.PI * 2 / 7.5) + .18 * Math.sin(time * .37 + 1.4)) * (1 - .55 * restW);
    const drift = .6 * Math.sin(time * .47 + .8) + .4 * Math.sin(time * .83 + 2.1);
    const giggleW = spring('giggleW', emotion === 'giggle' ? .65 : 0, dt, 6);
    const laughPulse = (laughW + giggleW) * Math.sin(elapsed * Math.PI * 2 * 3.1);
    const flusterW = spring('flusterW', emotion === 'flustered' || emotion === 'shock' ? 1 : 0, dt, 8);
    const flusterPulse = flusterW * Math.sin(elapsed * Math.PI * 2 * 5.2) * (.45 + .55 * Math.exp(-elapsed * .35));
    const talk = speech * volume;
    const accent = spring('accent', speaking ? accentPulse : 0, dt, 8);

    // Gentle waist motion, with the lower branches restored to preserve planted feet.
    const hip = animeSpring('hip', (pose.lean || 0) * .65 + (emotion === 'neutral' ? .8 : 0), dt, 7, .72);
    // Contrapposto: weight on one leg, hips pushed to the opposite side.
    const idleHip = restW * (3.6 * restSide + (micro.hip || 0) * mw * (micro.name === 'sassy' ? restSide : 1));
    const hipShift = hip + 1.65 * sway + idleHip;
    if (bones['腰']) {
      bones['腰'].updateMatrixWorld(true);
      const lowerWorld = lowerBranches.map((c) => c.matrixWorld.clone());
      rotate('腰', 0, 1.5 * Math.sin(time * Math.PI * 2 / 7.5 + .5) - bodyYaw * .2, hipShift);
      const inv = bones['腰'].matrixWorld.clone().invert();
      lowerBranches.forEach((c, i) => {
        const local = inv.clone().multiply(lowerWorld[i]);
        const scale = new THREE.Vector3();
        local.decompose(c.position, c.quaternion, scale);
        c.updateMatrixWorld(true);
      });
      // Move the skirt/pelvis subtly while leaving both leg chains planted.
      if (bones['下半身'] && hipLegs.length === 2) {
        const legWorld = hipLegs.map((c) => c.matrixWorld.clone());
        rotate('下半身', 0, bodyYaw * -.18, hipShift * .65);
        const hipInv = bones['下半身'].matrixWorld.clone().invert();
        hipLegs.forEach((c, i) => {
          const local = hipInv.clone().multiply(legWorld[i]);
          local.decompose(c.position, c.quaternion, new THREE.Vector3());
          c.updateMatrixWorld(true);
        });
      }
    }

    const sleepyW = spring('sleepyBody', emotion === 'sleepy' ? 1 : 0, dt, 3);
    const phrase = Math.sin(talkTime * 1.65);
    rotate('上半身', chest * .35 + laughPulse * 1.0 + .45 * Math.sin(time * .71),
      bodyYaw * .55 + drift * 2.0 + speech * 2.2 * phrase,
      -hipShift + sway * 1.8 + lean * .55 + micro.lean * mw - idleHip * .35);
    rotate('上半身', 0, restW * -3.5 * restSide, 0);
    rotate('上半身1', -1.15 * breath + .3 * Math.sin(time * 1.13), bodyYaw * .2, -.65 * sway);
    rotate('上半身2',
      chest * .65 - 1.65 * breath + laughPulse * 2.0 + talk * 1.4 * Math.sin(time * 2.1) + (micro.chest || 0) * mw,
      bodyYaw * .25 + 1.2 * Math.sin(time * .43 + 2) + speech * 2.5 * Math.sin(talkTime * 1.65 - .5),
      sway * .35 + lean * .45 + micro.lean * .7 * mw + speech * 1.8 * Math.sin(talkTime * 1.3));

    const idleAmount = spring('idleHeadAmount', freeIdle ? 1 : .25, dt, 3);
    const headPitch = pitch + nodS * .85 + laughPulse * 2.8 +
      accent * 4.5 + speech * (1.5 * Math.sin(talkTime * 3.0 + .4) + 1.8 * volume * Math.sin(talkTime * 5.2)) +
      1.3 * Math.sin(time * .72) + .5 * Math.sin(time * 1.21 + .3) + micro.pitch * mw;
    const headTurn = turn + shakeS * .85 + drift * (2.0 + 2.5 * idleAmount) * (1 - .5 * restW) + (freeIdle ? headLagX * 3.2 : gx * 2.0) +
      (micro.name === 'glance' ? idleGlanceDir * 12 * smooth((time - microStart - .15) / .6) * (1 - smooth((time - microStart - microDuration * .5) / .6)) * mw : 0) +
      speech * 3.5 * Math.sin(talkTime * 1.15 + 1) + micro.turn * mw;
    const headTilt = tilt - shoulderLean * .45 - sway * .8 +
      (2.0 + 2.5 * idleAmount) * (1 - .5 * restW) * Math.sin(time * .53 + 1) + restW * 3.2 * restSide +
      (micro.name === 'glance' ? -3 * mw : 0) - headLagY * 1.2 * restW +
      .8 * Math.sin(time * 1.07) + speech * 4.0 * Math.sin(talkTime * 1.65 - .7) +
      micro.tilt * mw + sleepyW * 4.0 * Math.sin(time * .8) + laughPulse * 1.5;
    const followPitch = animeSpring('headFollowPitch', headPitch, dt, 12, .76);
    const followTurn = animeSpring('headFollowTurn', headTurn, dt, 11, .76);
    const followTilt = animeSpring('headFollowTilt', headTilt, dt, 11, .76);

    rotate('首', pitch * .15 + micro.pitch * mw * .2 + neckNodS * .35 + accent * .6,
      turn * .15 + micro.turn * mw * .2 + neckShakeS * .35 - bodyYaw * .25,
      tilt * .10 + micro.tilt * mw * .2);
    rotate('頭', followPitch * .85, followTurn * .85, followTilt * .90);

    // Shoulders counterbalance the torso and trail it slightly.
    const shoulderL = 1.8 * breathLag + laughPulse * 2.5 + tuck * 2.2 +
      .5 * Math.sin(time * .67) - shoulderLean * .65;
    const shoulderR = 1.8 * Math.sin(time * Math.PI * 2 / 3.6 - .65) +
      laughW * 2.5 * Math.sin(elapsed * Math.PI * 2 * 3.1 - .5) + tuck * 1.8 +
      .5 * Math.sin(time * .61 + 1.5) + shoulderLean * .65;
    rotate('上半身2', 0, flusterPulse * 1.4, flusterPulse * .8);
    rotate('左肩', 0, -tuck * 1.5, shoulderL - restW * 2.6 * restSide - idleSigh * 1.5);
    rotate('右肩', 0, tuck * 1.5, -shoulderR - restW * 2.6 * restSide - idleSigh * 1.5);

    // The iris meshes are weighted to the children of the individual eye bones.
    const gazeLimitX = clamp(gx, -1.15, 1.15), gazeLimitY = clamp(gy, -1, 1);
    rotate('両目', -gazeLimitY * 3.5, gazeLimitX * 6, 0);
    rotate('左目', -gazeLimitY * 3.5, gazeLimitX * 6, 0);
    rotate('右目', -gazeLimitY * 3.5, gazeLimitX * 6, 0);

    let bowTarget = 0;
    if (state && state.emotion === 'bow') {
      const x = elapsed;
      bowTarget = smooth(x / .95) * (1 - smooth((x - 2.05) / 1.15));
      if (state.endAt !== null && state.hold === 0 && !state.manual) bowTarget = 0;
    }
    const bowW = spring('bow', bowTarget, dt, 12);
    rotate('上半身', 7 * bowW, 0, 0);
    rotate('上半身1', 4 * bowW, 0, 0);
    rotate('上半身2', 3 * bowW, 0, 0);
    rotate('首', 2 * bowW, 0, 0);
    rotate('頭', 3 * bowW, 0, 0);

    const cheerW = spring('cheerBody', active && (emotion === 'cheer' || emotion === 'excited')
      ? smooth(elapsed / .45) : 0, dt, 6);
    const bounce = cheerW * (.5 - .5 * Math.cos(elapsed * Math.PI * 2 * 1.6));
    rotate('上半身1', -2.2 * bounce, 1.5 * cheerW * Math.sin(elapsed * 3.2), 2.0 * cheerW * Math.sin(elapsed * Math.PI * 1.6));
    rotate('左肩', 0, 0, 1.8 * bounce);
    rotate('右肩', 0, 0, -3.5 * cheerW - 1.8 * bounce);

    // Relaxed, out-of-phase arm motion. Arms only swing outward and forward.
    for (const [side, sign, phase, hand] of [
      ['左', 1, .4, micro.handL || 0], ['右', -1, 2.3, micro.handR || 0],
    ]) {
      const calm = 1 - .6 * restW;
      const outward = 4.0 + (2.5 * Math.sin(time * .79 + phase) + .8 * Math.sin(time * 1.31 + phase * 2)) * calm + restW * (side === '左' ? 1.5 : -1.0) * restSide;
      const forward = 3.5 + (3.0 * Math.sin(time * .63 + phase + 1.2) + hand * 6 * mw) * calm + restW * (side === '左' ? 2.5 : 1.0);
      rotate(side + '腕', -forward, 0, sign * outward);
      const elbow = 10 + (6 * Math.sin(time * .91 + phase + 1.0) + hand * 14 * mw) * calm + restW * (side === '左' ? 7 : 4);
      rotate(side + 'ひじ', -elbow, 0, sign * (1.2 + 1.0 * Math.sin(time * .57 + phase)));
      rotate(side + '手首', 4.0 * Math.sin(time * 1.03 + phase - .2),
        2.5 * Math.sin(time * .59 + phase), sign * 3.5 * Math.sin(time * .81 + phase + .8));
    }

    // Blended arm gestures. All targets stay in front of the torso or outside it.
    let explicitArm = active ? (armAliases[emotion] || null) : null;
    let explicitEnvelope = 0;
    if (explicitArm && state) {
      explicitEnvelope = smooth(elapsed / .48);
      if (state.manual) {
        const dur = state.duration / 1000;
        explicitEnvelope *= 1 - smooth((elapsed - Math.max(.9, dur - .95)) / .95);
      } else {
        // Longer replies release into conversational gestures after the main pose.
        explicitEnvelope *= 1 - smooth((elapsed - 5.5) / 1.2);
      }
      if (state.endAt !== null && state.hold === 0 && !state.manual) explicitEnvelope = 0;
    }

    const audible = speaking && rawVolume > .035;
    if (audible) lastAudible = time;
    const phraseActive = speaking && time - lastAudible < .38;
    const energyGoal = phraseActive ? .90 + .10 * clamp(averageVolume * 2.2) : 0;
    gestureEnergy += (energyGoal - gestureEnergy) *
      (1 - Math.exp(-dt * (energyGoal > gestureEnergy ? 3.2 : 2.6)));

    const cycleIndex = Math.floor(talkTime / 2.6) % 3;
    const cyclePose = ['talkR', 'talkL', 'explain'][cycleIndex];
    const quietEmotions = ['sadness', 'anger', 'anger_strong', 'disgust', 'fear', 'sleepy', 'bow'];
    const conversationAllowed = emotion !== 'wave' && emotion !== 'bow';
    const conversationScale = conversationAllowed ? (quietEmotions.includes(emotion) ? .35 : 1) : 0;

    const armWeights = {};
    let explicitSum = 0;
    for (const name of Object.keys(armPoses)) {
      const goal = explicitArm === name ? explicitEnvelope : 0;
      const w = animeSpring('explicit_' + name, goal, dt, goal > 0 ? 9.5 : 8, goal > 0 ? .62 : .9);
      armWeights[name] = clamp(w, 0, 1.08);
      explicitSum += armWeights[name];
    }
    const waveActive = state && state.emotion === 'wave' && elapsed < 4.4;
    const conversationWeight = spring('conversationArms',
      gestureEnergy * conversationScale * (1 - clamp(explicitSum)) * (waveActive ? 0 : 1), dt, 6);
    for (const name of ['talkR', 'talkL', 'explain']) {
      const c = spring('cycle_' + name, cyclePose === name ? 1 : 0, dt, 3.8);
      armWeights[name] += clamp(c) * clamp(conversationWeight);
    }
    if (mw > 0 && micro.arm && armPoses[micro.arm] && freeIdle) {
      const idleArmW = mw * micro.armW * (1 - clamp(explicitSum)) * (1 - clamp(conversationWeight));
      armWeights[micro.arm] = (armWeights[micro.arm] || 0) + Math.max(0, idleArmW);
    }
    lastArmWeights = armWeights;

    const localPosition = (o) => root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const torsoDelta = torsoBone
      ? root.getWorldQuaternion(new THREE.Quaternion()).invert()
          .multiply(torsoBone.getWorldQuaternion(new THREE.Quaternion())).multiply(torsoBefore.invert()).normalize()
      : new THREE.Quaternion();
    for (const side of ['R', 'L']) {
      const h = handBones[side];
      const arm = bones[h.arm], elbow = bones[h.elbow], wrist = bones[h.wrist];
      if (!arm || !elbow || !wrist) continue;
      const S = localPosition(arm), E = localPosition(elbow), W = localPosition(wrist);
      const upperLength = S.distanceTo(E), foreLength = E.distanceTo(W);
      const currentUpper = E.clone().sub(S).normalize();
      const currentFore = W.clone().sub(E).normalize();
      const upperSum = new THREE.Vector3(), foreSum = new THREE.Vector3();
      const palmSum = new THREE.Vector3(), fingerSum = new THREE.Vector3();
      let total = 0, foreTotal = 0, wristTotal = 0;
      const mirror = (v) => new THREE.Vector3(v[0] * h.sign, v[1], v[2]);

      for (const [name, weight] of Object.entries(armWeights)) {
        const spec = armPoses[name][side];
        if (!spec) continue;
        const lag = side === 'L' ? .94 : 1;
        const fw = clamp(animeSpring('fore_' + side + name, weight, dt, 13 * lag, .78), 0, 1.10);
        const ww = clamp(animeSpring('wrist_' + side + name, fw, dt, 11 * lag, .76), 0, 1.10);
        if (weight < .0001 && fw < .0001 && ww < .0001) continue;
        const follow = Number.isFinite((postures[name] || {}).yaw);
        const posed = (v) => {
          const result = mirror(v);
          return follow ? result.applyQuaternion(torsoDelta) : result;
        };
        const d = mirror(spec.target);
        const phase = side === 'L' ? 1.7 : 0;
        const contact = ['think', 'touched', 'shy', 'pout', 'embarrassed', 'tsundere', 'proud', 'giggle', 'salute', 'pray', 'yawn', 'wink', 'peace', 'point_you'].includes(name);
        const amplitude = contact ? .003 : .012;
        d.y += amplitude * Math.sin(time * 1.35 + phase) +
          (speaking ? (contact ? .004 : .025) * Math.sin(time * 3.0 + phase) * (.35 + .65 * clamp(volume * 2.5)) : 0);
        d.x += contact ? 0 : .006 * Math.sin(time * 1.1 + phase + .8);
        if (name === 'cheer') d.y += .030 * Math.sin(elapsed * Math.PI * 2 * 1.6 + (side === 'L' ? 1.2 : 0));
        if (follow) d.applyQuaternion(torsoDelta);
        const length = clamp(d.length(), Math.abs(upperLength - foreLength) + .01,
          upperLength + foreLength - .005);
        const u = d.normalize();
        const x = (upperLength * upperLength - foreLength * foreLength + length * length) / (2 * length);
        const height = Math.sqrt(Math.max(0, upperLength * upperLength - x * x));
        const pole = posed(spec.pole);
        pole.addScaledVector(u, -pole.dot(u)).normalize();
        const elbowOffset = u.clone().multiplyScalar(x).addScaledVector(pole, height);
        const wristOffset = u.clone().multiplyScalar(length);
        const forearmOffset = wristOffset.clone().sub(elbowOffset);
        upperSum.addScaledVector(elbowOffset.normalize(), weight);
        foreSum.addScaledVector(forearmOffset.normalize(), fw);
        palmSum.addScaledVector(posed(spec.palm).normalize(), ww);
        if (spec.fingers) fingerSum.addScaledVector(posed(spec.fingers).normalize(), ww);
        total += weight;
        foreTotal += fw;
        wristTotal += ww;
      }
      if (total + foreTotal + wristTotal < .0001) continue;
      const w = clamp(total, 0, 1.08);
      const fw = clamp(foreTotal, 0, 1.08);
      const ww = clamp(wristTotal, 0, 1.08);

      // Route intermediate motion forward and slightly outward to clear the skirt.
      const transit = Math.sin(Math.PI * clamp(w));
      if (upperSum.lengthSq() > 1e-10) {
        const upperDirection = currentUpper.clone().lerp(upperSum.normalize(), w);
        upperDirection.z += .16 * transit;
        upperDirection.x += h.sign * .06 * transit;
        aim(h.arm, elbow, upperDirection, 1);
      }
      if (foreSum.lengthSq() > 1e-10) {
        const foreDirection = currentFore.clone().lerp(foreSum.normalize(), fw);
        foreDirection.z += .30 * Math.sin(Math.PI * clamp(fw));
        aim(h.elbow, wrist, foreDirection, 1);
      }
      if (palmSum.lengthSq() > .0001 && fingerSum.lengthSq() > .0001) {
        orientHand(side, fingerSum.normalize(), palmSum.normalize(), ww);
      }
    }

    // Right-hand greeting. Lift outward and forward, wave twice or three times,
    // then lower along the same clear path.
    let waveTarget = 0;
    let waveTime = 0;
    if (state && state.emotion === 'wave') {
      waveTime = elapsed;
      const total = 4.4;
      waveTarget = smooth(waveTime / 1.05) * (1 - smooth((waveTime - 3.15) / (total - 3.15)));
      if (state.endAt !== null && state.hold === 0 && !state.manual) waveTarget = 0;
    }
    waveWeight = spring('wave', waveTarget, dt, 12);
    if (waveWeight < .0001 && waveTarget === 0) waveWeight = 0;

    if (waveWeight > 0) {
      const w = clamp(waveWeight);
      const oscillation = Math.sin(clamp((waveTime - .85) / 2.35) * Math.PI * 2 * 2.5);
      const waveAmount = smooth((waveTime - .75) / .35) * (1 - smooth((waveTime - 2.95) / .4));
      rotate('右肩', 0, 0, -3 * w);

      // Blend through a forward direction so the hand travels in front of the body.
      const upper = new THREE.Vector3(-.78, -.48, .40);
      const fore = new THREE.Vector3(-.22 + .24 * oscillation * waveAmount, .91, .32);
      const upperW = smooth(w);
      const foreW = smooth((w - .08) / .92);
      aim('右腕', bones['右ひじ'], upper, upperW);
      aim('右ひじ', bones['右手首'], fore, foreW);

      // Orient the palm toward the viewer using the finger bases.
      const wrist = bones['右手首'];
      if (wrist && finger && indexFinger && littleFinger) {
        wrist.updateWorldMatrix(true, true);
        const wp = wrist.getWorldPosition(new THREE.Vector3());
        const along = finger.getWorldPosition(new THREE.Vector3()).sub(wp).normalize();
        const across = indexFinger.getWorldPosition(new THREE.Vector3())
          .sub(littleFinger.getWorldPosition(new THREE.Vector3())).normalize();
        const normal = new THREE.Vector3().crossVectors(along, across).normalize();
        root.getWorldQuaternion(rootQ);
        const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(rootQ);
        const projectedNormal = normal.clone().addScaledVector(along, -normal.dot(along)).normalize();
        const projectedForward = forward.clone().addScaledVector(along, -forward.dot(along)).normalize();
        // The palm can face the viewer with either side; choose the smaller twist.
        if (projectedNormal.dot(projectedForward) < 0) projectedForward.negate();
        let angle = Math.atan2(
          new THREE.Vector3().crossVectors(projectedNormal, projectedForward).dot(along),
          projectedNormal.dot(projectedForward)
        );
        angle = clamp(angle, -1.2, 1.2) * w;
        const twist = new THREE.Quaternion().setFromAxisAngle(along, angle);
        root.getWorldQuaternion(rootQ);
        const local = rootQ.clone().invert().multiply(twist).multiply(rootQ);
        rotateRoot('右手首', local);
      }
      orientHand('R', new THREE.Vector3(-.12 + .25 * oscillation * waveAmount, 1, .12),
        new THREE.Vector3(0, 0, 1), w);
    }
    updateFingers(dt, armWeights, clamp(waveWeight), emotion, speaking, volume);
  }

  function getState() {
    const s = motionBridge.current;
    const boneState = {};
    for (const [name, bone] of Object.entries(bones)) {
      const p = root.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
      boneState[name] = {
        quaternion: bone.quaternion.toArray().map((v) => +v.toFixed(5)),
        position: p.toArray().map((v) => +v.toFixed(4)),
      };
    }
    return {
      emotion: activeEmotion,
      tags: s ? [...s.tags] : [],
      text: s && s.payload ? s.payload.text : '',
      speaking: Boolean(s && s.element && s.endAt === null && !s.element.paused && !s.element.ended),
      volume: +volume.toFixed(4),
      wave: +waveWeight.toFixed(4),
      time: +time.toFixed(3),
      hands: Object.fromEntries(Object.entries(fingerRigs).map(([side, rig]) => [side,
        rig.fingers.map((f) => ({
          finger: f.name,
          curl: f.joints.map((j) => +j.curl.toFixed(3)),
        }))])),
      armPoses: Object.fromEntries(Object.entries(lastArmWeights)
        .filter(([, v]) => v > .005).map(([k, v]) => [k, +v.toFixed(3)])),
      gestureEnergy: +gestureEnergy.toFixed(3),
      idleVariation: microStart >= 0 ? { kind: microKind, name: microPoses[microKind] && microPoses[microKind].name, weight: +microWeight.toFixed(4) } : null,
      idleRest: { side: idleRestSide, weight: +((springs.idleRest && springs.idleRest.value) || 0).toFixed(3) },
      queued: motionBridge.queueLength,
      morphMeshes: meshes.length,
      blush: +blush.toFixed(3),
      morphs: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, +v.toFixed(4)])),
      bones: boneState,
    };
  }

  function resetFace() {
    for (const uniform of blushUniforms) uniform.value = 0;
    for (const { mesh, bindings } of meshes) {
      for (const [, index, initial] of bindings) mesh.morphTargetInfluences[index] = initial;
    }
  }

  return { restore, update, getState, resetFace, bones };
}

function start() {
  const canvas = document.createElement('canvas');
  canvas.id = 'citlali-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%',
    pointerEvents: 'auto', zIndex: '1', touchAction: 'none', cursor: 'grab',
  });
  document.body.appendChild(canvas);

  // Hide the Live2D canvas visually only; the Live2D model stays installed.
  const style = document.createElement('style');
  style.id = 'citlali-style';
  style.textContent = `
#canvas,
#live2d-internal-wrapper canvas,
#root canvas:not(#citlali-canvas):not([role="dialog"] canvas):not([role="alertdialog"] canvas),
body > canvas:not(#citlali-canvas) {
  opacity:0 !important;
  visibility:hidden !important;
  pointer-events:none !important;
  transition:none !important;
}
#live2d-internal-wrapper,
[data-wu="avatar-layer"] {
  pointer-events:none !important;
}
#live2d-internal-wrapper button {
  pointer-events:auto !important;
}
`;
  document.head.appendChild(style);

  const mobileViewport = window.matchMedia('(max-width: 768px), (pointer: coarse)');
  const isMobileRender = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || mobileViewport.matches;
  const renderer = new THREE.WebGLRenderer({
    canvas, alpha: true, antialias: true, powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = false;
  function updatePixelRatio() {
    const mobile = isMobileRender || window.innerWidth <= 768;
    const ratio = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  }
  updatePixelRatio();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);

  // Keep lightweight scene lights so Three.js toon shader uniforms stay initialized cleanly
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d0e8, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.copy(KEY_LIGHT_DIR).multiplyScalar(3.0);
  scene.add(key);

  let modelBox = null;
  let userZoom = 1;
  let cameraPreset = 'full';

  function frameModelBase() {
    updatePixelRatio();
    if (!modelBox) return;
    const size = modelBox.getSize(new THREE.Vector3());
    const center = modelBox.getCenter(new THREE.Vector3());
    const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

    if (cameraPreset === 'face') {
      const targetY = modelBox.min.y + size.y * 0.78;
      const dist = size.y * 0.92;
      camera.position.set(center.x, targetY + size.y * 0.01, center.z + dist);
      camera.lookAt(center.x, targetY, center.z);
      camera.updateMatrixWorld(true);
      return;
    }
    if (cameraPreset === 'feet') {
      const targetY = modelBox.min.y + size.y * 0.035;
      const dist = size.y * 0.45;
      camera.position.set(center.x, targetY + size.y * 0.05, center.z + dist);
      camera.lookAt(center.x, targetY, center.z);
      camera.updateMatrixWorld(true);
      return;
    }

    const W = window.innerWidth, H = window.innerHeight;
    const layout = window.__waifuLayout;
    if (layout) {
      const left = Math.max(0, layout.left || 0);
      const width = Math.max(1, layout.width || W);
      if (canvas.style.left !== left + 'px' || canvas.style.width !== width + 'px') {
        canvas.style.left = left + 'px';
        canvas.style.width = width + 'px';
        renderer.setSize(width, H, false);
        camera.aspect = width / H;
        camera.updateProjectionMatrix();
      }
      const topSafe = layout.top;
      const bottomSafe = Math.min(H, layout.bottom);
      const band = Math.max(60, bottomSafe - topSafe);
      // Fit the projected 3D bounds into the space between the UI panels.
      const boundsAt = (distance, lift) => {
        camera.position.set(center.x, center.y + lift, center.z + distance);
        camera.lookAt(center.x, center.y + lift, center.z);
        camera.updateMatrixWorld(true);
        let top = Infinity, bottom = -Infinity, leftX = Infinity, rightX = -Infinity;
        for (const x of [modelBox.min.x, modelBox.max.x])
          for (const y of [modelBox.min.y, modelBox.max.y])
            for (const z of [modelBox.min.z, modelBox.max.z]) {
              const point = new THREE.Vector3(x, y, z).project(camera);
              const py = (1 - point.y) * H / 2;
              const px = (point.x + 1) * width / 2;
              top = Math.min(top, py); bottom = Math.max(bottom, py);
              leftX = Math.min(leftX, px); rightX = Math.max(rightX, px);
            }
        return { top, bottom, leftX, rightX };
      };
      const bandCenter = (topSafe + bottomSafe) / 2;
      const centered = (distance) => {
        let offset = 0;
        for (let i = 0; i < 5; i++) {
          const projected = boundsAt(distance, offset);
          offset -= (((projected.top + projected.bottom) / 2) - bandCenter) / H * 2 * distance * vHalf;
        }
        return offset;
      };
      let low = Math.max(size.z, camera.near * 2);
      let high = Math.max(low * 2, (size.y + size.x + size.z) / vHalf * 4 * Math.max(1, H / band));
      for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2;
        const projected = boundsAt(mid, centered(mid));
        const fits = projected.bottom - projected.top <= band * 0.97 &&
                     projected.rightX - projected.leftX <= width * 0.96;
        if (fits) high = mid;
        else low = mid;
      }
      const dist = high / userZoom;
      const lift = centered(dist);
      const finalBounds = boundsAt(dist, lift);
      window.__citlaliFrame = { top: topSafe, bottom: bottomSafe, left, width, zoom: userZoom, projectedTop: finalBounds.top, projectedBottom: finalBounds.bottom };
      return;
    }
    const distH = (size.y * 1.12 / 2) / vHalf;
    const distW = (size.x * 1.06 / 2) / (vHalf * camera.aspect);
    const dist = Math.max(distH, distW);
    camera.position.set(center.x, center.y, center.z + dist);
    camera.lookAt(center.x, center.y, center.z);
  }

  // Screen-space pan (CSS px, +x right, +y down) applied as a pure camera translation
  // so the model follows the finger 1:1, like dragging the Live2D model.
  let panX = 0, panY = 0;
  const panRight = new THREE.Vector3(), panUp = new THREE.Vector3();
  function panLimits() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    return { x: w * 0.46, y: h * 0.40 };
  }
  function clampPan() {
    const lim = panLimits();
    panX = Math.max(-lim.x, Math.min(lim.x, panX));
    panY = Math.max(-lim.y, Math.min(lim.y, panY));
  }
  function applyPan() {
    if (!modelBox || (!panX && !panY)) return;
    clampPan();
    const dist = camera.position.distanceTo(modelBox.getCenter(new THREE.Vector3()));
    const h = canvas.clientHeight || window.innerHeight;
    const worldPerPixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist / Math.max(1, h);
    camera.updateMatrixWorld(true);
    panRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    panUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.position.addScaledVector(panRight, -panX * worldPerPixel);
    camera.position.addScaledVector(panUp, panY * worldPerPixel);
    camera.updateMatrixWorld(true);
  }
  function savePan() {
    try {
      if (panX || panY) localStorage.setItem('waifu_3d_pan', JSON.stringify({ x: Math.round(panX), y: Math.round(panY) }));
      else localStorage.removeItem('waifu_3d_pan');
    } catch { /* ignore */ }
  }
  try {
    const savedPan = JSON.parse(localStorage.getItem('waifu_3d_pan') || 'null');
    if (savedPan && Number.isFinite(savedPan.x) && Number.isFinite(savedPan.y)) { panX = savedPan.x; panY = savedPan.y; }
  } catch { /* ignore */ }

  function frameModel() {
    frameModelBase();
    applyPan();
    if (!modelBox || !loaded) return;
    let near = 0.05, far = 50;
    if (loaded.descriptor.kind === 'custom') {
      const size = modelBox.getSize(new THREE.Vector3());
      const radius = Math.max(size.length() / 2, 0.000001);
      const distance = camera.position.distanceTo(modelBox.getCenter(new THREE.Vector3()));
      near = Math.max(0.000001, Math.min(0.05, radius / 100, Math.max(distance - radius, radius / 100) / 2));
      far = Math.max(50, distance + radius * 4);
    }
    if (camera.near !== near || camera.far !== far) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  }

  window.__citlaliDebug = {
    setCameraPreset(preset) {
      cameraPreset = preset || 'full';
      frameModel();
    },
  };

  window.addEventListener('waifu-layout', frameModel);
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[aria-label]');
    if (!button) return;
    const label = button.getAttribute('aria-label');
    if (label === 'Zoom in avatar') userZoom = Math.min(2.5, userZoom * 1.15);
    else if (label === 'Zoom out avatar') userZoom = Math.max(0.6, userZoom / 1.15);
    else if (label === 'Reset avatar zoom') { userZoom = 1; panX = 0; panY = 0; savePan(); }
    else return;
    cameraPreset = 'full';
    frameModel();
  });

  // Press-and-drag repositioning (1 finger / left mouse) + 2-finger pinch & wheel zoom.
  const dragPointers = new Map();
  let panPointer = null;
  let pinch = null;
  const is3D = () => mode !== 'live2d' && canvas.style.display !== 'none';
  function pinchDistance() {
    const [a, b] = [...dragPointers.values()];
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }
  function beginPan(id) {
    const pt = dragPointers.get(id);
    panPointer = pt ? { id, x: pt.x, y: pt.y } : null;
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (!is3D()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    dragPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (dragPointers.size === 1) {
      beginPan(event.pointerId);
      canvas.style.cursor = 'grabbing';
    } else if (dragPointers.size === 2) {
      panPointer = null;
      pinch = { dist: pinchDistance(), zoom: userZoom };
    }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragPointers.has(event.pointerId)) return;
    event.preventDefault();
    dragPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && dragPointers.size >= 2) {
      const next = Math.max(0.6, Math.min(2.5, pinch.zoom * pinchDistance() / pinch.dist));
      if (Math.abs(next - userZoom) > 1e-4) { userZoom = next; cameraPreset = 'full'; frameModel(); }
      return;
    }
    if (panPointer && panPointer.id === event.pointerId) {
      panX += event.clientX - panPointer.x;
      panY += event.clientY - panPointer.y;
      panPointer.x = event.clientX;
      panPointer.y = event.clientY;
      clampPan();
      frameModel();
    }
  });
  function endPointer(event) {
    if (!dragPointers.has(event.pointerId)) return;
    dragPointers.delete(event.pointerId);
    try { canvas.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
    if (dragPointers.size < 2) pinch = null;
    if (panPointer && panPointer.id === event.pointerId) panPointer = null;
    if (dragPointers.size === 1 && !pinch) {
      // Back to one finger after a pinch: continue panning from its current spot (no jump).
      beginPan([...dragPointers.keys()][0]);
    }
    if (dragPointers.size === 0) {
      panPointer = null;
      canvas.style.cursor = 'grab';
      savePan();
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);
  canvas.addEventListener('wheel', (event) => {
    if (!is3D()) return;
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0015);
    const next = Math.max(0.6, Math.min(2.5, userZoom * factor));
    if (Math.abs(next - userZoom) > 1e-4) { userZoom = next; cameraPreset = 'full'; frameModel(); }
  }, { passive: false });
  canvas.addEventListener('contextmenu', (event) => { if (is3D()) event.preventDefault(); });

  function resize() {
    updatePixelRatio();
    const w = window.__waifuLayout ? Math.max(1, window.__waifuLayout.width || window.innerWidth) : window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', () => { resize(); frameModel(); });
  resize();

  let mixer = null;
  let citlaliMotion = null;
  let motionErrorReported = false;

  window.__citlaliMotion = {
    receive(ev) { return motionBridge.receive(ev); },
    trigger(emotion, durationMs) {
      if (mode !== 'citlali' || !citlaliMotion) return false;
      return motionBridge.trigger(emotion, durationMs);
    },
    getState() {
      const active = mode === 'citlali' && Boolean(citlaliMotion) &&
        Boolean(loaded && loaded.descriptor.kind === 'citlali');
      return active ? { active: true, ...citlaliMotion.getState(), history: motionBridge.history.map((h) => ({ ...h })) }
        : { active: false, mode };
    },
  };
  const clock = new THREE.Clock();
  const loader = new GLTFLoader();
  const storageGet = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const storageSet = (key, value) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { /* The switcher still works when browser storage is unavailable. */ }
  };
  const isBlob = (url) => /^blob:/i.test(url || '');

  function parseModelURL(value) {
    const input = String(value || '').trim();
    if (!input) throw new Error('Pilih file .glb atau masukkan URL model.');
    let parsed;
    try { parsed = new URL(input, document.baseURI); }
    catch { throw new Error('URL model tidak valid.'); }
    if (!['http:', 'https:', 'blob:'].includes(parsed.protocol)) {
      throw new Error('Gunakan URL https:// atau URL relatif.');
    }
    let name = 'Model 3D Custom';
    if (!isBlob(input)) {
      try { name = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '') || name; }
      catch { name = parsed.pathname.split('/').filter(Boolean).pop() || name; }
    }
    return { kind: 'custom', input, url: parsed.href, name };
  }
  const defaultModel = { kind: 'citlali', input: './citlali/citlali.glb', url: MODEL_URL, name: 'Citlali 3D' };

  let mode = storageGet('waifu_avatar_mode');
  let lastCustom = null;
  const savedCustom = storageGet('waifu_avatar_custom_url');
  if (savedCustom && !isBlob(savedCustom)) {
    try { lastCustom = parseModelURL(savedCustom); } catch { lastCustom = null; }
  }
  if (!['citlali', 'live2d', 'custom'].includes(mode)) mode = 'citlali';
  if (mode === 'custom' && !lastCustom) mode = 'citlali';
  if (storageGet('waifu_avatar_mode') !== mode && storageGet('waifu_avatar_mode') !== null) {
    storageSet('waifu_avatar_mode', mode);
  }

  let loaded = null;
  let requestId = 0;
  let pending = null;
  let error = '';
  let running = false;

  function getState() {
    return {
      mode,
      loading: Boolean(pending),
      pendingMode: pending ? pending.kind : null,
      error,
      name: mode === 'live2d' ? 'Live2D (Mili / Preset)' : loaded ? loaded.descriptor.name : '',
      customUrl: lastCustom && !isBlob(lastCustom.input) ? lastCustom.input : '',
      hasCustom: Boolean(lastCustom),
      rendering: running,
    };
  }
  function emit() {
    window.dispatchEvent(new CustomEvent('waifu-avatar-change', { detail: getState() }));
  }
  function persist() {
    storageSet('waifu_avatar_mode', mode);
    if (mode === 'custom' && lastCustom) {
      storageSet('waifu_avatar_custom_url', isBlob(lastCustom.input) ? null : lastCustom.input);
    }
  }

  function animate() {
    if (mode === 'live2d' || document.hidden) return;
    const dt = clock.getDelta();
    const motionActive = citlaliMotion && mode === 'citlali' &&
      loaded && loaded.descriptor.kind === 'citlali';
    if (citlaliMotion) citlaliMotion.restore();
    if (mixer) mixer.update(dt);
    if (motionActive) {
      try {
        citlaliMotion.update(dt);
      } catch (err) {
        citlaliMotion.restore();
        if (!motionErrorReported) {
          console.error('Citlali motion update failed', err);
          motionErrorReported = true;
        }
      }
    } else {
      motionBridge.tick();
    }
    renderer.render(scene, camera);
  }
  function applyVisibility() {
    if (window.__waifuRenderControl) window.__waifuRenderControl.setMode(mode);
    if (mode === 'live2d') {
      canvas.style.setProperty('display', 'none', 'important');
      canvas.style.pointerEvents = 'none';
      style.disabled = true;
      style.remove();
    } else {
      canvas.style.removeProperty('display');
      canvas.style.pointerEvents = 'auto';
      style.disabled = false;
      if (!style.isConnected) document.head.appendChild(style);
    }
    const shouldRun = mode !== 'live2d' && !document.hidden;
    if (!shouldRun) {
      if (running) renderer.setAnimationLoop(null);
      running = false;
    } else if (!running) {
      clock.getDelta();
      renderer.setAnimationLoop(animate);
      running = true;
    }
  }
  document.addEventListener('visibilitychange', applyVisibility);
  window.addEventListener('pageshow', applyVisibility);

  function disposeModel(root, gltf, sources = []) {
    if (!root) return;
    root.removeFromParent();
    const geometries = new Set(), materials = new Set(sources), textures = new Set(), skeletons = new Set();
    const roots = new Set([root, ...(gltf && gltf.scenes || [])]);
    for (const r of roots) {
      r.traverse((o) => {
        if (o.geometry) geometries.add(o.geometry);
        if (o.skeleton) skeletons.add(o.skeleton);
        for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (m) materials.add(m);
        }
      });
    }
    for (const m of materials) {
      for (const value of Object.values(m)) {
        if (value && value.isTexture) textures.add(value);
      }
      m.dispose();
    }
    const bitmaps = new Set();
    for (const t of textures) {
      t.dispose();
      const images = Array.isArray(t.image) ? t.image : [t.image];
      for (const im of images) {
        if (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) bitmaps.add(im);
      }
    }
    for (const im of bitmaps) im.close();
    for (const g of geometries) g.dispose();
    for (const s of skeletons) s.dispose();
  }

  function releaseBlobs() {
    const keep = new Set([
      loaded && loaded.descriptor.url,
      pending && pending.url,
      lastCustom && lastCustom.url,
    ].filter(Boolean));
    for (const url of [...ownedBlobs]) {
      if (!keep.has(url)) {
        URL.revokeObjectURL(url);
        ownedBlobs.delete(url);
      }
    }
  }
  const ownedBlobs = new Set();

  function prepareModel(gltf, descriptor) {
    const root = gltf.scene;
    const sources = [];
    try {
      root.updateMatrixWorld(true);
      const meshes = [];
      root.traverse((o) => { if (o.isMesh) meshes.push(o); });
      if (descriptor.kind === 'custom' && !meshes.length) throw new Error('File tidak berisi model 3D.');

      let nextMixer = null;
      if (gltf.animations && gltf.animations.length) {
        nextMixer = new THREE.AnimationMixer(root);
        const clip = gltf.animations.find((c) => c.name === 'Idle') ||
          (descriptor.kind === 'custom' && gltf.animations.find((c) => /idle/i.test(c.name))) ||
          gltf.animations[0];
        nextMixer.clipAction(clip).play();
        if (descriptor.kind === 'custom') {
          nextMixer.update(0);
          root.updateMatrixWorld(true);
        }
      }

      const initBox = new THREE.Box3().setFromObject(root);
      const initSize = initBox.getSize(new THREE.Vector3());
      if (descriptor.kind === 'custom' && (initBox.isEmpty() ||
          ![...initSize.toArray(), ...initBox.min.toArray()].every(Number.isFinite) ||
          Math.max(initSize.x, initSize.y, initSize.z) <= 0)) {
        throw new Error('Ukuran model 3D tidak valid.');
      }
      // Smoothly fade outlines out near the toes/sandals (bottom 6% of height) to prevent black toe blobs
      const footFadeMinY = initBox.min.y + initSize.y * 0.035;
      const footFadeMaxY = initBox.min.y + initSize.y * 0.095;
      const outlineScale = descriptor.kind === 'custom'
        ? Math.max(initSize.x, initSize.y, initSize.z) / 1.6 : 1;

      for (const mesh of meshes) {
        const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        sources.push(...src);
        if (descriptor.kind === 'custom' && !mesh.geometry.getAttribute('normal')) {
          mesh.geometry.computeVertexNormals();
        }
        const profiles = src.map((m) => getProfile(m.name));
        const genshinMats = src.map((m, idx) => makeGenshinMaterial(m, profiles[idx]));
        mesh.material = Array.isArray(mesh.material) ? genshinMats : genshinMats[0];
        mesh.frustumCulled = false;

        if (src.some((m) => m.name === '目2')) {
          mesh.renderOrder = 2;
        }

        const names = src.map((m) => m.name);
        if (names.every((n) => NO_OUTLINE.has(n))) continue;

        const p0 = profiles[0];
        if (!p0.outlineColor || p0.outlineThickness <= 0) continue;

        const outline = mesh.clone();
        outline.material = makeOutlineMaterial(p0.outlineColor, p0.outlineThickness * outlineScale, footFadeMinY, footFadeMaxY);
        outline.frustumCulled = false;
        outline.renderOrder = -1;
        // Bind the outline to the same skeleton so it follows the idle animation.
        if (mesh.isSkinnedMesh) {
          outline.bind(mesh.skeleton, mesh.bindMatrix);
        }
        if (mesh.parent) mesh.parent.add(outline);
      }
      return { root, gltf, sources, descriptor, mixer: nextMixer };
    } catch (err) {
      disposeModel(root, gltf, sources);
      throw err;
    }
  }

  function installModel(next) {
    if (citlaliMotion) {
      citlaliMotion.restore();
      citlaliMotion = null;
    }
    if (mixer) {
      mixer.stopAllAction();
      if (loaded) mixer.uncacheRoot(loaded.root);
      mixer = null;
    }
    if (loaded) disposeModel(loaded.root, loaded.gltf, loaded.sources);
    loaded = next;
    mixer = next.mixer;
    scene.add(next.root);
    next.root.updateMatrixWorld(true);
    modelBox = new THREE.Box3().setFromObject(next.root);
    if (next.descriptor.kind === 'custom') {
      userZoom = 1;
      cameraPreset = 'full';
    }
    frameModel();
    console.log('Citlali Genshin shader ready', JSON.stringify({
      size: modelBox.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3)),
      aspect: camera.aspect,
      cam: camera.position.toArray().map((v) => +v.toFixed(3)),
    }));
    if (next.descriptor.kind === 'citlali') {
      try {
        const citlaliMocap = createMocapController(next.root, mixer);
        window.__citlaliMocap = citlaliMocap;
        citlaliMotion = createCitlaliMotion(next.root, citlaliMocap);
      } catch (err) {
        console.error('Citlali motion initialization failed', err);
        citlaliMotion = null;
      }
    }
    window.__citlaliReady = true;
    delete window.__citlaliError;
  }

  function matches(descriptor) {
    return loaded && loaded.descriptor.kind === descriptor.kind && loaded.descriptor.url === descriptor.url;
  }

  function showLoaded() {
    applyVisibility();
    if (mode !== 'live2d') {
      resize();
      frameModel();
    }
  }

  async function loadModel(descriptor, options = {}) {
    const id = ++requestId;
    const previousMode = options.previousMode || mode;
    pending = descriptor;
    error = '';
    mode = descriptor.kind;
    applyVisibility();
    emit();
    try {
      const gltf = await loader.loadAsync(descriptor.url);
      if (id !== requestId) {
        disposeModel(gltf.scene, gltf);
        return false;
      }
      const next = prepareModel(gltf, descriptor);
      installModel(next);
      pending = null;
      if (descriptor.kind === 'custom') lastCustom = descriptor;
      mode = descriptor.kind;
      persist();
      applyVisibility();
      releaseBlobs();
      emit();
      return true;
    } catch (err) {
      if (id !== requestId) return false;
      console.error('Citlali load failed', err);
      window.__citlaliError = String(err && err.message || err);
      pending = null;
      error = descriptor.kind === 'custom'
        ? 'Gagal memuat: cek file, URL, atau CORS.'
        : 'Gagal memuat Citlali 3D.';

      if (loaded && !options.startup) {
        mode = previousMode === 'live2d' ? 'live2d' : loaded.descriptor.kind;
        persist();
        showLoaded();
        releaseBlobs();
        emit();
      } else if (descriptor.kind === 'custom' && previousMode === 'live2d' && !options.startup) {
        mode = 'live2d';
        persist();
        applyVisibility();
        releaseBlobs();
        emit();
      } else if (descriptor.kind === 'custom') {
        const message = error;
        releaseBlobs();
        await loadModel(defaultModel, { startup: true });
        if (!error) {
          error = message;
          emit();
        }
      } else {
        releaseBlobs();
        emit();
      }
      return false;
    }
  }

  function setMode(nextMode, opts = {}) {
    opts = opts || {};
    if (!['citlali', 'live2d', 'custom'].includes(nextMode)) {
      return Promise.reject(new Error('Mode avatar tidak dikenal.'));
    }
    if (nextMode === 'live2d') {
      ++requestId;
      pending = null;
      error = '';
      mode = 'live2d';
      persist();
      applyVisibility();
      releaseBlobs();
      emit();
      return Promise.resolve(true);
    }

    let descriptor;
    try {
      if (nextMode === 'citlali') descriptor = defaultModel;
      else if (opts.url) {
        descriptor = parseModelURL(opts.url);
        if (opts.name) descriptor.name = String(opts.name);
        if (opts.ownedBlob && isBlob(descriptor.url)) ownedBlobs.add(descriptor.url);
      } else if (lastCustom) descriptor = lastCustom;
      else throw new Error('Pilih file .glb atau masukkan URL model.');
    } catch (err) {
      error = String(err.message || err);
      emit();
      return Promise.resolve(false);
    }

    if (pending && pending.kind === descriptor.kind && pending.url === descriptor.url && pending.promise) {
      return pending.promise;
    }
    const previousMode = pending ? pending.previousMode : mode;
    if (matches(descriptor)) {
      ++requestId;
      pending = null;
      error = '';
      mode = nextMode;
      if (nextMode === 'custom') lastCustom = loaded.descriptor;
      persist();
      showLoaded();
      releaseBlobs();
      emit();
      return Promise.resolve(true);
    }
    const promise = loadModel(descriptor, { previousMode });
    if (pending === descriptor) {
      descriptor.previousMode = previousMode;
      descriptor.promise = promise;
    }
    return promise;
  }

  window.__citlaliAvatar = Object.freeze({
    getMode: () => mode,
    setMode,
    getState,
  });

  applyVisibility();
  if (mode === 'citlali') {
    loadModel(defaultModel, { startup: true });
  } else if (mode === 'custom') {
    loadModel(lastCustom, { startup: true });
  }
  emit();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
