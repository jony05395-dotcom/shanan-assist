/**
 * Shanan Assist v0.2B — ציינון פריטי ובקרת מעריך
 * Full scoring review screen for a ReadyForAnalysis assessment.
 */
import { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Shield, ArrowLeft, Loader2, RotateCcw, Bot, BarChart3, Zap, Edit3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import PreFlightCheck from '@/components/scoring/PreFlightCheck';
import ReviewRow from '@/components/scoring/ReviewRow';
import QuantitativeScoreDisplay from '@/components/quantitative/QuantitativeScoreDisplay';
import ScoringChoiceScreen from '@/components/scoring/ScoringChoiceScreen';
import AIScoringConfirmDialog from '@/components/scoring/AIScoringConfirmDialog';
import ScoringProgressDialog from '@/components/scoring/ScoringProgressDialog';
import AdvancedScoringDetails from '@/components/scoring/AdvancedScoringDetails';
import { loadKnowledge, scoreOneItem, PROMPT_VERSION, QUANTITATIVE_CATEGORIES } from '@/lib/aiScoringEngine';
import { resolveItemsBeforeAI, executeBatchScoring, MAX_BATCH_SIZE } from '@/lib/batchScoringEngine';
import { runMockBatchScoring, isMockScoringAllowed } from '@/lib/mockScoringEngine';
import { createManualScoringStubs } from '@/lib/manualScoring';
import { calculateQuantitativeScore, getLatestSnapshot } from '@/lib/quantitativeScoring';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { computeTriageSummary, classifyItem, getEligibleForQuickApproval, ATTENTION } from '@/lib/attentionClassification';
import WorkbenchSummaryCards from '@/components/workbench/WorkbenchSummaryCards';
import BulkQuickApprovalModal from '@/components/workbench/BulkQuickApprovalModal';
import UnresolvedItemWorkflow from '@/components/scoring/UnresolvedItemWorkflow';
import { getUnresolvedItems, hasValidFinalDecision } from '@/lib/unresolvedScoring';
import { repairManualDecisions } from '@/lib/decisionRepair';
import { canAccessProfessionalPathway } from '@/lib/roleUtils';

export default function ScoringReview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [assessment, setAssessment] = useState(null);
  const [testItems, setTestItems] = useState([]);
  const [responses, setResponses] = useState([]);
  const [scorings, setScorings] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [user, setUser] = useState(null);
  const [knowledge, setKnowledge] = useState(null);

  // Filters
  const [filterCat, setFilterCat] = useState('all');
  const [filterScore, setFilterScore] = useState('all');
  const [filterConf, setFilterConf] = useState('all');
  const [filterReview, setFilterReview] = useState('all');
  const [filterHuman, setFilterHuman] = useState('all');
  const [filterFailed, setFilterFailed] = useState(false);
  const [search, setSearch] = useState('');

  // Pre-flight
  const [showPreflight, setShowPreflight] = useState(false);
  const [preflight, setPreflight] = useState(null);
  const [resolution, setResolution] = useState(null); // result of resolveItemsBeforeAI
  const [running, setRunning] = useState(false);
  const [mockRunning, setMockRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [runSummary, setRunSummary] = useState(null);
  const [mockSummary, setMockSummary] = useState(null);

  // Phase 2 — simplified AI flow
  const [showAIConfirm, setShowAIConfirm] = useState(false);
  const [showScoringProgress, setShowScoringProgress] = useState(false);
  const [aiError, setAiError] = useState(null);

  // Quantitative scoring
  const [quantSnapshot, setQuantSnapshot] = useState(null);
  const [quantLoading, setQuantLoading] = useState(false);

  // Triage
  const [triageCounts, setTriageCounts] = useState(null);
  const [triageFilter, setTriageFilter] = useState('all'); // 'all','needs_attention','failed','approved','manual','quickApproval','needsReview','requiresDecision','overridden'
  const [showBulkApproval, setShowBulkApproval] = useState(false);
  const [manualLoading, setManualLoading] = useState(false);
  const [showUnresolved, setShowUnresolved] = useState(false);
  const [repairRunning, setRepairRunning] = useState(false);
  const [repairResult, setRepairResult] = useState(null);

  useEffect(() => { loadAll(); }, [id]);

  // Apply URL ?filter= param on mount
  useEffect(() => {
    const f = searchParams.get('filter');
    if (f) setTriageFilter(f);
  }, []);

  const loadAll = async () => {
    setLoading(true);
    const [aList, me] = await Promise.all([
      base44.entities.Assessment.filter({ id }),
      base44.auth.me(),
    ]);
    const a = aList[0];
    setAssessment(a);
    setUser(me);

    const [items, resps, sc, rv] = await Promise.all([
      base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 100),
      base44.entities.Response.filter({ assessment_id: id }, 'item_number', 100),
      base44.entities.AIScoring.filter({ assessment_id: id }, 'item_number', 100),
      base44.entities.ScoringReview.filter({ assessment_id: id }, 'item_number', 100),
    ]);

    const quantItems = items.filter(ti =>
      ti.quantitative_item && QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
    ).sort((a, b) => a.item_number - b.item_number);

    // Only keep newest (non-superseded) scoring per item
    const activeScorings = [];
    const byItem = {};
    sc.forEach(s => {
      if (s.prompt_version?.startsWith('superseded_')) return;
      const cur = byItem[s.item_number];
      if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
        byItem[s.item_number] = s;
      }
    });
    Object.values(byItem).forEach(s => activeScorings.push(s));

    setTestItems(quantItems);
    setResponses(resps);
    setScorings(activeScorings);
    setReviews(rv);

    // Compute triage
    const reviewByItemLocal = {};
    rv.forEach(r => { reviewByItemLocal[r.item_number] = r; });
    const respByItem = {};
    resps.forEach(r => { respByItem[r.item_number] = r; });
    const counts = computeTriageSummary(quantItems, byItem, reviewByItemLocal, respByItem);
    setTriageCounts(counts);

    // Load quantitative snapshot
    const snapshot = await getLatestSnapshot(id);
    setQuantSnapshot(snapshot);
    
    setLoading(false);
  };

  const buildPreflight = async () => {
    const kb = await loadKnowledge(id);
    setKnowledge(kb);

    // Load existing scorings & reviews for pre-AI resolution
    const [existingSc, existingRv] = await Promise.all([
      base44.entities.AIScoring.filter({ assessment_id: id }, 'item_number', 200),
      base44.entities.ScoringReview.filter({ assessment_id: id }, 'item_number', 100),
    ]);

    const res = await resolveItemsBeforeAI({
      assessment,
      knowledge: kb,
      responses,
      existingScorings: existingSc,
      existingReviews: existingRv,
      forceRerun: false,
    });
    setResolution(res);

    const missingGuides = kb.quantItems
      .filter(ti => !kb.guideByItemId[ti.id])
      .map(ti => ti.item_number);
    const approvedExamples = Object.values(kb.examplesByItemId).reduce((sum, arr) => sum + arr.length, 0);

    // Build batch breakdown for UI display
    const unresolvedNums = res.unresolved_for_ai.map(u => u.item_number);
    const batchBreakdown = [];
    for (let i = 0; i < unresolvedNums.length; i += MAX_BATCH_SIZE) {
      const slice = unresolvedNums.slice(i, i + MAX_BATCH_SIZE);
      batchBreakdown.push({ size: slice.length, items: slice });
    }

    return {
      quantItems: kb.quantItems.length,
      preserved: res.summary.preserved,
      blank: res.summary.blank,
      reused: res.summary.reused,
      example: res.summary.example,
      cache: res.summary.cache,
      ai_needed: res.summary.ai_needed,
      ai_batch_count: res.summary.ai_batch_count,
      guidesAvailable: kb.quantItems.length - missingGuides.length,
      missingGuides,
      approvedExamples,
      batchBreakdown,
      _kb: kb,
      _res: res,
    };
  };

  const handleOpenPreflight = async () => {
    setPreflight(null);
    setRunSummary(null);
    setMockSummary(null);
    setShowPreflight(true);
    const pf = await buildPreflight();
    setPreflight(pf);
  };

  const handleMockRun = async (writeToDB = false) => {
    if (!knowledge || !resolution) return;
    setMockRunning(true);
    const total = resolution.blank_resolved.length + resolution.reused_proposals.length +
                  resolution.example_matches.length + resolution.cache_matches.length +
                  resolution.unresolved_for_ai.length;
    setProgress({ current: 0, total: Math.max(total, 1), itemNumber: '?', phase: 'AI מדומה' });

    const result = await runMockBatchScoring({
      assessment,
      resolution,
      knowledge,
      writeToDB,
      onProgress: (current, total, itemNumber) =>
        setProgress({ current, total, itemNumber, phase: `פריט #${itemNumber}` }),
    });

    setMockRunning(false);
    setProgress(null);
    setMockSummary(result.summary);
    if (writeToDB) await loadAll();
  };

  const handleRunFull = async () => {
    if (!knowledge || !resolution) return;
    setMockSummary(null);
    setRunning(true);
    const total = resolution.blank_resolved.length + resolution.reused_proposals.length +
                  resolution.example_matches.length + resolution.cache_matches.length +
                  resolution.unresolved_for_ai.length;
    setProgress({ current: 0, total: Math.max(total, 1), itemNumber: '?', phase: 'בדיקה מוקדמת' });

    const summary = await executeBatchScoring({
      assessment,
      resolution,
      knowledge,
      onProgress: (current, total, itemNumber) =>
        setProgress({ current, total, itemNumber, phase: itemNumber ? `פריט #${itemNumber}` : '' }),
    });

    setRunning(false);
    setProgress(null);
    setRunSummary(summary);
    await loadAll();
  };

  // Phase 2 — one-click AI scoring: preflight + batch in a single flow
  const handleStartAIScoring = async () => {
    setShowAIConfirm(false);
    setShowScoringProgress(true);
    setAiError(null);
    setRunning(true);
    setProgress({ current: 0, total: 1, itemNumber: '?', phase: 'בדיקה מוקדמת' });
    try {
      const pf = await buildPreflight();
      const { _kb: kb, _res: res } = pf;
      const total = res.unresolved_for_ai.length;
      setProgress({ current: 0, total: Math.max(total, 1), itemNumber: '?', phase: 'המערכת מציינת את הפריטים שנותרו' });

      const summary = await executeBatchScoring({
        assessment,
        resolution: res,
        knowledge: kb,
        onProgress: (current, total, itemNumber) =>
          setProgress({ current, total, itemNumber, phase: itemNumber ? `פריט #${itemNumber}` : '' }),
      });

      setRunSummary(summary);
      setRunning(false);
      setProgress(null);
      await loadAll();
      // Close progress on success — review list will show
      setShowScoringProgress(false);
    } catch (err) {
      setRunning(false);
      setProgress(null);
      setAiError(err.message || 'שגיאה לא ידועה');
      // Keep progress dialog open to show error
    }
  };

  const handleRerunTargeted = async (itemNumbers) => {
    let kb = knowledge;
    if (!kb) {
      kb = await loadKnowledge(id);
      setKnowledge(kb);
    }
    const [existingSc, existingRv] = await Promise.all([
      base44.entities.AIScoring.filter({ assessment_id: id }, 'item_number', 200),
      base44.entities.ScoringReview.filter({ assessment_id: id }, 'item_number', 100),
    ]);
    const targetSet = new Set(itemNumbers);
    const filteredItems = { ...kb, quantItems: kb.quantItems.filter(ti => targetSet.has(ti.item_number)) };

    setRunning(true);
    setProgress({ current: 0, total: itemNumbers.length, itemNumber: '?' });

    const res = await resolveItemsBeforeAI({
      assessment, knowledge: filteredItems, responses,
      existingScorings: existingSc, existingReviews: existingRv, forceRerun: true,
    });
    const summary = await executeBatchScoring({
      assessment, resolution: res, knowledge: filteredItems,
      onProgress: (c, t, n) => setProgress({ current: c, total: t, itemNumber: n }),
    });

    setRunning(false);
    setProgress(null);
    setRunSummary(summary);
    await loadAll();
  };

  const handleRerunFailed = async () => {
    const rvMap = {};
    reviews.forEach(r => { rvMap[r.item_number] = r; });
    const failedItems = scorings.filter(s => s.status === 'Failed' && !rvMap[s.item_number]?.final_score).map(s => s.item_number);
    if (failedItems.length === 0) return;
    await handleRerunTargeted(failedItems);
  };

  const handleRepair = async () => {
    setRepairRunning(true);
    setRepairResult(null);
    const result = await repairManualDecisions(id, user?.id);
    setRepairResult(result);
    setRepairRunning(false);
    if (result.repaired > 0) await loadAll();
  };

  const handleManualMode = async () => {
    setManualLoading(true);
    const sbi = {};
    scorings.forEach(s => { sbi[s.item_number] = s; });
    await createManualScoringStubs({ assessment, testItems, responses, scoringByItem: sbi });
    setManualLoading(false);
    await loadAll();
  };

  const handleCalculateQuantitative = async () => {
    setQuantLoading(true);
    const result = await calculateQuantitativeScore(id);
    setQuantSnapshot(result);
    setQuantLoading(false);
  };

  // Local update after a single item action — no full reload, no scroll jump
  const handleItemUpdated = async (updatedReview) => {
    // Build updated reviews array
    const updatedReviews = (() => {
      const idx = reviews.findIndex(r => r.id === updatedReview.id);
      if (idx >= 0) {
        const next = [...reviews];
        next[idx] = { ...next[idx], ...updatedReview };
        return next;
      }
      return [...reviews, updatedReview];
    })();
    setReviews(updatedReviews);

    // Recompute triage counts locally
    const reviewByItemLocal = {};
    updatedReviews.forEach(r => { reviewByItemLocal[r.item_number] = r; });
    const respByItem = {};
    responses.forEach(r => { respByItem[r.item_number] = r; });
    const scoringByItemLocal = {};
    scorings.forEach(s => { scoringByItemLocal[s.item_number] = s; });
    const counts = computeTriageSummary(testItems, scoringByItemLocal, reviewByItemLocal, respByItem);
    setTriageCounts(counts);

    // Refresh quant snapshot quietly
    try {
      const snapshot = await getLatestSnapshot(id);
      setQuantSnapshot(snapshot);
    } catch { /* non-critical */ }
  };

  const handleRerunItem = async (scoring) => {
    // Check: never rerun if there's a finalized Professional decision
    const existingReview = reviewByItem[scoring.item_number];
    if (existingReview?.final_score && (
      existingReview.review_status === 'Accepted' ||
      existingReview.review_status === 'Overridden' ||
      existingReview.review_status === 'HumanDecisionRequired'
    )) return; // silently protected

    let kb = knowledge;
    if (!kb) {
      kb = await loadKnowledge(id);
      setKnowledge(kb);
    }
    const testItem = testItems.find(ti => ti.item_number === scoring.item_number);
    const response = responses.find(r => r.item_number === scoring.item_number);
    const guide = kb.guideByItemId[testItem?.id];
    const examples = kb.examplesByItemId[testItem?.id] || [];

    const result = await scoreOneItem({ testItem, response, guide, examples, allRules: kb.allRules, allSafety: kb.allSafety });

    const record = {
      assessment_id: scoring.assessment_id,
      response_id: scoring.response_id,
      test_item_id: scoring.test_item_id,
      item_number: scoring.item_number,
      category_number: scoring.category_number,
      prompt_version: PROMPT_VERSION,
      model_name: 'claude_sonnet_4_6',
      proposed_score: result.failed ? null : result.proposed_score,
      focus_code: result.failed ? null : result.focus_code,
      pathology_flag: result.failed ? false : result.pathology_flag,
      confidence: result.failed ? null : result.confidence,
      explanation: result.failed ? null : result.explanation,
      evidence_quote: result.failed ? null : result.evidence_quote,
      alternative_score: result.failed ? null : (result.alternative_score || null),
      alternative_explanation: result.failed ? null : (result.alternative_explanation || null),
      requires_human_review: result.failed ? true : result.requires_human_review,
      knowledge_rule_codes: result.failed ? null : JSON.stringify(result.knowledge_rule_codes || []),
      knowledge_example_ids: result.failed ? null : JSON.stringify(result.knowledge_example_ids || []),
      raw_model_output: result.rawOutput || null,
      status: result.failed ? 'Failed' : 'Completed',
      error_message: result.failed ? result.error : null,
    };
    // Audit-preserving: create new, supersede old
    const saved = await base44.entities.AIScoring.create(record);
    await base44.entities.AIScoring.update(scoring.id, { prompt_version: `superseded_by_${saved.id.slice(0, 8)}` });

    // Update scorings state locally — no full reload, no scroll jump
    const updatedScorings = scorings.filter(s => s.id !== scoring.id);
    updatedScorings.push(saved);
    setScorings(updatedScorings);

    // Recompute triage quietly
    const reviewByItemLocal = {};
    reviews.forEach(r => { reviewByItemLocal[r.item_number] = r; });
    const respByItem = {};
    responses.forEach(r => { respByItem[r.item_number] = r; });
    const scoringByItemLocal = {};
    updatedScorings.forEach(s => { scoringByItemLocal[s.item_number] = s; });
    const counts = computeTriageSummary(testItems, scoringByItemLocal, reviewByItemLocal, respByItem);
    setTriageCounts(counts);

    try {
      const snapshot = await getLatestSnapshot(id);
      setQuantSnapshot(snapshot);
    } catch { /* non-critical */ }
  };

  // Build maps
  const itemMap = {};
  testItems.forEach(ti => { itemMap[ti.item_number] = ti; });
  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });
  const scoringByItem = {};
  scorings.forEach(s => { scoringByItem[s.item_number] = s; });
  const reviewByItem = {};
  reviews.forEach(r => { reviewByItem[r.item_number] = r; });

  // Filtered rows
  const rows = testItems.filter(ti => {
    const sc = scoringByItem[ti.item_number];
    const rv = reviewByItem[ti.item_number];
    const resp = responseMap[ti.item_number];
    const isBlankByText = String(resp?.response_text ?? '').trim().length === 0;

    // Triage filter
    if (triageFilter !== 'all') {
      if (triageFilter === 'approved' && rv?.review_status !== 'Accepted') return false;
      if (triageFilter === 'overridden' && rv?.review_status !== 'Overridden') return false;
      if (triageFilter === 'manual') {
        if (!rv?.final_score || !['Overridden', 'HumanDecisionRequired', 'Pending'].includes(rv?.review_status)) return false;
      }
      if (triageFilter === 'failed' && sc?.status !== 'Failed') return false;
      if (triageFilter === 'quickApproval') {
        if (rv) return false;
        const cls = classifyItem(sc, rv, isBlankByText);
        if (cls !== ATTENTION.QuickApproval) return false;
      }
      if (triageFilter === 'needsReview') {
        if (rv) return false;
        const cls = classifyItem(sc, rv, isBlankByText);
        if (cls !== ATTENTION.NeedsReview) return false;
      }
      if (triageFilter === 'requiresDecision') {
        if (rv) return false;
        const cls = classifyItem(sc, rv, isBlankByText);
        if (cls !== ATTENTION.RequiresDecision) return false;
      }
      if (triageFilter === 'needs_attention') {
        if (rv) return false;
        const cls = classifyItem(sc, rv, isBlankByText);
        if (cls !== ATTENTION.NeedsReview && cls !== ATTENTION.RequiresDecision) return false;
      }
    }

    if (filterCat !== 'all' && String(ti.category_number) !== filterCat) return false;
    if (filterScore !== 'all' && sc?.proposed_score !== filterScore) return false;
    if (filterConf !== 'all' && sc?.confidence !== filterConf) return false;
    if (filterReview !== 'all') {
      if (filterReview === 'pending' && rv?.review_status !== 'Pending' && rv) return false;
      if (filterReview === 'no_review' && rv) return false;
      if (filterReview === 'accepted' && rv?.review_status !== 'Accepted') return false;
      if (filterReview === 'overridden' && rv?.review_status !== 'Overridden') return false;
    }
    if (filterHuman === 'yes' && !sc?.requires_human_review) return false;
    if (filterHuman === 'no' && sc?.requires_human_review) return false;
    if (filterFailed && sc?.status !== 'Failed') return false;
    if (search) {
      const q = search.toLowerCase();
      if (!String(ti.item_number).includes(q) &&
          !ti.sentence_stem?.toLowerCase().includes(q) &&
          !resp?.response_text?.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const totalReviewed = reviews.filter(r =>
    r.review_status === 'Accepted' || r.review_status === 'Overridden' ||
    (r.review_status === 'HumanDecisionRequired' && r.final_score)
  ).length;
  const hasAnyScoring = scorings.length > 0;
  // Only count failures that don't already have a final Professional decision
  const failedCount = scorings.filter(s => s.status === 'Failed' && !reviewByItem[s.item_number]?.final_score).length;
  const unresolvedItems = getUnresolvedItems(testItems, scoringByItem, reviewByItem);
  const unresolvedCount = unresolvedItems.length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(`/assessments/${id}`)} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <div>
            <h1 className="text-xl font-heading font-bold text-foreground">ציינון פריטי ובקרת מעריך</h1>
            <p className="text-sm text-muted-foreground font-mono">{assessment?.subject_code}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasAnyScoring && (
            <span className="text-xs text-muted-foreground">{totalReviewed} / {testItems.length} פריטים בוקרו</span>
          )}
          {failedCount > 0 && !running && (
            <Button size="sm" variant="outline" onClick={handleRerunFailed} className="gap-1.5 text-destructive border-destructive/40 hover:bg-destructive/10">
              <AlertCircle className="w-4 h-4" />
              ניתוח מחדש של פריטים שנכשלו ({failedCount})
            </Button>
          )}
          {running && progress && (
            <span className="text-xs text-muted-foreground">מעבד {progress.current}/{progress.total} (פריט {progress.itemNumber})...</span>
          )}
          {unresolvedCount > 0 && hasAnyScoring && (
            <Button
              size="sm"
              onClick={() => setShowUnresolved(true)}
              className="gap-1.5 bg-amber-600 hover:bg-amber-700"
              disabled={running}
            >
              <Edit3 className="w-4 h-4" />
              השלמת {unresolvedCount} פריטים ללא ציון
            </Button>
          )}
          {hasAnyScoring && (
            <Button size="sm" onClick={() => setShowAIConfirm(true)} className="gap-1.5" disabled={running}>
              <Bot className="w-4 h-4" />
              הפעל AI לפריטים שלא הושלמו
            </Button>
          )}
        </div>
      </div>

      {/* Safety banner */}
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-sm text-blue-800 mb-4">
        <Shield className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
        <span>הציינון המוצג הוא הצעת מערכת בלבד. כל תוצאה מחייבת בדיקה ואישור של מעריך מקצועי.</span>
      </div>

      {/* No scorings yet — show choice screen */}
      {!hasAnyScoring && (
        <ScoringChoiceScreen
          assessment={assessment}
          onChooseAI={() => setShowAIConfirm(true)}
          onChooseManual={handleManualMode}
          onBack={() => navigate(`/assessments/${id}/preview`)}
          manualLoading={manualLoading}
        />
      )}

      {/* Triage Summary */}
      {hasAnyScoring && triageCounts && (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-foreground">סיווג תשומת לב</p>
            {triageCounts.quickApproval > 0 && (
              <Button
                size="sm"
                onClick={() => setShowBulkApproval(true)}
                className="gap-1.5 bg-green-700 hover:bg-green-800"
              >
                <Zap className="w-3.5 h-3.5" />
                אישור מהיר של {triageCounts.quickApproval} פריטים
              </Button>
            )}
          </div>
          <WorkbenchSummaryCards
            counts={triageCounts}
            totalItems={testItems.length}
            activeFilter={triageFilter}
            onFilter={(key) => setTriageFilter(key === triageFilter ? 'all' : key)}
          />
        </div>
      )}

      {hasAnyScoring && (
        <>
          {/* Filters */}
          <div className="flex flex-wrap gap-2 mb-4 items-center">
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="חיפוש..."
              className="h-8 text-xs w-32"
            />
            <Select value={filterCat} onValueChange={setFilterCat}>
              <SelectTrigger className="h-8 text-xs w-28"><SelectValue placeholder="קטגוריה" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל הקטגוריות</SelectItem>
                {[1,2,3,4].map(c => <SelectItem key={c} value={String(c)}>קטגוריה {c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterScore} onValueChange={setFilterScore}>
              <SelectTrigger className="h-8 text-xs w-24"><SelectValue placeholder="ציון" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל הציונים</SelectItem>
                {['Plus','Minus','R1','R2','R3','US'].map(s => <SelectItem key={s} value={s}>{s === 'Plus' ? '+' : s === 'Minus' ? '−' : s}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterConf} onValueChange={setFilterConf}>
              <SelectTrigger className="h-8 text-xs w-28"><SelectValue placeholder="ביטחון" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל הרמות</SelectItem>
                <SelectItem value="High">גבוה</SelectItem>
                <SelectItem value="Medium">בינוני</SelectItem>
                <SelectItem value="Low">נמוך</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterReview} onValueChange={setFilterReview}>
              <SelectTrigger className="h-8 text-xs w-32"><SelectValue placeholder="סטטוס בקרה" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">כל הסטטוסים</SelectItem>
                <SelectItem value="no_review">ללא בקרה</SelectItem>
                <SelectItem value="accepted">אושר</SelectItem>
                <SelectItem value="overridden">עודכן</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterHuman} onValueChange={setFilterHuman}>
              <SelectTrigger className="h-8 text-xs w-36"><SelectValue placeholder="בדיקה אנושית" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">הכל</SelectItem>
                <SelectItem value="yes">נדרשת בדיקה</SelectItem>
                <SelectItem value="no">לא נדרשת</SelectItem>
              </SelectContent>
            </Select>
            <button
              onClick={() => setFilterFailed(!filterFailed)}
              className={`h-8 px-3 rounded border text-xs transition-colors ${filterFailed ? 'bg-destructive/10 text-destructive border-destructive/30' : 'bg-card text-muted-foreground border-border'}`}
            >
              שגיאות בלבד
            </button>
          </div>

          {/* Table */}
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm rtl-table">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-14">פריט</th>
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-40">תחילית</th>
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs">תשובה</th>
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-10">קטג׳</th>
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-20">ציון AI</th>
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-20">ביטחון</th>
                    <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-24">בקרה</th>
                    <th className="px-3 py-2.5 w-36"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-8 text-center text-sm text-muted-foreground">
                        לא נמצאו פריטים לפי הסינון הנבחר.
                      </td>
                    </tr>
                  )}
                  {rows.map(ti => (
                    <ReviewRow
                      key={ti.id}
                      scoring={scoringByItem[ti.item_number]}
                      review={reviewByItem[ti.item_number]}
                      testItem={ti}
                      response={responseMap[ti.item_number]}
                      user={user}
                      onItemUpdated={handleItemUpdated}
                      onRerun={handleRerunItem}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Quantitative Score Section */}
      {hasAnyScoring && (
        <div className="mt-8 bg-card border border-border rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">חישוב כמותי</p>
            {!quantLoading && (
              <Button size="sm" onClick={handleCalculateQuantitative} className="gap-1.5">
                <BarChart3 className="w-3.5 h-3.5" />
                חשב מחדש
              </Button>
            )}
          </div>
          <div className="p-4">
            <QuantitativeScoreDisplay
              snapshot={quantSnapshot}
              loading={quantLoading}
              onRecalculate={handleCalculateQuantitative}
              isAdmin={user?.role === 'admin'}
            />
          </div>
        </div>
      )}

      {/* Navigation to Thematic Analysis and Pilot */}
      {hasAnyScoring && (
        <div className="mt-8 flex justify-center gap-3">
          <Button
            onClick={() => navigate(`/assessments/${id}/pilot`)}
            variant="outline"
            className="gap-1.5"
          >
            פיילוט והשוואת אדם–AI
          </Button>
          <a href={`/assessments/${id}/thematic-analysis`} className="inline-block">
            <button className="px-6 py-2.5 bg-primary text-primary-foreground rounded-lg font-medium text-sm hover:bg-primary/90 transition-colors">
              עבור לניתוח תמטי ודוח →
            </button>
          </a>
        </div>
      )}

      {/* Advanced options — admin only */}
      {hasAnyScoring && (
        <AdvancedScoringDetails
          isAdmin={user?.role === 'admin'}
          allowMock={isMockScoringAllowed({ assessment, userRole: user?.role })}
          preflight={preflight}
          runSummary={runSummary}
          mockSummary={mockSummary}
          mockRunning={mockRunning}
          repairRunning={repairRunning}
          repairResult={repairResult}
          onOpenPreflight={handleOpenPreflight}
          onMockRun={handleMockRun}
          onRepair={handleRepair}
          onRerunTestItems={() => handleRerunTargeted([11, 29, 37, 45])}
          onClearRepairResult={() => setRepairResult(null)}
        />
      )}

      {/* Pre-flight modal */}
      {showPreflight && (
        <PreFlightCheck
          preflight={preflight}
          running={running}
          mockRunning={mockRunning}
          progress={progress}
          runSummary={runSummary}
          mockSummary={mockSummary}
          allowMock={isMockScoringAllowed({ assessment, userRole: user?.role })}
          onConfirm={handleRunFull}
          onConfirmMock={handleMockRun}
          onCancel={() => {
            if (!running && !mockRunning) {
              setShowPreflight(false);
              setRunSummary(null);
              setMockSummary(null);
            }
          }}
        />
      )}

      {/* Unresolved Items Workflow */}
      {showUnresolved && unresolvedItems.length > 0 && (
        <UnresolvedItemWorkflow
          items={unresolvedItems}
          scoringByItem={scoringByItem}
          reviewByItem={reviewByItem}
          responseByItem={responseMap}
          testItemsMap={itemMap}
          user={user}
          assessmentId={id}
          onClose={() => setShowUnresolved(false)}
          onSuccess={() => { setShowUnresolved(false); loadAll(); }}
        />
      )}

      {/* Bulk Quick Approval Modal */}
      {showBulkApproval && (
        <BulkQuickApprovalModal
          assessmentId={id}
          testItems={testItems}
          scoringByItem={scoringByItem}
          reviewByItem={reviewByItem}
          responseByItem={responseMap}
          user={user}
          onClose={() => setShowBulkApproval(false)}
          onSuccess={() => { setShowBulkApproval(false); loadAll(); }}
        />
      )}

      {/* Phase 2 — single AI confirmation dialog */}
      <AIScoringConfirmDialog
        open={showAIConfirm}
        onConfirm={handleStartAIScoring}
        onCancel={() => setShowAIConfirm(false)}
      />

      {/* Phase 2 — clean progress dialog */}
      <ScoringProgressDialog
        open={showScoringProgress}
        running={running}
        progress={progress}
        error={aiError}
        summary={runSummary}
        isAdmin={user?.role === 'admin'}
        onClose={() => { setShowScoringProgress(false); setAiError(null); }}
      />
    </div>
  );
}