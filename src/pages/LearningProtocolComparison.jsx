/**
 * Learning Protocol Comparison — Human–AI scoring comparison
 * Route: /learning/protocol-comparison/:id
 *
 * Runs AI scoring on 65 responses and compares to locked learner decisions.
 * No professional entities. Learner decisions are never overwritten.
 */
import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Shield,
  Bot,
  Loader2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  BookOpen,
  FileDown,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import {
  loadComparisonContext,
  runAiScoringBatch,
  compareDecisionsToAi,
  computeSummary,
  computeCategoryBreakdown,
  generateLearningSummary,
  saveComparison,
  parseComparisonRecord,
  loadComparisonDetailsFromFile,
  COMPARISON_PROMPT_VERSION,
  AI_MODEL,
} from '@/lib/learningAiComparison';
import { generateDisagreementPatternSummary } from '@/lib/learningComparisonDisplay';
import { exportLearningComparisonPdf } from '@/lib/learningComparisonPdf';
import ComparisonSummaryCards from '@/components/learning/ComparisonSummaryCards';
import ComparisonCategoryBreakdown from '@/components/learning/ComparisonCategoryBreakdown';
import ComparisonItemTable from '@/components/learning/ComparisonItemTable';
import ComparisonItemDialog from '@/components/learning/ComparisonItemDialog';

export default function LearningProtocolComparison() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [responses, setResponses] = useState([]);
  const [testItems, setTestItems] = useState([]);
  const [decisions, setDecisions] = useState([]);
  const [existingComparison, setExistingComparison] = useState(null);
  const [userId, setUserId] = useState(null);

  const [running, setRunning] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [runError, setRunError] = useState(null);
  const [pdfError, setPdfError] = useState(null);
  const [comparisonData, setComparisonData] = useState(null);
  const [itemComparisons, setItemComparisons] = useState([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState(null);
  const [uploadWarning, setUploadWarning] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [tableFilter, setTableFilter] = useState('all');

  useEffect(() => {
    (async () => {
      try {
        const user = await base44.auth.me();
        setUserId(user.id);
        const ctx = await loadComparisonContext(id);
        setAssessment(ctx.assessment);
        setResponses(ctx.responses);
        setTestItems(ctx.testItems);
        setDecisions(ctx.decisions);
        setExistingComparison(ctx.existingComparison);

        // Parse existing comparison for display
        if (ctx.existingComparison && ctx.existingComparison.status === 'Completed') {
          const parsed = parseComparisonRecord(ctx.existingComparison);
          setComparisonData(parsed);
          // Load full per-item details from file URL
          if (parsed.itemComparisonFileUrl) {
            setDetailsLoading(true);
            try {
              const details = await loadComparisonDetailsFromFile(parsed.itemComparisonFileUrl);
              setItemComparisons(details);
            } catch (e) {
              setDetailsError('פירוט ההשוואה לא נמצא. ניתן להריץ השוואה מחדש.');
            } finally {
              setDetailsLoading(false);
            }
          } else {
            setDetailsError('פירוט ההשוואה לא נמצא. ניתן להריץ השוואה מחדש.');
          }
        }
      } catch (err) {
        setError(err.message || 'שגיאה בטעינת נתונים');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  // Build response map for dialog
  const responseMap = useMemo(() => {
    const map = {};
    responses.forEach((r) => {
      map[r.item_number] = r;
    });
    return map;
  }, [responses]);

  const testItemMap = useMemo(() => {
    const map = {};
    testItems.forEach((ti) => {
      map[ti.item_number] = ti;
    });
    return map;
  }, [testItems]);

  const lockedDecisions = decisions.filter((d) => d.status === 'Locked');
  // Only quantitative items (cat 1–4) need to be locked; cat 5–6 are thematic-only
  const quantitativeTestItems = testItems.filter((ti) => {
    const cat = Number(ti.category_number);
    return cat >= 1 && cat <= 4;
  });
  const quantitativeLocked = lockedDecisions.filter((d) => {
    const ti = testItems.find((t) => t.item_number === d.item_number);
    return ti && Number(ti.category_number) >= 1 && Number(ti.category_number) <= 4;
  });
  const isLocked = quantitativeTestItems.length > 0 && quantitativeLocked.length === quantitativeTestItems.length;

  // Run AI comparison
  const handleRunComparison = async (isRerun = false) => {
    if (isRerun) {
      const confirmed = window.confirm(
        'קיימת כבר השוואת AI. להריץ מחדש וליצור השוואה חדשה?'
      );
      if (!confirmed) return;
    } else {
      const confirmed = window.confirm(
        'המערכת תריץ ציינון AI על הפרוטוקול ותשווה אותו לציינון הלומד. ציינון הלומד לא ישתנה.'
      );
      if (!confirmed) return;
    }

    setRunning(true);
    setRunError(null);
    setProgressMsg('מכין את נתוני הפרוטוקול...');

    try {
      // Run AI scoring (2 batch calls)
      const aiScores = await runAiScoringBatch(responses, testItems, setProgressMsg);

      setProgressMsg('משווה בין ציינון הלומד לציינון AI...');
      const comparisons = compareDecisionsToAi(decisions, aiScores, testItems);
      const summary = computeSummary(comparisons);
      const categoryBreakdown = computeCategoryBreakdown(comparisons);

      setProgressMsg('שומר סיכום למידה...');
      const summaryText = generateLearningSummary(comparisons, categoryBreakdown);

      // Save to LearningAIComparison
      const saved = await saveComparison(existingComparison?.id, {
        assessment_id: id,
        user_id: userId,
        status: 'Completed',
        ai_model: AI_MODEL,
        prompt_version: COMPARISON_PROMPT_VERSION,
        completed_at: new Date().toISOString(),
        learner_decision_count: lockedDecisions.length,
        ai_result_count: Object.keys(aiScores).length,
        comparable_items_count: summary.total,
        score_match_count: summary.scoreMatches,
        score_partial_match_count: summary.partialMatches,
        score_mismatch_count: summary.scoreMismatches,
        focus_match_count: summary.focusMatches,
        focus_mismatch_count: summary.focusMismatches,
        pathology_flag_match_count: summary.pathologyMatches,
        pathology_flag_mismatch_count: summary.pathologyMismatches,
        category_breakdown: categoryBreakdown,
        item_comparisons: comparisons,
        summary_text: summaryText,
        testItems,
        decisions,
        responses,
      });

      // Update display
      const parsed = parseComparisonRecord(saved);
      setComparisonData(parsed);
      setExistingComparison(saved);
      setUploadWarning(saved._uploadWarning || false);
      setDetailsError(null);

      // Load full per-item details from the uploaded file
      if (parsed.itemComparisonFileUrl) {
        setDetailsLoading(true);
        try {
          const details = await loadComparisonDetailsFromFile(parsed.itemComparisonFileUrl);
          setItemComparisons(details);
        } catch (e) {
          setDetailsError('פירוט ההשוואה לא נמצא. ניתן להריץ השוואה מחדש.');
        } finally {
          setDetailsLoading(false);
        }
      } else if (saved._uploadWarning) {
        setDetailsError('פירוט ההשוואה לא נמצא. ניתן להריץ השוואה מחדש.');
      }
      setProgressMsg('');
    } catch (err) {
      setRunError(err.message || 'שגיאה בהרצת השוואת AI');

      // Save failed status
      try {
        await saveComparison(existingComparison?.id, {
          assessment_id: id,
          user_id: userId,
          status: 'Failed',
          ai_model: AI_MODEL,
          prompt_version: COMPARISON_PROMPT_VERSION,
          completed_at: new Date().toISOString(),
          learner_decision_count: lockedDecisions.length,
          ai_result_count: 0,
          comparable_items_count: 0,
          score_match_count: 0,
          score_partial_match_count: 0,
          score_mismatch_count: 0,
          focus_match_count: 0,
          focus_mismatch_count: 0,
          pathology_flag_match_count: 0,
          pathology_flag_mismatch_count: 0,
          category_breakdown: {},
          item_comparisons: [],
          summary_text: '',
          error_message: err.message || 'שגיאה',
        });
      } catch { /* */ }
    } finally {
      setRunning(false);
      setProgressMsg('');
    }
  };

  const handleExportPdf = () => {
    setPdfError(null);
    try {
      const patternSummary = generateDisagreementPatternSummary(
        itemComparisons,
        comparisonData?.categoryBreakdown
      );
      exportLearningComparisonPdf({
        assessment,
        comparisonData,
        itemComparisons,
        patternSummary,
        responsesCount: responses.length,
        lockedCount: lockedDecisions.length,
        detailsWarning: !!detailsError || itemComparisons.length === 0,
      });
    } catch (err) {
      setPdfError(err.message || 'שגיאה בייצוא PDF');
    }
  };

  const handleOpenItem = (item) => {
    setSelectedItem(item);
    setDialogOpen(true);
  };

  // ── Loading ──
  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  // ── Error ──
  if (error) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-destructive text-sm mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => navigate('/learning')}>
          חזרה לסביבת הלמידה
        </Button>
      </div>
    );
  }

  // ── Not a learning assessment ──
  if (!assessment) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-muted-foreground text-sm mb-4">הערכה לא נמצאה.</p>
        <Button variant="outline" size="sm" onClick={() => navigate('/learning')}>
          חזרה לסביבת הלמידה
        </Button>
      </div>
    );
  }

  if (assessment.workspace_mode !== 'Learning') {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <AlertCircle className="w-10 h-10 text-amber-600 mx-auto mb-4" />
        <p className="text-foreground font-medium mb-2">ערכה זו אינה שייכת לסביבת הלמידה</p>
        <Button variant="outline" size="sm" onClick={() => navigate('/learning')}>
          חזרה לסביבת הלמידה
        </Button>
      </div>
    );
  }

  // ── Not locked ──
  if (!isLocked) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Link to="/learning">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-4 h-4 rotate-180" />
            </Button>
          </Link>
          <h1 className="text-xl font-heading font-bold text-foreground">השוואת ציינון אדם–AI</h1>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center">
          <AlertCircle className="w-10 h-10 text-amber-600 mx-auto mb-4" />
          <p className="text-amber-900 font-medium mb-2">יש לנעול את ציינון הלומד לפני הפעלת השוואת AI.</p>
          <p className="text-amber-800 text-sm mb-4">
            נעולים: {quantitativeLocked.length} מתוך {quantitativeTestItems.length} פריטים כמותיים (קטגוריות 1–4)
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/learning/protocol-scoring/${id}`)}
          >
            חזרה לציינון
          </Button>
        </div>
      </div>
    );
  }

  // ── Main view ──
  const hasComparison = comparisonData && comparisonData.status === 'Completed';
  const summary = comparisonData?.summary || null;
  const compactSummary = comparisonData?.compactSummary || null;

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Link to="/learning">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-4 h-4 rotate-180" />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-heading font-bold text-foreground">השוואת ציינון אדם–AI</h1>
            <p className="text-sm text-muted-foreground font-mono">{assessment.subject_code}</p>
          </div>
        </div>
        <div className="flex gap-2 items-center">
          {hasComparison && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => handleRunComparison(true)}
              disabled={running}
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              הרץ מחדש
            </Button>
          )}
          {hasComparison && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportPdf}
            >
              <FileDown className="w-3.5 h-3.5" />
              ייצא דוח PDF
            </Button>
          )}
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => handleRunComparison(false)}
            disabled={running}
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
            {hasComparison ? 'הפעל מחדש ציינון AI' : 'הפעל ציינון AI והשוואה'}
          </Button>
        </div>
      </div>

      {/* Privacy note */}
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-sm text-blue-900 mb-4">
        <Shield className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
        <span>זהו כלי למידה בלבד. אין לראות בהשוואה זו הכרעה מקצועית או החלטת מיון.</span>
      </div>

      {/* Info bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <InfoCard label="תשובות" value={String(responses.length)} />
        <InfoCard label="הכרעות נעולות" value={String(lockedDecisions.length)} />
        <InfoCard
          label="סטטוס השוואה"
          value={
            comparisonData?.status === 'Completed'
              ? 'הושלמה'
              : comparisonData?.status === 'Failed'
              ? 'נכשלה'
              : running
              ? 'רצה...'
              : 'לא הופעלה'
          }
        />
        <InfoCard label="מודל AI" value={AI_MODEL} />
      </div>

      {/* Running progress */}
      {running && (
        <div className="bg-card border border-primary/30 rounded-lg p-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
              <Bot className="w-5 h-5 text-primary" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-foreground">מפיק השוואת ציינון AI</p>
              <p className="text-xs text-muted-foreground">{progressMsg || 'מעבד...'}</p>
            </div>
            <Loader2 className="w-4 h-4 animate-spin text-primary flex-shrink-0" />
          </div>
          <p className="text-[11px] text-muted-foreground mt-2 text-center">
            התהליך עשוי לארוך מספר שניות. ציינון הלומד אינו משתנה.
          </p>
        </div>
      )}

      {/* Run error */}
      {runError && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-sm text-red-800 mb-4">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
          <span>{runError}</span>
        </div>
      )}

      {/* PDF export error */}
      {pdfError && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-sm text-red-800 mb-4">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
          <span>{pdfError}</span>
        </div>
      )}

      {/* No comparison yet */}
      {!hasComparison && !running && (
        <div className="bg-card border border-border rounded-lg p-8 text-center">
          <div className="p-3 bg-purple-100 rounded-lg w-fit mx-auto mb-4">
            <Bot className="w-8 h-8 text-purple-600" />
          </div>
          <h2 className="text-lg font-semibold text-foreground mb-2">השוואת ציינון אדם–AI</h2>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-md mx-auto mb-4">
            לחץ על "הפעל ציינון AI והשוואה" כדי להריץ ציינון AI על הפריטים הכמותיים (קטגוריות 1–4) ולהשוות אותו לציינון הלומד שלך.
            ציינון הלומד אינו משתנה.
          </p>
        </div>
      )}

      {/* Comparison results */}
      {hasComparison && (
        <>
          {/* Summary cards */}
          <ComparisonSummaryCards summary={summary} />

          {/* Learning summary text */}
          {comparisonData.summary_text && (
            <div className="bg-card border border-border rounded-lg p-4 mb-4">
              <div className="flex items-start gap-2 mb-2">
                <BookOpen className="w-4 h-4 mt-0.5 text-primary flex-shrink-0" />
                <h3 className="text-sm font-semibold text-foreground">סיכום למידה</h3>
              </div>
              <p className="text-sm text-foreground leading-relaxed">{comparisonData.summary_text}</p>
            </div>
          )}

          {/* Disagreement pattern summary */}
          {(() => {
            const patternSummary = generateDisagreementPatternSummary(
              itemComparisons,
              comparisonData.categoryBreakdown
            );
            return patternSummary ? (
              <div className="bg-card border border-border rounded-lg p-4 mb-4">
                <div className="flex items-start gap-2 mb-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 text-orange-600 flex-shrink-0" />
                  <h3 className="text-sm font-semibold text-foreground">דפוסי פערים מרכזיים</h3>
                </div>
                <p className="text-sm text-foreground leading-relaxed">{patternSummary}</p>
              </div>
            ) : null;
          })()}

          {/* Category breakdown */}
          <ComparisonCategoryBreakdown
            breakdown={comparisonData.categoryBreakdown}
            onCategoryClick={(cat) => setTableFilter('cat' + cat)}
          />

          {/* Comparison type badge */}
          {compactSummary && (
            <div className="mb-4 flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border font-semibold ${
                compactSummary.comparison_type === 'full'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}>
                {compactSummary.comparison_type === 'full'
                  ? `השוואה מלאה — ${compactSummary.included_items_count}/${compactSummary.total_required_quantitative_items} פריטים כמותיים`
                  : `השוואה חלקית — ${compactSummary.included_items_count}/${compactSummary.total_required_quantitative_items} פריטים כמותיים`}
              </span>
              {compactSummary.missing_quantitative_item_numbers?.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  חסרים: {compactSummary.missing_quantitative_item_numbers.join(', ')}
                </span>
              )}
            </div>
          )}

          {/* Upload warning */}
          {uploadWarning && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-800 mb-4">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
              <span>ההשוואה נשמרה חלקית, אך פירוט הפריטים המלא לא נשמר. ניתן להריץ שוב או לבדוק את פרטי השגיאה.</span>
            </div>
          )}

          {/* Item comparison table — loaded from file URL */}
          {detailsLoading ? (
            <div className="flex items-center justify-center py-12 bg-card border border-border rounded-lg">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-sm text-muted-foreground mr-2">טוען פירוט השוואה...</span>
            </div>
          ) : itemComparisons.length > 0 ? (
            <ComparisonItemTable
              comparisons={itemComparisons}
              onOpenItem={handleOpenItem}
              externalFilter={tableFilter}
              onFilterChange={setTableFilter}
            />
          ) : detailsError ? (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800 mb-4">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
              <span>{detailsError}</span>
            </div>
          ) : null}
        </>
      )}

      {/* Item dialog */}
      <ComparisonItemDialog
        item={selectedItem}
        testItem={selectedItem ? testItemMap[selectedItem.item_number] : null}
        response={selectedItem ? responseMap[selectedItem.item_number] : null}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}

function InfoCard({ label, value }) {
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2">
      <p className="text-[10px] text-muted-foreground mb-0.5">{label}</p>
      <p className="text-sm font-bold text-foreground">{value}</p>
    </div>
  );
}