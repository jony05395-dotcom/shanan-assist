/**
 * Professional Thematic Analysis Workspace — Phase C2
 * Route: /assessments/:id/thematic
 *
 * Three coordinated areas:
 *   A (right): All 65 responses with full filters
 *   B (center): Thematic proposal list grouped by triage
 *   C (slide-in): Finding detail panel
 *
 * No AI call on page load. AI runs only when Professional explicitly triggers it.
 */
import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { ArrowLeft, Loader2, Plus, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { checkThematicRunConditions, runThematicAnalysis } from '@/lib/thematicAiEngine';
import { classifyThematicProposal, THEMATIC_ATTENTION } from '@/lib/thematicAttentionClassification';
import { canAccessProfessionalPathway } from '@/lib/roleUtils';
import ThematicCautionBanner from '@/components/thematic/ThematicCautionBanner';
import ThematicRunControls from '@/components/thematic/ThematicRunControls';
import ThematicProposalList from '@/components/thematic/ThematicProposalList';
import ThematicFindingPanel from '@/components/thematic/ThematicFindingPanel';
import ThematicBulkApprovalModal from '@/components/thematic/ThematicBulkApprovalModal';
import EnhancedResponsesSection from '@/components/thematic/EnhancedResponsesSection';
import ProtocolSection from '@/components/thematic/ProtocolSection';
import ReportWorkspace from '@/components/thematic/ReportWorkspace';
import ManualThemeForm from '@/components/thematic/ManualThemeForm';
import ManualFallbackNotice from '@/components/common/ManualFallbackNotice';

export default function ThematicAnalysis() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [assessment, setAssessment] = useState(null);
  const [user, setUser] = useState(null);

  // Data
  const [allItems, setAllItems] = useState([]);
  const [responses, setResponses] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [scorings, setScorings] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [evidenceByProposalId, setEvidenceByProposalId] = useState({});
  const [findings, setFindings] = useState([]);
  const [observations, setObservations] = useState([]);
  const [quantSnapshot, setQuantSnapshot] = useState(null);
  const [latestRun, setLatestRun] = useState(null);

  // UI state
  const [activeTab, setActiveTab] = useState('workspace');
  const [selectedItemNumber, setSelectedItemNumber] = useState(null);
  const [detailPanel, setDetailPanel] = useState(null); // { proposal, finding, evidence }
  const [showBulkApproval, setShowBulkApproval] = useState(false);
  const [running, setRunning] = useState(false);
  const [runProgress, setRunProgress] = useState('');
  const [canRunThematic, setCanRunThematic] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [showAddManual, setShowAddManual] = useState(false);
  const [approvingId, setApprovingId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [aList, me] = await Promise.all([
      base44.entities.Assessment.filter({ id }),
      base44.auth.me(),
    ]);
    const a = aList[0];
    setAssessment(a);
    setUser(me);

    // Guard: Learning assessments must not show here
    if (a?.workspace_mode === 'Learning') {
      setLoading(false);
      return;
    }

    const [items, resps, revs, scs, prps, finds, obs, snapshots] = await Promise.all([
      base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 100),
      base44.entities.Response.filter({ assessment_id: id }, 'item_number', 100),
      base44.entities.ScoringReview.filter({ assessment_id: id }, 'item_number', 100),
      base44.entities.AIScoring.filter({ assessment_id: id }, 'item_number', 100),
      base44.entities.InitialThematicProposal.filter({ assessment_id: id }, '-created_date', 200),
      base44.entities.ThematicFinding.filter({ assessment_id: id }, '-created_date', 200),
      base44.entities.ProtocolObservation.filter({ assessment_id: id }, '-created_date', 100),
      base44.entities.QuantitativeScoreSnapshot.filter({ assessment_id: id }, '-created_date', 1),
    ]);

    setAllItems(items.sort((a, b) => a.item_number - b.item_number));
    setResponses(resps);
    setReviews(revs);

    // Deduplicate scorings
    const scoringByItem = {};
    scs.forEach(s => {
      if (s.prompt_version?.startsWith('superseded_')) return;
      const cur = scoringByItem[s.item_number];
      if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
        scoringByItem[s.item_number] = s;
      }
    });
    setScorings(Object.values(scoringByItem));

    setProposals(prps);
    setFindings(finds);
    setObservations(obs);
    const snap = snapshots[0] || null;
    setQuantSnapshot(snap);

    // Load evidence for all proposals
    if (prps.length > 0) {
      try {
        const allEvidence = await base44.entities.InitialThematicEvidence.filter(
          { assessment_id: id }, 'item_number', 500
        );
        const byProposal = {};
        allEvidence.forEach(e => {
          if (!byProposal[e.initial_thematic_proposal_id]) byProposal[e.initial_thematic_proposal_id] = [];
          byProposal[e.initial_thematic_proposal_id].push(e);
        });
        setEvidenceByProposalId(byProposal);
      } catch { /* non-critical */ }
    }

    // Load latest run
    if (a?.latest_thematic_analysis_run_id) {
      try {
        const runs = await base44.entities.ThematicAnalysisRun.filter(
          { id: a.latest_thematic_analysis_run_id }, '-created_date', 1
        );
        setLatestRun(runs[0] || null);
      } catch { /* non-critical */ }
    }

    // Check entry conditions (deterministic) — no AI call
    const { canRun, reason } = checkThematicRunConditions(id, revs, Object.values(scoringByItem), snap);
    setCanRunThematic(canRun);
    setBlockReason(reason || '');

    setLoading(false);
  }, [id]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // --- AI run ---
  const handleStartRun = async () => {
    setRunning(true);
    setRunProgress('מתחיל ניתוח תמטי...');
    try {
      await runThematicAnalysis({
        assessment,
        allItems,
        responses,
        reviews,
        quantSnapshot,
        userId: user?.id,
        onProgress: msg => setRunProgress(msg),
      });
      await loadAll();
    } catch (err) {
      console.error('Thematic run failed:', err);
    } finally {
      setRunning(false);
      setRunProgress('');
    }
  };

  // --- Single approval ---
  const handleApprove = async (proposal, evidence) => {
    if (!proposal) return;
    setApprovingId(proposal.id);
    await base44.entities.ThematicFinding.create({
      assessment_id: id,
      category_number: proposal.category_number || 'CrossCategory',
      theme_name: proposal.title,
      observation_text: proposal.observation_text,
      final_observation_text: proposal.observation_text,
      final_theme_text: proposal.theme_text,
      final_integrative_hypothesis: proposal.integrative_hypothesis,
      theme_text: proposal.theme_text,
      integrative_hypothesis: proposal.integrative_hypothesis,
      professional_hypothesis: proposal.integrative_hypothesis,
      final_confidence: proposal.confidence_label,
      confidence: proposal.confidence_label,
      supporting_item_numbers: JSON.stringify(
        (evidence || []).filter(e => e.evidence_type === 'Supporting').map(e => e.item_number)
      ),
      counterevidence_item_numbers: JSON.stringify(
        (evidence || []).filter(e => e.evidence_type === 'Contradicting').map(e => e.item_number)
      ),
      source_type: 'AIProposal',
      review_status: 'Approved',
      approved_by: user?.id,
      approved_at: new Date().toISOString(),
      reviewed_by_user_id: user?.id,
      reviewed_at: new Date().toISOString(),
      initial_thematic_proposal_id: proposal.id,
      thematic_analysis_run_id: proposal.thematic_analysis_run_id,
      audit_notes: `אושר ב-${new Date().toLocaleString('he-IL')}`,
    });
    setApprovingId(null);
    setDetailPanel(null);
    await loadAll();
  };

  // --- Reject ---
  const handleReject = async (proposal, finding, reason) => {
    if (!reason?.trim()) return;
    if (finding?.id) {
      await base44.entities.ThematicFinding.update(finding.id, {
        review_status: 'Rejected',
        professional_reason: reason,
        reviewed_by_user_id: user?.id,
        reviewed_at: new Date().toISOString(),
      });
    } else {
      await base44.entities.ThematicFinding.create({
        assessment_id: id,
        category_number: proposal?.category_number || 'CrossCategory',
        theme_name: proposal?.title || 'תמה שנדחתה',
        observation_text: proposal?.observation_text || '',
        source_type: 'AIProposal',
        review_status: 'Rejected',
        professional_reason: reason,
        reviewed_by_user_id: user?.id,
        reviewed_at: new Date().toISOString(),
        initial_thematic_proposal_id: proposal?.id,
        thematic_analysis_run_id: proposal?.thematic_analysis_run_id,
        audit_notes: `נדחה ב-${new Date().toLocaleString('he-IL')}: ${reason}`,
      });
    }
    setDetailPanel(null);
    await loadAll();
  };

  // Compute linked item numbers from proposals evidence + findings
  const linkedItemNumbers = new Set();
  Object.values(evidenceByProposalId).flat().forEach(e => linkedItemNumbers.add(e.item_number));
  findings.forEach(f => {
    try { JSON.parse(f.supporting_item_numbers || '[]').forEach(n => linkedItemNumbers.add(n)); } catch {}
    try { JSON.parse(f.counterevidence_item_numbers || '[]').forEach(n => linkedItemNumbers.add(n)); } catch {}
  });

  // Build finding map keyed by initial_thematic_proposal_id
  const findingByProposalId = {};
  findings.forEach(f => {
    if (f.initial_thematic_proposal_id) findingByProposalId[f.initial_thematic_proposal_id] = f;
  });

  // QuickApproval count for bulk button
  const quickApprovalProposals = proposals.filter(p => {
    if (findingByProposalId[p.id]) return false;
    const ev = evidenceByProposalId[p.id] || [];
    const { classification } = classifyThematicProposal(p, ev);
    return classification === THEMATIC_ATTENTION.QuickApproval;
  });

  // Report readiness — C3: gate is advisory, not a hard block for ordinary proposals.
  const approvedFindings = findings.filter(f =>
    ['Approved', 'Edited', 'ManuallyAdded'].includes(f.review_status)
  );
  const unresolvedProposals = proposals.filter(p => !findingByProposalId[p.id]);
  // Safety-critical = proposals with TechnicalFailure OR SensitiveSafetyContent alerts still unreviewed
  const safetyCriticalUnresolved = unresolvedProposals.filter(p => {
    const alerts = [];
    try { JSON.parse(p.specific_alerts || '[]').forEach(a => alerts.push(a)); } catch {}
    return alerts.some(a => ['SensitiveSafetyContent', 'TechnicalFailure'].includes(a));
  });
  const hasApprovedQuantSnapshot = !!quantSnapshot;
  const canProceedToReport = hasApprovedQuantSnapshot && approvedFindings.length > 0 && safetyCriticalUnresolved.length === 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (assessment?.workspace_mode === 'Learning') {
    return <div className="text-center py-20 text-muted-foreground">ערכה זו שייכת לסביבת הלמידה.</div>;
  }

  if (!canAccessProfessionalPathway(user)) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-muted-foreground text-sm">אין הרשאה לגשת לניתוח התמטי המקצועי.</p>
      </div>
    );
  }

  const tabs = [
    { id: 'workspace', label: 'סביבת עבודה' },
    { id: 'protocol', label: 'תצפיות' },
    { id: 'report', label: 'דוח' },
  ];

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(`/assessments/${id}/scoring`)} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <div>
            <h1 className="text-xl font-heading font-bold text-foreground">ניתוח תמטי מקצועי</h1>
            <p className="text-sm text-muted-foreground font-mono">{assessment?.subject_code}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {safetyCriticalUnresolved.length > 0 ? (
            <span className="text-xs text-destructive bg-destructive/10 border border-destructive/30 px-3 py-1.5 rounded flex items-center">
              {safetyCriticalUnresolved.length} הצעות קריטיות חייבות טיפול לפני הפקת הדוח.
            </span>
          ) : canProceedToReport ? (
            <div className="flex gap-2 items-center">
              {unresolvedProposals.length > 0 && (
                <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded">
                  נותרו {unresolvedProposals.length} הצעות שטרם נבדקו. ניתן להמשיך לדוח על בסיס הממצאים שאושרו.
                </span>
              )}
              <Button size="sm" variant="outline" onClick={() => setActiveTab('report')} className="gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                המשך לדוח
              </Button>
            </div>
          ) : approvedFindings.length === 0 && proposals.length > 0 ? (
            <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded flex items-center">
              יש לאשר לפחות תמה אחת לפני הפקת טיוטת הדוח.
            </span>
          ) : null}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-border pb-1 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors rounded-t ${
              activeTab === tab.id
                ? 'text-primary border-b-2 border-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Workspace tab */}
      {activeTab === 'workspace' && (
        <>
          {/* Professional caution — ONE banner, workspace level only */}
          <ThematicCautionBanner />

          {/* Run controls */}
          <ThematicRunControls
            canRun={canRunThematic}
            blockReason={blockReason}
            latestRun={latestRun}
            running={running}
            progress={runProgress}
            onStartRun={handleStartRun}
          />

          {/* Manual fallback when the AI run failed — manual path is always available */}
          {latestRun?.status === 'Failed' && !running && (
            <ManualFallbackNotice
              message="הניתוח התמטי האוטומטי לא הושלם בשל תקלה בשירות. הנתונים נשמרו וניתן להוסיף תמות באופן ידני, או לנסות שוב."
              manualLabel="הוספת תמה ידנית"
              onManual={() => setShowAddManual(true)}
              onRetry={canRunThematic ? handleStartRun : undefined}
              retrying={running}
            />
          )}

          {/* Bulk QuickApproval button */}
          {quickApprovalProposals.length > 0 && (
            <div className="flex justify-end mb-3">
              <Button
                onClick={() => setShowBulkApproval(true)}
                className="gap-2 bg-green-700 hover:bg-green-800"
              >
                אישור מהיר של {quickApprovalProposals.length} תמות
              </Button>
            </div>
          )}

          {/* Three-area layout */}
          <div className="grid lg:grid-cols-2 gap-4">
            {/* Area A: Responses */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-2">כל 65 התשובות</p>
              <EnhancedResponsesSection
                allItems={allItems}
                responses={responses}
                reviews={reviews}
                scorings={scorings}
                linkedItemNumbers={linkedItemNumbers}
                onSelectItem={setSelectedItemNumber}
                selectedItemNumber={selectedItemNumber}
              />
            </div>

            {/* Area B: Proposals */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-muted-foreground">הצעות תמטיות</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() => setShowAddManual(true)}
                >
                  <Plus className="w-3 h-3" />
                  הוסף תמה
                </Button>
              </div>
              <ThematicProposalList
                proposals={proposals}
                evidenceByProposalId={evidenceByProposalId}
                findings={findings}
                onApprove={handleApprove}
                onReject={handleReject}
                onEdit={(proposal, finding, evidence) => setDetailPanel({ proposal, finding, evidence })}
                onOpenDetail={(proposal, finding, evidence) => setDetailPanel({ proposal, finding, evidence })}
                onBulkApprove={() => setShowBulkApproval(true)}
                approvingId={approvingId}
              />
            </div>
          </div>
        </>
      )}

      {/* Protocol observations tab */}
      {activeTab === 'protocol' && (
        <ProtocolSection
          assessmentId={id}
          observations={observations}
          onRefresh={loadAll}
        />
      )}

      {/* Report tab */}
      {activeTab === 'report' && (
        <ReportWorkspace
          assessmentId={id}
          quantSnapshot={quantSnapshot}
          user={user}
          onRefresh={loadAll}
        />
      )}

      {/* Area C: Detail panel */}
      {detailPanel && (
        <ThematicFindingPanel
          proposal={detailPanel.proposal}
          evidence={detailPanel.evidence || evidenceByProposalId[detailPanel.proposal?.id] || []}
          finding={detailPanel.finding}
          responses={responses}
          testItems={allItems}
          user={user}
          onClose={() => setDetailPanel(null)}
          onApprove={() => handleApprove(detailPanel.proposal, detailPanel.evidence || evidenceByProposalId[detailPanel.proposal?.id] || [])}
          onReject={(reason) => handleReject(detailPanel.proposal, detailPanel.finding, reason)}
          onEdit={() => {}}
          onRefresh={() => { setDetailPanel(null); loadAll(); }}
          onNavigateToResponse={(itemNum) => {
            setSelectedItemNumber(itemNum);
            setActiveTab('workspace');
            setDetailPanel(null);
          }}
        />
      )}

      {/* Manual theme entry */}
      {showAddManual && (
        <ManualThemeForm
          assessmentId={id}
          user={user}
          onClose={() => setShowAddManual(false)}
          onSuccess={() => { setShowAddManual(false); loadAll(); }}
        />
      )}

      {/* Bulk approval modal */}
      {showBulkApproval && (
        <ThematicBulkApprovalModal
          assessmentId={id}
          proposals={quickApprovalProposals}
          evidenceByProposalId={evidenceByProposalId}
          existingFindingsByProposalId={findingByProposalId}
          runId={assessment?.latest_thematic_analysis_run_id}
          user={user}
          onClose={() => setShowBulkApproval(false)}
          onSuccess={() => { setShowBulkApproval(false); loadAll(); }}
          onOpenFullWorkspace={() => { setShowBulkApproval(false); setActiveTab('workspace'); }}
        />
      )}
    </div>
  );
}