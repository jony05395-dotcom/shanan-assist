/**
 * Learning AI-Human Comparison — PDF export utility.
 * Uses ONLY already-saved comparison data. No AI calls.
 * Uses the print-window approach (same as reportExport.js) for RTL Hebrew support.
 */
import {
  computeDisplayStatus,
  getStatusConfig,
  scoreLabel,
  focusLabel,
} from './learningComparisonDisplay';
import { CATEGORY_LABELS } from './categoryLabels';

const CAUTION_TEXT = 'זהו כלי למידה בלבד. אין לראות בהשוואה זו הכרעה מקצועית או החלטת מיון.';

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function itemStatusLabel(item) {
  const status = computeDisplayStatus(item);
  return getStatusConfig(status).label;
}

function buildSummaryRows(data) {
  const { summary, compactSummary, responsesCount, lockedCount } = data;
  const rows = [];
  rows.push(['מספר תשובות', String(responsesCount || 0)]);
  rows.push(['הכרעות נעולות', String(lockedCount || 0)]);
  rows.push(['פריטים בני השוואה', String(summary?.total || 0)]);
  rows.push(['סוג השוואה', compactSummary?.comparison_type === 'full' ? 'מלאה' : 'חלקית']);
  rows.push(['הסכמות ציון', String(summary?.scoreMatches || 0)]);
  rows.push(['אי-הסכמות ציון', String(summary?.scoreMismatches || 0)]);
  if (summary?.partialMatches) rows.push(['התאמות חלקיות', String(summary.partialMatches)]);
  rows.push(['אחוז התאמה', `${summary?.agreementPct || 0}%`]);
  rows.push(['הסכמות פוקוס (קטגוריות 1–2)', String(summary?.focusMatches || 0)]);
  rows.push(['אי-הסכמות פוקוס (קטגוריות 1–2)', String(summary?.focusMismatches || 0)]);
  rows.push(['פריטים הדורשים עיון', String(summary?.needsReview || 0)]);
  if (compactSummary?.missing_quantitative_item_numbers?.length > 0) {
    rows.push(['פריטים כמותיים חסרים', compactSummary.missing_quantitative_item_numbers.join(', ')]);
  }
  return rows;
}

function buildCategoryBreakdownHtml(breakdown) {
  if (!breakdown) return '<p>אין נתונים</p>';
  const cats = Object.entries(breakdown).map(([cat, data]) => ({
    cat: Number(cat),
    ...data,
  }));
  const rows = cats
    .map(
      (c) => `
    <tr>
      <td>${escapeHtml(CATEGORY_LABELS[String(c.cat)] || `קטגוריה ${c.cat}`)}</td>
      <td>${c.item_count}</td>
      <td>${c.score_matches}</td>
      <td>${c.score_mismatches}</td>
      <td>${c.focus_matches !== null && c.focus_matches !== undefined ? c.focus_matches : '—'}</td>
      <td>${c.focus_mismatches !== null && c.focus_mismatches !== undefined ? c.focus_mismatches : '—'}</td>
    </tr>`
    )
    .join('');
  return `
    <table class="data-table">
      <thead>
        <tr>
          <th>קטגוריה</th>
          <th>פריטים</th>
          <th>הסכמות ציון</th>
          <th>אי-הסכמות ציון</th>
          <th>הסכמות פוקוס</th>
          <th>אי-הסכמות פוקוס</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function buildItemTableHtml(items) {
  if (!items || items.length === 0) {
    return '<p class="warning">פירוט הפריטים המלא לא נטען ולכן הדוח חלקי.</p>';
  }
  const rows = items
    .map((item) => {
      const cat = Number(item.category_number);
      const showFocus = cat === 1 || cat === 2;
      const status = itemStatusLabel(item);
      const learnerScore = scoreLabel(item.learner_score) || '—';
      const aiScore = scoreLabel(item.ai_score) || '—';
      const learnerFocus = showFocus ? focusLabel(item.learner_focus_code) || '—' : '—';
      const aiFocus = showFocus ? focusLabel(item.ai_focus_code) || '—' : '—';
      const note = item.disagreement_explanation || item.learning_note || '';
      return `
      <tr>
        <td>${item.item_number}</td>
        <td>${cat}</td>
        <td class="response-cell">${escapeHtml(item.response_text || '')}</td>
        <td>${escapeHtml(learnerScore)}</td>
        <td>${escapeHtml(aiScore)}</td>
        <td>${escapeHtml(learnerFocus)}</td>
        <td>${escapeHtml(aiFocus)}</td>
        <td>${escapeHtml(status)}</td>
        <td class="note-cell">${escapeHtml(note)}</td>
      </tr>`;
    })
    .join('');
  return `
    <table class="data-table item-table">
      <thead>
        <tr>
          <th>פריט</th>
          <th>קטגוריה</th>
          <th>תגובה</th>
          <th>ציון לומד</th>
          <th>ציון AI</th>
          <th>פוקוס לומד</th>
          <th>פוקוס AI</th>
          <th>סטטוס</th>
          <th>הסבר</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

/**
 * Export the Learning AI-Human comparison report as a PDF via the browser print dialog.
 * Uses only already-loaded data — no AI calls, no data refetch.
 *
 * @param {Object} data - {
 *   assessment, comparisonData, itemComparisons, patternSummary,
 *   responsesCount, lockedCount, detailsWarning
 * }
 */
export function exportLearningComparisonPdf(data) {
  const {
    assessment,
    comparisonData,
    itemComparisons,
    patternSummary,
    responsesCount,
    lockedCount,
    detailsWarning,
  } = data;

  const compactSummary = comparisonData?.compactSummary || {};
  const summary = comparisonData?.summary || {};
  const categoryBreakdown = comparisonData?.categoryBreakdown || {};
  const summaryText = comparisonData?.summary_text || '';
  const comparisonStatus =
    comparisonData?.status === 'Completed'
      ? 'הושלמה'
      : comparisonData?.status === 'Failed'
      ? 'נכשלה'
      : '—';
  const modelName = comparisonData?.ai_model || '—';
  const comparisonType = compactSummary.comparison_type === 'full' ? 'מלאה' : 'חלקית';
  const generatedDate = new Date().toLocaleDateString('he-IL');

  const summaryRows = buildSummaryRows({ summary, compactSummary, responsesCount, lockedCount });

  const html = `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>דוח השוואת ציינון אדם–AI</title>
  <style>
    @page { margin: 1.5cm; size: A4 landscape; }
    body { font-family: 'Heebo', Arial, sans-serif; direction: rtl; line-height: 1.5; color: #1a1a1a; margin: 0; padding: 20px; }
    h1 { font-size: 18pt; margin-bottom: 8pt; text-align: right; }
    h2 { font-size: 13pt; margin-top: 18pt; margin-bottom: 6pt; border-bottom: 1px solid #ccc; padding-bottom: 3pt; text-align: right; }
    .meta { font-size: 10pt; color: #555; margin-bottom: 12pt; }
    .meta p { margin: 2pt 0; }
    .caution { background: #fff3cd; border: 1px solid #ffe69c; border-radius: 4px; padding: 8pt 12pt; font-size: 10pt; margin-bottom: 12pt; }
    .summary-table { width: 60%; border-collapse: collapse; font-size: 10pt; margin-bottom: 12pt; }
    .summary-table td { padding: 4pt 8pt; border: 1px solid #ddd; }
    .summary-table td:first-child { font-weight: bold; width: 45%; background: #f8f9fa; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 12pt; }
    .data-table th { background: #f0f0f0; padding: 5pt; border: 1px solid #ccc; text-align: right; font-size: 9pt; }
    .data-table td { padding: 4pt 5pt; border: 1px solid #ddd; vertical-align: top; }
    .item-table { table-layout: fixed; }
    .item-table th:nth-child(3), .item-table td:nth-child(3) { width: 20%; }
    .item-table th:nth-child(9), .item-table td:nth-child(9) { width: 18%; }
    .response-cell, .note-cell { word-wrap: break-word; white-space: normal; }
    .footer { margin-top: 20pt; padding-top: 10pt; border-top: 1px solid #ccc; font-size: 9pt; color: #666; }
    .footer p { margin: 3pt 0; }
    .warning { color: #856404; font-weight: bold; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <h1>דוח השוואת ציינון אדם–AI — מסלול למידה</h1>
  <div class="meta">
    <p>קוד פרוטוקול: ${escapeHtml(assessment?.subject_code || '—')}</p>
    <p>תאריך יצירה: ${escapeHtml(generatedDate)}</p>
    <p>סטטוס השוואה: ${escapeHtml(comparisonStatus)}</p>
    <p>מודל AI: ${escapeHtml(modelName)}</p>
    <p>סוג השוואה: ${escapeHtml(comparisonType)}</p>
  </div>

  <div class="caution">${escapeHtml(CAUTION_TEXT)}</div>

  <h2>סיכום מדדים</h2>
  <table class="summary-table">
    ${summaryRows
      .map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`)
      .join('')}
  </table>

  ${summaryText ? `<h2>סיכום למידה</h2><p>${escapeHtml(summaryText)}</p>` : ''}

  ${patternSummary ? `<h2>דפוסי פערים מרכזיים</h2><p>${escapeHtml(patternSummary)}</p>` : ''}

  <h2>פילוח לפי קטגוריה</h2>
  ${buildCategoryBreakdownHtml(categoryBreakdown)}

  <h2>השוואת פריטים מפורטת</h2>
  ${detailsWarning ? '<p class="warning">פירוט הפריטים המלא לא נטען ולכן הדוח חלקי.</p>' : ''}
  ${buildItemTableHtml(itemComparisons)}

  <div class="footer">
    <p>קטגוריות 5–6 (דימוי הילד, דימוי ההורה) הן תמטיות/קליניות בלבד ואינן נכללות בחישובי ההסכמה הכמותית.</p>
    ${
      compactSummary.comparison_type === 'partial'
        ? '<p>השוואה חלקית: פריטים כמותיים חסרים הוצאו מהמכנה של חישובי ההסכמה.</p>'
        : ''
    }
    <p>הדוח מיועד ללמידה והכשרה ודורש הכרעת מעריך אנושי.</p>
  </div>
</body>
</html>`;

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    throw new Error('חלון ההדפסה נחסם. אנא אפשר חלונות קופצים ונסה שוב.');
  }
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
  }, 500);
}