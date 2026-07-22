/**
 * Professional Workbench — central hub for one assessment.
 * Upgraded from AssessmentView. Same route: /assessments/:id
 * Does NOT auto-trigger AI. Displays triage summary + bulk QuickApproval.
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import {
  ArrowLeft, Edit3, CheckCircle2, Loader2, AlertTriangle, Info,
  Calendar, Clock, FileText, BarChart3, Bot, Zap, ArrowRight
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge, SourceBadge } from '@/components/StatusBadge';
import PrivacyBanner from '@/components/PrivacyBanner';
import WorkbenchSummaryCards from '@/components/workbench/WorkbenchSummaryCards';
import BulkQuickApprovalModal from '@/components/workbench/BulkQuickApprovalModal';
import ThematicBulkApprovalModal from '@/components/thematic/ThematicBulkApprovalModal';
import ManualFallbackNotice from '@/components/common/ManualFallbackNotice';
import { classifyThematicProposal, THEMATIC_ATTENTION } from '@/lib/thematicAttentionClassification';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { QUANTITATIVE_CATEGORIES } from '@/lib/aiScoringEngine';
import { computeTriageSummary, getEligibleForQuickApproval } from '@/lib/attentionClassification';
import { getUnresolvedItems } from '@/lib/unresolvedScoring';
import WorkflowStepper from '@/components/WorkflowStepper';
import { computeCompletedSteps, computeCurrentStep } from '@/lib/workflowSteps';

const REMINDER_LABELS = { yes: 'כן', no: 'לא', unknown: 'לא ידוע' };

const STAGE_LABELS = [
  { key: 'intake',     label: 'קליטת פרוטוקול' },
  { key: 'scoring',    label: 'ציינון ובקרת מעריך' },
  { key: 'quantitive', label: 'פרופיל כמותי' },
  { key: 'thematic',   label: 'ניתוח תמטי' },
  { key: 'report',     label: 'טיוטת דוח' },
];

function StageStatus({ status }) {
  const map = {
    'הושלם':       'bg-green-100 text-green-800',
    'בתהליך':      'bg-blue-100 text-blue-800',
    'דורש טיפול':  'bg-amber-100 text-amber-800',
    'טרם התחיל':   'bg-muted text-muted-foreground',
  };
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${map[status] || map['טרם התחיל']}`}>
      {status}
    </span>
  );
}

export default function AssessmentView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [assessment, setAssessment] = useState(null);
  const [testItems, setTestItems] = useState([]);
  const [responses, setResponses] = useState([]);
  const [scorings, setScorings] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [markingReady, setMarkingReady] = useState(false);
  const [showBulkApproval, setShowBulkApproval] = useState(false);
  const [triageCounts, setTriageCounts] = useState(null);
  const [thematicCounts, setThematicCounts] = useState(null);
  const [showThematicBulkApproval, setShowThematicBulkApproval] = useState(false);
  const [thematicProposals, setThematicProposals] = useState([]);
  const [thematicEvidenceByProposalId, setThematicEvidenceByProposalId] = useState({});
  const [thematicFindingByProposalId, setThematicFindingByProposalId] = useState({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [aList, me] = await Promise.all([
      base44.entities.Assessment.filter({ id }),
      base44.auth.me(),
    ]);
    const a = aList[0];
    setAssessment(a);
    setUser(me);

    const [items, resps, sc, rv] = await Promise.all([
      base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'display_order', 65),
      base44.entities.Response.filter({ assessment_id: id }, 'item_number', 65),
      base44.entities.AIScoring.filter({ assessment_id: id }, 'item_number', 200),
      base44.entities.ScoringReview.filter({ assessment_id: id }, 'item_number', 100),
    ]);

    const sortedItems = [...items].sort((a, b) =>
      (Number(a.display_order) || Number(a.item_number)) - (Number(b.display_order) || Number(b.item_number))
    );
    setTestItems(sortedItems);
    setResponses(resps);

    // Compute triage on quantitative items only, deduplicating scorings
    const quantItems = sortedItems.filter(ti =>
      QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
    );

    const scoringByItem = {};
    sc.forEach(s => {
      if (s.prompt_version?.startsWith('superseded_')) return;
      const cur = scoringByItem[s.item_number];
      if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
        scoringByItem[s.item_number] = s;
      }
    });

    const reviewByItem = {};
    rv.forEach(r => { reviewByItem[r.item_number] = r; });

    const responseByItem = {};
    resps.forEach(r => { responseByItem[r.item_number] = r; });

    const activeScorings = Object.values(scoringByItem);
    setScorings(activeScorings);
    setReviews(rv);

    if (activeScorings.length > 0) {
      const counts = computeTriageSummary(quantItems, scoringByItem, reviewByItem, responseByItem);
      setTriageCounts(counts);
    }

    // Load thematic data if a run exists
    if (a?.latest_thematic_analysis_run_id) {
      try {
        const [prps, finds, thEvidence] = await Promise.all([
          base44.entities.InitialThematicProposal.filter({ assessment_id: id }, '-created_date', 200),
          base44.entities.ThematicFinding.filter({ assessment_id: id }, '-created_date', 200),
          base44.entities.InitialThematicEvidence.filter({ assessment_id: id }, 'item_number', 500),
        ]);

        const evByProposal = {};
        thEvidence.forEach(e => {
          if (!evByProposal[e.initial_thematic_proposal_id]) evByProposal[e.initial_thematic_proposal_id] = [];
          evByProposal[e.initial_thematic_proposal_id].push(e);
        });
        setThematicProposals(prps);
        setThematicEvidenceByProposalId(evByProposal);

        const findByProposal = {};
        finds.forEach(f => { if (f.initial_thematic_proposal_id) findByProposal[f.initial_thematic_proposal_id] = f; });
        setThematicFindingByProposalId(findByProposal);

        // Compute thematic triage
        const tc = { quickApproval: 0, needsReview: 0, requiresDecision: 0, approved: 0, edited: 0, rejected: 0, manual: 0 };
        finds.forEach(f => {
          if (f.review_status === 'Approved') tc.approved++;
          else if (f.review_status === 'Edited') tc.edited++;
          else if (f.review_status === 'Rejected') tc.rejected++;
          else if (f.review_status === 'ManuallyAdded' || f.source_type === 'ProfessionalManual') tc.manual++;
        });
        const reviewedProposalIds = new Set(finds.filter(f => f.initial_thematic_proposal_id).map(f => f.initial_thematic_proposal_id));
        prps.filter(p => !reviewedProposalIds.has(p.id)).forEach(p => {
          const ev = evByProposal[p.id] || [];
          const { classification } = classifyThematicProposal(p, ev);
          if (classification === THEMATIC_ATTENTION.QuickApproval) tc.quickApproval++;
          else if (classification === THEMATIC_ATTENTION.NeedsReview) tc.needsReview++;
          else tc.requiresDecision++;
        });
        setThematicCounts(tc);
      } catch { /* non-critical — thematic not started */ }
    }

    setLoading(false);
  }, [id]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleMarkReady = async () => {
    setMarkingReady(true);
    await base44.entities.Assessment.update(id, { status: 'ReadyForAnalysis' });
    setAssessment(prev => ({ ...prev, status: 'ReadyForAnalysis' }));
    setMarkingReady(false);
  };

  const formatDate = (d) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('he-IL');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!assessment) {
    return <div className="text-center py-20 text-muted-foreground">הערכה לא נמצאה</div>;
  }

  // Guard: learning assessments must not show here
  if (assessment.workspace_mode === 'Learning') {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-muted-foreground text-sm mb-4">
          ערכה זו שייכת לסביבת הלמידה ואינה מוצגת בסביבה המקצועית.
        </p>
        <Button variant="outline" size="sm" onClick={() => navigate('/learning')}>
          חזרה לסביבת הלמידה
        </Button>
      </div>
    );
  }

  const itemMap = {};
  testItems.forEach(i => { itemMap[i.item_number] = i; });
  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });
  const scoringByItem = {};
  scorings.forEach(s => { scoringByItem[s.item_number] = s; });
  const reviewByItem = {};
  reviews.forEach(r => { reviewByItem[r.item_number] = r; });

  const totalItems = 65;
  const filledResponses = responses.filter(r => !r.is_blank).length;
  const blankResponses = responses.filter(r => r.is_blank).length;
  const hasAnyScoring = scorings.length > 0;
  const quickApprovalCount = triageCounts?.quickApproval ?? 0;
  const needsAttentionCount = (triageCounts?.needsReview ?? 0) + (triageCounts?.requiresDecision ?? 0) + (triageCounts?.failed ?? 0);
  const totalReviewed = (triageCounts?.approved ?? 0) + (triageCounts?.overridden ?? 0);

  // Compute stage statuses
  const intakeStatus = responses.length === 65 ? 'הושלם' : responses.length > 0 ? 'בתהליך' : 'טרם התחיל';
  const scoringStatus = !hasAnyScoring ? 'טרם התחיל' :
    totalReviewed === 40 ? 'הושלם' :
    quickApprovalCount > 0 || needsAttentionCount > 0 ? 'דורש טיפול' : 'בתהליך';
  const quantStatus = 'טרם התחיל'; // governed by ScoringReview finalization
  const thematicStatus = 'טרם התחיל';
  const reportStatus = 'טרם התחיל';

  const stageStatuses = [intakeStatus, scoringStatus, quantStatus, thematicStatus, reportStatus];

  // Determine primary action
  let primaryAction = null;
  let secondaryAction = null;

  if (hasAnyScoring && quickApprovalCount > 0) {
    primaryAction = {
      label: `אישור מהיר של ${quickApprovalCount} פריטים`,
      onClick: () => setShowBulkApproval(true),
      icon: Zap,
      variant: 'default',
      className: 'bg-green-700 hover:bg-green-800 gap-2',
    };
    if (needsAttentionCount > 0) {
      secondaryAction = {
        label: `פתיחת ${needsAttentionCount} הפריטים הדורשים בדיקה`,
        onClick: () => navigate(`/assessments/${id}/scoring?filter=needs_attention`),
        icon: AlertTriangle,
      };
    }
  } else if (assessment.status === 'ReadyForAnalysis' && !hasAnyScoring) {
    primaryAction = {
      label: 'התחלת ציינון',
      onClick: () => navigate(`/assessments/${id}/scoring`),
      icon: Bot,
    };
  } else if (hasAnyScoring && needsAttentionCount > 0) {
    primaryAction = {
      label: 'המשך בקרת הציינון',
      onClick: () => navigate(`/assessments/${id}/scoring`),
      icon: ArrowRight,
    };
  } else if (assessment.status !== 'ReadyForAnalysis') {
    primaryAction = {
      label: 'המשך אימות הקליטה',
      onClick: () => navigate(`/assessments/${id}/intake`),
      icon: ArrowRight,
    };
  } else if (totalReviewed === 40) {
    primaryAction = {
      label: 'פתיחת הפרופיל הכמותי',
      onClick: () => navigate(`/assessments/${id}/scoring`),
      icon: BarChart3,
    };
  }

  const quantItems = testItems.filter(ti => QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number)));

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/assessments')} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <div>
            <h1 className="text-2xl font-heading font-bold text-foreground font-mono">
              {assessment.subject_code}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">סביבת עבודה מקצועית</p>
            <div className="flex items-center gap-2 mt-1">
              <StatusBadge status={assessment.status} />
              {assessment.source_type && <SourceBadge source={assessment.source_type} />}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/assessments/${id}/intake`)}
            className="gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5" />
            עריכה
          </Button>
          {assessment.status !== 'ReadyForAnalysis' && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" className="gap-1.5" disabled={markingReady}>
                  {markingReady && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  סימון כמוכן לניתוח
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>סימון ההערכה כמוכנה לניתוח</AlertDialogTitle>
                  <AlertDialogDescription>
                    פעולה זו תשנה את סטטוס ההערכה ל"מוכן לניתוח". בשלב זה לא יתבצע שום ניתוח. האם להמשיך?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="flex-row-reverse gap-2">
                  <AlertDialogAction onClick={handleMarkReady}>אישור</AlertDialogAction>
                  <AlertDialogCancel>ביטול</AlertDialogCancel>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      <PrivacyBanner />

      {/* Manual continuation actions when an AI step failed — manual path always available */}
      {assessment.professional_thematic_status === 'Failed' && (
        <ManualFallbackNotice
          message="הניתוח התמטי האוטומטי לא הושלם בשל תקלה בשירות. הנתונים נשמרו וניתן להמשיך באופן ידני."
          manualLabel="המשך ניתוח תמטי ידני"
          onManual={() => navigate(`/assessments/${id}/thematic-analysis`)}
        />
      )}
      {assessment.professional_report_status === 'AIFailed' && (
        <ManualFallbackNotice
          message="יצירת הדוח האוטומטית אינה זמינה כעת. ניתן לכתוב ולסיים את הדוח באופן ידני."
          manualLabel="כתיבת דוח ידנית"
          onManual={() => navigate(`/assessments/${id}/thematic-analysis`)}
        />
      )}

      {/* Workflow Stepper */}
      <WorkflowStepper
        assessmentId={id}
        currentStep={computeCurrentStep(computeCompletedSteps({
          assessment,
          responseCount: responses.length,
          finalizedReviewCount: reviews.filter(r =>
            r.review_status === 'Accepted' || r.review_status === 'Overridden'
          ).length,
        }))}
        completedSteps={computeCompletedSteps({
          assessment,
          responseCount: responses.length,
          finalizedReviewCount: reviews.filter(r =>
            r.review_status === 'Accepted' || r.review_status === 'Overridden'
          ).length,
        })}
      />

      {/* Metadata */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mb-5">
        <div className="bg-card border border-border rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
            <Calendar className="w-3.5 h-3.5" />
            תאריך
          </div>
          <p className="text-sm font-medium">{formatDate(assessment.assessment_date)}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
            <FileText className="w-3.5 h-3.5" />
            מטרה
          </div>
          <p className="text-sm font-medium truncate">{assessment.assessment_purpose || '—'}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
            <Clock className="w-3.5 h-3.5" />
            משך
          </div>
          <p className="text-sm font-medium">{assessment.duration_minutes ? `${assessment.duration_minutes} דק'` : '—'}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
            <Info className="w-3.5 h-3.5" />
            תשובות
          </div>
          <p className="text-sm font-medium">{responses.length} / {totalItems}</p>
        </div>
      </div>

      {/* Observation Notes */}
      {assessment.observation_notes && (
        <div className="bg-card border border-border rounded-lg p-4 mb-5">
          <p className="text-xs text-muted-foreground mb-1">הערות תצפיתיות</p>
          <p className="text-sm text-foreground leading-relaxed">{assessment.observation_notes}</p>
        </div>
      )}

      {/* Scoring Triage Summary */}
      {hasAnyScoring && triageCounts && (
        <div className="mb-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-foreground">סטטוס ציינון</p>
            {(() => {
              const quantItems = testItems.filter(ti => QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number)));
              const sbi = {}; scorings.forEach(s => { sbi[s.item_number] = s; });
              const rbi = {}; reviews.forEach(r => { rbi[r.item_number] = r; });
              const unresolved = getUnresolvedItems(quantItems, sbi, rbi);
              return unresolved.length > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-amber-700">פריטים ללא ציון סופי: {unresolved.length}</span>
                  <Button
                    size="sm"
                    onClick={() => navigate(`/assessments/${id}/scoring`)}
                    className="h-7 text-xs gap-1 bg-amber-600 hover:bg-amber-700"
                  >
                    השלמת {unresolved.length} פריטים ללא ציון
                  </Button>
                </div>
              ) : null;
            })()}
          </div>
          <WorkbenchSummaryCards
            counts={triageCounts}
            onFilter={(key) => {
              if (key === 'quickApproval') setShowBulkApproval(true);
              else navigate(`/assessments/${id}/scoring?filter=${key}`);
            }}
          />
        </div>
      )}

      {/* Primary / Secondary Actions */}
      {primaryAction && (
        <div className="bg-card border border-border rounded-lg p-5 mb-5">
          <p className="text-sm text-muted-foreground mb-3">הפעולה הבאה המומלצת</p>
          <div className="flex flex-wrap gap-3 items-center">
            <Button
              onClick={primaryAction.onClick}
              className={primaryAction.className || 'gap-2'}
            >
              {primaryAction.icon && (() => { const I = primaryAction.icon; return <I className="w-4 h-4" />; })()}
              {primaryAction.label}
            </Button>
            {secondaryAction && (
              <Button variant="outline" onClick={secondaryAction.onClick} className="gap-1.5">
                {secondaryAction.icon && (() => { const I = secondaryAction.icon; return <I className="w-4 h-4" />; })()}
                {secondaryAction.label}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Thematic Analysis Summary */}
      {thematicCounts && (
        <div className="bg-card border border-border rounded-lg p-4 mb-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-foreground">סטטוס ניתוח תמטי</p>
            {thematicCounts.quickApproval > 0 && (
              <Button
                size="sm"
                onClick={() => setShowThematicBulkApproval(true)}
                className="gap-1.5 bg-green-700 hover:bg-green-800"
              >
                אישור מהיר של {thematicCounts.quickApproval} תמות
              </Button>
            )}
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs">
            {[
              { key: 'quickApproval', label: 'אישור מהיר', color: 'bg-green-100 text-green-800' },
              { key: 'needsReview',   label: 'דורש עיון',  color: 'bg-amber-100 text-amber-800' },
              { key: 'requiresDecision', label: 'דורש הכרעה', color: 'bg-red-100 text-red-800' },
              { key: 'approved',      label: 'אושר',       color: 'bg-blue-100 text-blue-800' },
              { key: 'edited',        label: 'נערך',        color: 'bg-indigo-100 text-indigo-800' },
              { key: 'rejected',      label: 'נדחה',        color: 'bg-gray-100 text-gray-600' },
            ].map(({ key, label, color }) => (
              <button
                key={key}
                onClick={() => navigate(`/assessments/${id}/thematic-analysis`)}
                className={`rounded-lg p-2 text-center hover:opacity-80 transition-opacity ${color}`}
              >
                <p className="text-lg font-bold">{thematicCounts[key] ?? 0}</p>
                <p className="text-[10px]">{label}</p>
              </button>
            ))}
          </div>
          {thematicCounts.needsReview > 0 || thematicCounts.requiresDecision > 0 ? (
            <div className="mt-3">
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(`/assessments/${id}/thematic-analysis`)}
                className="gap-1.5 text-xs"
              >
                פתיחת {(thematicCounts.needsReview || 0) + (thematicCounts.requiresDecision || 0)} התמות הדורשות בדיקה
              </Button>
            </div>
          ) : null}
        </div>
      )}

      {/* Navigation links */}
      <div className="flex flex-wrap gap-2 mb-5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(`/assessments/${id}/scoring`)}
          className="gap-1.5"
        >
          <Bot className="w-3.5 h-3.5" />
          ציינון פריטי ובקרת מעריך
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(`/assessments/${id}/thematic-analysis`)}
          className="gap-1.5"
        >
          ניתוח תמטי
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(`/assessments/${id}/pilot`)}
          className="gap-1.5"
        >
          פיילוט
        </Button>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="bg-card border border-border rounded-lg p-3 text-center">
          <p className="text-2xl font-bold text-foreground">{responses.length}</p>
          <p className="text-xs text-muted-foreground">תשובות שנשמרו</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3 text-center">
          <p className="text-2xl font-bold text-green-700">{filledResponses}</p>
          <p className="text-xs text-muted-foreground">תשובות מלאות</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3 text-center">
          <p className="text-2xl font-bold text-amber-600">{blankResponses}</p>
          <p className="text-xs text-muted-foreground">תשובות ריקות</p>
        </div>
      </div>

      {assessment.original_filename && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-4">
          <FileText className="w-3.5 h-3.5" />
          קובץ מקור: <code className="font-mono">{assessment.original_filename}</code>
        </div>
      )}

      {/* Thematic Bulk Approval Modal */}
      {showThematicBulkApproval && (
        <ThematicBulkApprovalModal
          assessmentId={id}
          proposals={thematicProposals.filter(p => {
            if (thematicFindingByProposalId[p.id]) return false;
            const ev = thematicEvidenceByProposalId[p.id] || [];
            const { classification } = classifyThematicProposal(p, ev);
            return classification === THEMATIC_ATTENTION.QuickApproval;
          })}
          evidenceByProposalId={thematicEvidenceByProposalId}
          existingFindingsByProposalId={thematicFindingByProposalId}
          runId={assessment?.latest_thematic_analysis_run_id}
          user={user}
          onClose={() => setShowThematicBulkApproval(false)}
          onSuccess={() => { setShowThematicBulkApproval(false); loadAll(); }}
          onOpenFullWorkspace={() => { setShowThematicBulkApproval(false); navigate(`/assessments/${id}/thematic-analysis`); }}
        />
      )}

      {/* Bulk Approval Modal */}
      {showBulkApproval && (
        <BulkQuickApprovalModal
          assessmentId={id}
          testItems={quantItems}
          scoringByItem={scoringByItem}
          reviewByItem={reviewByItem}
          responseByItem={responseMap}
          user={user}
          onClose={() => setShowBulkApproval(false)}
          onSuccess={() => { setShowBulkApproval(false); loadAll(); }}
        />
      )}
    </div>
  );
}