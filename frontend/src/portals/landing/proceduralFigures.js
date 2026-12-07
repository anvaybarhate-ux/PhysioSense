/**
 * Hand-drawn monochrome line-art procedural figure library (pure JS/SVG, no external assets).
 * Natural Open-Peeps human proportions: sloped shoulders, tapered chest/waist, armhole seams,
 * properly pivoted upper arms/forearms/hands, organic head/jawline/ears, and eased movements.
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
const SKIN_TONES = ['#ffffff', '#f8f6f2', '#f1ede6', '#eae4da'];
const TOP_FILLS = ['#ffffff', '#f5f5f2', '#ebebea', '#e2e2de'];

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
    buildScale: 0.94 + ((index * 13) % 14) / 100, // 0.94..1.07
    phaseOffset: (index * 1.37 + rowIndex * 0.9) % (Math.PI * 2),
    freq: 1.2 + ((index % 5) * 0.14)
  };
}

function buildHairMarkup(style) {
  switch (style) {
    case 'bald':
      return `<path d="M84 40 Q90 36 96 40" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`;
    case 'short_crop':
      return `<path d="M74 52 C73 36 81 29 91 29 C102 29 108 37 107 51 C103 42 97 39 90 39 C82 39 77 43 74 52 Z" fill="${INK}"/>`;
    case 'curly':
      return `<path d="M71 54 C66 45 70 35 77 32 C81 26 90 24 98 28 C106 27 112 34 110 44 C114 49 110 55 106 56 C103 45 97 40 90 40 C81 40 75 45 71 54 Z" fill="${INK}"/>`;
    case 'afro':
      return `<circle cx="90" cy="45" r="24" fill="${INK}"/>`;
    case 'long_straight':
      return `<path d="M71 50 C71 33 79 27 90 27 C102 27 109 34 109 50 L113 88 L103 88 L104 52 C99 42 95 39 90 39 C84 39 79 43 76 52 L77 88 L67 88 Z" fill="${INK}"/>`;
    case 'bun':
      return `<circle cx="90" cy="23" r="8" fill="${INK}"/><path d="M74 50 C74 35 80 30 90 30 C100 30 106 35 106 50 C102 42 96 39 90 39 C84 39 78 42 74 50 Z" fill="${INK}"/>`;
    case 'ponytail':
      return `<path d="M105 37 C118 37 120 56 114 73 C110 64 108 52 104 45 Z" fill="${INK}"/><path d="M74 51 C74 35 80 30 90 30 C100 30 106 35 106 51 C102 42 96 39 90 39 C84 39 78 42 74 51 Z" fill="${INK}"/>`;
    case 'cap':
      return `<path d="M73 47 C73 34 81 28 91 28 C101 28 107 35 107 46 L120 48 L107 50 L73 47 Z" fill="${INK}"/>`;
    case 'headscarf':
      return `<path d="M70 54 C70 33 79 26 90 26 C102 26 110 34 110 54 L114 86 Q90 92 66 86 Z" fill="#e8e8e4" stroke="${INK}" stroke-width="2.1"/>`;
    case 'parted':
      return `<path d="M74 52 C73 35 81 28 92 28 C103 28 108 36 107 51 C102 41 96 38 86 40 C80 42 76 46 74 52 Z" fill="${INK}"/>`;
    case 'buzz':
      return `<path d="M75 49 C75 36 81 31 90 31 C99 31 105 36 105 49 C101 42 96 39 90 39 C84 39 79 42 75 49 Z" fill="#3a3b38"/>`;
    case 'wavy_bob':
    default:
      return `<path d="M70 52 C70 34 79 28 90 28 C102 28 110 35 110 52 Q113 69 106 75 L103 51 C99 42 95 39 90 39 C84 39 79 43 76 51 L73 75 Q67 69 70 52 Z" fill="${INK}"/>`;
  }
}

function buildFaceMarkup(profile) {
  const dx = profile.gazeTurn * 2.2;
  const mouthCurve =
    profile.index % 3 === 0
      ? `M${86 + dx} 65 Q${90 + dx} 67 ${94 + dx} 65`
      : `M${85 + dx} 64 Q${90 + dx} 68 ${95 + dx} 64`;

  const features = `
    <circle cx="${84 + dx}" cy="53" r="1.7" fill="${INK}"/>
    <circle cx="${96 + dx}" cy="53" r="1.7" fill="${INK}"/>
    <path d="M${80 + dx} 48.5 Q${84 + dx} 46.8 ${87 + dx} 48.5" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M${93 + dx} 48.5 Q${96 + dx} 46.8 ${100 + dx} 48.5" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M${90 + dx * 1.2} 53 L${89 + dx * 1.3} 59 L${92 + dx * 1.2} 60" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${mouthCurve}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
  `;

  let glassesMarkup = '';
  if (profile.glasses === 'round') {
    glassesMarkup = `
      <circle cx="${84 + dx}" cy="53" r="4.8" fill="none" stroke="${INK}" stroke-width="1.5"/>
      <circle cx="${96 + dx}" cy="53" r="4.8" fill="none" stroke="${INK}" stroke-width="1.5"/>
      <line x1="${88.8 + dx}" y1="53" x2="${91.2 + dx}" y2="53" stroke="${INK}" stroke-width="1.5"/>
    `;
  } else if (profile.glasses === 'square') {
    glassesMarkup = `
      <rect x="${78.5 + dx}" y="48.5" width="10" height="8" rx="1.8" fill="none" stroke="${INK}" stroke-width="1.5"/>
      <rect x="${91.5 + dx}" y="48.5" width="10" height="8" rx="1.8" fill="none" stroke="${INK}" stroke-width="1.5"/>
      <line x1="${88.5 + dx}" y1="52.5" x2="${91.5 + dx}" y2="52.5" stroke="${INK}" stroke-width="1.5"/>
    `;
  }

  let facialMarkup = '';
  if (profile.facialHair === 'moustache') {
    facialMarkup = `<path d="M${84 + dx} 61.8 Q${90 + dx} 59.8 ${96 + dx} 61.8 Q${93 + dx} 63.6 ${90 + dx} 62.8 Q${87 + dx} 63.6 ${84 + dx} 61.8 Z" fill="${INK}"/>`;
  } else if (profile.facialHair === 'beard') {
    facialMarkup = `<path d="M75 58 C75 70 82 75 90 75 C98 75 105 70 105 58 C102 65 97 68 90 68 C83 68 78 65 75 58 Z" fill="${INK}"/>`;
  } else if (profile.facialHair === 'goatee') {
    facialMarkup = `<path d="M${85.5 + dx} 68 Q${90 + dx} 74 ${94.5 + dx} 68 Z" fill="${INK}"/>`;
  }

  return `${features}${glassesMarkup}${facialMarkup}`;
}

function buildTopPatternMarkup(profile, torsoFill) {
  // Natural human shoulders sloping from neck (y=80) to shoulder joints (x=64/116, y=93),
  // tapering through the ribcage to waist (x=67/113, y=158) and flaring slightly at hips (y=195)
  const bodyPath =
    'M83 79 C75 83 65 87 63 95 L66 155 L63 195 L117 195 L114 155 L117 95 C115 87 105 83 97 79 Z';

  if (profile.topStyle === 'striped') {
    return `
      <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
      <g stroke="${INK}" stroke-width="2.8">
        <line x1="65" y1="103" x2="115" y2="103"/>
        <line x1="65" y1="114" x2="115" y2="114"/>
        <line x1="65" y1="125" x2="115" y2="125"/>
        <line x1="66" y1="136" x2="114" y2="136"/>
        <line x1="66" y1="147" x2="114" y2="147"/>
        <line x1="66" y1="158" x2="114" y2="158"/>
      </g>
    `;
  }
  if (profile.topStyle === 'hoodie') {
    return `
      <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M77 82 Q90 95 103 82" fill="none" stroke="${INK}" stroke-width="2"/>
      <line x1="85" y1="90" x2="85" y2="112" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
      <line x1="95" y1="90" x2="95" y2="112" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
    `;
  }
  if (profile.topStyle === 'collar') {
    return `
      <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M79 81 L90 98 L101 81" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M79 81 L74 96 L87 95 M101 81 L106 96 L93 95" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
      <line x1="90" y1="98" x2="90" y2="165" stroke="${INK}" stroke-width="1.6"/>
    `;
  }
  return `
    <path d="${bodyPath}" fill="${torsoFill}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M80 81 Q90 91 100 81" fill="none" stroke="${INK}" stroke-width="2"/>
  `;
}

function buildOrganicArm(side, torsoFill, skin) {
  const dir = side === 'l' ? -1 : 1;
  // Upper arm tapers from shoulder (0,0) to elbow (dir*7, 32), forearm from (0,0) to hand (dir*3, 28)
  return `
    <path d="M${-5 * dir} -2 C${-1 * dir} 10 ${2 * dir} 22 ${4 * dir} 32 L${11 * dir} 32 C${11 * dir} 21 ${8 * dir} 9 ${4 * dir} -2 Z" fill="${torsoFill}" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
    <g class="forearm-${side}" transform="translate(${7 * dir},32)">
      <path d="M${-3.5 * dir} 0 C${-3 * dir} 10 ${-1 * dir} 20 ${0} 28 L${5 * dir} 28 C${6 * dir} 20 ${5 * dir} 10 ${3.5 * dir} 0 Z" fill="${skin}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M${-1 * dir} 28 C${-2 * dir} 33 ${0} 37 ${2.5 * dir} 37 C${5 * dir} 37 ${6.5 * dir} 33 ${5 * dir} 29 C${3 * dir} 27 ${1 * dir} 27 ${-1 * dir} 28 Z" fill="${skin}" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/>
    </g>
  `;
}

function buildHeadAndEars(profile) {
  const headPath = 'M75 50 C75 37 82 32 90 32 C98 32 105 37 105 50 C105 63 98 73 90 73 C82 73 75 63 75 50 Z';
  return `
    ${profile.hairStyle === 'headscarf' ? buildHairMarkup('headscarf') : ''}
    <path d="M74 52 C70 52 70 59 75 59" fill="${profile.skin}" stroke="${INK}" stroke-width="1.9"/>
    <path d="M106 52 C110 52 110 59 105 59" fill="${profile.skin}" stroke="${INK}" stroke-width="1.9"/>
    <path d="${headPath}" fill="${profile.skin}" stroke="${INK}" stroke-width="2.2"/>
    ${profile.hairStyle !== 'headscarf' ? buildHairMarkup(profile.hairStyle) : ''}
    ${buildFaceMarkup(profile)}
  `;
}

export function buildPersonSvgMarkup(profile, isLocked = false) {
  const bw = profile.buildScale;
  const torsoFill = isLocked ? '#e3f1ea' : profile.topFill;

  if (profile.seated) {
    return `<svg viewBox="0 0 180 220" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <line x1="56" y1="90" x2="60" y2="148"/>
        <line x1="60" y1="148" x2="106" y2="148"/>
        <line x1="64" y1="148" x2="62" y2="205"/>
        <line x1="100" y1="148" x2="102" y2="205"/>
      </g>
      <g class="legs">
        <path d="M76 136 L108 136 L108 148 L76 148 Z" fill="#e4e4e0" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
        <g class="active-shin" transform="translate(104,142)">
          <path d="M-5.5 0 L-4.5 50 L5.5 50 L4.5 0 Z" fill="#f0f0ec" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
          <path d="M-4.5 50 L10 50 C13 50 14 55 9 55 L-5.5 55 Z" fill="${INK}"/>
        </g>
      </g>
      <g class="trunk" transform="translate(90,145)">
        <g transform="translate(-90,-145) scale(${bw.toFixed(2)},1)" style="transform-origin:90px 120px">
          ${buildTopPatternMarkup(profile, torsoFill)}
          <path d="M84 70 L84 82 Q90 85 96 82 L96 70 Z" fill="${profile.skin}" stroke="${INK}" stroke-width="2"/>
          <g class="head-grp" transform="translate(90,72)">
            <g transform="translate(-90,-72)">
              ${buildHeadAndEars(profile)}
            </g>
          </g>
          <g class="arm-r" transform="translate(114,96)">
            ${buildOrganicArm('r', torsoFill, profile.skin)}
          </g>
        </g>
      </g>
    </svg>`;
  }

  return `<svg viewBox="0 0 180 220" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g class="trunk" transform="translate(90,185)">
      <g transform="translate(-90,-185)">
        <g transform="scale(${bw.toFixed(2)},1)" style="transform-origin:90px 130px">
          ${buildTopPatternMarkup(profile, torsoFill)}
        </g>
        <g class="arm-l" transform="translate(64,95)">
          ${buildOrganicArm('l', torsoFill, profile.skin)}
        </g>
        <g class="arm-r" transform="translate(116,95)">
          ${buildOrganicArm('r', torsoFill, profile.skin)}
        </g>
        <path d="M84 70 L84 82 Q90 85 96 82 L96 70 Z" fill="${profile.skin}" stroke="${INK}" stroke-width="2"/>
        <g class="head-grp" transform="translate(90,72)">
          <g transform="translate(-90,-72)">
            ${buildHeadAndEars(profile)}
          </g>
        </g>
        <g class="pose-overlay" style="display:none" stroke="#2e7d5b" stroke-width="1.8" fill="#ffffff">
          <line class="ov-sh" x1="64" y1="95" x2="116" y2="95"/>
          <line class="ov-ra" x1="116" y1="95" x2="123" y2="127"/>
          <line class="ov-la" x1="64" y1="95" x2="57" y2="127"/>
          <circle cx="90" cy="53" r="2.6"/>
          <circle cx="64" cy="95" r="2.6"/>
          <circle cx="116" cy="95" r="2.6"/>
        </g>
      </g>
    </g>
  </svg>`;
}

function humanRepWave(tSec, freq, phaseOffset) {
  const raw = 0.5 - 0.5 * Math.cos(tSec * freq + phaseOffset);
  const smooth = raw * raw * (3 - 2 * raw);
  return Math.min(1, smooth * 1.06);
}

export function animatePersonSvg(svgEl, profile, timeSec, isLocked) {
  if (!svgEl) return;
  const wave01 = humanRepWave(timeSec, profile.freq, profile.phaseOffset);
  const s = Math.sin(timeSec * profile.freq + profile.phaseOffset);
  const breathY = Math.sin(timeSec * 1.1 + profile.phaseOffset) * 1.3;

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
      lArmDeg = wave01 * 70;
      rArmDeg = -wave01 * 70;
      lForearmDeg = 8 + wave01 * 12;
      rForearmDeg = -8 - wave01 * 12;
      headDeg = s * 1.5;
      break;
    case 'bicep_curl':
      rArmDeg = -6 - wave01 * 4;
      rForearmDeg = -wave01 * 108;
      lArmDeg = 4;
      lForearmDeg = 10 + wave01 * 6;
      trunkDeg = -wave01 * 1.4;
      break;
    case 'overhead_reach':
      lArmDeg = wave01 * 122;
      rArmDeg = -wave01 * 122;
      lForearmDeg = -wave01 * 20;
      rForearmDeg = wave01 * 20;
      headDeg = -wave01 * 2.5;
      break;
    case 'shoulder_rolls':
      lArmDeg = 6 + s * 10;
      rArmDeg = -6 - s * 10;
      lForearmDeg = 8 + s * 5;
      rForearmDeg = -8 - s * 5;
      trunkDeg = s * 2;
      break;
    case 'neck_tilt':
      headDeg = s * 13;
      lArmDeg = s * 2.5;
      rArmDeg = s * 2.5;
      break;
    case 'trunk_side_bend':
      trunkDeg = s * 9;
      lArmDeg = s * 12;
      rArmDeg = s * 12;
      headDeg = s * 3.5;
      break;
    case 'seated_knee_extension':
      shinDeg = -wave01 * 76;
      rForearmDeg = -10 - wave01 * 12;
      trunkDeg = -wave01 * 1.8;
      break;
  }

  if (trunk) {
    const ty = (profile.seated ? 145 : 185) + breathY;
    trunk.setAttribute('transform', `translate(90,${ty.toFixed(1)}) rotate(${trunkDeg.toFixed(1)})`);
  }
  if (headGrp) headGrp.setAttribute('transform', `translate(90,72) rotate(${headDeg.toFixed(1)})`);
  if (armL) armL.setAttribute('transform', `translate(64,95) rotate(${lArmDeg.toFixed(1)})`);
  if (forearmL) forearmL.setAttribute('transform', `translate(-7,32) rotate(${lForearmDeg.toFixed(1)})`);
  if (armR) armR.setAttribute('transform', `translate(${profile.seated ? 114 : 116},95) rotate(${rArmDeg.toFixed(1)})`);
  if (forearmR) forearmR.setAttribute('transform', `translate(7,32) rotate(${rForearmDeg.toFixed(1)})`);
  if (activeShin) activeShin.setAttribute('transform', `translate(104,142) rotate(${shinDeg.toFixed(1)})`);
  if (overlay) overlay.style.display = isLocked ? 'block' : 'none';
}
