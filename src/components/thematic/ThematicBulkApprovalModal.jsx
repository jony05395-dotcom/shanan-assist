/**
 * Bulk QuickApproval modal for thematic proposals.
 * Performs server-side revalidation before approval.
 * No Professional-written reason required.
 */
import { useState, useEffect } from 'react';
import { Loader2, CheckCircle2, AlertTriangle, Zap, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import {
  classifyThematicProposal, parseAlerts, THEMATIC_ATTENTION,
  ALERT_LABELS, CONFIDENCE_LABELS,
} from '@/lib/thematicAttentionClassification';
import { syncThematicCounts } from '@/lib/thematicAiEngine';

export default function ThematicBulkApprovalModal({
  assessmentId,
  proposals,
  evidenceByProposalId,
  existingFindingsByProposalId,
  runId,
  user,
  onClose,
  onSuccess,
  onOpenFullWorkspace,
}) {
  const [eligibleItems, setEligibleItems] = useState([]);
  const [excludedItems, setExcludedItems] = useState([]);
  const [validating, setValidating] = useState(true);
  const [approving, setApproving] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    validateEligibility();
  }, []);

  const validateEligibility = async () => {
    setValidating(true);
    const eligible = [];
    const excluded = [];

    for (const p of proposals) {
      // Must be QuickApproval
      if (p.attention_classification !== 'QuickApproval') {
        excluded.push({ proposal: p, reason: 'סיווג שאינו אישור מהיר' });
        continue;
      }
      // Must not already have a final decision
      if (existingFindingsByProposalId[p.id]) {
        excluded.push({ proposal: p, reason: 'כבר קיימת הכרעה סופית' });
        continue;
      }
      // Must belong to active run
      if (runId && p.thematic_analysis_run_id !== runId) {
        excluded.push({ proposal: p, reason: 'הצעה מהרצה ישנה' });
        continue;
      }

      // Re-fetch current evidence (server-side revalidation)
      let currentEvidence;
      try {
        currentEvidence = await base44.entities.InitialThematicEvidence.filter({
          initial_thematic_proposal_id: p.id,
        });
      } catch {
        excluded.push({ proposal: p, reason: 'שגיאה בטעינת ראיות' });
        continue;
      }

      // Re-classify
      const { classification, reason } = classifyThematicProposal(p, currentEvidence);
      if (classification !== THEMATIC_ATTENTION.QuickApproval) {
        excluded.push({ proposal: p, reason: `מצב השתנה: ${reason}` });
        continue;
      }

      eligible.push({ proposal: p, evidence: currentEvidence });
    }

    setEligibleItems(eligible);
    setExcludedItems(excluded);
    setValidating(false);
  };

  const handleApproveAll = async () => {
    if (eligibleItems.length === 0) return;
    setApproving(true);

    let approvedCount = 0;
    let failedCount = 0;

    for (const { proposal, evidence } of eligibleItems) {
      try {
        // Create final Professional thematic finding
        await base44.entities.ThematicFinding.create({
          assessment_id: assessmentId,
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
            evidence.filter(e => e.evidence_type === 'Supporting').map(e => e.item_number)
          ),
          counterevidence_item_numbers: JSON.stringify(
            evidence.filter(e => e.evidence_type === 'Contradicting').map(e => e.item_number)
          ),
          source_type: 'AIProposal',
          review_status: 'Approved',
          approved_by: user?.id,
          approved_at: new Date().toISOString(),
          reviewed_by_user_id: user?.id,
          reviewed_at: new Date().toISOString(),
          initial_thematic_proposal_id: proposal.id,
          thematic_analysis_run_id: proposal.thematic_analysis_run_id,
          audit_notes: `אושר בתהליך אישור מהיר ב-${new Date().toLocaleString('he-IL')}`,
        });
        approvedCount++;
      } catch {
        failedCount++;
      }
    }

    // Sync counts
    try {
      const allProposals = await base44.entities.InitialThematicProposal.filter({ assessment_id: assessmentId }, '-created_date', 200);
      const allFindings = await base44.entities.ThematicFinding.filter({ assessment_id: assessmentId }, '-created_date', 200);
      const allEvidence = await base44.entities.InitialThematicEvidence.filter({ assessment_id: assessmentId }, 'item_number', 500);

      const evByProposal = {};
      allEvidence.forEach(e => {
        if (!evByProposal[e.initial_thematic_proposal_id]) evByProposal[e.initial_thematic_proposal_id] = [];
        evByProposal[e.initial_thematic_proposal_id].push(e);
      });

      await syncThematicCounts(assessmentId, allProposals, evByProposal, allFindings);
    } catch { /* non-critical */ }

    setApproving(false);
    setResult({ approvedCount, failedCount, excludedCount: excludedItems.length });
  };

  if (result) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="bg-background rounded-xl shadow-2xl max-w-md w-full p-6 text-center">
          <CheckCircle2 className="w-12 h-12 text-green-600 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-foreground mb-2">
            {result.approvedCount} תמות אושרו והועברו למאגר הממצאים המקצועיים.
          </h2>
          {result.excludedCount > 0 && (
            <p className="text-sm text-muted-foreground mt-1">
              {result.excludedCount} תמות לא אושרו משום שמצבן השתנה ונדרשת בדיקה מחדש.
            </p>
          )}
          <div className="flex gap-2 justify-center mt-5">
            <Button onClick={onSuccess}>סגור</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-background rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="w-5 h-5 text-green-600" />
            <h2 className="text-lg font-bold text-foreground">אישור מהיר של תמות</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            פעולה זו תאשר את הצעות המערכת שסווגו כאישור מהיר. תמות הדורשות עיון, הכרעה מקצועית או טיפול בתקלה לא יאושרו.
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {validating ? (
            <div className="flex items-center justify-center py-12 gap-2 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>מבצע אימות שרת...</span>
            </div>
          ) : (
            <>
              {eligibleItems.length === 0 && excludedItems.length === 0 && (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  אין הצעות הזכאיות לאישור מהיר.
                </div>
              )}

              {eligibleItems.length > 0 && (
                <div>
                  <p className="text-sm font-semibold text-foreground mb-3">
                    {eligibleItems.length} הצעות לאישור:
                  </p>
                  <div className="space-y-4">
                    {eligibleItems.map(({ proposal, evidence }) => (
                      <ProposalPreviewCard
                        key={proposal.id}
                        proposal={proposal}
                        evidence={evidence}
                      />
                    ))}
                  </div>
                </div>
              )}

              {excludedItems.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-semibold text-amber-800 mb-2 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" />
                    {excludedItems.length} הצעות שאינן עומדות בתנאים:
                  </p>
                  <div className="space-y-1">
                    {excludedItems.map(({ proposal, reason }) => (
                      <div key={proposal.id} className="flex gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                        <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-0.5" />
                        <span><strong>{proposal.title}:</strong> {reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border flex items-center justify-between gap-3 flex-wrap">
          <div className="flex gap-2">
            <Button
              onClick={handleApproveAll}
              disabled={approving || validating || eligibleItems.length === 0}
              className="gap-2 bg-green-700 hover:bg-green-800"
            >
              {approving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              אישור כל התמות המוצגות {eligibleItems.length > 0 ? `(${eligibleItems.length})` : ''}
            </Button>
            <Button variant="outline" onClick={onClose} disabled={approving}>ביטול</Button>
          </div>
          {onOpenFullWorkspace && (
            <button
              className="text-xs text-primary hover:underline flex items-center gap-1"
              onClick={onOpenFullWorkspace}
            >
              <ExternalLink className="w-3 h-3" />
              פתיחת סביבת הניתוח המלאה
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ProposalPreviewCard({ proposal, evidence }) {
  const supporting = evidence.filter(e => e.evidence_type === 'Supporting');
  const contradicting = evidence.filter(e => e.evidence_type === 'Contradicting');
  const qualifying = evidence.filter(e => e.evidence_type === 'Qualifying');
  const alerts = parseAlerts(proposal.specific_alerts);
  const confLabel = CONFIDENCE_LABELS[proposal.confidence_label] || '';

  return (
    <div className="bg-card border border-border rounded-lg p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">{proposal.title}</p>
          {confLabel && (
            <span className="text-xs text-muted-foreground">ביטחון: {confLabel}</span>
          )}
        </div>
        <span className="text-[11px] bg-green-100 text-green-800 px-2 py-0.5 rounded-full flex-shrink-0">
          אישור מהיר
        </span>
      </div>

      <div className="space-y-2 text-sm">
        <Field label="תצפית" text={proposal.observation_text} color="blue" />
        <Field label="תמה" text={proposal.theme_text} color="indigo" />
        <Field label="השערה אינטגרטיבית" text={proposal.integrative_hypothesis} color="violet" />
        {proposal.system_explanation && (
          <Field label="הסבר המערכת" text={proposal.system_explanation} color="gray" />
        )}
      </div>

      {supporting.length > 0 && (
        <div className="text-xs">
          <p className="text-green-700 font-medium mb-1">ראיות תומכות ({supporting.length}):</p>
          {supporting.map((ev, i) => (
            <p key={i} className="text-muted-foreground">
              פריט {ev.item_number}: <span className="italic text-foreground">"{ev.quoted_text}"</span>
              {!ev.quote_validated && <span className="text-destructive mr-1">(לא אומת)</span>}
            </p>
          ))}
        </div>
      )}
      {contradicting.length > 0 && (
        <div className="text-xs">
          <p className="text-red-700 font-medium mb-1">ראיות סותרות ({contradicting.length}):</p>
          {contradicting.map((ev, i) => (
            <p key={i} className="text-muted-foreground">
              פריט {ev.item_number}: <span className="italic text-foreground">"{ev.quoted_text}"</span>
            </p>
          ))}
        </div>
      )}
      {qualifying.length > 0 && (
        <div className="text-xs">
          <p className="text-amber-700 font-medium mb-1">ראיות מסייגות ({qualifying.length}):</p>
          {qualifying.map((ev, i) => (
            <p key={i} className="text-muted-foreground">
              פריט {ev.item_number}: <span className="italic text-foreground">"{ev.quoted_text}"</span>
            </p>
          ))}
        </div>
      )}

      {alerts.length > 0 && (
        <div className="space-y-1">
          {alerts.map(code => (
            <p key={code} className="text-xs text-amber-700 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              {ALERT_LABELS[code] || code}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function Field({ label, text, color }) {
  if (!text) return null;
  const colorMap = { blue: 'text-blue-700', indigo: 'text-indigo-700', violet: 'text-violet-700', gray: 'text-muted-foreground' };
  return (
    <div>
      <p className={`text-xs font-semibold mb-0.5 ${colorMap[color]}`}>{label}</p>
      <p className="text-foreground leading-relaxed">{text}</p>
    </div>
  );
}