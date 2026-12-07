/**
 * Procedural SVG figure renderer using forward kinematics (head, torso, upper arms,
 * forearms, thighs, shins) for 6 physiotherapy exercises looped in place.
 * Pure JS (no external assets, no photos).
 */

export const EXERCISE_TYPES = [
  'bicep_curl',
  'squat',
  'shoulder_abduction',
  'seated_knee_extension',
  'standing_hip_flexion',
  'heel_raise_cane'
];

const SKIN_TONES = ['#e8be9e', '#d6a17c', '#b97d56', '#8c583a', '#f0cfb6'];
const SHIRT_COLORS = ['#3b7a5d', '#4f8f72', '#2d5c46', '#6da38a', '#557d6a', '#7aa892'];
const PANTS_COLORS = ['#22382d', '#2d473a', '#354f43', '#1d3026'];
const HAIR_COLORS = ['#2a231e', '#594233', '#8b684c', '#b7b3ab', '#1e1b18'];

export function createFigureProfile(index, depth) {
  const heightScale = 0.88 + ((index * 37) % 24) / 100; // 0.88..1.11
  const buildScale = 0.86 + ((index * 53) % 28) / 100;  // 0.86..1.13
  const exercise = EXERCISE_TYPES[index % EXERCISE_TYPES.length];
  return {
    index,
    exercise,
    depth,
    heightScale,
    buildScale,
    skin: SKIN_TONES[index % SKIN_TONES.length],
    shirt: SHIRT_COLORS[(index * 2) % SHIRT_COLORS.length],
    pants: PANTS_COLORS[(index * 3) % PANTS_COLORS.length],
    hair: HAIR_COLORS[(index * 5) % HAIR_COLORS.length],
    phaseOffset: (index * 1.17) % (Math.PI * 2),
    freq: 1.55 + ((index % 4) * 0.2)
  };
}

function fk(origin, length, degFromDown) {
  const rad = (degFromDown * Math.PI) / 180;
  return {
    x: origin.x + length * Math.sin(rad),
    y: origin.y + length * Math.cos(rad)
  };
}

/**
 * Computes joint positions in a 120x160 SVG coordinate space for a given exercise & phase.
 */
export function computeSkeletonPose(profile, timeSec) {
  const s = Math.sin(timeSec * profile.freq + profile.phaseOffset);
  const wave01 = (s + 1) * 0.5; // 0..1 smooth cycle

  const bw = profile.buildScale;
  const hs = profile.heightScale;

  // Base joint lengths
  const torsoLen = 36 * hs;
  const upperArmLen = 20 * hs;
  const forearmLen = 18 * hs;
  const thighLen = 24 * hs;
  const shinLen = 24 * hs;

  let hipCenter = { x: 60, y: 88 };
  let torsoLeanDeg = 0; // 0 = upright (upwards is negative y)
  let lUpperArmDeg = -14;
  let lForearmDeg = -12;
  let rUpperArmDeg = 14;
  let rForearmDeg = 12;
  let lThighDeg = -7;
  let lShinDeg = -4;
  let rThighDeg = 7;
  let rShinDeg = 4;
  let seated = false;
  let hasCane = false;

  switch (profile.exercise) {
    case 'bicep_curl': {
      // Right forearm curls up from 15 deg to -125 deg
      rUpperArmDeg = 10;
      rForearmDeg = 14 - wave01 * 130;
      lUpperArmDeg = -12;
      lForearmDeg = -10;
      break;
    }
    case 'squat': {
      const drop = wave01 * 16 * hs;
      hipCenter = { x: 60, y: 88 + drop };
      torsoLeanDeg = wave01 * 18;
      lThighDeg = -12 - wave01 * 48;
      lShinDeg = -4 + wave01 * 18;
      rThighDeg = 12 + wave01 * 48;
      rShinDeg = 4 - wave01 * 18;
      lUpperArmDeg = -20 - wave01 * 55;
      lForearmDeg = -25 - wave01 * 55;
      rUpperArmDeg = 20 + wave01 * 55;
      rForearmDeg = 25 + wave01 * 55;
      break;
    }
    case 'shoulder_abduction': {
      const raise = wave01 * 125;
      lUpperArmDeg = -14 - raise;
      lForearmDeg = -12 - raise * 0.95;
      rUpperArmDeg = 14 + raise;
      rForearmDeg = 12 + raise * 0.95;
      break;
    }
    case 'seated_knee_extension': {
      seated = true;
      hipCenter = { x: 54, y: 94 };
      lThighDeg = 82;
      lShinDeg = 8;
      rThighDeg = 85;
      rShinDeg = 6 + wave01 * 76; // extends knee forward
      lUpperArmDeg = 16;
      lForearmDeg = 35;
      rUpperArmDeg = 22;
      rForearmDeg = 42;
      break;
    }
    case 'standing_hip_flexion': {
      const lift = wave01 * 72;
      rThighDeg = 8 + lift;
      rShinDeg = 5 + lift * 0.35;
      lUpperArmDeg = -18;
      rUpperArmDeg = 22;
      break;
    }
    case 'heel_raise_cane': {
      hasCane = true;
      const rise = wave01 * 7 * hs;
      hipCenter = { x: 60, y: 88 - rise };
      lUpperArmDeg = -18;
      lForearmDeg = -12; // holds cane
      rUpperArmDeg = 14;
      rForearmDeg = 12;
      break;
    }
  }

  const torsoRad = (torsoLeanDeg * Math.PI) / 180;
  const shoulderCenter = {
    x: hipCenter.x + torsoLen * Math.sin(torsoRad),
    y: hipCenter.y - torsoLen * Math.cos(torsoRad)
  };
  const headCenter = {
    x: shoulderCenter.x + 12 * Math.sin(torsoRad * 0.6),
    y: shoulderCenter.y - 14 * hs
  };

  const shoulderHalf = 11 * bw;
  const hipHalf = 7 * bw;

  const lShoulder = { x: shoulderCenter.x - shoulderHalf, y: shoulderCenter.y + 2 };
  const rShoulder = { x: shoulderCenter.x + shoulderHalf, y: shoulderCenter.y + 2 };
  const lElbow = fk(lShoulder, upperArmLen, lUpperArmDeg);
  const lWrist = fk(lElbow, forearmLen, lForearmDeg);
  const rElbow = fk(rShoulder, upperArmLen, rUpperArmDeg);
  const rWrist = fk(rElbow, forearmLen, rForearmDeg);

  const lHip = { x: hipCenter.x - hipHalf, y: hipCenter.y };
  const rHip = { x: hipCenter.x + hipHalf, y: hipCenter.y };
  const lKnee = fk(lHip, thighLen, lThighDeg);
  const lAnkle = fk(lKnee, shinLen, lShinDeg);
  const rKnee = fk(rHip, thighLen, rThighDeg);
  const rAnkle = fk(rKnee, shinLen, rShinDeg);

  return {
    headCenter,
    shoulderCenter,
    hipCenter,
    lShoulder,
    rShoulder,
    lElbow,
    rElbow,
    lWrist,
    rWrist,
    lHip,
    rHip,
    lKnee,
    rKnee,
    lAnkle,
    rAnkle,
    seated,
    hasCane,
    torsoWidth: 18 * bw,
    limbWidth: 6.2 * bw
  };
}

/**
 * Updates an SVG element's procedural pose and optional locked-on pose-overlay dots/lines.
 */
export function renderPoseIntoSvg(svgEl, profile, timeSec, isLocked) {
  if (!svgEl) return;
  const p = computeSkeletonPose(profile, timeSec);

  const setLine = (sel, a, b) => {
    const el = svgEl.querySelector(sel);
    if (!el) return;
    el.setAttribute('x1', a.x.toFixed(1));
    el.setAttribute('y1', a.y.toFixed(1));
    el.setAttribute('x2', b.x.toFixed(1));
    el.setAttribute('y2', b.y.toFixed(1));
  };

  const setCircle = (sel, pt, r) => {
    const el = svgEl.querySelector(sel);
    if (!el) return;
    el.setAttribute('cx', pt.x.toFixed(1));
    el.setAttribute('cy', pt.y.toFixed(1));
    if (r !== undefined) el.setAttribute('r', String(r));
  };

  setCircle('.head', p.headCenter, 10.5);
  setCircle('.hair', { x: p.headCenter.x, y: p.headCenter.y - 3.2 }, 10.2);

  setLine('.torso', p.shoulderCenter, p.hipCenter);
  setLine('.l-uarm', p.lShoulder, p.lElbow);
  setLine('.l-farm', p.lElbow, p.lWrist);
  setLine('.r-uarm', p.rShoulder, p.rElbow);
  setLine('.r-farm', p.rElbow, p.rWrist);
  setLine('.l-thigh', p.lHip, p.lKnee);
  setLine('.l-shin', p.lKnee, p.lAnkle);
  setLine('.r-thigh', p.rHip, p.rKnee);
  setLine('.r-shin', p.rKnee, p.rAnkle);

  if (p.hasCane) {
    setLine('.cane', p.lWrist, { x: p.lWrist.x - 4, y: 142 });
  }

  const overlayGroup = svgEl.querySelector('.pose-overlay');
  if (overlayGroup) {
    overlayGroup.style.display = isLocked ? 'block' : 'none';
    if (isLocked) {
      setLine('.ov-arm-1', p.rShoulder, p.rElbow);
      setLine('.ov-arm-2', p.rElbow, p.rWrist);
      setLine('.ov-leg-1', p.rHip, p.rKnee);
      setLine('.ov-leg-2', p.rKnee, p.rAnkle);
      setCircle('.ov-d1', p.rShoulder, 2.5);
      setCircle('.ov-d2', p.rElbow, 2.5);
      setCircle('.ov-d3', p.rWrist, 2.5);
      setCircle('.ov-d4', p.rHip, 2.5);
      setCircle('.ov-d5', p.rKnee, 2.5);
      setCircle('.ov-d6', p.rAnkle, 2.5);
    }
  }
}

export function buildFigureSvgMarkup(profile) {
  const chairMarkup = profile.exercise === 'seated_knee_extension'
    ? `<g stroke="#8e9b93" stroke-width="3.2" stroke-linecap="round" fill="none">
         <line x1="34" y1="68" x2="36" y2="100" />
         <line x1="36" y1="100" x2="68" y2="100" />
         <line x1="40" y1="100" x2="38" y2="140" />
         <line x1="64" y1="100" x2="66" y2="140" />
       </g>`
    : '';

  const caneMarkup = profile.exercise === 'heel_raise_cane'
    ? `<line class="cane" x1="36" y1="90" x2="32" y2="142" stroke="#6f5a47" stroke-width="3" stroke-linecap="round" />`
    : '';

  const limbWidth = 6.2 * (profile.buildScale || 1);
  const torsoWidth = 18 * (profile.buildScale || 1);

  return `<svg viewBox="0 0 120 160" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${chairMarkup}
    ${caneMarkup}
    <g stroke-linecap="round" stroke-linejoin="round" fill="none">
      <line class="l-thigh" stroke="${profile.pants}" stroke-width="${(limbWidth * 1.15).toFixed(1)}" />
      <line class="l-shin" stroke="${profile.pants}" stroke-width="${limbWidth.toFixed(1)}" />
      <line class="r-thigh" stroke="${profile.pants}" stroke-width="${(limbWidth * 1.15).toFixed(1)}" />
      <line class="r-shin" stroke="${profile.pants}" stroke-width="${limbWidth.toFixed(1)}" />
      <line class="l-uarm" stroke="${profile.shirt}" stroke-width="${limbWidth.toFixed(1)}" />
      <line class="l-farm" stroke="${profile.skin}" stroke-width="${(limbWidth * 0.85).toFixed(1)}" />
      <line class="torso" stroke="${profile.shirt}" stroke-width="${torsoWidth.toFixed(1)}" />
      <line class="r-uarm" stroke="${profile.shirt}" stroke-width="${limbWidth.toFixed(1)}" />
      <line class="r-farm" stroke="${profile.skin}" stroke-width="${(limbWidth * 0.85).toFixed(1)}" />
    </g>
    <circle class="hair" fill="${profile.hair}" r="10.2" />
    <circle class="head" fill="${profile.skin}" r="10.5" />
    <g class="pose-overlay" style="display:none" stroke="#2e7d5b" stroke-width="1.6" fill="#ffffff">
      <line class="ov-arm-1" />
      <line class="ov-arm-2" />
      <line class="ov-leg-1" />
      <line class="ov-leg-2" />
      <circle class="ov-d1" r="2.5" />
      <circle class="ov-d2" r="2.5" />
      <circle class="ov-d3" r="2.5" />
      <circle class="ov-d4" r="2.5" />
      <circle class="ov-d5" r="2.5" />
      <circle class="ov-d6" r="2.5" />
    </g>
  </svg>`;
}
