/**
 * Thematic Workspace — Skeleton (Phase 1)
 * Route: /assessments/:id/thematic-analysis
 *
 * Read-only review by category. No AI, no save, no report.
 */
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { loadThematicContext, saveManualTheme, updateThemeStatus, generateThematicSuggestions } from '@/lib/thematicWorkspaceEngine';
import { hasAuthoritativeFinalDecision } from '@/lib/decisionHelpers';
import { base44 } from '@/api/base44Client';
import { ArrowLeft, Loader2, Bot, Plus, BookOpen, Shield, Eye, EyeOff, CheckCircle2, XCircle, Edit3, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ManualThemeDialog from '@/components/thematic/ManualThemeDialog';
import ThematicProgressPanel from '@/components/thematic/ThematicProgressPanel';

const CATEGORY_TABS = [
  { num: 1, label: 'מטרות ושאיפות' },
  { num: 2, label: 'מקורות קושי' },
  { num: 3, label: 'אסטרטגיות התמודדות' },
  { num: 4, label: 'דימוי עצמי' },
  { num: 5, label: 'דימוי הילד' },
  { num: 6, label: 'דימוי ההורה' },
];

const ADMIN_MODE_LABELS = {
  examiner_present: 'בוחן נוכח',
  online_self_administered: 'השלמה עצמית מקוונת',
  unknown: 'לא ידוע',
};

function scoreLabel(score) {
  if (!score) return '—';
  if (score === 'Plus') return '+';
  if (score === 'Minus') return '−';
  return score;
}

function scoreColor(score) {
  if (score === 'Plus') return 'text-green-600';
  if (score === 'Minus') return 'text-red-600';
  if (['R1', 'R2', 'R3'].includes(score)) return 'text-amber-600';
  return 'text-muted-foreground';
}

export default function ThematicWorkspace() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [activeCategory, setActiveCategory] = useState(1);
  const [findings, setFindings] = useState([]);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingTheme, setEditingTheme] = useState(null);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiProgress, setAiProgress] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkMessage, setBulkMessage] = useState(null);
  const [aiSummary, setAiSummary] = useState(null);

  const loadFindings = async () => {
    try {
      const finds = await base44.entities.ThematicFinding.filter({ assessment_id: id }, '-created_date', 200);
      setFindings(finds);
    } catch { /* non-critical */ }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const context = await loadThematicContext(id);
        if (mounted) { setCtx(context); setLoading(false); loadFindings(); }
      } catch (err) {
        if (mounted) { setError(err.message || 'שגיאה בטעינת נתונים'); setLoading(false); }
      }
    })();
    return () => { mounted = false; };
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-destructive text-sm">{error}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate(`/assessments/${id}`)}>
          חזרה להערכה
        </Button>
      </div>
    );
  }

  const { assessment, allItems, responses, reviews, scorings, observations, quantSnapshot } = ctx || {};

  if (!assessment) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-muted-foreground text-sm">הערכה לא נמצאה.</p>
      </div>
    );
  }

  // Build maps
  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });
  const reviewMap = {};
  reviews.forEach(r => { reviewMap[r.item_number] = r; });
  const scoringMap = {};
  scorings.forEach(s => { scoringMap[s.item_number] = s; });

  // Summary stats
  const completedCount = responses.filter(r => (r.response_text || '').trim().length > 0).length;
  const blankCount = responses.length - completedCount;
  const hasObservations = assessment.observation_available === true && observations && observations.length > 0;

  // Items for active category
  const categoryItems = allItems.filter(ti => Number(ti.category_number) === activeCategory);
  const isClinicalCategory = activeCategory === 5 || activeCategory === 6;
  const showFocus = activeCategory === 1 || activeCategory === 2;
  const colCount = isClinicalCategory ? 3 : (showFocus ? 5 : 4);

  // Theme handlers
  const handleApprove = async (findingId) => {
    try { await updateThemeStatus(findingId, 'approved', null); await loadFindings(); } catch {}
  };
  const handleReject = async (findingId) => {
    try { await updateThemeStatus(findingId, 'rejected', null); await loadFindings(); } catch {}
  };
  const handleEdit = (theme) => { setEditingTheme(theme); setShowAddDialog(true); };
  const handleDialogSuccess = () => { setShowAddDialog(false); setEditingTheme(null); loadFindings(); };

  const handleGenerateAI = async () => {
    setAiRunning(true);
    setAiError(null);
    setAiSummary(null);
    setAiProgress('מכין את נתוני הפרוטוקול...');
    try {
      const result = await generateThematicSuggestions(id, null, (msg) => setAiProgress(msg));
      setAiProgress('');
      await loadFindings();
      if (result.warning) {
        setAiSummary({ type: 'warning', ...result });
      } else if (result.success) {
        setAiSummary({ type: 'success', ...result });
        if (result.errors && result.errors.length > 0) {
          setAiError(`הושלם עם שגיאות חלקיות: ${result.errors.join('; ')}`);
        }
      }
    } catch (err) {
      setAiError(err.message || 'שגיאה בהפקת הצעות AI');
    } finally {
      setAiRunning(false);
    }
  };

  // Filter findings for display
  const categoryThemes = findings.filter(f => f.theme_scope === 'category_specific' && String(f.category_number) === String(activeCategory));
  const crossCategoryThemes = findings.filter(f => f.theme_scope === 'cross_category');

  // Pending AI suggestions eligible for quick approval
  const pendingAiAll = findings.filter(f => f.source === 'ai_suggested' && f.status === 'pending_review');
  const pendingAiCategory = pendingAiAll.filter(f => f.theme_scope === 'category_specific' && String(f.category_number) === String(activeCategory));
  const pendingAiCross = pendingAiAll.filter(f => f.theme_scope === 'cross_category');

  const handleBulkApprove = async (scope) => {
    let targets = [];
    let confirmMsg = '';
    if (scope === 'all') {
      targets = pendingAiAll;
      confirmMsg = 'לאשר את כל הצעות ה-AI הממתינות? ניתן עדיין לערוך אותן לאחר האישור.';
    } else if (scope === 'category') {
      targets = pendingAiCategory;
      confirmMsg = 'לאשר את כל הצעות ה-AI הממתינות בקטגוריה זו?';
    } else if (scope === 'cross') {
      targets = pendingAiCross;
      confirmMsg = 'לאשר את כל ההצעות הבין-קטגוריאליות הממתינות?';
    }
    if (targets.length === 0) return;
    if (!window.confirm(confirmMsg)) return;

    setBulkRunning(true);
    setBulkMessage(null);
    let approved = 0;
    const errors = [];
    for (const finding of targets) {
      try {
        await updateThemeStatus(finding.id, 'approved', null);
        approved++;
      } catch (err) {
        errors.push(finding.theme_title || finding.id);
      }
    }
    await loadFindings();
    setBulkRunning(false);
    if (errors.length > 0) {
      setBulkMessage({ type: 'error', text: `אושרו ${approved} תמות. ${errors.length} נכשלו.` });
    } else {
      setBulkMessage({ type: 'success', text: `אושרו ${approved} תמות בהצלחה.` });
    }
    setTimeout(() => setBulkMessage(null), 4000);
  };

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(`/assessments/${id}/scoring`)} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <div>
            <h1 className="text-xl font-heading font-bold text-foreground">סביבת ניתוח תמטי</h1>
            <p className="text-sm text-muted-foreground font-mono">{assessment.subject_code}</p>
          </div>
        </div>
        <div className="flex gap-2 items-center">
          <span className="text-[10px] text-primary/60 font-mono hidden sm:inline">AI thematic UI v2 — progress enabled</span>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={handleGenerateAI} disabled={aiRunning}>
            {aiRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
            {aiRunning ? (aiProgress || 'מפיק הצעות...') : 'הפק הצעות AI לתמות'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 text-green-700 border-green-300 hover:bg-green-50"
            onClick={() => handleBulkApprove('all')}
            disabled={bulkRunning || pendingAiAll.length === 0}
            title={pendingAiAll.length === 0 ? 'אין הצעות AI ממתינות' : `אישור ${pendingAiAll.length} הצעות AI ממתינות`}
          >
            {bulkRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            אשר את כל הצעות ה-AI{pendingAiAll.length > 0 ? ` (${pendingAiAll.length})` : ''}
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { setEditingTheme(null); setShowAddDialog(true); }}>
            <Plus className="w-3.5 h-3.5" />
            הוספת תמה ידנית
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate(`/assessments/${id}/report-draft`)}>
            <BookOpen className="w-3.5 h-3.5" />
            המשך לטיוטת דוח
          </Button>
        </div>
      </div>

      <ThematicProgressPanel running={aiRunning} currentMessage={aiProgress} />

      {aiSummary && !aiRunning && (
        <div className={`flex items-start gap-2 rounded-lg px-4 py-2.5 text-sm mb-4 ${
          aiSummary.type === 'success'
            ? 'bg-green-50 border border-green-200 text-green-800'
            : 'bg-amber-50 border border-amber-200 text-amber-800'
        }`}>
          {aiSummary.type === 'success'
            ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-600" />
            : <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />}
          <div>
            {aiSummary.type === 'success' ? (
              <div>
                <p className="font-medium">הניתוח התמטי הושלם ונשמרו {aiSummary.savedCount} הצעות.</p>
                <p className="text-xs mt-0.5">גולמי: {aiSummary.rawCategoryCount} קטגוריאליות, {aiSummary.rawCrossCategoryCount} בין-קטגוריאליות{aiSummary.skippedCount > 0 ? `, ${aiSummary.skippedCount} נפסלו` : ''}.</p>
              </div>
            ) : (
              <>
                <p className="font-medium">{aiSummary.warningMessage}</p>
                <p className="text-xs mt-0.5">סיבה: {aiSummary.reason}</p>
                {aiSummary.rawCategoryCount + aiSummary.rawCrossCategoryCount > 0 && (
                  <p className="text-xs">התקבלו {aiSummary.rawCategoryCount + aiSummary.rawCrossCategoryCount} הצעות גולמיות, אך אף אחת לא עברה ולידציה.</p>
                )}
                {aiSummary.debug && (
                  <details className="mt-2">
                    <summary className="text-xs cursor-pointer text-amber-700 hover:text-amber-900">מידע טכני לאיתור שגיאות</summary>
                    <div className="text-[11px] mt-1.5 space-y-0.5 font-mono bg-amber-50/50 rounded p-2 leading-relaxed">
                      <div>rawType: {String(aiSummary.debug.rawType)}</div>
                      {aiSummary.debug.topLevelKeys?.length > 0 && (
                        <div>topLevelKeys: {aiSummary.debug.topLevelKeys.join(', ')}</div>
                      )}
                      {aiSummary.debug.candidateArrayPaths?.length > 0 && (
                        <div>candidateArrayPaths: {aiSummary.debug.candidateArrayPaths.map(p => `${p.path}(${p.count})`).join(', ')}</div>
                      )}
                      <div>parsedFromString: {String(aiSummary.debug.parsedFromString)}</div>
                      {aiSummary.debug.parseErrorType && <div>parseErrorType: {aiSummary.debug.parseErrorType}</div>}
                      <div>extractedCategoryCount: {aiSummary.debug.extractedCategoryCount}</div>
                      <div>extractedCrossCategoryCount: {aiSummary.debug.extractedCrossCategoryCount}</div>
                      <div>extractedMixedThemeCount: {aiSummary.debug.extractedMixedThemeCount}</div>
                      <div>validSuggestionsCount: {aiSummary.debug.validSuggestionsCount}</div>
                      {aiSummary.debug.skippedReasons?.length > 0 && (
                        <div>skippedReasons: {aiSummary.debug.skippedReasons.map(s => `${s.title}: ${s.reason}`).join('; ')}</div>
                      )}
                    </div>
                  </details>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {aiError && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-sm text-red-800 mb-4">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
          <span>{aiError}</span>
        </div>
      )}

      {bulkMessage && (
        <div className={`flex items-start gap-2 rounded-lg px-4 py-2.5 text-sm mb-4 ${
          bulkMessage.type === 'success'
            ? 'bg-green-50 border border-green-200 text-green-800'
            : 'bg-red-50 border border-red-200 text-red-800'
        }`}>
          {bulkMessage.type === 'success'
            ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-600" />
            : <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />}
          <span>{bulkMessage.text}</span>
        </div>
      )}

      {/* Safety banner */}
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-sm text-blue-800 mb-4">
        <Shield className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
        <span>המסך מציג תשובות לפי קטגוריה לצורכי ניתוח תמטי. אין להסיק מסקנות קליניות בשלב זה.</span>
      </div>

      {findings.filter(f => ['approved', 'edited', 'manually_added'].includes(f.status)).length === 0 && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-800 mb-4">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
          <span>לא קיימות עדיין תמות מאושרות או ערוכות. מומלץ לאשר או לערוך תמות לפני יצירת טיוטת דוח.</span>
        </div>
      )}

      {/* Summary — row 1 */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 mb-3">
        <SummaryCard label="קוד נבדק" value={assessment.subject_code} />
        <SummaryCard label="אופן העברה" value={ADMIN_MODE_LABELS[assessment.administration_mode] || 'לא ידוע'} />
        <SummaryCard label="תשובות שהושלמו" value={`${completedCount} / 65`} />
        <SummaryCard label="תשובות ריקות" value={String(blankCount)} />
        <SummaryCard label="ציון כמותי" value={quantSnapshot?.final_score != null ? String(quantSnapshot.final_score) : '—'} />
        <SummaryCard label="סך חיוביות" value={quantSnapshot?.total_positive != null ? String(quantSnapshot.total_positive) : '—'} />
      </div>

      {/* Summary — row 2: category positives + rejection counts */}
      {quantSnapshot && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2 mb-4">
          <SummaryCard label="קט׳ 1 חיוביות" value={`${quantSnapshot.category_1_positive ?? '—'} / 10`} />
          <SummaryCard label="קט׳ 2 חיוביות" value={`${quantSnapshot.category_2_positive ?? '—'} / 10`} />
          <SummaryCard label="קט׳ 3 חיוביות" value={`${quantSnapshot.category_3_positive ?? '—'} / 10`} />
          <SummaryCard label="קט׳ 4 חיוביות" value={`${quantSnapshot.category_4_positive ?? '—'} / 10`} />
          <SummaryCard label="R1" value={String(quantSnapshot.total_r1 ?? 0)} />
          <SummaryCard label="R2" value={String(quantSnapshot.total_r2 ?? 0)} />
          <SummaryCard label="R3" value={String(quantSnapshot.total_r3 ?? 0)} />
          <SummaryCard label="US" value={String(quantSnapshot.total_us ?? 0)} />
        </div>
      )}

      {/* Observation status */}
      <div className="mb-4">
        {hasObservations ? (
          <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-4 py-2.5 text-sm text-green-800">
            <Eye className="w-4 h-4 flex-shrink-0 text-green-600" />
            <span>תצפיות זמינות</span>
          </div>
        ) : (
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-800">
            <EyeOff className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
            <div>
              <p className="font-medium">לא הוזנו תצפיות</p>
              <p className="text-xs mt-0.5">לא הוזן מידע תצפיתי. הניתוח התמטי יתבסס על תוכן התשובות, הציינון הסופי ודפוסי הביצוע הזמינים בלבד.</p>
            </div>
          </div>
        )}
      </div>

      {/* Category tabs */}
      <div className="flex gap-1 mb-4 border-b border-border pb-1 overflow-x-auto">
        {CATEGORY_TABS.map(tab => (
          <button
            key={tab.num}
            onClick={() => setActiveCategory(tab.num)}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors rounded-t ${
              activeCategory === tab.num
                ? 'text-primary border-b-2 border-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Two-column layout */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Category evidence panel */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-muted-foreground">
              קטגוריה {activeCategory} — {CATEGORY_TABS.find(t => t.num === activeCategory)?.label}
            </p>
            <span className="text-xs text-muted-foreground">{categoryItems.length} פריטים</span>
          </div>

          {isClinicalCategory && (
            <div className="mb-2 bg-purple-50 border border-purple-200 rounded-lg px-3 py-2 text-xs text-purple-800">
              קטגוריה קלינית/תמטית בלבד — אינה משתתפת בציון הכמותי.
            </div>
          )}

          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="overflow-y-auto max-h-[600px]">
              <table className="w-full text-sm rtl-table">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-border bg-muted/80 backdrop-blur">
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs w-12">פריט</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs">תחילית / תשובה</th>
                    {!isClinicalCategory && <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs w-14">ציון</th>}
                    {!isClinicalCategory && showFocus && <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs w-12">פוקוס</th>}
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground text-xs w-20">דגלים</th>
                  </tr>
                </thead>
                <tbody>
                  {categoryItems.length === 0 && (
                    <tr>
                      <td colSpan={colCount} className="px-3 py-8 text-center text-sm text-muted-foreground">
                        אין פריטים בקטגוריה זו.
                      </td>
                    </tr>
                  )}
                  {categoryItems.map(ti => {
                    const resp = responseMap[ti.item_number];
                    const review = reviewMap[ti.item_number];
                    const scoring = scoringMap[ti.item_number];
                    const hasFinal = hasAuthoritativeFinalDecision(review);
                    const finalScore = hasFinal ? review.final_score : (scoring?.proposed_score || null);
                    const finalFocus = hasFinal ? (review.final_focus_code || null) : (scoring?.focus_code || null);
                    const pathologyFlag = hasFinal ? (review.final_pathology_flag || false) : (scoring?.pathology_flag || false);
                    const reviewRequired = scoring?.requires_human_review && !hasFinal;
                    const obsNote = resp?.observation_note;
                    const responseText = resp?.response_text || '';
                    const isBlank = !responseText.trim();

                    return (
                      <tr key={ti.id} className="border-b border-border hover:bg-muted/20 align-top">
                        <td className="px-3 py-2 font-mono text-sm font-bold text-primary">#{ti.item_number}</td>
                        <td className="px-3 py-2">
                          <p className="text-xs text-muted-foreground mb-0.5">{ti.sentence_stem || '—'}</p>
                          {isBlank ? (
                            <span className="text-xs text-amber-600 italic">ריק</span>
                          ) : (
                            <p className="text-sm text-foreground leading-snug">{responseText}</p>
                          )}
                          {obsNote && (
                            <p className="text-xs text-blue-600 mt-1 italic">תצפית: {obsNote}</p>
                          )}
                        </td>
                        {!isClinicalCategory && (
                          <td className="px-3 py-2">
                            <span className={`text-sm font-bold ${scoreColor(finalScore)}`}>{scoreLabel(finalScore)}</span>
                          </td>
                        )}
                        {!isClinicalCategory && showFocus && (
                          <td className="px-3 py-2 text-xs text-center text-muted-foreground">
                            {finalFocus && finalFocus !== 'NotApplicable' ? finalFocus : '—'}
                          </td>
                        )}
                        <td className="px-3 py-2">
                          <div className="flex flex-col gap-1">
                            {pathologyFlag && (
                              <span className="text-[10px] text-red-700 bg-red-100 border border-red-300 px-1.5 py-0.5 rounded text-center">פתולוגיה</span>
                            )}
                            {reviewRequired && (
                              <span className="text-[10px] text-amber-700 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded text-center">דורש בדיקה</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Theme panel */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-muted-foreground">
              תמות קטגוריאליות — {CATEGORY_TABS.find(t => t.num === activeCategory)?.label}
            </p>
            {pendingAiCategory.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-green-700 hover:bg-green-50"
                onClick={() => handleBulkApprove('category')}
                disabled={bulkRunning}
              >
                <CheckCircle2 className="w-3 h-3" />
                אשר את כל התמות בקטגוריה זו ({pendingAiCategory.length})
              </Button>
            )}
          </div>

          {categoryThemes.length === 0 ? (
            <div className="bg-card border border-border rounded-lg p-6 min-h-[120px] flex flex-col items-center justify-center text-center">
              <p className="text-sm text-muted-foreground">אין תמות ידניות בקטגוריה זו עדיין.</p>
            </div>
          ) : (
            <div className="space-y-2 mb-4">
              {categoryThemes.map(theme => (
                <ThemeCard key={theme.id} theme={theme} onEdit={handleEdit} onApprove={handleApprove} onReject={handleReject} />
              ))}
            </div>
          )}

          <div className="flex items-center justify-between mb-2 mt-4">
            <p className="text-xs font-semibold text-muted-foreground">תמות בין-קטגוריאליות</p>
            {pendingAiCross.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-green-700 hover:bg-green-50"
                onClick={() => handleBulkApprove('cross')}
                disabled={bulkRunning}
              >
                <CheckCircle2 className="w-3 h-3" />
                אשר תמות בין-קטגוריאליות ({pendingAiCross.length})
              </Button>
            )}
          </div>

          {crossCategoryThemes.length === 0 ? (
            <div className="bg-card border border-border rounded-lg p-6 min-h-[80px] flex flex-col items-center justify-center text-center">
              <p className="text-sm text-muted-foreground">אין תמות בין-קטגוריאליות עדיין.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {crossCategoryThemes.map(theme => (
                <ThemeCard key={theme.id} theme={theme} onEdit={handleEdit} onApprove={handleApprove} onReject={handleReject} />
              ))}
            </div>
          )}
        </div>
      </div>

      {showAddDialog && (
        <ManualThemeDialog
          open={showAddDialog}
          onClose={() => { setShowAddDialog(false); setEditingTheme(null); }}
          onSuccess={handleDialogSuccess}
          assessmentId={id}
          userId={null}
          editingTheme={editingTheme}
          defaultCategory={activeCategory}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value }) {
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2">
      <p className="text-[10px] text-muted-foreground mb-0.5">{label}</p>
      <p className="text-sm font-bold text-foreground">{value}</p>
    </div>
  );
}

const STATUS_COLORS = {
  pending_review: 'bg-amber-100 text-amber-800 border-amber-300',
  approved: 'bg-green-100 text-green-800 border-green-300',
  edited: 'bg-blue-100 text-blue-800 border-blue-300',
  rejected: 'bg-red-100 text-red-800 border-red-300',
  manually_added: 'bg-purple-100 text-purple-800 border-purple-300',
};

const STATUS_LABELS = {
  pending_review: 'ממתין לבקרה',
  approved: 'אושר',
  edited: 'נערך',
  rejected: 'נדחה',
  manually_added: 'נוסף ידנית',
};

const SOURCE_LABELS = {
  human_added: 'ידני',
  human_edited: 'ידני ערוך',
  ai_suggested: 'AI',
};

const CONFIDENCE_LABELS = {
  High: 'גבוה',
  Medium: 'בינוני',
  Low: 'נמוך',
};

function ThemeCard({ theme, onEdit, onApprove, onReject }) {
  let supporting = [];
  let contradicting = [];
  try { supporting = JSON.parse(theme.supporting_item_numbers || '[]'); } catch {}
  try { contradicting = JSON.parse(theme.contradicting_item_numbers || '[]'); } catch {}

  return (
    <div className="bg-card border border-border rounded-lg p-3">
      <div className="flex items-start justify-between gap-2 mb-2">
        <p className="text-sm font-bold text-foreground">{theme.theme_title || theme.theme_name || '—'}</p>
        <span className={`text-[10px] px-1.5 py-0.5 rounded border flex-shrink-0 ${STATUS_COLORS[theme.status] || ''}`}>
          {STATUS_LABELS[theme.status] || theme.status}
        </span>
      </div>

      <div className="space-y-1.5 text-xs">
        <div><span className="text-muted-foreground">תצפית: </span><span className="text-foreground">{theme.textual_observation || theme.observation_text || '—'}</span></div>
        <div><span className="text-muted-foreground">פרשנות: </span><span className="text-foreground">{theme.theme_interpretation || theme.professional_hypothesis || '—'}</span></div>
        {(theme.integrative_hypothesis || theme.final_integrative_hypothesis) && (
          <div><span className="text-muted-foreground">השערה: </span><span className="text-foreground">{theme.integrative_hypothesis || theme.final_integrative_hypothesis}</span></div>
        )}
        <div><span className="text-muted-foreground">פריטים תומכים: </span><span className="text-foreground font-mono">{supporting.join(', ') || '—'}</span></div>
        {contradicting.length > 0 && (
          <div><span className="text-muted-foreground">פריטים סותרים: </span><span className="text-foreground font-mono">{contradicting.join(', ')}</span></div>
        )}
        <div className="flex gap-3">
          <span><span className="text-muted-foreground">ביטחון: </span><span className="text-foreground">{CONFIDENCE_LABELS[theme.confidence] || theme.confidence || '—'}</span></span>
          <span><span className="text-muted-foreground">מקור: </span><span className="text-foreground">{SOURCE_LABELS[theme.source] || theme.source || '—'}</span></span>
        </div>
        {theme.evaluator_notes && (
          <div><span className="text-muted-foreground">הערות: </span><span className="text-foreground">{theme.evaluator_notes}</span></div>
        )}
      </div>

      <div className="flex gap-1.5 mt-2 pt-2 border-t border-border">
        <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => onEdit(theme)}>
          <Edit3 className="w-3 h-3" /> עריכה
        </Button>
        {theme.status !== 'approved' && (
          <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 text-green-700" onClick={() => onApprove(theme.id)}>
            <CheckCircle2 className="w-3 h-3" /> אישור
          </Button>
        )}
        {theme.status !== 'rejected' && (
          <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 text-red-700" onClick={() => onReject(theme.id)}>
            <XCircle className="w-3 h-3" /> דחייה
          </Button>
        )}
      </div>
    </div>
  );
}