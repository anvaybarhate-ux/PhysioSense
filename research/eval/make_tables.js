/**
 * Generates Markdown (tables.md) and LaTeX (tables.tex) tables from experiment CSV outputs.
 * Never copies numbers by hand; always reads directly from generated CSV files.
 * Usage: node research/eval/make_tables.js [--results research/results]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EVAL_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(EVAL_DIR, '../..');

function parseCsv(csvText) {
  const lines = csvText.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };

  const parseLine = line => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };

  const headers = parseLine(lines[0]);
  const rows = lines.slice(1).map(parseLine);
  return { headers, rows };
}

function escapeLatex(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/_/g, '\\_')
    .replace(/%/g, '\\%')
    .replace(/&/g, '\\&')
    .replace(/#/g, '\\#');
}

export function csvToMarkdownTable(title, csvText) {
  const { headers, rows } = parseCsv(csvText);
  if (headers.length === 0) return '';
  const sep = headers.map(() => '---');
  const lines = [
    `### ${title}`,
    '',
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map(r => `| ${r.join(' | ')} |`),
    ''
  ];
  return lines.join('\n');
}

export function csvToLatexTable(title, csvText) {
  const { headers, rows } = parseCsv(csvText);
  if (headers.length === 0) return '';
  const colSpec = headers.map(() => 'l').join(' ');
  const lines = [
    `% ${title}`,
    `\\begin{table}[ht]`,
    `\\centering`,
    `\\caption{${escapeLatex(title)}}`,
    `\\begin{tabular}{${colSpec}}`,
    `\\hline`,
    `${headers.map(escapeLatex).join(' & ')} \\\\`,
    `\\hline`,
    ...rows.map(r => `${r.map(escapeLatex).join(' & ')} \\\\`),
    `\\hline`,
    `\\end{tabular}`,
    `\\end{table}`,
    ''
  ];
  return lines.join('\n');
}

function findLatestRunDir(expDir) {
  if (!fs.existsSync(expDir)) return null;
  const subdirs = fs
    .readdirSync(expDir)
    .filter(name => fs.statSync(path.join(expDir, name)).isDirectory())
    .sort();
  if (subdirs.length === 0) return null;
  return path.join(expDir, subdirs[subdirs.length - 1]);
}

export function makeTables(baseResultsDir = path.resolve(REPO_ROOT, 'research/results')) {
  const mdParts = ['# Auto-Generated Experiment Tables', ''];
  const texParts = ['% Auto-Generated Experiment Tables', ''];

  for (const exp of ['A', 'D', 'V']) {
    const latestDir = findLatestRunDir(path.join(baseResultsDir, exp));
    if (!latestDir) continue;
    const csvFiles = fs.readdirSync(latestDir).filter(f => f.endsWith('.csv')).sort();
    for (const csvFile of csvFiles) {
      const csvText = fs.readFileSync(path.join(latestDir, csvFile), 'utf8');
      const title = `Experiment ${exp} (${csvFile})`;
      mdParts.push(csvToMarkdownTable(title, csvText));
      texParts.push(csvToLatexTable(title, csvText));
    }
  }

  fs.mkdirSync(baseResultsDir, { recursive: true });
  const mdPath = path.join(baseResultsDir, 'tables.md');
  const texPath = path.join(baseResultsDir, 'tables.tex');
  fs.writeFileSync(mdPath, mdParts.join('\n'));
  fs.writeFileSync(texPath, texParts.join('\n'));
  return { mdPath, texPath };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { mdPath, texPath } = makeTables();
  console.log(`Generated ${mdPath} and ${texPath}`);
}
