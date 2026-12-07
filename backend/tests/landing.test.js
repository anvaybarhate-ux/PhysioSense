const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const FRONTEND_ROOT = path.resolve(__dirname, '../../frontend');

describe('LandingHero privacy, procedural figures, and lazy-chunk isolation', () => {
  it('proceduralFigures builds monochrome line-art skeletons for all 7 exercises within SVG node budget', async () => {
    const procUrl = pathToFileURL(
      path.join(FRONTEND_ROOT, 'src/portals/landing/proceduralFigures.js')
    ).href;
    const {
      ALL_EXERCISES,
      createFigureProfile,
      buildPersonSvgMarkup
    } = await import(procUrl);

    assert.equal(ALL_EXERCISES.length, 7);

    // Check 26 desktop figures stay well under 1500 total SVG nodes
    let totalNodes = 0;
    for (let i = 0; i < 26; i++) {
      const seated = i === 14 || i === 19;
      const profile = createFigureProfile(i, Math.floor(i / 7), 4, seated);
      const markup = buildPersonSvgMarkup(profile, i === 15);
      assert.ok(markup.includes('<svg'));
      assert.ok(markup.includes('#1b1c1a'));
      const tagMatches = markup.match(/<(line|circle|ellipse|path|rect|g)\b/g) || [];
      totalNodes += tagMatches.length;
    }
    assert.ok(totalNodes <= 1500, `Expected <= 1500 SVG nodes for 26 figures, got ${totalNodes}`);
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
