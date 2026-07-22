/**
 * Learning Protocol Upload — client-side parsing + clean preview + confirm import.
 * Route: /learning/protocol-upload/:id
 *
 * Mirrors the professional upload's reliable client-side xlsx parsing,
 * but writes ONLY to Learning data structures (Response + LearningItemDecision).
 * No server upload, no ExtractDataFromUploadedFile, no professional entities.
 */
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Upload, AlertCircle, Loader2, CheckCircle2, AlertTriangle,
  FileText, ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { processProtocolFile } from '@/lib/protocolImportEngine';
import LearningUploadDebug from '@/components/learning/LearningUploadDebug';
import ManualColumnMapping from '@/components/learning/ManualColumnMapping';

export default function LearningProtocolUpload() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [assessment, setAssessment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [file, setFile] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState(null);
  const [parseResult, setParseResult] = useState(null);
  const [debugInfo, setDebugInfo] = useState(null);

  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState(null);
  const [importSummary, setImportSummary] = useState(null);

  const [existingResponses, setExistingResponses] = useState(0);

  useEffect(() => {
    loadAssessment();
  }, [id]);

  const loadAssessment = async () => {
    try {
      const results = await base44.entities.Assessment.filter({ id });
      const ass = results[0];
      if (!ass) {
        setLoadError('הערכה לא נמצאה');
        return;
      }
      if (ass.workspace_mode !== 'Learning') {
        setLoadError('ערכה זו אינה שייכת לסביבת הלמידה');
        return;
      }
      setAssessment(ass);
      const responses = await base44.entities.Response.filter({ assessment_id: id }, 'item_number', 100);
      setExistingResponses(responses.length);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const resetFile = () => {
    setFile(null);
    setParseError(null);
    setParseResult(null);
    setDebugInfo(null);
    setImportError(null);
    setImportSummary(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleReparse = (newResult) => {
    setParseResult(newResult);
  };

  const handleFileSelect = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;

    const ext = f.name.split('.').pop().toLowerCase();
    if (!['csv', 'xls', 'xlsx'].includes(ext)) {
      setParseError('סוג הקובץ אינו נתמך. יש להעלות קובץ XLSX, XLS או CSV.');
      return;
    }

    setFile(f);
    setParseError(null);
    setParseResult(null);
    setImportError(null);
    setImportSummary(null);
    setParsing(true);
    setDebugInfo({ fileName: f.name, fileType: f.type, fileSize: f.size, ext });

    try {
      const result = await processProtocolFile(f);
      setParseResult(result);
    } catch (err) {
      setParseError(err.message || 'שגיאה בפענוח הקובץ');
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!parseResult) return;
    setImporting(true);
    setImportError(null);
    try {
      // Clean existing data for this assessment (re-upload support)
      if (existingResponses > 0) {
        await base44.entities.Response.deleteMany({ assessment_id: id });
        await base44.entities.LearningItemDecision.deleteMany({ assessment_id: id });
        setExistingResponses(0);
      }

      // 1. Create Response records for all valid rows
      const responsesToCreate = parseResult.rows.map((r) => ({
        assessment_id: id,
        item_number: r.item_number,
        response_text: r.response_text || '',
        is_blank: !r.response_text || r.response_text.trim().length === 0,
      }));
      await base44.entities.Response.bulkCreate(responsesToCreate);

      // Re-fetch to get IDs for LearningItemDecision.response_id
      const createdResponses = await base44.entities.Response.filter(
        { assessment_id: id }, 'item_number', 100
      );
      const responseMap = {};
      createdResponses.forEach((r) => { responseMap[r.item_number] = r; });

      // 2. Create LearningItemDecision ONLY for rows with valid normalized learner_score
      let decisionsCreated = 0;
      const hasScoring = parseResult.validation.hasScoringColumns;

      if (hasScoring) {
        const user = await base44.auth.me();
        const testItems = await base44.entities.TestItem.filter(
          { test_version: 'Course_65_Items_2026' }, 'item_number', 65
        );
        const testItemMap = {};
        testItems.forEach((ti) => { testItemMap[ti.item_number] = ti; });

        const decisionsToCreate = [];
        for (const row of parseResult.rows) {
          // Only create decision if learner_score is a valid non-null string
          if (!row.human_score || typeof row.human_score !== 'string') {
            continue;
          }

          // Determine category: prefer parsed category from file, fall back to TestItem
          const testItem = testItemMap[row.item_number];
          const catNum = row.category_number || testItem?.category_number || null;

          // Only create quantitative decisions for category 1-4
          if (!catNum || catNum < 1 || catNum > 4) {
            continue;
          }

          const resp = responseMap[row.item_number];
          decisionsToCreate.push({
            assessment_id: id,
            response_id: resp?.id || null,
            user_id: user.id,
            item_number: row.item_number,
            category_number: catNum,
            learner_score: row.human_score,
            learner_focus_code: row.focus_code || null,
            learner_special_review_flag: row.pathology_flag || false,
            learner_reasoning: row.reasoning || '',
            status: 'Draft',
          });
        }

        if (decisionsToCreate.length > 0) {
          await base44.entities.LearningItemDecision.bulkCreate(decisionsToCreate);
          decisionsCreated = decisionsToCreate.length;
        }
      }

      // 3. Update assessment stage
      await base44.entities.Assessment.update(id, { learning_stage: 'HumanScoring' });

      setImportSummary({
        responsesCreated: responsesToCreate.length,
        decisionsCreated,
        skippedScores: parseResult.validation.skippedScoreRows.length,
        ignoredScores: parseResult.validation.ignoredScoreCount || 0,
        hasScoring,
      });
    } catch (err) {
      setImportError(err.message || 'שגיאה בשמירת הנתונים');
    } finally {
      setImporting(false);
    }
  };

  // ── Loading ──
  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (loadError && !assessment) {
    return (
      <div className="max-w-2xl mx-auto py-20 text-center">
        <AlertCircle className="w-10 h-10 text-red-600 mx-auto mb-4" />
        <p className="text-foreground font-medium mb-2">{loadError}</p>
        <Button variant="outline" size="sm" onClick={() => navigate('/learning/protocols')}>
          חזרה למרכז הסימולציות
        </Button>
      </div>
    );
  }

  if (!assessment) return null;

  const hasImported = importSummary !== null;
  const v = parseResult?.validation;
  const needsManualMapping = parseResult && !hasImported && v && (
    (v.hasScoringColumns && v.humanScoreCount === 0) ||
    v.validRows === 0 ||
    (v.missingItems && v.missingItems.length >= 60)
  );

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-2 mb-6">
        <button onClick={() => navigate('/learning/protocols')} className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4 rotate-180" />
        </button>
        <h1 className="text-xl font-heading font-bold text-foreground">העלאת פרוטוקול אנונימי</h1>
      </div>

      {/* Privacy warning */}
      <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-6 text-sm text-amber-900">
        <strong>הודעה חשובה:</strong> הקובץ חייב להיות אנונימי לחלוטין. אל תכלול שמות, מספרי זהות, פרטי קשר או מידע מזהה אחר.
      </div>

      {/* Existing data notice */}
      {existingResponses > 0 && !hasImported && (
        <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-4 text-sm text-blue-800">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
          <div>
            <p className="font-medium">קיימות {existingResponses} תגובות שמורות להערכה זו.</p>
            <p className="text-xs mt-1">העלאת קובץ חדש תמחק את הנתונים הקודמים ותחליף אותם.</p>
          </div>
        </div>
      )}

      {/* ── Import success summary ── */}
      {hasImported && (
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-lg p-6">
            <div className="flex flex-col items-center justify-center text-center">
              <div className="p-3 bg-green-100 rounded-lg mb-4">
                <CheckCircle2 className="w-8 h-8 text-green-600" />
              </div>
              <h2 className="text-lg font-semibold text-foreground mb-3">הייבוא הושלם</h2>
              <div className="space-y-1.5 text-sm text-muted-foreground mb-5">
                <p>תגובות יובאו: <strong className="text-foreground">{importSummary.responsesCreated}</strong></p>
                <p>ציינון אדם זוהה: <strong className="text-foreground">{importSummary.hasScoring ? 'כן' : 'לא'}</strong></p>
                <p>טיוטות ציינון נוצרו: <strong className="text-foreground">{importSummary.decisionsCreated}</strong></p>
                {importSummary.ignoredScores > 0 && (
                  <p>שורות לא-כמותיות (קטגוריות 5–6): <strong className="text-foreground">{importSummary.ignoredScores}</strong></p>
                )}
                {importSummary.skippedScores > 0 && (
                  <p className="text-amber-600">ערכי ציון לא תקינים: <strong>{importSummary.skippedScores}</strong></p>
                )}
              </div>
              <div className="text-sm text-muted-foreground mb-4 max-w-md">
                {importSummary.hasScoring && importSummary.decisionsCreated > 0
                  ? 'התגובות והציינון יובאו בהצלחה. ניתן לעבור על הציינון, לערוך ולנעול.'
                  : 'התגובות יובאו בהצלחה. לא זוהה ציינון אדם, ניתן לציינן ידנית.'}
              </div>
              <Button onClick={() => navigate(`/learning/protocol-scoring/${id}`)} className="gap-2">
                מעבר לציינון / סקירה
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="sm" className="mt-2" onClick={resetFile}>
                העלה קובץ אחר
              </Button>
            </div>
          </div>

          <LearningUploadDebug parseResult={parseResult} debugInfo={debugInfo} importSummary={importSummary} />
        </div>
      )}

      {/* ── Upload area (no parse result yet) ── */}
      {!parseResult && !hasImported && (
        <div className="bg-card border border-border rounded-lg p-8">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="p-4 bg-primary/10 rounded-lg mb-4">
              {parsing ? (
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
              ) : (
                <Upload className="w-8 h-8 text-primary" />
              )}
            </div>
            <h2 className="text-lg font-semibold text-foreground mb-2">העלאת קובץ פרוטוקול</h2>
            <p className="text-sm text-muted-foreground mb-6 max-w-sm">
              בחר קובץ Excel או CSV שמכיל 65 תשובות של פרוטוקול שאנן. הקובץ מנותח ישירות בדפדפן.
            </p>
            <label className="cursor-pointer w-full">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xls,.xlsx"
                onChange={handleFileSelect}
                disabled={parsing}
                className="hidden"
              />
              <div className="px-6 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors inline-block">
                {parsing ? 'מנתח קובץ...' : 'בחר קובץ'}
              </div>
            </label>
            {file && !parsing && (
              <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1">
                <FileText className="w-3 h-3" />
                {file.name}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Parse error */}
      {parseError && !hasImported && (
        <div className="mt-4 flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium mb-1">שגיאה בפענוח הקובץ</p>
            <p className="text-xs whitespace-pre-line">{parseError}</p>
          </div>
        </div>
      )}

      {/* Import error */}
      {importError && (
        <div className="mt-4 flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{importError}</span>
        </div>
      )}

      {/* ── Clean preview ── */}
      {parseResult && !hasImported && (
        <div className="space-y-4">
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <SummaryCard label="שורות זוהו" value={v.detectedRows} />
            <SummaryCard label="תגובות תקינות" value={v.validRows} color={v.validRows === 65 ? 'green' : 'amber'} />
            <SummaryCard
              label="ציוני אדם"
              value={v.humanScoreCount}
              color={v.hasScoringColumns ? (v.humanScoreCount > 0 ? 'green' : 'amber') : 'muted'}
            />
            <SummaryCard
              label="קוד מוקד"
              value={parseResult.detectedColumns.focus_code ? 'כן' : 'לא'}
              color={parseResult.detectedColumns.focus_code ? 'green' : 'muted'}
            />
          </div>

          {/* Scoring detection banner */}
          {v.hasScoringColumns ? (
            v.humanScoreCount > 0 ? (
              <div className="flex items-start gap-2 bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm text-green-800">
                <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-600" />
                <div>
                  <p className="font-medium">זוהה ציינון אדם — {v.humanScoreCount} פריטים עם ציון תקין.</p>
                  <p className="text-xs mt-1">
                    {v.ignoredScoreCount > 0 && `התעלמות מ-${v.ignoredScoreCount} שורות לא-כמותיות (קטגוריות 5–6). `}
                    {v.skippedScoreRows.length > 0 && `${v.skippedScoreRows.length} ערכי ציון לא תקינים. `}
                    לאחר ייבוא, ניתן יהיה לערוך ולנעול בדף הציינון.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800">
                <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
                <div>
                  <p className="font-medium">זוהתה עמודת ציון, אך אף ערך כמותי לא נורמל בהצלחה.</p>
                  <p className="text-xs mt-1">
                    {v.ignoredScoreCount > 0 && `התעלמות מ-${v.ignoredScoreCount} שורות לא-כמותיות (קטגוריות 5–6). `}
                    {v.skippedScoreRows.length > 0 && `${v.skippedScoreRows.length} ערכי ציון לא תקינים. `}
                    התגובות ייובאו, וניתן יהיה לציינן ידנית.
                  </p>
                </div>
              </div>
            )
          ) : (
            <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-800">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
              <div>
                <p className="font-medium">לא זוהה ציינון אדם.</p>
                <p className="text-xs mt-1">התגובות ייובאו וניתן יהיה לציינן ידנית.</p>
              </div>
            </div>
          )}

          {/* Manual column mapping fallback */}
          {needsManualMapping && (
            <ManualColumnMapping parseResult={parseResult} onReparse={handleReparse} />
          )}

          {/* Warnings */}
          {(v.missingItems.length > 0 || v.duplicateItems.length > 0 || v.invalidItems.length > 0) && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
              <div className="text-xs space-y-1">
                {v.missingItems.length > 0 && <p>פריטים חסרים: {v.missingItems.join(', ')}</p>}
                {v.duplicateItems.length > 0 && <p>פריטים כפולים (דולגו): {v.duplicateItems.join(', ')}</p>}
                {v.invalidItems.length > 0 && <p>שורות לא תקינות: {v.invalidItems.length} (דולגו)</p>}
              </div>
            </div>
          )}

          {/* Preview table — first 5 rows */}
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="px-4 py-2 border-b border-border bg-muted/30">
              <p className="text-sm font-medium text-foreground">תצוגה מקדימה — 5 שורות ראשונות</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm rtl-table">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs w-16">פריט</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs">תשובה</th>
                    {v.hasScoringColumns && (
                      <>
                        <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs w-20">ציון</th>
                        <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs w-16">מוקד</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {parseResult.previewRows.map((row) => (
                    <tr key={row.item_number} className="hover:bg-muted/20">
                      <td className="px-3 py-2 font-mono text-sm font-medium">{row.item_number}</td>
                      <td className="px-3 py-2 text-sm text-foreground">
                        {row.response_text ? (
                          <span className="line-clamp-1">{row.response_text}</span>
                        ) : (
                          <span className="text-amber-600 italic text-xs">ריק</span>
                        )}
                      </td>
                      {v.hasScoringColumns && (
                        <>
                          <td className="px-3 py-2 text-xs">{row.human_score || '—'}</td>
                          <td className="px-3 py-2 text-xs">{row.focus_code || '—'}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap gap-3 justify-end items-center">
            <Button variant="outline" onClick={resetFile} disabled={importing} className="gap-1.5">
              <ArrowLeft className="w-4 h-4 rotate-180" />
              בחר קובץ אחר
            </Button>
            <Button
              onClick={handleConfirmImport}
              disabled={importing || v.validRows === 0}
              className="gap-2 min-w-40"
            >
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              אישור ייבוא
            </Button>
          </div>

          {/* Debug panel (collapsible, hidden by default) */}
          <LearningUploadDebug parseResult={parseResult} debugInfo={debugInfo} />
        </div>
      )}

      {/* Info — supported columns */}
      {!parseResult && !hasImported && (
        <div className="mt-6">
          <div className="bg-blue-50 rounded-lg p-4 text-xs text-blue-800">
            <p className="mb-2 font-medium">עמודות נתמכות (בעברית או אנגלית):</p>
            <div className="space-y-2 ml-4">
              <div>
                <p className="font-medium text-[11px]">חובה:</p>
                <ul className="list-disc list-inside space-y-0.5">
                  <li>מספר פריט: item_number, item, number, פריט, מספר פריט</li>
                  <li>תשובה: response, answer, תשובה, השלמה, תשובת נבדק</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-[11px]">אופציונל (ציינון אדם קיים):</p>
                <ul className="list-disc list-inside space-y-0.5">
                  <li>ציון: human_score, score, ציון, הכרעה, R/US/+/-</li>
                  <li>קוד פוקוס: focus_code, focus, מוקד, O/P/S</li>
                  <li>דגל פתולוגיה: pathology_flag, special_review, חריג</li>
                  <li>נימוק: reasoning, explanation, נימוק, הערה</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, value, color }) {
  const colorClass =
    color === 'green' ? 'text-green-600'
    : color === 'amber' ? 'text-amber-600'
    : color === 'red' ? 'text-red-600'
    : color === 'blue' ? 'text-blue-600'
    : 'text-foreground';
  return (
    <div className="bg-card border border-border rounded-lg p-3 text-center">
      <p className={`text-2xl font-bold ${colorClass}`}>{value}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
    </div>
  );
}
