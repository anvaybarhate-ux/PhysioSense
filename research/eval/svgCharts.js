/**
 * Pure SVG bar chart generator for research figures (no external dependencies).
 */

export function renderGroupedBarSvg({
  title = 'Experiment Results',
  yLabel = 'Value',
  groups = [], // [{ label, bars: [{ name, value, color }] }]
  width = 720,
  height = 380
}) {
  const padLeft = 65;
  const padRight = 30;
  const padTop = 55;
  const padBottom = 85;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = groups.flatMap(g => g.bars.map(b => Number(b.value) || 0));
  const maxVal = Math.max(1, ...allVals);
  const groupW = groups.length > 0 ? plotW / groups.length : plotW;

  const legendItems = [];
  if (groups[0]?.bars) {
    groups[0].bars.forEach(b => legendItems.push({ name: b.name, color: b.color }));
  }

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    `<text x="${width / 2}" y="24" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="bold" fill="#111">${escapeXml(title)}</text>`,
    `<line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" stroke="#333" stroke-width="1"/>`,
    `<line x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" stroke="#333" stroke-width="1"/>`,
    `<text x="18" y="${padTop + plotH / 2}" text-anchor="middle" transform="rotate(-90 18 ${padTop + plotH / 2})" font-family="sans-serif" font-size="12" fill="#333">${escapeXml(yLabel)}</text>`
  ];

  // Y-axis ticks (0%, 50%, 100% of maxVal)
  for (const frac of [0, 0.5, 1]) {
    const y = padTop + plotH - frac * plotH;
    const val = (maxVal * frac).toFixed(1);
    parts.push(`<line x1="${padLeft - 4}" y1="${y}" x2="${padLeft + plotW}" y2="${y}" stroke="#eee" stroke-width="1"/>`);
    parts.push(`<text x="${padLeft - 8}" y="${y + 4}" text-anchor="end" font-family="sans-serif" font-size="10" fill="#555">${val}</text>`);
  }

  groups.forEach((g, gi) => {
    const gx = padLeft + gi * groupW;
    const nBars = Math.max(1, g.bars.length);
    const innerPad = groupW * 0.15;
    const barW = Math.max(6, (groupW - 2 * innerPad) / nBars - 4);

    g.bars.forEach((b, bi) => {
      const v = Math.max(0, Number(b.value) || 0);
      const bh = (v / maxVal) * plotH;
      const bx = gx + innerPad + bi * (barW + 4);
      const by = padTop + plotH - bh;
      parts.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="${b.color || '#2563eb'}"/>`);
      parts.push(`<text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 4).toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="9" fill="#111">${v.toFixed(1)}</text>`);
    });

    parts.push(`<text x="${(gx + groupW / 2).toFixed(1)}" y="${padTop + plotH + 18}" text-anchor="middle" font-family="sans-serif" font-size="10" fill="#222">${escapeXml(g.label)}</text>`);
  });

  // Legend
  legendItems.forEach((item, idx) => {
    const lx = padLeft + idx * 140;
    const ly = height - 22;
    parts.push(`<rect x="${lx}" y="${ly - 10}" width="12" height="12" fill="${item.color}"/>`);
    parts.push(`<text x="${lx + 16}" y="${ly}" font-family="sans-serif" font-size="11" fill="#222">${escapeXml(item.name)}</text>`);
  });

  parts.push(`</svg>`);
  return parts.join('\n');
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
