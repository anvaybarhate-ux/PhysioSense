/**
 * Hand-drawn monochrome line-art procedural figure library (pure JS/SVG, no external assets).
 * Includes 12+ hairstyles, glasses, facial hair, 4+ monochrome/warm skin tones, 4 top styles,
 * waist-up articulated upper bodies + full-body seated figures on chairs, and 7 desynchronised
 * physiotherapy exercises driven by sine waves around joint pivots.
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
// 4+ subtle monochrome/warm-paper skin tones
const SKIN_TONES = ['#ffffff', '#f6f3ed', '#ede8df', '#e3ddd2'];
const TOP_FILLS = ['#ffffff', '#f3f3f0', '#e7e7e3', '#dcdcd7'];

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

  const depth = totalRows > 1 ? rowIndex / (totalRows - 1) : 1; // 0 = farthest, 1 = front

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
    buildScale: 0.9 + ((index * 19) % 20) / 100, // 0.90..1.09
    phaseOffset: (index * 1.37 + rowIndex * 0.9) % (Math.PI * 2),
    freq: 1.45 + ((index % 5) * 0.16),
    dir: index % 2 === 0 ? 1 : -1
  };
}

function buildHairMarkup(style) {
  switch (style) {
    case 'bald':
      return `<path d="M84 42 Q90 38 96 42" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`;
    case 'short_crop':
      return `<path d="M71 54 C70 36 80 28 91 28 C103 28 111 37 110 53 C106 43 99 40 90 40 C81 40 75 44 71 54 Z" fill="${INK}"/>`;
    case 'curly':
      return `<path d="M68 56 C63 46 68 35 76 32 C80 25 90 23 98 27 C107 26 115 34 113 44 C117 50 113 57 109 58 C106 46 99 41 90 41 C80 41 73 47 68 56 Z" fill="${INK}"/>`;
    case 'afro':
      return `<circle cx="90" cy="46" r="27" fill="${INK}"/>`;
    case 'long_straight':
      return `<path d="M68 52 C68 32 78 26 90 26 C103 26 112 33 112 52 L115 92 L105 92 L106 54 C101 44 96 41 90 41 C83 41 78 45 74 54 L75 92 L65 92 Z" fill="${INK}"/>`;
    case 'bun':
      return `<circle cx="90" cy="23" r="9" fill="${INK}"/><path d="M71 52 C71 35 79 29 90 29 C101 29 109 35 109 52 C104 43 97 40 90 40 C83 40 76 43 71 52 Z" fill="${INK}"/>`;
    case 'ponytail':
      return `<path d="M108 38 C122 38 124 58 117 76 C113 67 111 54 107 47 Z" fill="${INK}"/><path d="M71 53 C71 35 79 29 90 29 C101 29 109 35 109 53 C104 43 97 40 90 40 C83 40 76 43 71 53 Z" fill="${INK}"/>`;
    case 'cap':
      return `<path d="M70 48 C70 33 80 27 91 27 C102 27 110 34 110 47 L123 49 L110 51 L70 48 Z" fill="${INK}"/>`;
    case 'headscarf':
      return `<path d="M67 56 C67 32 78 25 90 25 C103 25 113 33 113 56 L116 90 Q90 97 64 90 Z" fill="#e6e6e2" stroke="${INK}" stroke-width="2.3"/>`;
    case 'parted':
      return `<path d="M71 54 C70 35 80 27 92 27 C104 27 111 36 110 53 C105 42 97 38 86 41 C79 43 74 48 71 54 Z" fill="${INK}"/>`;
    case 'buzz':
      return `<path d="M72 51 C72 36 80 30 90 30 C100 30 108 36 108 51 C104 43 97 40 90 40 C83 40 76 43 72 51 Z" fill="#3b3c39"/>`;
    case 'wavy_bob':
    default:
      return `<path d="M67 54 C67 33 78 27 90 27 C103 27 113 34 113 54 Q116 72 109 78 L106 53 C101 43 96 40 90 40 C83 40 78 44 74 53 L71 78 Q64 72 67 54 Z" fill="${INK}"/>`;
  }
}

function buildFaceMarkup(profile) {
  const eyes = `
    <circle cx="83" cy="54" r="1.9" fill="${INK}"/>
    <circle cx="97" cy="54" r="1.9" fill="${INK}"/>
    <path d="M79 49 Q83 47 86 49" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M94 49 Q97 47 101 49" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M90 54 L89 60 L92 61" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M85 66 Q90 69 95 66" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
  `;

  let glassesMarkup = '';
  if (profile.glasses === 'round') {
    glassesMarkup = `
      <circle cx="83" cy="54" r="5.5" fill="none" stroke="${INK}" stroke-width="1.7"/>
      <circle cx="97" cy="54" r="5.5" fill="none" stroke="${INK}" stroke-width="1.7"/>
      <line x1="88.5" y1="54" x2="91.5" y2="54" stroke="${INK}" stroke-width="1.7"/>
    `;
  } else if (profile.glasses === 'square') {
    glassesMarkup = `
      <rect x="77" y="49" width="11" height="9" rx="2" fill="none" stroke="${INK}" stroke-width="1.7"/>
      <rect x="92" y="49" width="11" height="9" rx="2" fill="none" stroke="${INK}" stroke-width="1.7"/>
      <line x1="88" y1="53" x2="92" y2="53" stroke="${INK}" stroke-width="1.7"/>
    `;
  }

  let facialMarkup = '';
  if (profile.facialHair === 'moustache') {
    facialMarkup = `<path d="M84 63 Q90 61 96 63 Q93 65 90 64 Q87 65 84 63 Z" fill="${INK}"/>`;
  } else if (profile.facialHair === 'beard') {
    facialMarkup = `<path d="M73 59 C73 72 81 78 90 78 C99 78 107 72 107 59 C104 67 98 70 90 70 C82 70 76 67 73 59 Z" fill="${INK}"/>`;
  } else if (profile.facialHair === 'goatee') {
    facialMarkup = `<path d="M85 70 Q90 77 95 70 Z" fill="${INK}"/>`;
  }

  return `${eyes}${glassesMarkup}${facialMarkup}`;
}

function buildTopPatternMarkup(profile, torsoFill) {
  if (profile.topStyle === 'striped') {
    return `
      <path d="M56 102 C56 90 68 85 90 85 C112 85 124 90 124 102 L127 195 L53 195 Z" fill="${torsoFill}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
      <g stroke="${INK}" stroke-width="3.2">
        <line x1="57" y1="106" x2="123" y2="106"/>
        <line x1="56" y1="118" x2="124" y2="118"/>
        <line x1="55" y1="130" x2="125" y2="130"/>
        <line x1="55" y1="142" x2="125" y2="142"/>
        <line x1="54" y1="154" x2="126" y2="154"/>
        <line x1="54" y1="166" x2="126" y2="166"/>
      </g>
    `;
  }
  if (profile.topStyle === 'hoodie') {
    return `
      <path d="M56 102 C56 90 68 85 90 85 C112 85 124 90 124 102 L127 195 L53 195 Z" fill="${torsoFill}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M74 87 Q90 98 106 87" fill="none" stroke="${INK}" stroke-width="2.2"/>
      <line x1="84" y1="93" x2="84" y2="116" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="96" y1="93" x2="96" y2="116" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
    `;
  }
  if (profile.topStyle === 'collar') {
    return `
      <path d="M56 102 C56 90 68 85 90 85 C112 85 124 90 124 102 L127 195 L53 195 Z" fill="${torsoFill}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M78 86 L90 101 L102 86" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
      <line x1="90" y1="101" x2="90" y2="165" stroke="${INK}" stroke-width="1.8"/>
    `;
  }
  return `
    <path d="M56 102 C56 90 68 85 90 85 C112 85 124 90 124 102 L127 195 L53 195 Z" fill="${torsoFill}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M79 86 Q90 95 101 86" fill="none" stroke="${INK}" stroke-width="2.2"/>
  `;
}

/**
 * Generates one self-contained SVG string per person (waist-up or seated full-body).
 */
export function buildPersonSvgMarkup(profile, isLocked = false) {
  const bw = profile.buildScale;
  const torsoFill = isLocked ? '#e3f1ea' : profile.topFill;

  // Seated full-body figure (for left & right edges)
  if (profile.seated) {
    return `<svg viewBox="0 0 180 220" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g stroke="${INK}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <line x1="48" y1="90" x2="52" y2="148"/>
        <line x1="52" y1="148" x2="104" y2="148"/>
        <line x1="58" y1="148" x2="56" y2="205"/>
        <line x1="98" y1="148" x2="100" y2="205"/>
      </g>
      <g class="legs">
        <path d="M74 142 L106 142 L108 196" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M74 142 L106 142 L108 196" fill="none" stroke="#e4e4e0" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
        <g class="active-shin" transform="translate(106,142)">
          <line x1="0" y1="0" x2="0" y2="52" stroke="${INK}" stroke-width="14" stroke-linecap="round"/>
          <line x1="0" y1="0" x2="0" y2="52" stroke="#f0f0ec" stroke-width="9.5" stroke-linecap="round"/>
        </g>
      </g>
      <g class="trunk" transform="translate(90,145)">
        <g transform="translate(-90,-145) scale(${bw.toFixed(2)},1)" style="transform-origin:90px 120px">
          ${buildTopPatternMarkup(profile, torsoFill)}
          <rect x="83" y="72" width="14" height="16" rx="4" fill="${profile.skin}" stroke="${INK}" stroke-width="2.2"/>
          <g class="head-grp" transform="translate(90,74)">
            <g transform="translate(-90,-74)">
              ${profile.hairStyle === 'headscarf' ? buildHairMarkup('headscarf') : ''}
              <ellipse cx="90" cy="56" rx="18" ry="20" fill="${profile.skin}" stroke="${INK}" stroke-width="2.4"/>
              ${profile.hairStyle !== 'headscarf' ? buildHairMarkup(profile.hairStyle) : ''}
              ${buildFaceMarkup(profile)}
            </g>
          </g>
          <g class="arm-r" transform="translate(115,96)">
            <path d="M0 0 L8 28" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>
            <path d="M0 0 L8 28" fill="none" stroke="${torsoFill}" stroke-width="7.5" stroke-linecap="round"/>
            <g class="forearm-r" transform="translate(8,28)">
              <line x1="0" y1="0" x2="18" y2="12" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>
              <line x1="0" y1="0" x2="18" y2="12" stroke="${profile.skin}" stroke-width="6" stroke-linecap="round"/>
              <circle cx="19" cy="13" r="4.5" fill="${profile.skin}" stroke="${INK}" stroke-width="2"/>
            </g>
          </g>
        </g>
      </g>
    </svg>`;
  }

  // Waist-up articulated figure
  return `<svg viewBox="0 0 180 220" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g class="trunk" transform="translate(90,185)">
      <g transform="translate(-90,-185)">
        <g class="arm-l" transform="translate(59,98)">
          <line x1="0" y1="0" x2="-10" y2="34" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>
          <line x1="0" y1="0" x2="-10" y2="34" stroke="${torsoFill}" stroke-width="8.2" stroke-linecap="round"/>
          <g class="forearm-l" transform="translate(-10,34)">
            <line x1="0" y1="0" x2="-4" y2="30" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>
            <line x1="0" y1="0" x2="-4" y2="30" stroke="${profile.skin}" stroke-width="6.6" stroke-linecap="round"/>
            <circle cx="-4" cy="31" r="5" fill="${profile.skin}" stroke="${INK}" stroke-width="2.1"/>
          </g>
        </g>
        <g class="arm-r" transform="translate(121,98)">
          <line x1="0" y1="0" x2="10" y2="34" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>
          <line x1="0" y1="0" x2="10" y2="34" stroke="${torsoFill}" stroke-width="8.2" stroke-linecap="round"/>
          <g class="forearm-r" transform="translate(10,34)">
            <line x1="0" y1="0" x2="4" y2="30" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>
            <line x1="0" y1="0" x2="4" y2="30" stroke="${profile.skin}" stroke-width="6.6" stroke-linecap="round"/>
            <circle cx="4" cy="31" r="5" fill="${profile.skin}" stroke="${INK}" stroke-width="2.1"/>
          </g>
        </g>
        <g transform="scale(${bw.toFixed(2)},1)" style="transform-origin:90px 130px">
          ${buildTopPatternMarkup(profile, torsoFill)}
        </g>
        <rect x="83" y="72" width="14" height="16" rx="4" fill="${profile.skin}" stroke="${INK}" stroke-width="2.2"/>
        <g class="head-grp" transform="translate(90,74)">
          <g transform="translate(-90,-74)">
            ${profile.hairStyle === 'headscarf' ? buildHairMarkup('headscarf') : ''}
            <ellipse cx="90" cy="56" rx="18" ry="20" fill="${profile.skin}" stroke="${INK}" stroke-width="2.4"/>
            ${profile.hairStyle !== 'headscarf' ? buildHairMarkup(profile.hairStyle) : ''}
            ${buildFaceMarkup(profile)}
          </g>
        </g>
        <g class="pose-overlay" style="display:none" stroke="#2e7d5b" stroke-width="1.8" fill="#ffffff">
          <line class="ov-sh" x1="59" y1="98" x2="121" y2="98"/>
          <line class="ov-ra" x1="121" y1="98" x2="131" y2="132"/>
          <line class="ov-la" x1="59" y1="98" x2="49" y2="132"/>
          <circle cx="90" cy="56" r="2.8"/>
          <circle cx="59" cy="98" r="2.8"/>
          <circle cx="121" cy="98" r="2.8"/>
        </g>
      </g>
    </g>
  </svg>`;
}

/**
 * Applies desynchronised sine-wave joint rotations around shoulder, elbow, neck, trunk, or knee pivots.
 */
export function animatePersonSvg(svgEl, profile, timeSec, isLocked) {
  if (!svgEl) return;
  const s = Math.sin(timeSec * profile.freq + profile.phaseOffset);
  const wave01 = (s + 1) * 0.5;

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
      lArmDeg = wave01 * 68;
      rArmDeg = -wave01 * 68;
      lForearmDeg = wave01 * 12;
      rForearmDeg = -wave01 * 12;
      break;
    case 'bicep_curl':
      rArmDeg = -8;
      rForearmDeg = -wave01 * 108;
      lArmDeg = 6;
      lForearmDeg = wave01 * 20;
      break;
    case 'overhead_reach':
      lArmDeg = wave01 * 122;
      rArmDeg = -wave01 * 122;
      lForearmDeg = -wave01 * 16;
      rForearmDeg = wave01 * 16;
      break;
    case 'shoulder_rolls':
      lArmDeg = 8 + s * 10;
      rArmDeg = -8 - s * 10;
      trunkDeg = s * 2;
      break;
    case 'neck_tilt':
      headDeg = s * 14;
      break;
    case 'trunk_side_bend':
      trunkDeg = s * 11;
      lArmDeg = s * 12;
      rArmDeg = s * 12;
      break;
    case 'seated_knee_extension':
      shinDeg = -wave01 * 76;
      rForearmDeg = -wave01 * 18;
      break;
  }

  if (trunk) trunk.setAttribute('transform', `translate(90,185) rotate(${trunkDeg.toFixed(1)})`);
  if (profile.seated && trunk) {
    trunk.setAttribute('transform', `translate(90,145) rotate(${trunkDeg.toFixed(1)})`);
  }
  if (headGrp) headGrp.setAttribute('transform', `translate(90,74) rotate(${headDeg.toFixed(1)})`);
  if (armL) armL.setAttribute('transform', `translate(59,98) rotate(${lArmDeg.toFixed(1)})`);
  if (forearmL) forearmL.setAttribute('transform', `translate(-10,34) rotate(${lForearmDeg.toFixed(1)})`);
  if (armR) armR.setAttribute('transform', `translate(${profile.seated ? 115 : 121},${profile.seated ? 96 : 98}) rotate(${rArmDeg.toFixed(1)})`);
  if (forearmR) forearmR.setAttribute('transform', `translate(${profile.seated ? 8 : 10},${profile.seated ? 28 : 34}) rotate(${rForearmDeg.toFixed(1)})`);
  if (activeShin) activeShin.setAttribute('transform', `translate(106,142) rotate(${shinDeg.toFixed(1)})`);
  if (overlay) overlay.style.display = isLocked ? 'block' : 'none';
}
