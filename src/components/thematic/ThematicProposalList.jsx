/**
 * Area B: Grouped thematic proposal list with triage sections.
 */
import { useState } from 'react';
import { ChevronDown, ChevronUp, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ThematicProposalCard from './ThematicProposalCard';
import { classifyThematicProposal, THEMATIC_ATTENTION } from '@/lib/thematicAttentionClassification';

const GROUPS = [
  { key: 'quickApproval',   label: 'אישור מהיר',             style: 'border-green-200 bg-green-50/50' },
  { key: 'needsReview',     label: 'דורש עיון',              style: 'border-amber-200 bg-amber-50/50' },
  { key: 'requiresDecision',label: 'דורש הכרעה',             style: 'border-red-200 bg-red-50/50' },
  { key: 'approved',        label: 'אושר',                   style: 'border-blue-200 bg-blue-50/50' },
  { key: 'edited',          label: 'נערך',                   style: 'border-indigo-200 bg-indigo-50/50' },
  { key: 'rejected',        label: 'נדחה',                   style: 'border-gray-200 bg-gray-50' },
  { key: 'manual',          label: 'נוסף על ידי המעריך',    style: 'border-purple-200 bg-purple-50/50' },
];

export default function ThematicProposalList({
  proposals,
  evidenceByProposalId,
  findings,
  onApprove,
  onReject,
  onEdit,
  onOpenDetail,
  onBulkApprove,
  approvingId,
}) {
  const [collapsed, setCollapsed] = useState({});

  // Build finding map keyed by initial_thematic_proposal_id
  const findingByProposalId = {};
  findings.forEach(f => {
    if (f.initial_thematic_proposal_id) findingByProposalId[f.initial_thematic_proposal_id] = f;
  });

  // Bucket proposals
  const buckets = { quickApproval: [], needsReview: [], requiresDecision: [], approved: [], edited: [], rejected: [], manual: [] };

  // Manual findings not linked to proposals
  findings.filter(f => !f.initial_thematic_proposal_id && (f.review_status === 'ManuallyAdded' || f.source_type === 'ProfessionalManual')).forEach(f => {
    buckets.manual.push({ proposal: null, finding: f, evidence: [] });
  });

  proposals.forEach(p => {
    const evidence = evidenceByProposalId[p.id] || [];
    const finding = findingByProposalId[p.id];

    if (finding) {
      if (finding.review_status === 'Approved') buckets.approved.push({ proposal: p, finding, evidence });
      else if (finding.review_status === 'Edited') buckets.edited.push({ proposal: p, finding, evidence });
      else if (finding.review_status === 'Rejected') buckets.rejected.push({ proposal: p, finding, evidence });
      else if (finding.review_status === 'ManuallyAdded') buckets.manual.push({ proposal: p, finding, evidence });
      else {
        const { classification } = classifyThematicProposal(p, evidence);
        const bucket = classification === THEMATIC_ATTENTION.QuickApproval ? 'quickApproval'
          : classification === THEMATIC_ATTENTION.NeedsReview ? 'needsReview' : 'requiresDecision';
        buckets[bucket].push({ proposal: p, finding, evidence });
      }
    } else {
      const { classification } = classifyThematicProposal(p, evidence);
      const bucket = classification === THEMATIC_ATTENTION.QuickApproval ? 'quickApproval'
        : classification === THEMATIC_ATTENTION.NeedsReview ? 'needsReview' : 'requiresDecision';
      buckets[bucket].push({ proposal: p, finding: null, evidence });
    }
  });

  const quickCount = buckets.quickApproval.length;

  return (
    <div className="space-y-3">
      {/* Bulk quick approval action */}
      {quickCount > 0 && (
        <div className="flex justify-end">
          <Button
            onClick={onBulkApprove}
            className="gap-2 bg-green-700 hover:bg-green-800"
          >
            <Zap className="w-4 h-4" />
            אישור מהיר של {quickCount} תמות
          </Button>
        </div>
      )}

      {GROUPS.map(group => {
        const items = buckets[group.key];
        if (items.length === 0) return null;
        const isCollapsed = collapsed[group.key];

        return (
          <div key={group.key} className={`border rounded-lg overflow-hidden ${group.style}`}>
            <button
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-foreground"
              onClick={() => setCollapsed(prev => ({ ...prev, [group.key]: !prev[group.key] }))}
            >
              <span>{group.label} <span className="font-normal text-muted-foreground">({items.length})</span></span>
              {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>

            {!isCollapsed && (
              <div className="px-4 pb-4 space-y-2">
                {items.map(({ proposal, finding, evidence }, idx) => (
                  <ThematicProposalCard
                    key={proposal?.id || finding?.id || idx}
                    proposal={proposal}
                    evidence={evidence}
                    finding={finding}
                    onApprove={() => onApprove(proposal, evidence)}
                    onReject={(reason) => onReject(proposal, finding, reason)}
                    onEdit={() => onEdit(proposal, finding, evidence)}
                    onOpenDetail={() => onOpenDetail(proposal, finding, evidence)}
                    isApproving={approvingId === (proposal?.id || finding?.id)}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}

      {proposals.length === 0 && findings.length === 0 && (
        <div className="text-center py-12 text-muted-foreground text-sm">
          אין הצעות תמטיות. הרץ ניתוח תמטי כדי להתחיל.
        </div>
      )}
    </div>
  );
}