/**
 * Report export utilities — DOCX, PDF (print), HTML, and clipboard copy.
 * Uses only the saved ReportDraft record. No AI calls, no regeneration.
 */
import { Document, Packer, Paragraph, TextRun, AlignmentType } from 'docx';

const SECTION_ORDER = [
  { key: 'opening_caution_text', label: 'א. פתיחה וזהירות פרשנית' },
  { key: 'quantitative_summary_text', label: 'ב. סיכום כמותי' },
  { key: 'category_profile_text', label: 'ג. פרופיל קטגוריאלי' },
  { key: 'thematic_summary_text', label: 'ד. תמות מרכזיות' },
  { key: 'integrative_summary_text', label: 'ה. אינטגרציה זהירה' },
  { key: 'limitations_text', label: 'ו. מגבלות' },
];

const STATUS_LABELS = {
  draft: 'טיוטה',
  under_review: 'בבדיקת מעריך',
  final: 'סופי',
};

const FOOTER_NOTE = 'הדוח מבוסס על פרוטוקול השלמת משפטים לפי שנן ועל ממצאים שאושרו או נערכו בידי מעריך. אין לראות בו אבחנה או החלטת מיון תעסוקתי בפני עצמה.';

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function fileBaseName(draft, assessment) {
  return `דוח_${assessment?.subject_code || 'שנן'}_v${draft.version_number || 1}`;
}

export function buildReportText(draft, assessment) {
  const lines = [];
  lines.push('טיוטת דוח שנן');
  lines.push('');
  lines.push(`קוד נבדק: ${assessment?.subject_code || '—'}`);
  if (assessment?.assessment_date) lines.push(`תאריך הערכה: ${assessment.assessment_date}`);
  if (assessment?.assessment_purpose) lines.push(`מטרת ההערכה: ${assessment.assessment_purpose}`);
  lines.push(`סטטוס דוח: ${STATUS_LABELS[draft.draft_status] || draft.draft_status || '—'}`);
  lines.push('');
  lines.push('='.repeat(60));
  lines.push('');
  for (const sec of SECTION_ORDER) {
    lines.push(sec.label);
    lines.push('');
    lines.push(draft[sec.key] || '—');
    lines.push('');
    lines.push('-'.repeat(40));
    lines.push('');
  }
  lines.push(FOOTER_NOTE);
  return lines.join('\n');
}

function buildReportContentHtml(draft, assessment) {
  const meta = [`<p>קוד נבדק: ${escapeHtml(assessment?.subject_code || '—')}</p>`];
  if (assessment?.assessment_date) meta.push(`<p>תאריך הערכה: ${escapeHtml(assessment.assessment_date)}</p>`);
  if (assessment?.assessment_purpose) meta.push(`<p>מטרת ההערכה: ${escapeHtml(assessment.assessment_purpose)}</p>`);
  meta.push(`<p>סטטוס דוח: ${escapeHtml(STATUS_LABELS[draft.draft_status] || draft.draft_status || '—')}</p>`);

  const sections = SECTION_ORDER.map(sec => `
    <div class="section">
      <h2>${sec.label}</h2>
      <div class="section-body">${escapeHtml(draft[sec.key] || '—').replace(/\n/g, '<br>')}</div>
    </div>`).join('');

  return `
    <h1>טיוטת דוח שנן</h1>
    <div class="meta">${meta.join('')}</div>
    ${sections}
    <div class="footer">${escapeHtml(FOOTER_NOTE)}</div>
  `;
}

function buildStandaloneHtml(draft, assessment) {
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>טיוטת דוח שנן</title>
  <style>
    @page { margin: 2cm; }
    body { font-family: 'Heebo', Arial, sans-serif; direction: rtl; line-height: 1.6; color: #1a1a1a; max-width: 800px; margin: 0 auto; padding: 20px; }
    h1 { font-size: 20pt; margin-bottom: 16pt; text-align: right; }
    h2 { font-size: 14pt; margin-top: 20pt; margin-bottom: 8pt; border-bottom: 1px solid #ccc; padding-bottom: 4pt; text-align: right; }
    .meta { margin-bottom: 20pt; font-size: 11pt; color: #555; }
    .meta p { margin: 2pt 0; }
    .section { margin-bottom: 16pt; }
    .section-body { white-space: pre-wrap; font-size: 12pt; text-align: right; }
    .footer { margin-top: 30pt; padding-top: 12pt; border-top: 1px solid #ccc; font-size: 10pt; color: #666; font-style: italic; text-align: right; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  ${buildReportContentHtml(draft, assessment)}
</body>
</html>`;
}

export async function exportToDocx(draft, assessment) {
  const children = [];

  children.push(new Paragraph({
    children: [new TextRun({ text: 'טיוטת דוח שנן', bold: true, size: 32, rightToLeft: true })],
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { after: 200 },
  }));

  children.push(new Paragraph({
    children: [new TextRun({ text: `קוד נבדק: ${assessment?.subject_code || '—'}`, rightToLeft: true })],
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { after: 100 },
  }));
  if (assessment?.assessment_date) {
    children.push(new Paragraph({
      children: [new TextRun({ text: `תאריך הערכה: ${assessment.assessment_date}`, rightToLeft: true })],
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { after: 100 },
    }));
  }
  if (assessment?.assessment_purpose) {
    children.push(new Paragraph({
      children: [new TextRun({ text: `מטרת ההערכה: ${assessment.assessment_purpose}`, rightToLeft: true })],
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { after: 100 },
    }));
  }
  children.push(new Paragraph({
    children: [new TextRun({ text: `סטטוס דוח: ${STATUS_LABELS[draft.draft_status] || draft.draft_status || '—'}`, rightToLeft: true })],
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { after: 300 },
  }));

  for (const sec of SECTION_ORDER) {
    children.push(new Paragraph({
      children: [new TextRun({ text: sec.label, bold: true, size: 26, rightToLeft: true })],
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 200, after: 100 },
    }));

    const text = draft[sec.key] || '—';
    const paragraphs = text.split('\n').filter(p => p.trim());
    if (paragraphs.length === 0) {
      children.push(new Paragraph({
        children: [new TextRun({ text: '—', rightToLeft: true })],
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
      }));
    } else {
      for (const p of paragraphs) {
        children.push(new Paragraph({
          children: [new TextRun({ text: p, rightToLeft: true, size: 22 })],
          alignment: AlignmentType.RIGHT,
          bidirectional: true,
          spacing: { after: 100 },
        }));
      }
    }
  }

  children.push(new Paragraph({
    children: [new TextRun({ text: FOOTER_NOTE, italics: true, size: 20, rightToLeft: true })],
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { before: 400 },
  }));

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${fileBaseName(draft, assessment)}.docx`);
}

export function exportToPdf(draft, assessment) {
  const html = buildStandaloneHtml(draft, assessment);
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    throw new Error('חלון ההדפסה נחסם. אנא אפשר חלונות קופצים.');
  }
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => { printWindow.print(); }, 500);
}

export async function copyReportText(draft, assessment) {
  const text = buildReportText(draft, assessment);
  await navigator.clipboard.writeText(text);
}

export function exportToHtml(draft, assessment) {
  const html = buildStandaloneHtml(draft, assessment);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, `${fileBaseName(draft, assessment)}.html`);
}

// Aliases for ReportWorkspace compatibility
export const exportReportHtml = exportToHtml;
export const exportReportDocx = exportToDocx;