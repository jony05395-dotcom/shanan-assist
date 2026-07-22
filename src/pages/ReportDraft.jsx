/**
 * Report Draft Workspace
 * Route: /assessments/:id/report-draft
 *
 * Generates a cautious professional draft from evaluator-reviewed material only.
 * Pending/rejected AI themes are excluded.
 */
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { loadReportData, generateReportDraft, getLatestDraft, updateReportDraftSections, setReportStatus } from '@/lib/reportDraftEngine';
import { exportToDocx, exportToPdf, copyReportText, exportToHtml } from '@/lib/reportExport';
import { ArrowLeft, Loader2, FileText, AlertCircle, CheckCircle2, Shield, EyeOff, BookOpen, Clock, Eye, FileDown, Printer, Copy, FileCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

const ASSESSMENT_STATUS_LABELS = {
  Draft: 'טיוטה',
  ResponsesComplete: 'תשובות הושלמו',
  ReadyForAnalysis: 'מוכן לניתוח',
};

const SECTION_FIELDS = [
  { key: 'opening_caution_text', label: 'פתיחה וזהירות פרשנית', rows: 4 },
  { key: 'quantitative_summary_text', label: 'סיכום כמותי', rows: 5 },
  { key: 'category_profile_text', label: 'פרופיל קטגוריאלי', rows: 8 },
  { key: 'thematic_summary_text', label: 'תמות מרכזיות', rows: 8 },
  { key: 'integrative_summary_text', label: 'אינטגרציה זהירה', rows: 5 },
  { key: 'limitations_text', label: 'מגבלות', rows: 4 },
];

const EMPTY_SECTIONS = {
  opening_caution_text: '',
  quantitative_summary_text: '',
  category_profile_text: '',
  thematic_summary_text: '',
  integrative_summary_text: '',
  limitations_text: '',
};

export default function ReportDraft() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [findings, setFindings] = useState([]);
  const [quantSnapshot, setQuantSnapshot] = useState(null);
  const [existingDraft, setExistingDraft] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState('');
  const [genError, setGenError] = useState(null);
  const [sections, setSections] = useState({ ...EMPTY_SECTIONS });
  const [saving, setSaving] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [exporting, setExporting] = useState(null);
  const [saveMessage, setSaveMessage] = useState(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await loadReportData(id);
        if (!mounted) return;
        setAssessment(data.assessment);
        setFindings(data.findings);
        setQuantSnapshot(data.quantSnapshot);

        const draft = await getLatestDraft(id);
        if (!mounted) return;
        setExistingDraft(draft);
        if (draft) {
          setSections({
            opening_caution_text: draft.opening_caution_text || '',
            quantitative_summary_text: draft.quantitative_summary_text || '',
            category_profile_text: draft.category_profile_text || '',
            thematic_summary_text: draft.thematic_summary_text || '',
            integrative_summary_text: draft.integrative_summary_text || '',
            limitations_text: draft.limitations_text || '',
          });
        }
        setLoading(false);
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

  if (!assessment) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-muted-foreground text-sm">הערכה לא נמצאה.</p>
      </div>
    );
  }

  const approvedCount = findings.filter(f => f.status === 'approved').length;
  const editedCount = findings.filter(f => f.status === 'edited').length;
  const pendingCount = findings.filter(f => f.status === 'pending_review').length;
  const rejectedCount = findings.filter(f => f.status === 'rejected').length;
  const manualCount = findings.filter(f => f.status === 'manually_added').length;
  const hasObservations = assessment.observation_available === true;
  const scoringFinalized = quantSnapshot != null;

  const handleGenerate = async () => {
    if (existingDraft) {
      if (!window.confirm('קיימת כבר טיוטת דוח. האם ליצור טיוטה חדשה?')) return;
    }
    setGenerating(true);
    setGenError(null);
    setGenProgress('טוען נתונים...');
    try {
      const draft = await generateReportDraft(id, null, (msg) => setGenProgress(msg));
      setExistingDraft(draft);
      setSections({
        opening_caution_text: draft.opening_caution_text || '',
        quantitative_summary_text: draft.quantitative_summary_text || '',
        category_profile_text: draft.category_profile_text || '',
        thematic_summary_text: draft.thematic_summary_text || '',
        integrative_summary_text: draft.integrative_summary_text || '',
        limitations_text: draft.limitations_text || '',
      });
      setGenProgress('');
    } catch (err) {
      setGenError(err.message || 'שגיאה ביצירת טיוטה');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!existingDraft) return;
    if (existingDraft.draft_status === 'final') {
      if (!window.confirm('הדוח מסומן כסופי. שמירת שינויים תעביר את הדוח לבבדיקת מעריך. האם להמשיך?')) return;
    }
    setSaving(true);
    setSaveMessage(null);
    try {
      await updateReportDraftSections(existingDraft.id, sections);
      const updated = await getLatestDraft(id);
      setExistingDraft(updated);
      setSaveMessage({ type: 'success', text: 'השינויים נשמרו בהצלחה.' });
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveMessage({ type: 'error', text: err.message || 'שגיאה בשמירה' });
    } finally {
      setSaving(false);
    }
  };

  const handleSetStatus = async (newStatus) => {
    if (!existingDraft) return;
    if (newStatus === 'final') {
      if (!window.confirm('לסמן את הדוח כסופי? עדיין ניתן לערוך בהמשך, אך מומלץ ליצור גרסה חדשה לפני שינויים מהותיים.')) return;
    }
    setStatusUpdating(true);
    try {
      await setReportStatus(existingDraft.id, newStatus);
      const updated = await getLatestDraft(id);
      setExistingDraft(updated);
      setSaveMessage({ type: 'success', text: 'סטטוס הדוח עודכן.' });
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveMessage({ type: 'error', text: err.message || 'שגיאה בעדכון סטטוס' });
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleExportDocx = async () => {
    if (!existingDraft) return;
    setExporting('docx');
    try {
      await exportToDocx(existingDraft, assessment);
    } catch (err) {
      setSaveMessage({ type: 'error', text: err.message || 'שגיאה בייצוא DOCX' });
      setTimeout(() => setSaveMessage(null), 3000);
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = () => {
    if (!existingDraft) return;
    try {
      exportToPdf(existingDraft, assessment);
    } catch (err) {
      setSaveMessage({ type: 'error', text: err.message || 'שגיאה בייצוא PDF' });
      setTimeout(() => setSaveMessage(null), 3000);
    }
  };

  const handleCopyText = async () => {
    if (!existingDraft) return;
    setExporting('copy');
    try {
      await copyReportText(existingDraft, assessment);
      setSaveMessage({ type: 'success', text: 'טקסט הדוח הועתק ללוח.' });
      setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveMessage({ type: 'error', text: err.message || 'שגיאה בהעתקה' });
      setTimeout(() => setSaveMessage(null), 3000);
    } finally {
      setExporting(null);
    }
  };

  const handleExportHtml = () => {
    if (!existingDraft) return;
    try {
      exportToHtml(existingDraft, assessment);
    } catch (err) {
      setSaveMessage({ type: 'error', text: err.message || 'שגיאה בייצוא HTML' });
      setTimeout(() => setSaveMessage(null), 3000);
    }
  };

  const handleSectionChange = (key, value) => {
    setSections(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(`/assessments/${id}/thematic-analysis`)} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <div>
            <h1 className="text-xl font-heading font-bold text-foreground">טיוטת דוח</h1>
            <p className="text-sm text-muted-foreground font-mono">{assessment.subject_code}</p>
          </div>
        </div>
        <Button size="sm" onClick={handleGenerate} disabled={generating} className="gap-1.5">
          {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
          {generating ? (genProgress || 'יוצר טיוטה...') : 'צור טיוטת דוח'}
        </Button>
      </div>

      {/* Assessment info */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <InfoCard label="קוד נבדק" value={assessment.subject_code || '—'} />
        <InfoCard label="תאריך הערכה" value={assessment.assessment_date || '—'} />
        <InfoCard label="מטרה" value={assessment.assessment_purpose || '—'} />
        <InfoCard label="סטטוס ציונון" value={scoringFinalized ? 'ציון כמותי זמין' : (ASSESSMENT_STATUS_LABELS[assessment.status] || '—')} />
      </div>

      {/* Data readiness */}
      <div className="mb-4">
        <p className="text-xs font-semibold text-muted-foreground mb-2">מצב מוכנות נתונים</p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          <ReadinessCard label="תמות מאושרות" value={approvedCount} color="green" />
          <ReadinessCard label="תמות ערוכות" value={editedCount} color="blue" />
          <ReadinessCard label="תמות ידניות" value={manualCount} color="purple" />
          <ReadinessCard label="ממתינות לבקרה (AI)" value={pendingCount} color="amber" />
          <ReadinessCard label="נדחו" value={rejectedCount} color="red" />
        </div>
      </div>

      {/* Warnings */}
      {!hasObservations && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-800 mb-3">
          <EyeOff className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
          <span>לא הוזן מידע תצפיתי. טיוטת הדוח מתבססת על תוכן התשובות, הציינון והדפוסים הזמינים בלבד.</span>
        </div>
      )}
      {!scoringFinalized && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-800 mb-3">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
          <span>הציינון עדיין לא סופי. יש להתייחס לטיוטה כטיוטת עבודה בלבד.</span>
        </div>
      )}
      {approvedCount + editedCount + manualCount === 0 && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-800 mb-3">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
          <span>אין תמות מאושרות או ערוכות לשילוב בדוח. יש לאשר או לערוך תמות לפני יצירת טיוטת דוח מלאה.</span>
        </div>
      )}

      {genError && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-sm text-red-800 mb-3">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
          <span>{genError}</span>
        </div>
      )}

      {saveMessage && (
        <div className={`flex items-start gap-2 rounded-lg px-4 py-2.5 text-sm mb-3 ${
          saveMessage.type === 'success'
            ? 'bg-green-50 border border-green-200 text-green-800'
            : 'bg-red-50 border border-red-200 text-red-800'
        }`}>
          {saveMessage.type === 'success'
            ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-600" />
            : <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />}
          <span>{saveMessage.text}</span>
        </div>
      )}

      {/* Safety banner */}
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-sm text-blue-800 mb-4">
        <Shield className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
        <span>טיוטה זו מבוססת על ממצאים שעברו בקרה. אינה מהווה אבחנה או החלטת מיון, ומצריכה סקירה מקצועית.</span>
      </div>

      {/* Source transparency panel */}
      {existingDraft && (
        <SourceTransparencyPanel
          draft={existingDraft}
          findings={findings}
          assessment={assessment}
          quantSnapshot={quantSnapshot}
        />
      )}

      {/* Draft sections */}
      {existingDraft ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <p className="text-sm font-semibold text-foreground">גרסה {existingDraft.version_number}</p>
              <ReportStatusBadge status={existingDraft.draft_status} />
              {existingDraft.created_date && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(existingDraft.created_date).toLocaleDateString('he-IL')}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" variant="outline" onClick={() => handleSetStatus('draft')} disabled={statusUpdating || existingDraft.draft_status === 'draft'} className="gap-1.5">
                <FileText className="w-3.5 h-3.5" /> סמן כבטיוטה
              </Button>
              <Button size="sm" variant="outline" onClick={() => handleSetStatus('under_review')} disabled={statusUpdating || existingDraft.draft_status === 'under_review'} className="gap-1.5">
                <Eye className="w-3.5 h-3.5" /> סמן בבדיקת מעריך
              </Button>
              <Button size="sm" variant="outline" onClick={() => handleSetStatus('final')} disabled={statusUpdating || existingDraft.draft_status === 'final'} className="gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> סמן כדוח סופי
              </Button>
              <Button size="sm" variant="default" onClick={handleSave} disabled={saving} className="gap-1.5">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                שמור שינויים בטיוטה
              </Button>
            </div>
          </div>

          {/* Export buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={handleExportDocx} disabled={exporting === 'docx'} className="gap-1.5">
              {exporting === 'docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
              ייצא ל-DOCX
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportPdf} className="gap-1.5">
              <Printer className="w-3.5 h-3.5" />
              ייצא ל-PDF / הדפסה
            </Button>
            <Button size="sm" variant="outline" onClick={handleCopyText} disabled={exporting === 'copy'} className="gap-1.5">
              {exporting === 'copy' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
              העתק טקסט דוח
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportHtml} className="gap-1.5">
              <FileCode className="w-3.5 h-3.5" />
              ייצא כ-HTML
            </Button>
          </div>

          {SECTION_FIELDS.map(field => (
            <SectionEditor
              key={field.key}
              label={field.label}
              value={sections[field.key]}
              onChange={(val) => handleSectionChange(field.key, val)}
              rows={field.rows}
            />
          ))}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg p-8 text-center">
          <BookOpen className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
          <p className="text-sm text-muted-foreground mb-4">טרם נוצרה טיוטת דוח. לחץ על "צור טיוטת דוח" להפקת טיוטה ראשונית.</p>
          <p className="text-xs text-muted-foreground">לאחר יצירת טיוטה יהיו זמינים ייצוא ל-PDF / הדפסה, ייצוא ל-DOCX, העתקת טקסט וייצוא HTML.</p>
        </div>
      )}
    </div>
  );
}

function InfoCard({ label, value }) {
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2">
      <p className="text-[10px] text-muted-foreground mb-0.5">{label}</p>
      <p className="text-sm font-bold text-foreground truncate">{value}</p>
    </div>
  );
}

const READINESS_COLORS = {
  green: 'border-green-300 text-green-700',
  blue: 'border-blue-300 text-blue-700',
  purple: 'border-purple-300 text-purple-700',
  amber: 'border-amber-300 text-amber-700',
  red: 'border-red-300 text-red-700',
};

function ReadinessCard({ label, value, color }) {
  return (
    <div className={`bg-card border rounded-lg px-3 py-2 ${READINESS_COLORS[color] || 'border-border'}`}>
      <p className="text-[10px] text-muted-foreground mb-0.5">{label}</p>
      <p className="text-lg font-bold">{value}</p>
    </div>
  );
}

function SectionEditor({ label, value, onChange, rows = 6 }) {
  return (
    <div>
      <label className="text-sm font-semibold text-foreground mb-1 block">{label}</label>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        className="w-full text-sm leading-relaxed"
      />
    </div>
  );
}

const STATUS_LABELS = {
  draft: 'טיוטה',
  under_review: 'בבדיקת מעריך',
  final: 'סופי',
};

const STATUS_COLORS = {
  draft: 'bg-blue-100 text-blue-800 border-blue-300',
  under_review: 'bg-amber-100 text-amber-800 border-amber-300',
  final: 'bg-green-100 text-green-800 border-green-300',
};

function ReportStatusBadge({ status }) {
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full border font-semibold ${STATUS_COLORS[status] || STATUS_COLORS.draft}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

const ADMIN_MODE_LABELS = {
  examiner_present: 'בוחן נוכח',
  online_self_administered: 'השלמה עצמית מקוונת',
  unknown: 'לא ידוע',
};

const FINDING_STATUS_LABELS = {
  approved: 'מאושר',
  edited: 'נערך',
  manually_added: 'ידני',
  pending_review: 'ממתין',
  rejected: 'נדחה',
};

const SOURCE_LABELS = {
  ai_suggested: 'AI',
  human_added: 'ידני',
  human_edited: 'ידני ערוך',
};

function SourceTransparencyPanel({ draft, findings, assessment, quantSnapshot }) {
  let includedIds = [];
  try { includedIds = JSON.parse(draft.approved_theme_ids || '[]'); } catch {}
  const includedThemes = findings.filter(f => includedIds.includes(f.id));
  const pendingCount = findings.filter(f => f.status === 'pending_review').length;
  const rejectedCount = findings.filter(f => f.status === 'rejected').length;
  const hasObservations = assessment?.observation_available === true;

  return (
    <div className="bg-card border border-border rounded-lg p-4 mb-4">
      <p className="text-sm font-semibold text-foreground mb-3">מקורות הדוח</p>

      <div className="mb-3">
        <p className="text-xs font-semibold text-muted-foreground mb-1.5">תמות שנכללו ({includedThemes.length})</p>
        {includedThemes.length === 0 ? (
          <p className="text-xs text-muted-foreground">—</p>
        ) : (
          <div className="space-y-1">
            {includedThemes.map(t => {
              let supporting = [];
              try { supporting = JSON.parse(t.supporting_item_numbers || '[]'); } catch {}
              return (
                <div key={t.id} className="text-xs flex flex-wrap gap-x-2 gap-y-0.5 items-center">
                  <span className="font-semibold text-foreground">{t.theme_title || t.theme_name || '—'}</span>
                  <span className="text-muted-foreground">| {FINDING_STATUS_LABELS[t.status] || t.status}</span>
                  <span className="text-muted-foreground">| {SOURCE_LABELS[t.source] || t.source}</span>
                  <span className="text-muted-foreground">| {t.theme_scope === 'cross_category' ? 'בין-קטגוריאלי' : `קטגוריה ${t.category_number}`}</span>
                  {supporting.length > 0 && <span className="text-muted-foreground font-mono">| פריטים: {supporting.join(', ')}</span>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="mb-3">
        <p className="text-xs font-semibold text-muted-foreground mb-1.5">תמות שלא נכללו</p>
        <div className="flex gap-4 text-xs">
          <span className="text-amber-700">ממתינות לבקרה: {pendingCount}</span>
          <span className="text-red-700">נדחו: {rejectedCount}</span>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-1.5">בסיס נתונים</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>פרופיל כמותי: {quantSnapshot ? 'זמין' : 'לא זמין'}</span>
          <span>תצפיות: {hasObservations ? 'זמינות' : 'לא הוזנו'}</span>
          <span>אופן העברה: {ADMIN_MODE_LABELS[assessment?.administration_mode] || 'לא ידוע'}</span>
          <span>קטגוריות 5–6: תמטיות בלבד (לא כמותיות)</span>
        </div>
      </div>
    </div>
  );
}