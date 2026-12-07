import React, { useEffect, useRef } from 'react';
import { animate, stagger } from 'motion';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/400-italic.css';
import '@fontsource/source-serif-4/600.css';
import {
  animatePersonSvg,
  buildPersonSvgMarkup,
  createFigureProfile
} from './proceduralFigures';
import peepGirlShort from '../../reference/peeps/girl-with-short-hair.svg';
import peepManLeg from '../../reference/peeps/man-holding-leg-up.svg';
import peepBeardLong from '../../reference/peeps/man-with-beard-and-long-hair.svg';
import peepBust from '../../reference/peeps/people.svg';
import peepSitWoman from '../../reference/peeps/sitting-woman.svg';
import peepSitCulture from '../../reference/peeps/woman-sitting-in-japanese-culture.svg';
import physioLogo from '../../assets/physiosense-logo.svg';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';

const NAV_SPRING = { mass: 0.1, stiffness: 160, damping: 14 };
const NAV_ITEMS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#for-patients', label: 'For patients' },
  { href: '#for-doctors', label: 'For doctors' },
  { href: '#privacy', label: 'Privacy' }
];

function DockHoverLink({ href, label, mouseX }) {
  const linkRef = useRef(null);
  const focused = useMotionValue(0);

  const mouseDistance = useTransform(mouseX, val => {
    const rect = linkRef.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - rect.x - rect.width / 2;
  });

  const rawScale = useTransform(mouseDistance, [-110, 0, 110], [1, 1.24, 1]);
  const focusScale = useTransform(focused, [0, 1], [1, 1.18]);
  const combinedScale = useTransform([rawScale, focusScale], ([m, f]) => Math.max(m, f));
  const scale = useSpring(combinedScale, NAV_SPRING);
  const y = useSpring(useTransform(combinedScale, [1, 1.24], [0, -2.5]), NAV_SPRING);

  return (
    <motion.a
      ref={linkRef}
      href={href}
      style={{ scale, y, display: 'inline-block', transformOrigin: '50% 60%' }}
      onFocus={() => focused.set(1)}
      onBlur={() => focused.set(0)}
    >
      {label}
    </motion.a>
  );
}

const PEEP_BUSTS = [peepBust, peepBeardLong];
const PEEP_FULL = [peepGirlShort, peepManLeg];
const PEEP_SEATED = [peepSitWoman, peepSitCulture];

const SAMPLE_SEQUENCES = [
  {
    tag: 'Form',
    tc: 'route',
    signal: 'Elbow 41 degrees, inside safe range',
    lab: 'On-device · Rep',
    line: 'Rep 8 of 12 counted',
    rtag: 'Doctor',
    rc: 'route',
    reply: 'Good form, add 2 reps'
  },
  {
    tag: 'Adjust',
    tc: 'caution',
    signal: 'Knee past safe range',
    lab: 'On-device · Check',
    line: 'Rep not counted',
    rtag: 'Voice',
    rc: 'plain',
    reply: 'Bend your knees a little less'
  },
  {
    tag: 'Pain',
    tc: 'plain',
    signal: 'Pain 2 of 10 logged',
    lab: 'Angles only',
    line: 'Numbers only, no video',
    rtag: 'Doctor',
    rc: 'route',
    reply: 'Trend improving, keep going'
  }
];

const CSS = `
.phy-hero{
  --base:#f6f4ee;
  --c1:#b9d8b5;
  --c2:#8dc3aa;
  --c3:#cbe1d6;
  --c4:#edf2e4;
  --ac:46,125,91;
  --route:rgb(var(--ac));
  --route2:#236146;
  --tint:#e5f0ea;
  --rline:#c9dfd3;
  --panel:#ffffff;
  --ink:#183024;
  --ink2:#2b4437;
  --muted:#3e4f45;
  position:relative;
  width:100%;
  min-height:100vh;
  background:var(--base);
  color:var(--ink);
  font-family:'Inter',ui-sans-serif,system-ui,-apple-system,sans-serif;
  -webkit-font-smoothing:antialiased;
}
.phy-hero,.phy-hero *{box-sizing:border-box}
.phy-hero a,.phy-hero button{font-family:inherit}
.phy-hero a:focus-visible,.phy-hero button:focus-visible{
  outline:2px solid var(--route);
  outline-offset:2px;
}
.phy-hero .stage{
  position:relative;
  width:100%;
  height:100vh;
  min-height:860px;
  overflow:hidden;
}
.phy-hero .bg{position:absolute;inset:0;overflow:hidden;background:var(--base)}
.phy-hero .bg i{position:absolute;border-radius:50%;filter:blur(80px);opacity:.22;will-change:transform}
.phy-hero .b1{left:-14%;top:46%;width:56%;height:82%;background:var(--c1);animation:phy-d1 24s ease-in-out infinite alternate}
.phy-hero .b2{left:24%;top:56%;width:52%;height:74%;background:var(--c2);animation:phy-d2 28s ease-in-out infinite alternate}
.phy-hero .b3{right:-14%;top:42%;width:54%;height:84%;background:var(--c3);animation:phy-d3 26s ease-in-out infinite alternate}
.phy-hero .b4{left:50%;top:50%;width:28%;height:36%;background:var(--c4);animation:phy-d2 20s ease-in-out infinite alternate-reverse}
.phy-hero .dome{
  position:absolute;left:-28%;right:-28%;top:-52%;height:112%;border-radius:50%;
  background:radial-gradient(closest-side,#fdfcf9 64%,rgba(246,244,238,.88) 78%,rgba(246,244,238,0) 100%);
}
@keyframes phy-d1{to{transform:translate(8%,-6%) scale(1.07)}}
@keyframes phy-d2{to{transform:translate(-7%,-4%) scale(1.08)}}
@keyframes phy-d3{to{transform:translate(-6%,5%) scale(1.05)}}
.phy-hero .fx{position:absolute;z-index:4;left:0;top:0;width:100%;height:100%;pointer-events:none}
.phy-hero .nav{position:relative;z-index:10;height:68px}
.phy-hero .nav .in{
  max-width:1200px;height:100%;margin:0 auto;padding:0 24px;
  display:flex;align-items:center;justify-content:space-between;gap:16px;
}
.phy-hero .brand{
  display:inline-flex;align-items:center;gap:9px;
  font-size:20px;font-weight:700;letter-spacing:-.02em;color:var(--ink);text-decoration:none;
}
.phy-hero .brand-mark{
  width:30px;height:30px;border-radius:8px;background:var(--route);
  display:grid;place-items:center;padding:5px;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.25);
}
.phy-hero .brand-mark img{width:100%;height:100%;display:block}
.phy-hero .links{display:flex;gap:28px;font-size:14.5px;font-weight:500;color:var(--ink2);align-items:center}
.phy-hero .links a{color:inherit;text-decoration:none;opacity:.88;padding:6px 4px;border-radius:8px;transition:opacity .2s,color .2s}
.phy-hero .links a:hover,.phy-hero .links a:focus-visible{opacity:1;color:var(--route)}
.phy-hero .acts{display:flex;align-items:center;gap:8px}
.phy-hero .btn{
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  height:40px;padding:0 16px;border-radius:10px;
  border:1px solid rgba(24,48,36,.16);
  background:rgba(255,255,255,.88);
  color:var(--ink);font-size:14.5px;font-weight:600;cursor:pointer;
  transition:background .2s,transform .25s ease,box-shadow .25s ease;
}
.phy-hero .btn:hover{background:#fff}
.phy-hero .btn.ghost{border-color:transparent;background:transparent}
.phy-hero .btn.ghost:hover{background:rgba(24,48,36,.06)}
.phy-hero .btn.pri{
  border-color:transparent;background:var(--route);color:#fff;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 10px 24px -10px rgba(var(--ac),.7);
}
.phy-hero .btn.pri:hover{background:var(--route2);transform:translateY(-1px)}
.phy-hero .hero-copy{
  position:relative;z-index:8;max-width:880px;margin:8px auto 0;padding:0 24px;text-align:center;
}
.phy-hero .kick{
  display:inline-flex;align-items:center;gap:10px;
  font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--ink2);
}
.phy-hero .kick i{
  width:7px;height:7px;border-radius:50%;background:var(--route);
  box-shadow:0 0 0 4px rgba(var(--ac),.16);
}
.phy-hero h1{
  margin:10px 0 0;
  font-family:'Source Serif 4',ui-serif,Georgia,serif;
  font-size:clamp(40px,5.2vw,68px);
  line-height:1.05;letter-spacing:-.025em;font-weight:400;color:var(--ink);
}
.phy-hero h1 .w{display:inline-block}
.phy-hero h1 em{font-style:italic;color:var(--route)}
.phy-hero .ph{position:relative;display:inline-block}
.phy-hero .ph::after{
  content:"";position:absolute;z-index:-1;left:-.04em;right:-.04em;bottom:.09em;
  height:.28em;border-radius:.08em;background:var(--rline);
  transform:scaleX(0);transform-origin:0 50%;opacity:0;
}
.phy-hero .ph.hit::after{animation:phy-mark 1.8s cubic-bezier(.5,0,.2,1)}
.phy-hero .ph.lit::after{transform:none;opacity:1}
@keyframes phy-mark{
  0%{transform:scaleX(0);opacity:1}
  28%{transform:scaleX(1);opacity:1}
  76%{transform:scaleX(1);opacity:1}
  100%{transform:scaleX(1);opacity:0}
}
.phy-hero .lead{
  max-width:620px;margin:14px auto 0;font-size:16.5px;line-height:1.5;color:var(--muted);
}
.phy-hero .ctas{display:flex;justify-content:center;gap:10px;margin-top:18px;flex-wrap:wrap}
.phy-hero .ctas .btn{height:44px;padding:0 20px;border-radius:12px;font-size:15px}
.phy-hero .beacon{
  position:absolute;z-index:7;left:50%;transform:translateX(-50%);
  width:52px;height:52px;
}
.phy-hero .btile{
  width:100%;height:100%;border-radius:15px;background:var(--route);
  padding:10px;display:grid;place-items:center;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 0 0 5px rgba(255,255,255,.68),0 0 0 6px rgba(var(--ac),.18),0 16px 30px -12px rgba(var(--ac),.75);
}
.phy-hero .btile img{width:100%;height:100%;display:block}
.phy-hero .compose{position:absolute;z-index:7;left:50%;pointer-events:none}
.phy-hero .cen{position:absolute;left:0;top:0;transform:translateX(-50%);width:max-content}
.phy-hero .cbox{
  display:flex;align-items:center;gap:8px;height:28px;padding:0 12px 0 5px;
  border-radius:999px;background:rgba(255,255,255,.96);
  border:1px solid rgba(24,48,36,.1);
  box-shadow:0 12px 26px -12px rgba(24,48,36,.32);
  font-size:12.5px;font-weight:500;white-space:nowrap;transform:scale(0);transform-origin:50% 0;
}
.phy-hero .cbox .lab{
  height:19px;padding:0 8px;border-radius:999px;
  background:var(--tint);color:var(--route2);
  font-size:11px;font-weight:600;line-height:19px;
}
.phy-hero .caret{width:1.5px;height:13px;margin-left:-4px;background:var(--route);animation:phy-blink 1s steps(1) infinite}
@keyframes phy-blink{50%{opacity:0}}
.phy-hero .crowd{
  position:absolute;z-index:2;left:0;right:0;bottom:0;height:46%;pointer-events:none;
}
.phy-hero .pw{position:absolute;left:0;transform-origin:50% 100%;transition:transform .35s cubic-bezier(.3,1.6,.5,1),filter .35s ease}
.phy-hero .pe{width:100%;height:100%;will-change:transform;transform-origin:50% 85%}
.phy-hero .hp{position:relative;width:100%;height:100%}
.phy-hero .peep-img{display:block;width:100%;height:100%;object-fit:cover;object-position:top center;user-select:none}
.phy-hero .ok{
  position:absolute;left:62%;top:8%;width:22px;height:22px;border-radius:50%;
  background:var(--route);box-shadow:0 0 0 2.5px #fff;
  display:grid;place-items:center;transform:scale(0);transition:transform .4s cubic-bezier(.3,1.7,.5,1);
}
.phy-hero .ok svg{width:12px;height:12px}
.phy-hero .pw.done .ok{transform:scale(1)}
.phy-hero .tip{position:absolute;z-index:6;left:0;top:0;pointer-events:none;will-change:transform}
.phy-hero .tip .cen{top:auto;bottom:0}
.phy-hero .tbox{
  position:relative;display:flex;align-items:center;gap:8px;height:34px;padding:0 12px 0 7px;
  border-radius:11px;background:var(--panel);border:1px solid rgba(24,48,36,.12);
  box-shadow:0 16px 34px -14px rgba(24,48,36,.35);
  font-size:12.5px;font-weight:600;color:var(--ink);white-space:nowrap;
  transform:scale(0);transform-origin:50% 100%;
}
.phy-hero .tbox::after{
  content:"";position:absolute;left:50%;bottom:-5px;width:9px;height:9px;margin-left:-5px;
  background:var(--panel);border-right:1px solid rgba(24,48,36,.12);border-bottom:1px solid rgba(24,48,36,.12);
  transform:rotate(45deg);
}
.phy-hero .tbox.reply{font-weight:500}
.phy-hero .tg{
  display:inline-flex;align-items:center;height:21px;padding:0 8px;border-radius:6px;
  font-size:11.5px;font-weight:600;
}
.phy-hero .tg.caution{color:#6f4e0c;background:#fbf1d6}
.phy-hero .tg.route{color:#1b5a3a;background:#d9eee1}
.phy-hero .tg.plain{color:#2f3f36;background:#e8ece9}
.phy-hero .sample-caption{
  position:absolute;z-index:9;left:50%;bottom:8px;transform:translateX(-50%);
  font-size:11.5px;color:var(--muted);background:rgba(246,244,238,.92);
  padding:3px 10px;border-radius:999px;white-space:nowrap;border:1px solid rgba(24,48,36,.08);
}
.phy-hero .mobile-pair{
  display:none;margin:18px auto 0;max-width:340px;flex-direction:column;gap:8px;align-items:center;
}
.phy-hero .mobile-card{
  width:100%;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;
  background:#fff;border:1px solid rgba(24,48,36,.12);font-size:13px;color:var(--ink);
  box-shadow:0 8px 20px -12px rgba(24,48,36,.28);
}
.phy-hero .sections{
  max-width:1100px;margin:0 auto;padding:48px 24px 64px;
  display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:20px;
}
.phy-hero .sec-card{
  background:rgba(255,255,255,.82);border:1px solid rgba(24,48,36,.1);
  border-radius:14px;padding:20px;
}
.phy-hero .sec-card h2{margin:0 0 8px;font-size:17px;font-weight:600;color:var(--ink)}
.phy-hero .sec-card p{margin:0;font-size:14.5px;line-height:1.55;color:var(--muted)}
@media (max-width:767px){
  .phy-hero .stage{height:auto;min-height:100vh;padding-bottom:44px}
  .phy-hero .links{display:none}
  .phy-hero .fx,.phy-hero .beacon,.phy-hero .compose{display:none}
  .phy-hero .mobile-pair{display:flex}
  .phy-hero .crowd{position:relative;top:auto;bottom:auto;height:260px;margin-top:16px}
}
@media (prefers-reduced-motion:reduce){
  .phy-hero *{animation:none!important;transition:none!important}
}
`;

export default function LandingHero({
  onLogin,
  onStartSession,
  onForClinicians
}) {
  const rootRef = useRef(null);
  const navMouseX = useMotionValue(Infinity);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const $ = sel => root.querySelector(sel);
    const stage = $('.stage');
    const ctas = $('.ctas');
    const heroCopy = $('.hero-copy');
    const fx = $('.fx');
    const crowd = $('.crowd');
    const beacon = $('.beacon');
    const compose = $('.compose');
    const btile = $('.btile');
    const cbox = $('.cbox');
    const clab = $('.cbox .lab');
    const ctxt = $('.cbox .txt');

    if (!stage || !fx || !crowd) return undefined;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isTestEnv = typeof navigator !== 'undefined' && !!navigator.webdriver;
    const frozen = prefersReduced || isTestEnv;
    const A = frozen ? null : animate;

    const g = fx.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let W = stage.clientWidth || 1440;
    let H = stage.clientHeight || 900;
    let isMobile = W < 768;
    let layout = {
      beaconTop: 430,
      beaconCenterY: 456,
      composeBottom: 525,
      crowdTop: 495,
      crowdH: 405
    };

    const measureAndLayout = () => {
      W = stage.clientWidth || 1440;
      H = stage.clientHeight || 900;
      isMobile = W < 768;

      if (g) {
        fx.width = W * dpr;
        fx.height = H * dpr;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const stageRect = stage.getBoundingClientRect();
      const ctasRect = ctas ? ctas.getBoundingClientRect() : null;
      const copyRect = heroCopy ? heroCopy.getBoundingClientRect() : null;

      const ctasBottom = ctasRect ? ctasRect.bottom - stageRect.top : 360;
      const copyBottom = copyRect ? copyRect.bottom - stageRect.top : ctasBottom;
      const beaconTop = Math.round(Math.max(ctasBottom, copyBottom) + 28);
      const composeTop = beaconTop + 62;
      const composeBottom = composeTop + 32;
      const crowdTop = Math.round(H * 0.55);
      const crowdH = Math.max(240, H - crowdTop);

      layout = {
        beaconTop,
        beaconCenterY: beaconTop + 26,
        composeTop,
        composeBottom,
        crowdTop,
        crowdH
      };

      if (beacon) beacon.style.top = `${beaconTop}px`;
      if (compose) compose.style.top = `${composeTop}px`;
      if (!isMobile) {
        crowd.style.top = `${crowdTop}px`;
        crowd.style.height = `${crowdH}px`;
      } else {
        crowd.style.top = '';
        crowd.style.height = '';
      }
    };

    measureAndLayout();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureAndLayout) : null;
    if (ro) ro.observe(stage);

    const AC = getComputedStyle(root).getPropertyValue('--ac').trim() || '46,125,91';
    const COL = `rgb(${AC})`;
    const al = o => `rgba(${AC},${o})`;
    const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

    const lowCores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;

    // Desktop: 4 overlapping rows (26 people total, or 16 on <=4 cores) filling bottom 45%
    // Mobile: 2 rows (9 people)
    const rowSpecs = isMobile
      ? [
          { count: 4, scale: 0.72, bottomOffsetPct: 38, blur: 0.9, contrast: 0.65, brightness: 1.08 },
          { count: 5, scale: 0.92, bottomOffsetPct: -8, blur: 0, contrast: 0.96, brightness: 1 }
        ]
      : [
          { count: lowCores ? 4 : 7, scale: 0.56, bottomOffsetPct: 56, blur: 1.8, contrast: 0.48, brightness: 1.15 },
          { count: lowCores ? 4 : 7, scale: 0.72, bottomOffsetPct: 34, blur: 0.9, contrast: 0.68, brightness: 1.08 },
          { count: lowCores ? 4 : 6, scale: 0.88, bottomOffsetPct: 12, blur: 0.3, contrast: 0.88, brightness: 1.02 },
          { count: lowCores ? 4 : 6, scale: 1.04, bottomOffsetPct: -14, blur: 0, contrast: 1.0, brightness: 1 }
        ];

    const figures = [];
    crowd.innerHTML = '';
    let globalIdx = 0;

    rowSpecs.forEach((row, rIdx) => {
      const totalRows = rowSpecs.length;
      for (let c = 0; c < row.count; c++) {
        // Put seated figures on left & right edges of row 2/3
        const isEdgeSeated = !isMobile && rIdx >= 2 && (c === 0 || c === row.count - 1);
        const profile = createFigureProfile(globalIdx++, rIdx, totalRows, isEdgeSeated);

        // Staggered horizontal distribution with organic jitter
        const span = 94;
        const step = row.count > 1 ? span / (row.count - 1) : 0;
        const jitter = ((globalIdx * 17) % 7) - 3;
        const xPct = Math.max(3, Math.min(97, (rIdx % 2 === 1 ? 3 : 5) + c * step + (rIdx % 2 === 1 ? -1.5 : 1.5) + jitter * 0.4));

        // Base size: front-row SVG is ~340x416px -> head (~18% of height) is ~76px tall at 1440px!
        const baseH = isMobile ? 220 : 410;
        const hPx = baseH * row.scale;
        const wPx = hPx * (180 / 220);

        const el = document.createElement('div');
        el.className = 'pw';
        const baseFilter = `grayscale(1) blur(${row.blur}px) contrast(${row.contrast}) brightness(${row.brightness})`;
        el.dataset.baseFilter = baseFilter;
        el.dataset.baseZ = String(10 + rIdx * 20 + c);
        el.style.cssText = `bottom:${row.bottomOffsetPct}%;width:${wPx.toFixed(1)}px;height:${hPx.toFixed(1)}px;z-index:${el.dataset.baseZ};filter:${baseFilter};`;

        // Use user's reference/peeps SVGs across background, edge seated, and alternating front/mid-row slots
        let peepSrc = null;
        if (rIdx === 0) {
          peepSrc = c % 3 === 0 ? PEEP_FULL[c % PEEP_FULL.length] : PEEP_BUSTS[c % PEEP_BUSTS.length];
        } else if (isEdgeSeated) {
          peepSrc = PEEP_SEATED[(rIdx + c) % PEEP_SEATED.length];
        } else if (c % 2 === 1) {
          peepSrc = (rIdx + c) % 3 === 0 ? PEEP_FULL[c % PEEP_FULL.length] : PEEP_BUSTS[(c + rIdx) % PEEP_BUSTS.length];
        }

        const isAssetPeep = Boolean(peepSrc);
        if (isAssetPeep) {
          el.innerHTML = `<div class="pe"><div class="hp"><img class="peep-img" src="${peepSrc}" alt="" draggable="false" decoding="async" /><i class="ok"><svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i></div></div>`;
        } else {
          el.innerHTML = `<div class="pe"><div class="hp">${buildPersonSvgMarkup(profile, false)}<i class="ok"><svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i></div></div>`;
        }
        crowd.appendChild(el);

        const pe = el.firstChild;
        const hp = pe.firstChild;
        const svg = isAssetPeep ? null : hp.querySelector('svg');
        if (svg) animatePersonSvg(svg, profile, 0, false);

        figures.push({
          el,
          pe,
          hp,
          svg,
          isAssetPeep,
          profile,
          rowIdx: rIdx,
          bottomOffsetPct: row.bottomOffsetPct,
          xPct,
          w: wPx,
          h: hPx,
          px: (xPct / 100) * W,
          state: 'idle',
          reached: false
        });
      }
    });

    const getHeadPos = p => {
      const px = (p.xPct / 100) * W;
      p.px = px;
      const bottomY = layout.crowdTop + layout.crowdH * (1 - p.bottomOffsetPct / 100);
      const topY = bottomY - p.h;
      const headY = topY + p.h * 0.255; // head center is ~25.5% from top of viewBox
      return [px, headY];
    };

    const slots = [0, 1, 2].map(() => {
      const tip = document.createElement('div');
      tip.className = 'tip';
      tip.setAttribute('aria-hidden', 'true');
      tip.innerHTML = '<div class="cen"><div class="tbox"></div></div>';
      stage.appendChild(tip);
      return { tip, box: tip.querySelector('.tbox'), p: null, st: 0, ly: 0 };
    });

    let comp = null;
    const pop = (el, on) => {
      if (!el) return;
      if (A) {
        A(
          el,
          { scale: on ? [0, 1] : [1, 0], opacity: on ? [0, 1] : [1, 0] },
          on ? { type: 'spring', stiffness: 420, damping: 22 } : { duration: 0.2 }
        );
      } else {
        el.style.transform = `scale(${on ? 1 : 0})`;
        el.style.opacity = on ? '1' : '0';
      }
    };

    const flip = s => {
      const d = s.d;
      const set = () => {
        s.box.className = 'tbox reply';
        s.box.innerHTML = `<span class="tg ${d.rc}">${d.rtag}</span>"${d.reply}"`;
      };
      if (A) {
        A(s.box, { rotateX: [0, 90] }, { duration: 0.14, ease: 'easeIn' }).then(() => {
          set();
          A(s.box, { rotateX: [-90, 0] }, { type: 'spring', stiffness: 480, damping: 20 });
        });
      } else {
        set();
      }
    };

    const hop = p => {
      if (A) A(p.hp, { y: [0, -14, 0], scale: [1, 1.04, 1] }, { duration: 0.55, ease: [0.3, 0, 0.3, 1] });
    };

    const bump = k => {
      if (A && btile) A(btile, { scale: [1, k, 1] }, { duration: 0.42, ease: [0.3, 0, 0.2, 1] });
    };

    const hit = cls => {
      if (frozen) return;
      const el = $(`.${cls}`);
      if (!el) return;
      el.classList.remove('hit');
      void el.offsetWidth;
      el.classList.add('hit');
    };

    const lockFigure = (fig, locked) => {
      if (locked) {
        fig.state = 'locked';
        fig.el.style.zIndex = '200';
        fig.el.style.filter = `drop-shadow(0 0 14px ${al(0.55)})`;
        fig.el.style.transform = 'scale(1.07)';
        fig.hp.innerHTML = `${buildPersonSvgMarkup(fig.profile, true)}<i class="ok"><svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>`;
        fig.svg = fig.hp.querySelector('svg');
      } else {
        fig.state = 'idle';
        fig.el.classList.remove('done');
        fig.el.style.zIndex = fig.el.dataset.baseZ;
        fig.el.style.filter = fig.el.dataset.baseFilter;
        fig.el.style.transform = 'scale(1)';
        fig.hp.innerHTML = `${buildPersonSvgMarkup(fig.profile, false)}<i class="ok"><svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>`;
        fig.svg = fig.hp.querySelector('svg');
      }
    };

    const drawAnglePacket = (x, y, rot, sc) => {
      if (!g) return;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.scale(sc, sc);
      g.shadowColor = al(0.5);
      g.shadowBlur = 14;
      g.fillStyle = '#ffffff';
      g.strokeStyle = COL;
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.beginPath();
      g.roundRect(-13, -13, 26, 26, 6);
      g.fill();
      g.shadowBlur = 0;
      g.stroke();
      g.beginPath();
      g.moveTo(6, -5);
      g.lineTo(-6, 5);
      g.lineTo(7, 5);
      g.stroke();
      g.beginPath();
      g.arc(-6, 5, 6, -0.75, 0);
      g.stroke();
      g.restore();
    };

    const drawSequenceArc = (s, age, now, hx, hy) => {
      if (!g || isMobile) return;
      const P0 = [W / 2, layout.beaconCenterY];
      const P1 = [(P0[0] + hx) / 2, Math.max(layout.composeBottom + 10, Math.min(P0[1], hy) - 18)];
      const B = u => {
        const v = 1 - u;
        return [
          v * v * P0[0] + 2 * v * u * P1[0] + u * u * hx,
          v * v * P0[1] + 2 * v * u * P1[1] + u * u * hy
        ];
      };
      const seg = (u0, u1, n) => {
        g.beginPath();
        for (let i = 0; i <= n; i++) {
          const q = B(u0 + ((u1 - u0) * i) / n);
          if (i === 0) g.moveTo(q[0], q[1]);
          else g.lineTo(q[0], q[1]);
        }
        g.stroke();
      };

      g.strokeStyle = COL;
      g.lineCap = 'round';

      if (age < 3.75) {
        const R = s.p.w * 0.16;
        const k = Math.min(1, age / 0.5);
        const e = 1 - Math.pow(1 - k, 3);
        g.save();
        g.translate(hx, hy);
        g.rotate(now * 1.1);
        g.globalAlpha = 0.9 * k;
        g.lineWidth = 2;
        g.setLineDash([R * 0.5, R * 0.28]);
        g.beginPath();
        g.arc(0, 0, R * (2.0 - 1.0 * e), 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      if (age < 6.2) {
        g.save();
        g.lineWidth = 1.25;
        if (age < 3.75) {
          g.globalAlpha = 0.55;
          g.setLineDash([3, 6]);
          g.lineDashOffset = -now * 24;
          seg(0, Math.min(1, age / 0.6), 24);
        } else {
          g.globalAlpha = 0.35 * Math.min(1, (6.2 - age) / 0.4);
          seg(0, 1, 24);
        }
        g.restore();
      }

      if (age >= 2.9 && age < 3.75) {
        const u = 1 - ease((age - 2.9) / 0.85);
        const q = B(u);
        const q2 = B(Math.max(0, u - 0.02));
        const dx = q2[0] - q[0];
        drawAnglePacket(
          q[0],
          q[1],
          Math.atan2(q2[1] - q[1], Math.abs(dx) || 1e-6) * (dx >= 0 ? 1 : -1) * 0.4,
          Math.min(1, (age - 2.9) / 0.15)
        );
      }

      if (age >= 5.3 && age < 6.0) {
        const u = ease((age - 5.3) / 0.7);
        const q = B(u);
        g.save();
        g.globalAlpha = 1;
        g.shadowColor = al(0.7);
        g.shadowBlur = 10;
        g.fillStyle = COL;
        g.beginPath();
        g.arc(q[0], q[1], 5.5, 0, Math.PI * 2);
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(q[0], q[1], 2.2, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    };

    let side = 1;
    let di = 0;
    let nextAt = 0.4;

    const pickFigure = () => {
      const activePx = slots.filter(s => s.p).map(s => s.p.px);
      const cx = W / 2;
      let candidates = figures.filter(
        p =>
          p.state === 'idle' &&
          !p.isAssetPeep &&
          !p.profile.seated &&
          p.rowIdx >= 1 &&
          p.xPct >= 14 &&
          p.xPct <= 86 &&
          Math.abs(p.px - cx) > 90 &&
          activePx.every(ax => Math.abs(ax - p.px) > 240)
      );
      const preferred = candidates.filter(p => (p.px - cx) * side > 0);
      if (preferred.length > 0) candidates = preferred;
      if (candidates.length === 0) return null;
      side = -side;
      return candidates[di % candidates.length];
    };

    const startSequence = now => {
      if (isMobile) return;
      const slot = slots.find(s => !s.p);
      if (!slot) {
        nextAt = now + 0.25;
        return;
      }
      const fig = pickFigure();
      if (!fig) {
        nextAt = now + 0.3;
        return;
      }
      slot.p = fig;
      slot.d = SAMPLE_SEQUENCES[di++ % SAMPLE_SEQUENCES.length];
      slot.t0 = now;
      slot.st = 0;
      slot.ly = 0;
      nextAt = now + 2.4;
      lockFigure(fig, true);
    };

    let mx = 0;
    let tmx = 0;
    const onMove = e => {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0) tmx = (e.clientX - rect.left) / rect.width - 0.5;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    let fpsFrames = 0;
    let fpsAccum = 0;
    let reducedDensity = false;

    const tick = (now, dt, draw) => {
      mx += (tmx - mx) * Math.min(1, dt * 4);
      for (const p of figures) {
        if (p.el.style.display === 'none') continue;
        const px = (p.xPct / 100) * W - mx * p.profile.depth * W * 0.015;
        p.px = px;
        if (draw) {
          const sway = Math.sin(now * p.profile.freq * 0.7 + p.profile.phaseOffset);
          const breathY = p.isAssetPeep ? sway * 2.5 : 0;
          const swayDeg = p.isAssetPeep ? sway * 1.4 : sway * 0.5;
          p.pe.style.transform = `translate3d(${(px - p.w / 2).toFixed(1)}px,${breathY.toFixed(1)}px,0) rotate(${swayDeg.toFixed(2)}deg)`;
          if (p.svg) animatePersonSvg(p.svg, p.profile, now, p.state === 'locked');
        }
      }

      if (!isMobile && now >= nextAt) startSequence(now);
      if (draw && g) g.clearRect(0, 0, W, H);

      for (const s of slots) {
        if (!s.p) continue;
        const a = now - s.t0;
        const p = s.p;
        const d = s.d;

        if (s.st < 1 && a >= 0.85) {
          s.st = 1;
          s.box.className = 'tbox';
          s.box.innerHTML = `<span class="tg ${d.tc}">${d.tag}</span>${d.signal}`;
          pop(s.box, true);
        }
        if (s.st < 2 && a >= 1.75) {
          s.st = 2;
          comp = { d, t0: now, n: -1 };
          if (clab) clab.textContent = d.lab;
          if (ctxt) ctxt.textContent = '';
          pop(cbox, true);
        }
        if (s.st < 3 && a >= 2.9) {
          s.st = 3;
          if (comp && comp.d === d) {
            pop(cbox, false);
            comp = null;
          }
          bump(1.14);
          hit('p1');
        }
        if (s.st < 4 && a >= 3.75) {
          s.st = 4;
          p.state = 'read';
          p.reached = true;
          hop(p);
        }
        if (s.st < 5 && a >= 4.45) {
          s.st = 5;
          flip(s);
          hit('p2');
        }
        if (s.st < 6 && a >= 6.0) {
          s.st = 6;
          bump(1.09);
          p.el.classList.add('done');
        }
        if (s.st < 7 && a >= 6.7) {
          s.st = 7;
          pop(s.box, false);
          lockFigure(p, false);
        }
        if (a >= 7.1) {
          s.p = null;
          continue;
        }
        if (draw && !isMobile) {
          const [hx, hy] = getHeadPos(p);
          s.hx = hx;
          // Collision avoidance against hero copy / beacon / compose pill + viewport 16px margin clamping
          const boxW = Math.max(290, s.box.offsetWidth || 290);
          const halfW = boxW / 2;
          const clampedX = Math.max(16 + halfW, Math.min(W - 16 - halfW, hx));
          const safeMinY = layout.composeBottom + 44;
          const rawY = hy - p.w * 0.2 - 12;
          s.ty = Math.max(safeMinY, rawY);

          let lift = 0;
          for (const o of slots) {
            if (o !== s && o.p && o.t0 < s.t0 && Math.abs(o.hx - clampedX) < 300 && Math.abs(o.ty - s.ty) < 42) {
              lift = -42;
            }
          }
          s.ly += (lift - s.ly) * Math.min(1, dt * 8);
          const finalY = Math.max(safeMinY, s.ty + s.ly);
          s.tip.style.transform = `translate(${clampedX.toFixed(1)}px,${finalY.toFixed(1)}px)`;
          drawSequenceArc(s, a, now, hx, hy);
        }
      }

      if (comp && ctxt) {
        const L = comp.d.line;
        const n = Math.ceil(Math.min(1, (now - comp.t0) / 0.8) * L.length);
        if (n !== comp.n) {
          comp.n = n;
          ctxt.textContent = L.slice(0, n);
        }
      }
    };

    let raf = 0;
    let isVisible = !document.hidden;
    let isInView = true;
    let lastMs = performance.now();
    let simNow = 0;

    const loop = ms => {
      if (!isVisible || !isInView) {
        raf = 0;
        return;
      }
      const dt = Math.min(0.25, Math.max(0, (ms - lastMs) / 1000));
      lastMs = ms;
      simNow += dt;

      if (dt > 0) {
        fpsFrames += 1;
        fpsAccum += dt;
        if (fpsAccum >= 1.5) {
          const measuredFps = Math.round(fpsFrames / fpsAccum);
          window.__PHY_HERO_FPS = measuredFps;
          if (!reducedDensity && measuredFps < 40) {
            reducedDensity = true;
            figures.forEach(f => {
              if (f.rowIdx === 0 && f.state === 'idle') f.el.style.display = 'none';
            });
          }
          fpsFrames = 0;
          fpsAccum = 0;
        }
      }

      tick(simNow, dt, true);
      raf = requestAnimationFrame(loop);
    };

    const startLoopIfActive = () => {
      if (!frozen && isVisible && isInView && !raf) {
        lastMs = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };

    const onVisibilityChange = () => {
      isVisible = !document.hidden;
      if (!isVisible && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else {
        startLoopIfActive();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let io = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(entries => {
        const entry = entries[0];
        isInView = entry ? entry.isIntersecting : true;
        if (!isInView && raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        } else {
          startLoopIfActive();
        }
      });
      io.observe(stage);
    }

    if (frozen) {
      let i = 0;
      for (; i < 360; i++) {
        tick(i / 60, 1 / 60, false);
        if (i > 200 && slots.some(s => s.p && i / 60 - s.t0 > 3.2 && i / 60 - s.t0 < 3.4)) break;
      }
      tick(i / 60, 0, true);
      $('.p1')?.classList.add('lit');
    } else {
      animate(
        root.querySelectorAll('h1 .w'),
        { opacity: [0, 1], y: [22, 0] },
        { duration: 0.75, ease: [0.2, 0.7, 0.2, 1], delay: stagger(0.07) }
      );
      animate(
        root.querySelectorAll('.kick,.lead,.ctas'),
        { opacity: [0, 1], y: [14, 0] },
        { duration: 0.7, ease: [0.2, 0.7, 0.2, 1], delay: stagger(0.08, { startDelay: 0.2 }) }
      );
      if (btile) {
        animate(btile, { scale: [0, 1] }, { type: 'spring', stiffness: 300, damping: 18, delay: 0.45 });
      }
      animate(crowd, { opacity: [0, 1] }, { duration: 0.8 });
      startLoopIfActive();
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onMove);
      slots.forEach(s => s.tip.remove());
      crowd.innerHTML = '';
    };
  }, []);

  return (
    <div ref={rootRef} className="phy-hero">
      <style>{CSS}</style>

      <div className="stage">
        <div className="bg" aria-hidden="true">
          <i className="b1" />
          <i className="b2" />
          <i className="b3" />
          <i className="b4" />
          <div className="dome" />
        </div>

        <header className="nav">
          <div className="in">
            <a className="brand" href="#top">
              <span className="brand-mark" aria-hidden="true">
                <img src={physioLogo} alt="" />
              </span>
              PhysioSense
            </a>
            <nav
              className="links"
              aria-label="Primary navigation"
              onMouseMove={e => navMouseX.set(e.clientX)}
              onMouseLeave={() => navMouseX.set(Infinity)}
            >
              {NAV_ITEMS.map(item => (
                <DockHoverLink key={item.href} href={item.href} label={item.label} mouseX={navMouseX} />
              ))}
            </nav>
            <div className="acts">
              <motion.button
                type="button"
                className="btn ghost"
                onClick={onLogin}
                whileHover={{ scale: 1.08, y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={NAV_SPRING}
              >
                Log in
              </motion.button>
              <motion.button
                type="button"
                className="btn pri"
                onClick={onStartSession}
                whileHover={{ scale: 1.08, y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={NAV_SPRING}
              >
                Get started
              </motion.button>
            </div>
          </div>
        </header>

        <main className="hero-copy" id="top">
          <span className="kick">
            <i aria-hidden="true" />
            Remote physiotherapy, privacy first
          </span>
          <h1>
            <span className="ph p1">
              <span className="w">Practice</span> <span className="w">it</span> <span className="w">right,</span>
            </span>{' '}
            <span className="ph p2">
              <span className="w">not</span> <span className="w">just</span> <em><span className="w">often.</span></em>
            </span>
          </h1>
          <p className="lead">
            PhysioSense watches your exercise form through your webcam, counts reps and coaches you in real time. Your video never leaves your device; your doctor sees only the numbers.
          </p>
          <div className="ctas">
            <motion.button
              type="button"
              className="btn pri"
              onClick={onStartSession}
              whileHover={{ scale: 1.06, y: -2.5 }}
              whileTap={{ scale: 0.97 }}
              transition={NAV_SPRING}
            >
              Start a session
            </motion.button>
            <motion.button
              type="button"
              className="btn"
              onClick={onForClinicians}
              whileHover={{ scale: 1.06, y: -2.5 }}
              whileTap={{ scale: 0.97 }}
              transition={NAV_SPRING}
            >
              For clinicians
            </motion.button>
          </div>

          <div className="mobile-pair" aria-hidden="true">
            <div className="mobile-card">
              <span className="tg route">Form</span>
              <span>Elbow 41 degrees, inside safe range</span>
            </div>
            <div className="mobile-card">
              <span className="tg route">Doctor</span>
              <span>"Good form, add 2 reps"</span>
            </div>
          </div>
        </main>

        <div className="crowd" aria-hidden="true" />
        <canvas className="fx" aria-hidden="true" />
        <div className="beacon" aria-hidden="true">
          <div className="btile">
            <img src={physioLogo} alt="" />
          </div>
        </div>
        <div className="compose" aria-hidden="true">
          <div className="cen">
            <div className="cbox">
              <span className="lab" />
              <span className="txt" />
              <i className="caret" />
            </div>
          </div>
        </div>
        <div className="sample-caption">
          Illustration: sample feedback, no real patient data
        </div>
      </div>

      <section className="sections" aria-label="Platform overview">
        <article className="sec-card" id="how-it-works">
          <h2>How it works</h2>
          <p>On-device pose landmarks track joint angles, count repetitions, and give real-time voice and visual cues.</p>
        </article>
        <article className="sec-card" id="for-patients">
          <h2>For patients</h2>
          <p>Follow your prescribed plan at home, calibrate to your comfortable range, and track streaks and pain logs.</p>
        </article>
        <article className="sec-card" id="for-doctors">
          <h2>For doctors</h2>
          <p>Review adherence, ROM trends, and explainable form breakdowns across sessions, or join 1-on-1 video calls.</p>
        </article>
        <article className="sec-card" id="privacy">
          <h2>Privacy</h2>
          <p>Webcam frames are processed locally in your browser. Only derived joint angles, rep counts, and scores are saved.</p>
        </article>
      </section>
    </div>
  );
}
