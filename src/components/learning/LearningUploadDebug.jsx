/**
 * Learning Upload Debug Panel — collapsible technical details.
 * Shows parser version, detected columns, actual values, and counts.
 */
import { Bug, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';

export default function LearningUploadDebug({ parseResult, debugInfo, importSummary }) {
  const [open, setOpen] = useState(false);

  if (!parseResult && !debugInfo) return null;

  const det = parseResult?.detection;
  const dbg = parseResult?.debug;
  const counts = dbg?.rowCountsWith || {};

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-2 bg-muted/30 text-sm text-muted-foreground hover:bg-muted/50"
      >
        <span className="flex items-center gap-2">
          <Bug className="w-4 h-4" />
          פרטי זיהוי טכניים
        </span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {open && (
        <div className="px-4 py-3 text-xs space-y-4 bg-card">
          {/* Parser version */}
          <Section title="גרסת מפענח">
            <DebugLine label="parser_version" value={parseResult?.parser_version || '—'} />
            <DebugLine label="parser_file" value={parseResult?.parser_file || '—'} />
            <DebugLine label="parser_function" value={parseResult?.parser_function || '—'} />
          </Section>

          {/* File info */}
          {debugInfo && (
            <Section title="פרטי קובץ">
              <DebugLine label="שם קובץ" value={debugInfo.fileName} />
              <DebugLine label="סוג" value={debugInfo.fileType} />
              <DebugLine label="גודל" value={`${debugInfo.fileSize} bytes`} />
              <DebugLine label="סיומת" value={debugInfo.ext} />
            </Section>
          )}

          {/* Column mapping table */}
          {det && !det.manual && (
            <Section title="מיפוי עמודות">
              <table className="w-full text-xs border border-border rounded">
                <thead>
                  <tr className="bg-muted/50 border-b border-border">
                    <th className="px-2 py-1 text-right">שדה</th>
                    <th className="px-2 py-1 text-right">עמודה מקורית</th>
                    <th className="px-2 py-1 text-right">שיטת זיהוי</th>
                    <th className="px-2 py-1 text-right">ביטחון</th>
                    <th className="px-2 py-1 text-right">סיבה</th>
                    <th className="px-2 py-1 text-right">דוגמאות</th>
                  </tr>
                </thead>
                <tbody>
                  <DetRow field="item_number" det={det.item} />
                  <DetRow field="category_number" det={det.category} />
                  <DetRow field="response" det={det.response} />
                  <DetRow field="human_score" det={det.human_score} />
                  <DetRow field="focus_code" det={det.focus_code} />
                  <DetRow field="pathology_flag" det={det.pathology_flag} />
                  <DetRow field="reasoning" det={det.reasoning} />
                  <DetRow field="sentence_stem" det={det.sentence_stem} />
                </tbody>
              </table>
            </Section>
          )}

          {det?.manual && (
            <Section title="מיפוי ידני">
              <p className="text-muted-foreground">המיפוי בוצע ידנית על ידי המשתמש.</p>
            </Section>
          )}

          {/* Detected columns — actual values */}
          <Section title="עמודות מזוהות — ערכים מקוריים">
            <DebugLine label="item_number (header)" value={det?.item?.originalHeader || parseResult?.detectedColumns?.item || '—'} />
            <DebugLine label="item_number (first 10)" value={det?.item?.exampleValues?.join(', ') || '—'} />
            <DebugLine label="category_number (header)" value={det?.category?.originalHeader || parseResult?.detectedColumns?.category || '—'} />
            <DebugLine label="category_number (first 10)" value={det?.category?.exampleValues?.join(', ') || '—'} />
            <DebugLine label="human_score (header)" value={det?.human_score?.originalHeader || parseResult?.detectedColumns?.human_score || '—'} />
            <DebugLine label="focus_code (header)" value={det?.focus_code?.originalHeader || parseResult?.detectedColumns?.focus_code || '—'} />
          </Section>

          {/* Score normalization samples */}
          {dbg?.scoreRawValues?.length > 0 && (
            <Section title="נרמול ציונים (20 ראשונים)">
              <table className="w-full text-xs border border-border rounded">
                <thead>
                  <tr className="bg-muted/50 border-b border-border">
                    <th className="px-2 py-1 text-right">פריט</th>
                    <th className="px-2 py-1 text-right">ערך גולמי</th>
                    <th className="px-2 py-1 text-right">ערך מנורמל</th>
                  </tr>
                </thead>
                <tbody>
                  {dbg.scoreRawValues.map((s, i) => (
                    <tr key={i} className="border-b border-border">
                      <td className="px-2 py-1 font-mono">{s.item}</td>
                      <td className="px-2 py-1 font-mono">{String(s.raw)}</td>
                      <td className="px-2 py-1 font-mono">{String(s.normalized)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}

          {/* Focus normalization samples */}
          {dbg?.focusRawValues?.length > 0 && (
            <Section title="נרמול קוד פוקוס (20 ראשונים)">
              <table className="w-full text-xs border border-border rounded">
                <thead>
                  <tr className="bg-muted/50 border-b border-border">
                    <th className="px-2 py-1 text-right">פריט</th>
                    <th className="px-2 py-1 text-right">קוד פוקוס מנורמל</th>
                  </tr>
                </thead>
                <tbody>
                  {dbg.focusRawValues.map((s, i) => (
                    <tr key={i} className="border-b border-border">
                      <td className="px-2 py-1 font-mono">{s.item}</td>
                      <td className="px-2 py-1 font-mono">{String(s.focus)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}

          {/* Row counts */}
          <Section title="ספירת שורות">
            <DebugLine label="סך שורות תקינות (validItemNumber)" value={counts.validItemNumber ?? '—'} />
            <DebugLine label="תגובות תקינות (validResponse)" value={counts.validResponse ?? '—'} />
            <DebugLine label="ציונים מנורמלים סה״כ (validNormalizedScore)" value={counts.validNormalizedScore ?? '—'} />
            <DebugLine label="ציונים מנורמלים קטגוריה 1–4" value={counts.category1to4NormalizedScore ?? '—'} />
            <DebugLine label="שורות שהתעלמו קטגוריה 5–6" value={counts.ignoredCat5to6 ?? '—'} />
            <DebugLine label="ציונים כמותיים לא תקינים" value={counts.invalidQuantitativeScore ?? '—'} />
          </Section>

          {/* Skipped score rows */}
          {parseResult?.validation?.skippedScoreRows?.length > 0 && (
            <Section title={`שורות ציון שדולגו (${parseResult.validation.skippedScoreRows.length})`}>
              {parseResult.validation.skippedScoreRows.slice(0, 10).map((s, i) => (
                <DebugLine key={i} label={`פריט ${s.item_number}`} value={`"${s.rawValue}" — ${s.reason}`} />
              ))}
            </Section>
          )}

          {/* Import summary (debug) */}
          {importSummary && (
            <Section title="תוצאות ייבוא">
              <DebugLine label="רשומות תגובה שנוצרו" value={importSummary.responsesCreated} />
              <DebugLine label="טיוטות ציינון שנוצרו" value={importSummary.decisionsCreated} />
              <DebugLine label="שורות ציינון שדולגו" value={importSummary.skippedScores} />
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <p className="font-semibold text-foreground mb-1.5">{title}</p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function DetRow({ field, det }) {
  if (!det || det.index < 0) {
    return (
      <tr className="border-b border-border">
        <td className="px-2 py-1 font-medium">{field}</td>
        <td className="px-2 py-1 text-muted-foreground" colSpan={5}>לא זוהה</td>
      </tr>
    );
  }
  return (
    <tr className="border-b border-border">
      <td className="px-2 py-1 font-medium">{field}</td>
      <td className="px-2 py-1 font-mono">{det.originalHeader || `col ${det.index + 1}`}</td>
      <td className="px-2 py-1">{det.method}</td>
      <td className="px-2 py-1">{det.confidence}</td>
      <td className="px-2 py-1 text-muted-foreground">{det.reason}</td>
      <td className="px-2 py-1 font-mono text-muted-foreground">{det.exampleValues.join(', ')}</td>
    </tr>
  );
}

function DebugLine({ label, value }) {
  return (
    <div className="flex gap-2">
      <span className="text-muted-foreground flex-shrink-0">{label}:</span>
      <span className="text-foreground break-all">{String(value)}</span>
    </div>
  );
}