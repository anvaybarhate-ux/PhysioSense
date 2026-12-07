const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const FRONTEND_ROOT = path.resolve(__dirname, '../../frontend');

describe('LandingHero privacy, procedural figures, and lazy-chunk isolation', () => {
  it('proceduralFigures computes valid FK skeletons for all 6 exercises without camera or external assets', async () => {
    const procUrl = pathToFileURL(
      path.join(FRONTEND_ROOT, 'src/portals/landing/proceduralFigures.js')
    ).href;
    const {
      EXERCISE_TYPES,
      createFigureProfile,
      computeSkeletonPose,
      buildFigureSvgMarkup
    } = await import(procUrl);

    assert.deepEqual(EXERCISE_TYPES, [
      'bicep_curl',
      'squat',
      'shoulder_abduction',
      'seated_knee_extension',
      'standing_hip_flexion',
      'heel_raise_cane'
    ]);

    for (let i = 0; i < EXERCISE_TYPES.length; i++) {
      const profile = createFigureProfile(i, i / 5);
      const pose = computeSkeletonPose(profile, 1.25);
      assert.ok(Number.isFinite(pose.headCenter.x));
      assert.ok(Number.isFinite(pose.rWrist.y));
      assert.ok(Number.isFinite(pose.rAnkle.y));
      const markup = buildFigureSvgMarkup(profile);
      assert.ok(markup.includes('<svg'));
      assert.ok(markup.includes('pose-overlay'));
      if (profile.exercise === 'seated_knee_extension') {
        assert.ok(pose.seated);
      }
      if (profile.exercise === 'heel_raise_cane') {
        assert.ok(pose.hasCane);
        assert.ok(markup.includes('class="cane"'));
      }
    }
  });

  it('LandingHero.jsx never requests camera access, makes no third-party requests, and does not import reference file', () => {
    const heroSrc = fs.readFileSync(
      path.join(FRONTEND_ROOT, 'src/portals/landing/LandingHero.jsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/App.jsx'), 'utf8');

    // Never requests camera
    assert.ok(!heroSrc.includes('getUserMedia'));
    assert.ok(!heroSrc.includes('mediaDevices'));
    // No third-party URLs or Google Fonts
    assert.ok(!heroSrc.includes('fonts.googleapis.com'));
    assert.ok(!heroSrc.includes('supabase.co'));
    assert.ok(!/https?:\/\//.test(heroSrc));
    // Self-hosted @fontsource
    assert.ok(heroSrc.includes('@fontsource/inter'));
    assert.ok(heroSrc.includes('@fontsource/source-serif-4'));
    // Scoped CSS class
    assert.ok(heroSrc.includes('.phy-hero'));
    // Never imports reference file
    assert.ok(!heroSrc.includes('cold-email-crowd-hero'));
    // Lazy-loaded in App.jsx
    assert.ok(appSrc.includes("lazy(() => import('./portals/landing/LandingHero.jsx'))"));
  });

  it('Vite build outputs a separate LandingHero chunk and excludes landing copy from main/camera bundle', () => {
    const assetsDir = path.join(FRONTEND_ROOT, 'dist/assets');
    assert.ok(fs.existsSync(assetsDir), 'Run frontend npm run build before running landing bundle check');

    const files = fs.readdirSync(assetsDir);
    const landingChunks = files.filter(f => f.startsWith('LandingHero-') && f.endsWith('.js'));
    const mainChunks = files.filter(f => f.startsWith('index-') && f.endsWith('.js'));

    assert.equal(landingChunks.length, 1, 'Expected a dedicated lazy LandingHero JS chunk');
    assert.equal(mainChunks.length, 1, 'Expected a main index JS bundle');

    const landingJs = fs.readFileSync(path.join(assetsDir, landingChunks[0]), 'utf8');
    const mainJs = fs.readFileSync(path.join(assetsDir, mainChunks[0]), 'utf8');

    assert.ok(landingJs.includes('Remote physiotherapy, privacy first'));
    assert.ok(landingJs.includes('Illustration: sample feedback, no real patient data'));
    assert.ok(!mainJs.includes('Remote physiotherapy, privacy first'));
    assert.ok(!mainJs.includes('Illustration: sample feedback, no real patient data'));
  });
});
