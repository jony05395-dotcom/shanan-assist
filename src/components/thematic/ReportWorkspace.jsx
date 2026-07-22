/**
 * Professional report workspace — manual-first.
 *
 * - Manual editing is the default; AI generation is an explicit opt-in action.
 *   NO AI call happens on page open.
 * - Approved-source panel provides traceability to the approved material.
 * - Finalized reports are immutable; "edit" creates a new draft (prev preserved).
 * - Finalizing manual work lets the assessment complete WITHOUT a successful AI run.
 * - HTML / DOCX export with Draft vs Finalized labels.
 */
import { useState, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, Loader2, CheckCircle2, FileDown, FileText, Bot, Edit3, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { validateReportApproval } from './ValidationEngine';
import ApprovedSourcePanel from '@/components/report/ApprovedSourcePanel';
import ManualFallbackNotice from '@/components/common/ManualFallbackNotice';
import ReportVersionHistory from '@/components/report/ReportVersionHistory';
import {
  REPORT_SECTIONS, REPORT_DISCLAIMER, emptyDraft, loadApprovedSource, saveDraft,
  finalizeReport, createNewDraftFromFinalized, generateReportDraftWithAI, isReadOnlyReport,
} from '@/lib/reportWorkflow';
import { exportReportHtml, exportReportDocx } from '@/lib/reportExport';

export default function ReportWorkspace({ assessmentId, quantSnapshot, user, onRefresh }) {
  const [report, setReport] = useState(null);
  const [allVersions, setAllVersions] = useState([]);
  const [assessment, setAssessment] = useState(null);
  const [source, setSource] = useState({ quantSnapshot: null, approvedFindings: [], observations: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [aiFailure, setAiFailure] = useState(null);
  const [errors, setErrors] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [aList, reports, src] = await Promise.all([
      base44.entities.Assessment.filter({ id: assessmentId }),
      base44.entities.ReportDraft.filter({ assessment_id: assessmentId }, '-version_number', 50),
      loadApprovedSource(assessmentId),
    ]);
    setAssessment(aList[0] || null);
    setSource(src);
    setAllVersions(reports);
    setReport(reports[0] || emptyDraft(assessmentId, 1));
    setLoading(false);
  }, [assessmentId]);

  useEffect(() => { load(); }, [load]);

  const meta = {
    subjectCode: assessment?.subject_code,
    versionNumber: report?.version_number,
    isFinal: isReadOnlyReport(report),
    dateLabel: new Date().toLocaleDateString('he-IL'),
  };

  const olderVersions = allVersions.filter(v => v.id !== report?.id);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveDraft(report);
      setReport(saved);
      setErrors([]);
      onRefresh?.();
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async () => {
    // B4 fix: pass real approved findings, quantSnapshot, and report content
    const { valid, errors: valErrors } = validateReportApproval(
      source.quantSnapshot,
      source.approvedFindings,
      report
    );
    if (!valid) { setErrors(valErrors); return; }
    setSaving(true);
    try {
      const finalized = await finalizeReport(report, assessmentId, user?.id, source.quantSnapshot?.id);
      setReport(finalized);
      setErrors([]);
      onRefresh?.();
    } finally {
      setSaving(false);
    }
  };

  const handleEditFinalized = async () => {
    setSaving(true);
    try {
      const draft = await createNewDraftFromFinalized(report, assessmentId);
      await load();
      setReport(draft);
      onRefresh?.();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateDraftFromVersion = async (version) => {
    setSaving(true);
    try {
      const draft = await createNewDraftFromFinalized(version, assessmentId);
      await load();
      setReport(draft);
      setShowHistory(false);
      onRefresh?.();
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateAI = async () => {
    setGenerating(true);
    setAiFailure(null);
    const res = await generateReportDraftWithAI({
      assessment: assessment || { id: assessmentId },
      approvedSource: source,
      userId: user?.id,
    });
    if (res.success) {
      setReport(prev => ({
        ...prev,
        ...res.sections,
        report_title: res.title || prev.report_title,
        generation_mode: 'AIEdited',
        initial_report_proposal_id: res.proposalId,
      }));
    } else {
      setAiFailure(res.failure);
    }
    setGenerating(false);
  };

  if (loading) {
    return <div className="flex items-center justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;
  }
  if (!report) return null;

  const readOnly = isReadOnlyReport(report);

  return (
    <div className="grid lg:grid-cols-[300px_1fr] gap-4">
      {/* Source traceability */}
      <div className="space-y-3">
        <ApprovedSourcePanel
          quantSnapshot={source.quantSnapshot}
          approvedFindings={source.approvedFindings}
          observations={source.observations}
        />
        {allVersions.length > 1 && (
          <div>
            <button
              onClick={() => setShowHistory(!showHistory)}
              className="flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 bg-muted/20 rounded px-3 py-2 w-full"
            >
              <History className="w-3.5 h-3.5" />
              {allVersions.length} גרסאות — היסטוריית גרסאות
            </button>
            {showHistory && olderVersions.length > 0 && (
              <div className="mt-2">
                <ReportVersionHistory
                  versions={olderVersions}
                  onCreateDraft={handleCreateDraftFromVersion}
                  onClose={() => setShowHistory(false)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Editor / viewer */}
      <div className="space-y-4">
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-sm text-blue-800">
          <p className="leading-relaxed">{REPORT_DISCLAIMER}</p>
        </div>

        {/* AI failure → manual fallback */}
        {aiFailure && (
          <ManualFallbackNotice
            message={aiFailure.message}
            manualLabel="המשך בכתיבה ידנית"
            onManual={() => setAiFailure(null)}
            onRetry={handleGenerateAI}
            retrying={generating}
          />
        )}

        {errors.length > 0 && (
          <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3.5 space-y-1">
            {errors.map((err, i) => (
              <div key={i} className="flex gap-2 text-sm text-destructive">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />{err}
              </div>
            ))}
          </div>
        )}

        {/* Status + actions */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className={`text-xs px-3 py-1.5 rounded ${readOnly ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
            {readOnly ? '✓ דוח סופי' : 'טיוטה'} • גרסה {report.version_number}
          </span>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => exportReportHtml(report, meta)}>
              <FileText className="w-3.5 h-3.5" /> ייצוא HTML
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => exportReportDocx(report, meta)}>
              <FileDown className="w-3.5 h-3.5" /> ייצוא DOCX
            </Button>
            {readOnly ? (
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={handleEditFinalized} disabled={saving}>
                <Edit3 className="w-3.5 h-3.5" /> עריכה (גרסה חדשה)
              </Button>
            ) : (
              <>
                <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={handleGenerateAI} disabled={generating || saving}>
                  {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
                  יצירה בעזרת AI
                </Button>
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={handleSave} disabled={saving}>
                  {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : 'שמור טיוטה'}
                </Button>
                <Button size="sm" className="h-8 text-xs gap-1" onClick={handleFinalize} disabled={saving}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> סיים דוח
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Content */}
        {readOnly ? (
          <div className="bg-card border border-border rounded-lg p-4 space-y-4">
            {REPORT_SECTIONS.map(s => (
              <Section key={s.key} title={s.label} text={report[s.key]} />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {REPORT_SECTIONS.map(s => (
              <Field
                key={s.key}
                label={s.label}
                help={s.help}
                value={report[s.key] || ''}
                onChange={text => setReport({ ...report, [s.key]: text })}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, value, onChange, help }) {
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <label className="text-sm font-semibold text-foreground block mb-1">{label}</label>
      {help && <p className="text-xs text-muted-foreground mb-2">{help}</p>}
      <textarea
        className="w-full h-24 px-3 py-2 rounded border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={`הזן ${label}...`}
      />
    </div>
  );
}

function Section({ title, text }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-foreground mb-2">{title}</h4>
      <div className="bg-muted/20 p-3 rounded text-sm text-foreground whitespace-pre-wrap leading-relaxed">
        {text || '(ריק)'}
      </div>
    </div>
  );
}