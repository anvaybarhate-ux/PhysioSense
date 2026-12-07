/**
 * Hand-drawn monochrome line-art procedural figure library (pure JS/SVG, no external assets).
 * Organic human silhouettes (jawline, ears, 3/4 head turns, trapezius/shoulder curves,
 * tapered sleeves/forearms, stylized hands, clothing folds) and natural eased physiotherapy
 * movements with peak holds and subtle breathing/postural coupling.
 */

export const STANDING_EXERCISES = [
  'shoulder_abduction',
  'bicep_curl',
  'overhead_reach',
  'shoulder_rolls',
  'neck_tilt',
  'trunk_side_bend'
];

export const ALL_EXERCISES = [...STANDING_EXERCISES, 'seated_knee_extension'];

const HAIRSTYLES = [
  'bald',
  'short_crop',
  'curly',
  'afro',
  'long_straight',
  'bun',
  'ponytail',
  'cap',
  'headscarf',
  'parted',
  'buzz',
  'wavy_bob'
];

const GLASSES = ['none', 'none', 'round', 'square', 'none'];
const FACIAL_HAIR = ['none', 'none', 'moustache', 'beard', 'goatee', 'none'];
const TOP_STYLES = ['plain', 'striped', 'hoodie', 'collar'];
const SKIN_TONES = ['#ffffff', '#f6f3ed', '#ede8df', '#e3ddd2'];
const TOP_FILLS = ['#ffffff', '#f4f4f1', '#e8e8e4', '#deded9'];

const INK = '#1b1c1a';

export function createFigureProfile(index, rowIndex, totalRows, seated = false) {
  const hairStyle = HAIRSTYLES[index % HAIRSTYLES.length];
  const glasses = GLASSES[(index * 3 + rowIndex) % GLASSES.length];
  const facialHair =
    hairStyle === 'headscarf' || hairStyle === 'bun' || hairStyle === 'ponytail' || hairStyle === 'long_straight'
      ? 'none'
      : FACIAL_HAIR[(index * 5 + rowIndex) % FACIAL_HAIR.length];
  const topStyle = TOP_STYLES[(index * 7 + rowIndex) % TOP_STYLES.length];
  const skin = SKIN_TONES[index % SKIN_TONES.length];
  const topFill = TOP_FILLS[(index + rowIndex) % TOP_FILLS.length];
  const exercise = seated
    ? 'seated_knee_extension'
    : STANDING_EXERCISES[(index + rowIndex * 2) % STANDING_EXERCISES.length];

  const depth = totalRows > 1 ? rowIndex / (totalRows - 1) : 1;
  // Subtle 3/4 head turn (-1 left, 0 front, +1 right) for natural crowd variety
  const gazeTurn = seated ? 1 : index % 3 === 0 ? -1 : index % 3 === 1 ? 1 : 0;

  return {
    index,
    rowIndex,
    depth,
    seated,
    exercise,
    hairStyle,
    glasses,
    facialHair,
    topStyle,
    skin,
    topFill,
    gazeTurn,
    buildScale: 0.9 + ((index * 19) % 20) / 100,
    phaseOffset: (index * 1.37 + rowIndex * 0.9) % (Math.PI * 2),
    freq: 1.25 + ((index % 5) * 0.14)
  };
}

function buildHairMarkup(style) {
  switch (style) {
    case 'bald':
      return `<path d="M84 40 Q90 36 96 40" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`;
    case 'short_crop':
      return `<path d="M72 53 C71 35 80 28 91 28 C103 28 110 37 109 52 C105 42 98 39 90 39 C81 39 75 43 72 53 Z" fill="${INK}"/>`;
    case 'curly':
      return `<path d="M69 55 C64 46 68 35 76 32 C80 25 90 23 98 27 C107 26 114 34 112 44 C116 50 112 56 108 57 C105 46 99 40 90 40 C80 40 73 46 69 55 Z" fill="${INK}"/>`;
    case 'afro':
      return `<circle cx="90" cy="45" r="26" fill="${INK}"/>`;
    case 'long_straight':
      return `<path d="M69 51 C69 32 78 26 90 26 C103 26 111 33 111 51 L115 92 L104 92 L105 53 C100 43 95 40 90 40 C83 40 78 44 75 53 L76 92 L65 92 Z" fill="${INK}"/>`;
    case 'bun':
      return `<circle cx="90" cy="22" r="8.5" fill="${INK}"/><path d="M72 51 C72 35 79 29 90 29 C101 29 108 35 108 51 C104 42 97 39 90 39 C83 39 76 42 72 51 Z" fill="${INK}"/>`;
    case 'ponytail':
      return `<path d="M107 37 C121 37 123 58 116 76 C112 67 110 53 106 46 Z" fill="${INK}"/><path d="M72 52 C72 35 79 29 90 29 C101 29 108 35 108 52 C104 42 97 39 90 39 C83 39 76 42 72 52 Z" fill="${INK}"/>`;
    case 'cap':
      return `<path d="M71 47 C71 33 80 27 91 27 C102 27 109 34 109 46 L123 48 L109 50 L71 47 Z" fill="${INK}"/>`;
    case 'headscarf':
      return `<path d="M68 55 C68 32 78 25 90 25 C103 25 112 33 112 55 L116 90 Q90 97 64 90 Z" fill="#e6e6e2" stroke="${INK}" stroke-width="2.2"/>`;
    case 'parted':
      return `<path d="M72 53 C71 35 80 27 92 27 C104 27 110 36 109 52 C104 41 97 38 86 40 C79 42 75 47 72 53 Z" fill="${INK}"/>`;
    case 'buzz':
      return `<path d="M73 50 C73 36 80 30 90 30 C100 30 107 36 107 50 C103 42 97 39 90 39 C83 39 77 42 73 50 Z" fill="#3a3b38"/>`;
    case 'wavy_bob':
    default:
      return `<path d="M68 53 C68 33 78 27 90 27 C103 27 112 34 112 53 Q115 71 108 77 L105 52 C100 42 95 39 90 39 C83 39 78 43 75 52 L72 77 Q65 71 68 53 Z" fill="${INK}"/>`;
  }
}

function buildFaceMarkup(profile) {
  const dx = profile.gazeTurn * 2.4;
  const mouthCurve = profile.index % 3 === 0 ? `M${86 + dx} 66 Q${90 + dx} 68 ${94 + dx} 66` : `M${85 + dx} 65 Q${90 + dx} 69 ${95 + dx} 65`;

  const features = `
    <circle cx="${83.5 + dx}" cy="53.5" r="1.8" fill="${INK}"/>
    <circle cx="${96.5 + dx}" cy="53.5" r="1.8" fill="${INK}"/>
    <path d="M${79.5 + dx} 48.5 Q${83.5 + dx} 46.5 ${86.5 + dx} 48.5" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M${93.5 + dx} 48.5 Q${96.5 + dx} 46.5 ${100.5 + dx} 48.5" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M${90 + dx * 1.2} 53 L${89 + dx * 1.3} 59.5 L${92 + dx * 1.2} 60.5" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${mouthCurve}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
  `;

  let glassesMarkup = '';
  if (profile.glasses === 'round') {
    glassesMarkup = `
      <circle cx="${83.5 + dx}" cy="53.5" r="5.2" fill="none" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="${96.5 + dx}" cy="53.5" r="5.2" fill="none" stroke="${INK}" stroke-width="1.6"/>
      <line x1="${88.7 + dx}" y1="53.5" x2="${91.3 + dx}" y2="53.5" stroke="${INK}" stroke-width="1.6"/>
    `;
  } else if (profile.glasses === 'square') {
    glassesMarkup = `
      <rect x="${77.5 + dx}" y="48.5" width="11" height="8.8" rx="2" fill="none" stroke="${INK}" stroke-width="1.6"/>
      <rect x="${91.5 + dx}" y="48.5" width="11" height="8.8" rx="2" fill="none" stroke="${INK}" stroke-width="1.6"/>
      <line x1="${88.5 + dx}" y1="52.5" x2="${91.5 + dx}" y2="52.5" stroke="${INK}" stroke-width="1.6"/>
    `;
  }

  let facialMarkup = '';
  if (profile.facialHair === 'moustache') {
    facialMarkup = `<path d="M${84 + dx} 62.5 Q${90 + dx} 60.5 ${96 + dx} 62.5 Q${93 + dx} 64.5 ${90 + dx} 63.5 Q${87 + dx} 64.5 ${84 + dx} 62.5 Z" fill="${INK}"/>`;
  } else if (profile.facialHair === 'beard') {
    facialMarkup = `<path d="M74 58 C74 71 81 77 90 77 C99 77 106 71 106 58 C103 66 98 69 90 69 C82 69 77 66 74 58 Z" fill="${INK}"/>`;
  } else if (profile.facialHair === 'goatee') {
    facialMarkup = `<path d="M${85 + dx} 69 Q${90 + dx} 76 ${95 + dx} 69 Z" fill="${INK}"/>`;
  }

  return `${features}${glassesMarkup}${facialMarkup}`;
}

function buildTopPatternMarkup(profile, torsoFill) {
  // Natural trapezius -> shoulder -> tapered waist silhouette
  const bodyPath = 'M82 81 C70 83 57 89 55 103 L52 195 L128 195 L125 103 C123 89 110 83 98 81 Z';
  const foldLines = `<path d="M64 128 Q68 134 65 142 M116 128 Q112 134 115 142" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round" opacity="0.45"/>`;

  if (profile.topStyle === 'striped') {
    return `
      <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.3" stroke-linejoin="round"/>
      <g stroke="${INK}" stroke-width="3">
        <line x1="56" y1="106" x2="124" y2="106"/>
        <line x1="55" y1="118" x2="125" y2="118"/>
        <line x1="54" y1="130" x2="126" y2="130"/>
        <line x1="54" y1="142" x2="126" y2="142"/>
        <line x1="53" y1="154" x2="127" y2="154"/>
        <line x1="53" y1="166" x2="127" y2="166"/>
      </g>
    `;
  }
  if (profile.topStyle === 'hoodie') {
    return `
      <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.3" stroke-linejoin="round"/>
      <path d="M74 84 Q90 97 106 84" fill="none" stroke="${INK}" stroke-width="2.2"/>
      <line x1="84" y1="92" x2="84" y2="115" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
      <line x1="96" y1="92" x2="96" y2="115" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
      ${foldLines}
    `;
  }
  if (profile.topStyle === 'collar') {
    return `
      <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.3" stroke-linejoin="round"/>
      <path d="M77 83 L90 100 L103 83" fill="none" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
      <line x1="90" y1="100" x2="90" y2="168" stroke="${INK}" stroke-width="1.7"/>
      ${foldLines}
    `;
  }
  return `
    <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.3" stroke-linejoin="round"/>
    <path d="M79 83 Q90 93 101 83" fill="none" stroke="${INK}" stroke-width="2.1"/>
    ${foldLines}
  `;
}

function buildOrganicArm(side, torsoFill, skin) {
  const dir = side === 'l' ? -1 : 1;
  // Tapered upper arm sleeve + tapered forearm + stylized hand with thumb curve
  return `
    <path d="M${-6 * dir} -2 C${-8 * dir} 12 ${-12 * dir} 24 ${-13 * dir} 34 L${-3 * dir} 35 C${-2 * dir} 24 ${2 * dir} 12 ${5 * dir} -1 Z" fill="${torsoFill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
    <g class="forearm-${side}" transform="translate(${-8 * dir},34)">
      <path d="M${-4.5 * dir} 0 C${-5 * dir} 11 ${-5 * dir} 22 ${-4 * dir} 30 L${2.5 * dir} 30 C${3.5 * dir} 22 ${4 * dir} 11 ${4 * dir} 0 Z" fill="${skin}" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
      <path d="M${-4 * dir} 30 C${-5 * dir} 35 ${-3 * dir} 40 ${0} 40 C${3 * dir} 40 ${5 * dir} 36 ${4 * dir} 32 C${2 * dir} 30 ${0} 29 ${-4 * dir} 30 Z" fill="${skin}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    </g>
  `;
}

function buildHeadAndEars(profile) {
  // Organic human head contour (gentle temple/cheek curve + rounded chin) + ears
  const headPath = 'M73 50 C73 36 81 31 90 31 C99 31 107 36 107 50 C107 64 99 75 90 75 C81 75 73 64 73 50 Z';
  return `
    ${profile.hairStyle === 'headscarf' ? buildHairMarkup('headscarf') : ''}
    <path d="M72 52 C68 52 68 60 73 60" fill="${profile.skin}" stroke="${INK}" stroke-width="2"/>
    <path d="M108 52 C112 52 112 60 107 60" fill="${profile.skin}" stroke="${INK}" stroke-width="2"/>
    <path d="${headPath}" fill="${profile.skin}" stroke="${INK}" stroke-width="2.3"/>
    ${profile.hairStyle !== 'headscarf' ? buildHairMarkup(profile.hairStyle) : ''}
    ${buildFaceMarkup(profile)}
  `;
}

/**
 * Generates one self-contained SVG string per person (waist-up or seated full-body).
 */
export function buildPersonSvgMarkup(profile, isLocked = false) {
  const bw = profile.buildScale;
  const torsoFill = isLocked ? '#e3f1ea' : profile.topFill;

  if (profile.seated) {
    return `<svg viewBox="0 0 180 220" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <line x1="48" y1="88" x2="52" y2="148"/>
        <line x1="52" y1="148" x2="104" y2="148"/>
        <line x1="58" y1="148" x2="56" y2="205"/>
        <line x1="98" y1="148" x2="100" y2="205"/>
      </g>
      <g class="legs">
        <path d="M74 136 L108 136 L108 148 L74 148 Z" fill="#e4e4e0" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
        <g class="active-shin" transform="translate(104,142)">
          <path d="M-6 0 L-5 50 L6 50 L5 0 Z" fill="#f0f0ec" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M-5 50 L11 50 C14 50 15 56 10 56 L-6 56 Z" fill="${INK}"/>
        </g>
      </g>
      <g class="trunk" transform="translate(90,145)">
        <g transform="translate(-90,-145) scale(${bw.toFixed(2)},1)" style="transform-origin:90px 120px">
          ${buildTopPatternMarkup(profile, torsoFill)}
          <path d="M83 71 L83 84 Q90 87 97 84 L97 71 Z" fill="${profile.skin}" stroke="${INK}" stroke-width="2.1"/>
          <g class="head-grp" transform="translate(90,74)">
            <g transform="translate(-90,-74)">
              ${buildHeadAndEars(profile)}
            </g>
          </g>
          <g class="arm-r" transform="translate(116,96)">
            ${buildOrganicArm('r', torsoFill, profile.skin)}
          </g>
        </g>
      </g>
    </svg>`;
  }

  return `<svg viewBox="0 0 180 220" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g class="trunk" transform="translate(90,185)">
      <g transform="translate(-90,-185)">
        <g class="arm-l" transform="translate(60,96)">
          ${buildOrganicArm('l', torsoFill, profile.skin)}
        </g>
        <g class="arm-r" transform="translate(120,96)">
          ${buildOrganicArm('r', torsoFill, profile.skin)}
        </g>
        <g transform="scale(${bw.toFixed(2)},1)" style="transform-origin:90px 130px">
          ${buildTopPatternMarkup(profile, torsoFill)}
        </g>
        <path d="M83 71 L83 84 Q90 87 97 84 L97 71 Z" fill="${profile.skin}" stroke="${INK}" stroke-width="2.1"/>
        <g class="head-grp" transform="translate(90,74)">
          <g transform="translate(-90,-74)">
            ${buildHeadAndEars(profile)}
          </g>
        </g>
        <g class="pose-overlay" style="display:none" stroke="#2e7d5b" stroke-width="1.8" fill="#ffffff">
          <line class="ov-sh" x1="60" y1="96" x2="120" y2="96"/>
          <line class="ov-ra" x1="120" y1="96" x2="128" y2="130"/>
          <line class="ov-la" x1="60" y1="96" x2="52" y2="130"/>
          <circle cx="90" cy="54" r="2.8"/>
          <circle cx="60" cy="96" r="2.8"/>
          <circle cx="120" cy="96" r="2.8"/>
        </g>
      </g>
    </g>
  </svg>`;
}

/**
 * Smooth human-like easing curve with a brief natural hold at peak contraction.
 */
function humanRepWave(tSec, freq, phaseOffset) {
  const raw = 0.5 - 0.5 * Math.cos(tSec * freq + phaseOffset);
  // Smoothstep + gentle plateau at peak
  const smooth = raw * raw * (3 - 2 * raw);
  return Math.min(1, smooth * 1.06);
}

/**
 * Applies natural eased joint rotations + subtle breathing around anatomical pivots.
 */
export function animatePersonSvg(svgEl, profile, timeSec, isLocked) {
  if (!svgEl) return;
  const wave01 = humanRepWave(timeSec, profile.freq, profile.phaseOffset);
  const s = Math.sin(timeSec * profile.freq + profile.phaseOffset);
  const breathY = Math.sin(timeSec * 1.1 + profile.phaseOffset) * 1.4;

  const trunk = svgEl.querySelector('.trunk');
  const headGrp = svgEl.querySelector('.head-grp');
  const armL = svgEl.querySelector('.arm-l');
  const forearmL = svgEl.querySelector('.forearm-l');
  const armR = svgEl.querySelector('.arm-r');
  const forearmR = svgEl.querySelector('.forearm-r');
  const activeShin = svgEl.querySelector('.active-shin');
  const overlay = svgEl.querySelector('.pose-overlay');

  let trunkDeg = 0;
  let headDeg = 0;
  let lArmDeg = 0;
  let lForearmDeg = 0;
  let rArmDeg = 0;
  let rForearmDeg = 0;
  let shinDeg = 0;

  switch (profile.exercise) {
    case 'shoulder_abduction':
      lArmDeg = wave01 * 72;
      rArmDeg = -wave01 * 72;
      lForearmDeg = 8 + wave01 * 14;
      rForearmDeg = -8 - wave01 * 14;
      headDeg = s * 1.5;
      break;
    case 'bicep_curl':
      rArmDeg = -6 - wave01 * 5;
      rForearmDeg = -wave01 * 112;
      lArmDeg = 4;
      lForearmDeg = 12 + wave01 * 8;
      trunkDeg = -wave01 * 1.5;
      break;
    case 'overhead_reach':
      lArmDeg = wave01 * 126;
      rArmDeg = -wave01 * 126;
      lForearmDeg = -wave01 * 22;
      rForearmDeg = wave01 * 22;
      headDeg = -wave01 * 3;
      break;
    case 'shoulder_rolls':
      lArmDeg = 6 + s * 11;
      rArmDeg = -6 - s * 11;
      lForearmDeg = 10 + s * 6;
      rForearmDeg = -10 - s * 6;
      trunkDeg = s * 2.2;
      break;
    case 'neck_tilt':
      headDeg = s * 15;
      lArmDeg = s * 3;
      rArmDeg = s * 3;
      break;
    case 'trunk_side_bend':
      trunkDeg = s * 11;
      lArmDeg = s * 14;
      rArmDeg = s * 14;
      headDeg = s * 4;
      break;
    case 'seated_knee_extension':
      shinDeg = -wave01 * 78;
      rForearmDeg = -12 - wave01 * 14;
      trunkDeg = -wave01 * 2;
      break;
  }

  if (trunk) {
    const ty = (profile.seated ? 145 : 185) + breathY;
    trunk.setAttribute('transform', `translate(90,${ty.toFixed(1)}) rotate(${trunkDeg.toFixed(1)})`);
  }
  if (headGrp) headGrp.setAttribute('transform', `translate(90,74) rotate(${headDeg.toFixed(1)})`);
  if (armL) armL.setAttribute('transform', `translate(60,96) rotate(${lArmDeg.toFixed(1)})`);
  if (forearmL) forearmL.setAttribute('transform', `translate(8,34) rotate(${lForearmDeg.toFixed(1)})`);
  if (armR) armR.setAttribute('transform', `translate(${profile.seated ? 116 : 120},96) rotate(${rArmDeg.toFixed(1)})`);
  if (forearmR) forearmR.setAttribute('transform', `translate(-8,34) rotate(${rForearmDeg.toFixed(1)})`);
  if (activeShin) activeShin.setAttribute('transform', `translate(104,142) rotate(${shinDeg.toFixed(1)})`);
  if (overlay) overlay.style.display = isLocked ? 'block' : 'none';
}
