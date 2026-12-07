const PDFDocument = require('pdfkit');

const FREQ_MAP = {
  daily: 7,
  '6x/week': 6,
  '5x/week': 5,
  '4x/week': 4,
  '3x/week': 3,
  '2x/week': 2,
  '1x/week': 1
};

function linearRegressionSlope(values) {
  const nums = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v));
  const n = nums.length;
  if (n < 2) return 0;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += nums[i];
    sumXY += i * nums[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  return denom === 0 ? 0 : Number(((n * sumXY - sumX * sumY) / denom).toFixed(3));
}

function extractSessionRomDeg(session) {
  if (Array.isArray(session.landmark_summary) && session.landmark_summary.length > 0) {
    const amps = session.landmark_summary
      .filter(r => r && Number.isFinite(Number(r.peak_extend_angle)) && Number.isFinite(Number(r.peak_flex_angle)))
      .map(r => Math.abs(Number(r.peak_extend_angle) - Number(r.peak_flex_angle)));
    if (amps.length > 0) {
      return Number((amps.reduce((a, b) => a + b, 0) / amps.length).toFixed(2));
    }
  }
  return null;
}

function computeLongitudinalFlags(sessions, windowSize = 5) {
  const byEx = new Map();
  for (const s of [...(sessions || [])].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))) {
    const exId = s.exercise_id?._id?.toString() || s.exercise_id?.toString() || 'unknown';
    const exName = s.exercise_id?.name || 'Exercise';
    if (!byEx.has(exId)) byEx.set(exId, { exercise_name: exName, points: [] });
    byEx.get(exId).points.push({
      rom_deg: extractSessionRomDeg(s),
      form_score: s.form_score,
      pain_rating: s.pain_rating
    });
  }

  const results = [];
  for (const { exercise_name, points } of byEx.values()) {
    if (points.length < windowSize) {
      results.push({
        exercise_name,
        flag: 'insufficient_data',
        message: `${exercise_name}: Insufficient data (${points.length}/${windowSize} sessions).`
      });
      continue;
    }
    const win = points.slice(-windowSize);
    const romVals = win.map(p => p.rom_deg).filter(v => v !== null);
    const romSlope = romVals.length >= 2 ? linearRegressionSlope(romVals) : 0;
    const formSlope = linearRegressionSlope(win.map(p => p.form_score));
    const painSlope = linearRegressionSlope(win.map(p => p.pain_rating));

    let flag = 'plateau';
    if ((romSlope < -0.5 || formSlope < -0.5) && painSlope > 0.15) flag = 'divergence';
    else if ((romSlope > 0.5 || formSlope > 0.5) && painSlope <= 0.15) flag = 'improving';

    results.push({
      exercise_name,
      flag,
      message: `${exercise_name}: ${flag} (ROM slope ${romSlope}/session, Form slope ${formSlope}/session, Pain slope ${painSlope}/session).`
    });
  }
  return results;
}

function buildTemplateSummary({ adherence, totalSessions, avgForm, avgPain, flags }) {
  if (totalSessions === 0) {
    return 'No completed exercise sessions have been recorded in this reporting window yet.';
  }
  const flagSummary =
    flags.length > 0
      ? flags.map(f => `${f.exercise_name} (${f.flag})`).join(', ')
      : 'no longitudinal flags';
  return (
    `Over ${totalSessions} recorded session(s), 7-day plan adherence is ${adherence}%, ` +
    `average form score is ${avgForm}%, and average self-reported pain is ${avgPain}/10. ` +
    `Longitudinal decision-support status: ${flagSummary}.`
  );
}

/**
 * Generates a plain-language summary paragraph.
 * Template-based by default. Only calls external LLM if LLM_API_KEY is set,
 * sending strictly aggregated numbers (no names, emails, or IDs), and falls
 * back to the template on any error.
 */
async function generateSummaryParagraph(stats, { fetchImpl = global.fetch } = {}) {
  const template = buildTemplateSummary(stats);
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey || typeof fetchImpl !== 'function') {
    return template;
  }

  try {
    const anonymizedPayload = {
      adherence_percent: stats.adherence,
      total_sessions: stats.totalSessions,
      average_form_score: stats.avgForm,
      average_pain_rating: stats.avgPain,
      exercise_flags: (stats.flags || []).map(f => ({ flag: f.flag }))
    };

    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    'Write a concise 2-sentence plain-language physiotherapy progress summary from these aggregated metrics (do not diagnose): ' +
                    JSON.stringify(anonymizedPayload)
                }
              ]
            }
          ]
        })
      }
    );

    if (!res.ok) return template;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || template;
  } catch {
    return template;
  }
}

function drawTrendLine(doc, { title, values, maxValue, x, y, width, height, strokeColor }) {
  doc.fontSize(10).fillColor('#000000').text(title, x, y - 14);
  doc.rect(x, y, width, height).strokeColor('#cccccc').lineWidth(1).stroke();

  if (!values || values.length === 0) {
    doc.fontSize(8).fillColor('#666666').text('No data', x + 8, y + height / 2 - 4);
    return;
  }

  const stepX = values.length > 1 ? width / (values.length - 1) : 0;
  doc.strokeColor(strokeColor).lineWidth(1.5);
  values.forEach((val, idx) => {
    const px = values.length > 1 ? x + idx * stepX : x + width / 2;
    const clamped = Math.max(0, Math.min(maxValue, Number(val) || 0));
    const py = y + height - (clamped / maxValue) * height;
    if (idx === 0) doc.moveTo(px, py);
    else doc.lineTo(px, py);
  });
  doc.stroke();

  values.forEach((val, idx) => {
    const px = values.length > 1 ? x + idx * stepX : x + width / 2;
    const clamped = Math.max(0, Math.min(maxValue, Number(val) || 0));
    const py = y + height - (clamped / maxValue) * height;
    doc.circle(px, py, 2.5).fillColor(strokeColor).fill();
  });
  doc.fillColor('#000000');
}

function computeAdherence7d(sessions, plan) {
  const oneWeekAgo = new Date(Date.now() - 7 * 86400000);
  const sessionsThisWeek = (sessions || []).filter(s => new Date(s.createdAt) > oneWeekAgo);
  const expectedWeekly = (plan?.items || []).reduce(
    (sum, item) => sum + (FREQ_MAP[item.frequency] || 0),
    0
  );
  return expectedWeekly > 0
    ? Math.min(100, Math.round((sessionsThisWeek.length / expectedWeekly) * 100))
    : 0;
}

async function buildPatientReportPdf({ patient, doctor, plan, sessions, summaryOverride = null }) {
  const chronoSessions = [...(sessions || [])].sort(
    (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
  );
  const adherence = computeAdherence7d(chronoSessions, plan);
  const totalSessions = chronoSessions.length;
  const avgForm = totalSessions > 0
    ? Math.round(chronoSessions.reduce((s, x) => s + (x.form_score || 0), 0) / totalSessions)
    : 0;
  const avgPain = totalSessions > 0
    ? Number((chronoSessions.reduce((s, x) => s + (x.pain_rating || 0), 0) / totalSessions).toFixed(1))
    : 0;
  const flags = computeLongitudinalFlags(chronoSessions);

  const summaryParagraph =
    summaryOverride ||
    (await generateSummaryParagraph({ adherence, totalSessions, avgForm, avgPain, flags }));

  const dateRange =
    totalSessions > 0
      ? `${new Date(chronoSessions[0].createdAt).toLocaleDateString()} – ${new Date(chronoSessions[totalSessions - 1].createdAt).toLocaleDateString()}`
      : 'No sessions recorded';

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).text('PhysioSense Progress Report', { align: 'left' });
    doc.moveDown(0.5);
    doc.fontSize(10)
      .text(`Patient: ${patient?.name || 'Unknown'}`)
      .text(`Doctor: ${doctor?.name || 'Unassigned'}`)
      .text(`Date Range: ${dateRange}`)
      .text(`7-Day Adherence: ${adherence}%`);
    doc.moveDown(0.75);

    doc.fontSize(12).text('Active Plan');
    if (!plan || !plan.items || plan.items.length === 0) {
      doc.fontSize(10).text('No active plan assigned.');
    } else {
      for (const item of plan.items) {
        doc.fontSize(10).text(
          `- ${item.exercise_id?.name || 'Exercise'}: ${item.sets} sets x ${item.reps} reps (${item.frequency})`
        );
      }
    }
    doc.moveDown(0.75);

    doc.fontSize(12).text('Summary');
    doc.fontSize(10).text(summaryParagraph);
    doc.moveDown(0.75);

    doc.fontSize(12).text('Longitudinal Flags (Decision support only — not a diagnosis)');
    if (flags.length === 0) {
      doc.fontSize(10).text('No flags available.');
    } else {
      for (const f of flags) {
        doc.fontSize(10).text(`- ${f.message}`);
      }
    }
    doc.moveDown(1.5);

    // Simple trend lines drawn with pdfkit primitives
    const chartY = doc.y + 12;
    drawTrendLine(doc, {
      title: 'Form Score Trend (0-100%)',
      values: chronoSessions.map(s => s.form_score),
      maxValue: 100,
      x: 40,
      y: chartY,
      width: 240,
      height: 70,
      strokeColor: '#16a34a'
    });
    drawTrendLine(doc, {
      title: 'Pain Trend (0-10)',
      values: chronoSessions.map(s => s.pain_rating),
      maxValue: 10,
      x: 310,
      y: chartY,
      width: 240,
      height: 70,
      strokeColor: '#dc2626'
    });

    doc.y = chartY + 90;
    doc.fontSize(12).text('Session History');
    doc.moveDown(0.4);

    if (chronoSessions.length === 0) {
      doc.fontSize(10).text('No sessions recorded.');
    } else {
      doc.fontSize(9).text('Date | Exercise | Reps | Form Score | Pain (0-10)');
      doc.moveTo(40, doc.y + 2).lineTo(550, doc.y + 2).strokeColor('#999999').stroke();
      doc.moveDown(0.4);
      for (const s of [...chronoSessions].reverse().slice(0, 25)) {
        const dStr = new Date(s.createdAt).toLocaleDateString();
        doc.fontSize(9).text(
          `${dStr} | ${s.exercise_id?.name || 'Exercise'} | ${s.reps_completed} | ${s.form_score}% | ${s.pain_rating}/10`
        );
      }
    }

    doc.end();
  });
}

module.exports = {
  buildTemplateSummary,
  generateSummaryParagraph,
  computeLongitudinalFlags,
  buildPatientReportPdf
};
