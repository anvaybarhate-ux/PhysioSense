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
  buildFigureSvgMarkup,
  createFigureProfile,
  renderPoseIntoSvg
} from './proceduralFigures';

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
.phy-hero .fx{position:absolute;z-index:3;left:0;top:0;width:100%;height:100%;pointer-events:none}
.phy-hero .nav{position:relative;z-index:10;height:72px}
.phy-hero .nav .in{
  max-width:1200px;height:100%;margin:0 auto;padding:0 24px;
  display:flex;align-items:center;justify-content:space-between;gap:16px;
}
.phy-hero .brand{
  display:inline-flex;align-items:center;gap:9px;
  font-size:20px;font-weight:700;letter-spacing:-.02em;color:var(--ink);text-decoration:none;
}
.phy-hero .brand-mark{
  width:28px;height:28px;border-radius:8px;background:var(--route);
  display:grid;place-items:center;color:#fff;
}
.phy-hero .links{display:flex;gap:28px;font-size:14.5px;font-weight:500;color:var(--ink2)}
.phy-hero .links a{color:inherit;text-decoration:none;opacity:.88;transition:opacity .2s}
.phy-hero .links a:hover{opacity:1;text-decoration:underline}
.phy-hero .acts{display:flex;align-items:center;gap:8px}
.phy-hero .btn{
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  height:40px;padding:0 16px;border-radius:10px;
  border:1px solid rgba(24,48,36,.16);
  background:rgba(255,255,255,.84);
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
  position:relative;z-index:6;max-width:920px;margin:18px auto 0;padding:0 24px;text-align:center;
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
  margin:14px 0 0;
  font-family:'Source Serif 4',ui-serif,Georgia,serif;
  font-size:clamp(42px,6vw,78px);
  line-height:1.06;letter-spacing:-.025em;font-weight:400;color:var(--ink);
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
  max-width:740px;margin:18px auto 0;font-size:17.5px;line-height:1.58;color:var(--muted);
}
.phy-hero .ctas{display:flex;justify-content:center;gap:10px;margin-top:22px;flex-wrap:wrap}
.phy-hero .ctas .btn{height:46px;padding:0 22px;border-radius:12px;font-size:15.5px}
.phy-hero .beacon{
  position:absolute;z-index:5;left:50%;transform:translateX(-50%);
  width:56px;height:56px;
}
.phy-hero .btile{
  width:100%;height:100%;border-radius:16px;background:var(--route);
  display:grid;place-items:center;color:#fff;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 0 0 6px rgba(255,255,255,.65),0 0 0 7px rgba(var(--ac),.16),0 18px 34px -12px rgba(var(--ac),.75);
}
.phy-hero .compose{position:absolute;z-index:5;left:50%;pointer-events:none}
.phy-hero .cen{position:absolute;left:0;top:0;transform:translateX(-50%);width:max-content}
.phy-hero .cbox{
  display:flex;align-items:center;gap:8px;height:30px;padding:0 12px 0 5px;
  border-radius:999px;background:rgba(255,255,255,.95);
  border:1px solid rgba(24,48,36,.1);
  box-shadow:0 12px 28px -12px rgba(24,48,36,.35);
  font-size:13px;font-weight:500;white-space:nowrap;transform:scale(0);transform-origin:50% 0;
}
.phy-hero .cbox .lab{
  height:20px;padding:0 8px;border-radius:999px;
  background:var(--tint);color:var(--route2);
  font-size:11px;font-weight:600;line-height:20px;
}
.phy-hero .caret{width:1.5px;height:14px;margin-left:-4px;background:var(--route);animation:phy-blink 1s steps(1) infinite}
@keyframes phy-blink{50%{opacity:0}}
.phy-hero .crowd{position:absolute;z-index:2;left:0;right:0;pointer-events:none}
.phy-hero .pw{position:absolute;left:0}
.phy-hero .pe{width:100%;height:100%;will-change:transform;transform-origin:50% 88%}
.phy-hero .hp{position:relative;width:100%;height:100%}
.phy-hero .ok{
  position:absolute;left:64%;top:6%;width:22px;height:22px;border-radius:50%;
  background:var(--route);box-shadow:0 0 0 2.5px #fff;
  display:grid;place-items:center;transform:scale(0);transition:transform .4s cubic-bezier(.3,1.7,.5,1);
}
.phy-hero .ok svg{width:12px;height:12px}
.phy-hero .pw.done .ok{transform:scale(1)}
.phy-hero .tip{position:absolute;z-index:4;left:0;top:0;pointer-events:none;will-change:transform}
.phy-hero .tip .cen{top:auto;bottom:0}
.phy-hero .tbox{
  position:relative;display:flex;align-items:center;gap:8px;height:36px;padding:0 12px 0 7px;
  border-radius:12px;background:var(--panel);border:1px solid rgba(24,48,36,.12);
  box-shadow:0 16px 36px -14px rgba(24,48,36,.35);
  font-size:13px;font-weight:600;color:var(--ink);white-space:nowrap;
  transform:scale(0);transform-origin:50% 100%;
}
.phy-hero .tbox::after{
  content:"";position:absolute;left:50%;bottom:-5px;width:9px;height:9px;margin-left:-5px;
  background:var(--panel);border-right:1px solid rgba(24,48,36,.12);border-bottom:1px solid rgba(24,48,36,.12);
  transform:rotate(45deg);
}
.phy-hero .tbox.reply{font-weight:500}
.phy-hero .tg{
  display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;
  font-size:12px;font-weight:600;
}
.phy-hero .tg.caution{color:#6f4e0c;background:#fbf1d6}
.phy-hero .tg.route{color:#1b5a3a;background:#d9eee1}
.phy-hero .tg.plain{color:#2f3f36;background:#e8ece9}
.phy-hero .sample-caption{
  position:absolute;z-index:7;left:50%;bottom:10px;transform:translateX(-50%);
  font-size:12px;color:var(--muted);background:rgba(246,244,238,.85);
  padding:3px 10px;border-radius:999px;white-space:nowrap;
}
.phy-hero .mobile-pair{
  display:none;margin:20px auto 0;max-width:340px;flex-direction:column;gap:8px;align-items:center;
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
  background:rgba(255,255,255,.78);border:1px solid rgba(24,48,36,.1);
  border-radius:14px;padding:20px;
}
.phy-hero .sec-card h2{margin:0 0 8px;font-size:17px;font-weight:600;color:var(--ink)}
.phy-hero .sec-card p{margin:0;font-size:14.5px;line-height:1.55;color:var(--muted)}
@media (max-width:767px){
  .phy-hero .stage{height:auto;min-height:100vh;padding-bottom:64px}
  .phy-hero .links{display:none}
  .phy-hero .fx,.phy-hero .beacon,.phy-hero .compose{display:none}
  .phy-hero .mobile-pair{display:flex}
  .phy-hero .crowd{position:relative;top:auto;height:180px;margin-top:16px}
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

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const $ = sel => root.querySelector(sel);
    const stage = $('.stage');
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

    let W = stage.clientWidth || 1024;
    let H = stage.clientHeight || 860;
    let isMobile = W < 768;

    const getLayoutMetrics = () => {
      const beaconTop = Math.round(H * 0.47);
      const crowdTop = Math.round(H * 0.6);
      const crowdH = Math.max(180, H - crowdTop - 28);
      return {
        beaconTop,
        beaconCenterY: beaconTop + 28,
        composeTop: beaconTop + 66,
        crowdTop,
        crowdH
      };
    };

    const applyLayout = () => {
      W = stage.clientWidth || 1024;
      H = stage.clientHeight || 860;
      isMobile = W < 768;
      if (g) {
        fx.width = W * dpr;
        fx.height = H * dpr;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      const m = getLayoutMetrics();
      if (beacon) beacon.style.top = `${m.beaconTop}px`;
      if (compose) compose.style.top = `${m.composeTop}px`;
      if (!isMobile) {
        crowd.style.top = `${m.crowdTop}px`;
        crowd.style.height = `${m.crowdH}px`;
      } else {
        crowd.style.top = '';
        crowd.style.height = '';
      }
    };

    applyLayout();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(applyLayout) : null;
    if (ro) ro.observe(stage);

    const AC = getComputedStyle(root).getPropertyValue('--ac').trim() || '46,125,91';
    const COL = `rgb(${AC})`;
    const al = o => `rgba(${AC},${o})`;
    const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

    const figureCount = isMobile ? 5 : 14;
    const figures = [];
    crowd.innerHTML = '';

    for (let i = 0; i < figureCount; i++) {
      const depth = figureCount > 1 ? i / (figureCount - 1) : 0.5;
      const profile = createFigureProfile(i, depth);
      const topPct = 18 + depth * 64;
      const widthPx = (isMobile ? 64 : 84) + depth * (isMobile ? 22 : 48);
      const heightPx = widthPx * 1.33;
      const xPct = 7 + ((i * 86) / Math.max(1, figureCount - 1));

      const el = document.createElement('div');
      el.className = 'pw';
      el.style.cssText = `top:${topPct.toFixed(1)}%;width:${widthPx.toFixed(1)}px;height:${heightPx.toFixed(1)}px;z-index:${Math.round(topPct)};opacity:${(0.55 + depth * 0.45).toFixed(2)}`;
      el.innerHTML = `<div class="pe"><div class="hp">${buildFigureSvgMarkup(profile)}<i class="ok"><svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i></div></div>`;
      crowd.appendChild(el);

      const pe = el.firstChild;
      const hp = pe.firstChild;
      const svg = hp.querySelector('svg');
      renderPoseIntoSvg(svg, profile, 0, false);

      figures.push({
        el,
        pe,
        hp,
        svg,
        profile,
        topPct,
        xPct,
        w: widthPx,
        h: heightPx,
        px: (xPct / 100) * W,
        state: 'idle',
        reached: false
      });
    }

    const getHeadPos = p => {
      const m = getLayoutMetrics();
      const px = (p.xPct / 100) * W;
      p.px = px;
      const centerY = m.crowdTop + (m.crowdH * p.topPct) / 100;
      return [px, centerY - p.h * 0.34];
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
      if (A) A(p.hp, { y: [0, -18, 0], scale: [1, 1.05, 1] }, { duration: 0.55, ease: [0.3, 0, 0.3, 1] });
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

    // Draw rounded-square packet with angle glyph (not a camera/video icon)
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
      // Angle glyph (two rays + arc)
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
      const m = getLayoutMetrics();
      const P0 = [W / 2, m.beaconCenterY];
      const P1 = [(P0[0] + hx) / 2, Math.min(P0[1], hy) - (24 + Math.abs(hx - P0[0]) * 0.06)];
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
        const R = s.p.w * 0.25;
        const k = Math.min(1, age / 0.5);
        const e = 1 - Math.pow(1 - k, 3);
        g.save();
        g.translate(hx, hy);
        g.rotate(now * 1.1);
        g.globalAlpha = 0.88 * k;
        g.lineWidth = 2;
        g.setLineDash([R * 0.5, R * 0.28]);
        g.beginPath();
        g.arc(0, 0, R * (2.1 - 1.1 * e), 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      if (age < 6.2) {
        g.save();
        g.lineWidth = 1.25;
        if (age < 3.75) {
          g.globalAlpha = 0.52;
          g.setLineDash([3, 6]);
          g.lineDashOffset = -now * 24;
          seg(0, Math.min(1, age / 0.6), 24);
        } else {
          g.globalAlpha = 0.35 * Math.min(1, (6.2 - age) / 0.4);
          seg(0, 1, 24);
        }
        g.restore();
      }

      // Angle packet flies from locked figure (u=1) -> PhysioSense mark (u=0)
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

      // Reply travels from PhysioSense mark (u=0) -> figure (u=1)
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
    let nextAt = 0.5;

    const pickFigure = () => {
      const activePx = slots.filter(s => s.p).map(s => s.p.px);
      const cx = W / 2;
      let candidates = figures.filter(
        p =>
          p.state === 'idle' &&
          p.profile.depth >= 0.35 &&
          Math.abs(p.px - cx) > (isMobile ? 40 : 100) &&
          activePx.every(ax => Math.abs(ax - p.px) > 220)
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
      fig.state = 'locked';
      fig.el.style.zIndex = '200';
      fig.el.style.opacity = '1';
    };

    let mx = 0;
    let tmx = 0;
    const onMove = e => {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0) tmx = (e.clientX - rect.left) / rect.width - 0.5;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const tick = (now, dt, draw) => {
      mx += (tmx - mx) * Math.min(1, dt * 4);
      for (const p of figures) {
        const px = (p.xPct / 100) * W - mx * p.profile.depth * W * 0.015;
        p.px = px;
        if (draw) {
          p.pe.style.transform = `translate3d(${(px - p.w / 2).toFixed(1)}px,${(-p.h / 2).toFixed(1)}px,0)`;
          renderPoseIntoSvg(p.svg, p.profile, now, p.state === 'locked');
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
          bump(1.15);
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
          bump(1.1);
          p.el.classList.add('done');
        }
        if (s.st < 7 && a >= 6.7) {
          s.st = 7;
          pop(s.box, false);
          p.state = 'idle';
          p.el.classList.remove('done');
          p.el.style.zIndex = String(Math.round(p.topPct));
          p.el.style.opacity = (0.55 + p.profile.depth * 0.45).toFixed(2);
        }
        if (a >= 7.1) {
          s.p = null;
          continue;
        }
        if (draw && !isMobile) {
          const [hx, hy] = getHeadPos(p);
          s.hx = hx;
          s.ty = hy - p.h * 0.18 - 10;
          let lift = 0;
          for (const o of slots) {
            if (o !== s && o.p && o.t0 < s.t0 && Math.abs(o.hx - hx) < 320 && Math.abs(o.ty - s.ty) < 44) {
              lift = -44;
            }
          }
          s.ly += (lift - s.ly) * Math.min(1, dt * 8);
          s.tip.style.transform = `translate(${hx.toFixed(1)}px,${(s.ty + s.ly).toFixed(1)}px)`;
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
      // Static accessible frame for reduced-motion or headless snapshot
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
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 5L6 19h13" />
                  <path d="M10.5 13.8A6.5 6.5 0 0 1 13 19" />
                </svg>
              </span>
              PhysioSense
            </a>
            <nav className="links" aria-label="Primary navigation">
              <a href="#how-it-works">How it works</a>
              <a href="#for-patients">For patients</a>
              <a href="#for-doctors">For doctors</a>
              <a href="#privacy">Privacy</a>
            </nav>
            <div className="acts">
              <button type="button" className="btn ghost" onClick={onLogin}>Log in</button>
              <button type="button" className="btn pri" onClick={onStartSession}>Get started</button>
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
            <button type="button" className="btn pri" onClick={onStartSession}>Start a session</button>
            <button type="button" className="btn" onClick={onForClinicians}>For clinicians</button>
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
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 5L6 19h13" />
              <path d="M10.5 13.8A6.5 6.5 0 0 1 13 19" />
            </svg>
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
