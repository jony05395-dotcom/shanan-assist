import { useState, useEffect } from 'react';
import { X, Save, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

const AUTHORITY_OPTIONS = [
  { value: 'LecturerCorrection', label: 'תיקון מרצה' },
  { value: 'CourseSlides', label: 'שקפי הקורס' },
  { value: 'ValidationGuide', label: 'מדריך ולידציה' },
  { value: 'VerifiedProfessionalSource', label: 'מקור מוסמך' },
];

const AUTHORITY_EXAMPLE_OPTIONS = [
  { value: 'LecturerCorrected', label: 'תיקון מרצה' },
  { value: 'CourseManual', label: 'מדריך הקורס' },
  { value: 'ValidationGuide', label: 'מדריך ולידציה' },
  { value: 'VerifiedExample', label: 'דוגמה מאומתת' },
  { value: 'AmbiguousExample', label: 'דוגמה דו-משמעית' },
  { value: 'ExcludedExample', label: 'דוגמה מוחרגת' },
];

function Field({ label, required, children }) {
  return (
    <div>
      <label className="block text-xs font-medium text-muted-foreground mb-1">
        {label}{required && <span className="text-red-500 mr-1">*</span>}
      </label>
      {children}
    </div>
  );
}

// ── ScoringRule form ──────────────────────────────────────────────────────────
function ScoringRuleForm({ data, onChange }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="קוד כלל" required>
          <Input value={data.rule_code || ''} onChange={e => onChange('rule_code', e.target.value)} />
        </Field>
        <Field label="סוג כלל" required>
          <Select value={data.rule_type || ''} onValueChange={v => onChange('rule_type', v)}>
            <SelectTrigger><SelectValue placeholder="בחר" /></SelectTrigger>
            <SelectContent>
              {['Category','FocusCode','Rejection','Unscorable','Pathology','Safety'].map(t => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="כותרת" required>
          <Input value={data.title || ''} onChange={e => onChange('title', e.target.value)} />
        </Field>
        <Field label="מספר קטגוריה">
          <Input type="number" value={data.category_number || ''} onChange={e => onChange('category_number', e.target.value ? Number(e.target.value) : null)} />
        </Field>
      </div>
      <Field label="הגדרה" required>
        <Textarea rows={3} value={data.definition || ''} onChange={e => onChange('definition', e.target.value)} />
      </Field>
      <Field label="קריטריונים חיוביים">
        <Textarea rows={2} value={data.positive_criteria || ''} onChange={e => onChange('positive_criteria', e.target.value)} />
      </Field>
      <Field label="קריטריונים שליליים">
        <Textarea rows={2} value={data.negative_criteria || ''} onChange={e => onChange('negative_criteria', e.target.value)} />
      </Field>
      <Field label="חריגים">
        <Textarea rows={2} value={data.exclusions || ''} onChange={e => onChange('exclusions', e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="סמכות מקור">
          <Select value={data.source_authority || ''} onValueChange={v => onChange('source_authority', v)}>
            <SelectTrigger><SelectValue placeholder="בחר" /></SelectTrigger>
            <SelectContent>{AUTHORITY_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="הפניה למקור">
          <Input value={data.source_reference || ''} onChange={e => onChange('source_reference', e.target.value)} />
        </Field>
      </div>
    </div>
  );
}

// ── ItemScoringGuide form ─────────────────────────────────────────────────────
function ItemGuideForm({ data, onChange }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="מספר פריט" required>
          <Input type="number" min={1} max={65} value={data.item_number || ''} onChange={e => onChange('item_number', e.target.value ? Number(e.target.value) : null)} />
        </Field>
        <Field label="מספר קטגוריה">
          <Input type="number" value={data.category_number || ''} onChange={e => onChange('category_number', e.target.value ? Number(e.target.value) : null)} />
        </Field>
      </div>
      <Field label="מטרת הציינון">
        <Textarea rows={2} value={data.scoring_purpose || ''} onChange={e => onChange('scoring_purpose', e.target.value)} />
      </Field>
      <Field label="הנחיות לציון חיובי">
        <Textarea rows={2} value={data.positive_guidance || ''} onChange={e => onChange('positive_guidance', e.target.value)} />
      </Field>
      <Field label="הנחיות לציון שלילי">
        <Textarea rows={2} value={data.negative_guidance || ''} onChange={e => onChange('negative_guidance', e.target.value)} />
      </Field>
      <Field label="הנחיות לדחייה">
        <Textarea rows={2} value={data.rejection_guidance || ''} onChange={e => onChange('rejection_guidance', e.target.value)} />
      </Field>
      <Field label="הערות לגבי מקרים דו-משמעיים">
        <Textarea rows={2} value={data.ambiguity_notes || ''} onChange={e => onChange('ambiguity_notes', e.target.value)} />
      </Field>
      <Field label="הערות מיוחדות">
        <Textarea rows={2} value={data.special_notes || ''} onChange={e => onChange('special_notes', e.target.value)} />
      </Field>
      <Field label="סמכות מקור">
        <Select value={data.source_authority || ''} onValueChange={v => onChange('source_authority', v)}>
          <SelectTrigger><SelectValue placeholder="בחר" /></SelectTrigger>
          <SelectContent>{AUTHORITY_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
    </div>
  );
}

// ── ScoringExample form ───────────────────────────────────────────────────────
function ExampleForm({ data, onChange }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-3 gap-3">
        <Field label="מספר פריט" required>
          <Input type="number" min={1} max={65} value={data.item_number || ''} onChange={e => onChange('item_number', e.target.value ? Number(e.target.value) : null)} />
        </Field>
        <Field label="ציון מוצע">
          <Select value={data.proposed_score || ''} onValueChange={v => onChange('proposed_score', v)}>
            <SelectTrigger><SelectValue placeholder="בחר" /></SelectTrigger>
            <SelectContent>{['Plus','Minus','R1','R2','R3','US'].map(s => <SelectItem key={s} value={s}>{s === 'Plus' ? '+' : s === 'Minus' ? '−' : s}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="קוד פוקוס">
          <Select value={data.focus_code || ''} onValueChange={v => onChange('focus_code', v)}>
            <SelectTrigger><SelectValue placeholder="בחר" /></SelectTrigger>
            <SelectContent>{['P','O','S','NotApplicable'].map(f => <SelectItem key={f} value={f}>{f === 'NotApplicable' ? 'לא רלוונטי' : f}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="תשובה לדוגמה" required>
        <Textarea rows={2} value={data.example_response || ''} onChange={e => onChange('example_response', e.target.value)} />
      </Field>
      <Field label="הסבר">
        <Textarea rows={3} value={data.explanation || ''} onChange={e => onChange('explanation', e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="רמת סמכות">
          <Select value={data.authority_level || ''} onValueChange={v => onChange('authority_level', v)}>
            <SelectTrigger><SelectValue placeholder="בחר" /></SelectTrigger>
            <SelectContent>{AUTHORITY_EXAMPLE_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="הפניה למקור">
          <Input value={data.source_reference || ''} onChange={e => onChange('source_reference', e.target.value)} />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="approved_for_ai"
          checked={!!data.approved_for_ai}
          onChange={e => onChange('approved_for_ai', e.target.checked)}
          disabled={data.authority_level === 'AmbiguousExample' || data.authority_level === 'ExcludedExample'}
          className="rounded"
        />
        <label htmlFor="approved_for_ai" className="text-sm text-foreground">מאושר לשימוש בבינה מלאכותית</label>
        {(data.authority_level === 'AmbiguousExample' || data.authority_level === 'ExcludedExample') && (
          <span className="text-xs text-red-600">(לא ניתן לאשר דוגמאות דו-משמעיות או מוחרגות)</span>
        )}
      </div>
    </div>
  );
}

// ── SafetyRule form ───────────────────────────────────────────────────────────
function SafetyRuleForm({ data, onChange }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="קוד כלל" required>
          <Input value={data.rule_code || ''} onChange={e => onChange('rule_code', e.target.value)} />
        </Field>
        <Field label="כותרת" required>
          <Input value={data.title || ''} onChange={e => onChange('title', e.target.value)} />
        </Field>
      </div>
      <Field label="התנהגות אסורה">
        <Textarea rows={3} value={data.forbidden_behavior || ''} onChange={e => onChange('forbidden_behavior', e.target.value)} />
      </Field>
      <Field label="התנהגות נדרשת">
        <Textarea rows={3} value={data.required_behavior || ''} onChange={e => onChange('required_behavior', e.target.value)} />
      </Field>
      <Field label="דוגמה לפלט אסור">
        <Textarea rows={2} value={data.example_forbidden_output || ''} onChange={e => onChange('example_forbidden_output', e.target.value)} />
      </Field>
      <Field label="דוגמה לפלט מותר">
        <Textarea rows={2} value={data.example_allowed_output || ''} onChange={e => onChange('example_allowed_output', e.target.value)} />
      </Field>
    </div>
  );
}

// ── Main dialog ───────────────────────────────────────────────────────────────
const FORM_MAP = {
  ScoringRule: ScoringRuleForm,
  ItemScoringGuide: ItemGuideForm,
  ScoringExample: ExampleForm,
  SafetyRule: SafetyRuleForm,
};

const TITLE_MAP = {
  ScoringRule: { new: 'כלל ציינון חדש', edit: 'עריכת כלל ציינון' },
  ItemScoringGuide: { new: 'מדריך פריט חדש', edit: 'עריכת מדריך פריט' },
  ScoringExample: { new: 'דוגמה חדשה', edit: 'עריכת דוגמה' },
  SafetyRule: { new: 'כלל בטיחות חדש', edit: 'עריכת כלל בטיחות' },
};

export default function KbRecordDialog({ entityType, record, onSave, onClose }) {
  const [data, setData] = useState(record ? { ...record } : { active: true });
  const [saving, setSaving] = useState(false);

  const onChange = (field, value) => setData(prev => ({ ...prev, [field]: value }));

  const handleSave = async () => {
    setSaving(true);
    await onSave(data);
    setSaving(false);
  };

  const FormComponent = FORM_MAP[entityType];
  const titles = TITLE_MAP[entityType] || { new: 'חדש', edit: 'עריכה' };
  const title = record ? titles.edit : titles.new;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 overflow-y-auto py-8 px-4">
      <div className="bg-card rounded-xl shadow-2xl w-full max-w-2xl border border-border">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 className="text-lg font-heading font-bold text-foreground">{title}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 py-5 max-h-[70vh] overflow-y-auto">
          {FormComponent && <FormComponent data={data} onChange={onChange} />}
        </div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
          <Button variant="outline" onClick={onClose}>ביטול</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <Save className="w-4 h-4" />
            שמירה
          </Button>
        </div>
      </div>
    </div>
  );
}