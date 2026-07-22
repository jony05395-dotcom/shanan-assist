/**
 * ManualThemeDialog — add or edit a manual thematic finding.
 * No AI. Saves via saveManualTheme / updateThemeStatus from the engine.
 */
import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Loader2 } from 'lucide-react';
import { saveManualTheme, updateThemeStatus } from '@/lib/thematicWorkspaceEngine';

const CATEGORY_OPTIONS = [
  { num: '1', label: 'מטרות ושאיפות' },
  { num: '2', label: 'מקורות קושי' },
  { num: '3', label: 'אסטרטגיות התמודדות' },
  { num: '4', label: 'דימוי עצמי' },
  { num: '5', label: 'דימוי הילד' },
  { num: '6', label: 'דימוי ההורה' },
];

function parseItemNumbers(str) {
  if (!str) return [];
  try { const a = JSON.parse(str); return Array.isArray(a) ? a : []; } catch { return []; }
}

function textToNumbers(text) {
  return text.split(/[,,\s]+/).map(s => s.trim()).filter(s => s.length > 0).map(Number).filter(n => !isNaN(n));
}

export default function ManualThemeDialog({ open, onClose, onSuccess, assessmentId, userId, editingTheme, defaultCategory }) {
  const isEdit = !!editingTheme;

  const [themeScope, setThemeScope] = useState('category_specific');
  const [categoryNumber, setCategoryNumber] = useState(String(defaultCategory || 1));
  const [themeTitle, setThemeTitle] = useState('');
  const [textualObservation, setTextualObservation] = useState('');
  const [themeInterpretation, setThemeInterpretation] = useState('');
  const [integrativeHypothesis, setIntegrativeHypothesis] = useState('');
  const [supportingText, setSupportingText] = useState('');
  const [contradictingText, setContradictingText] = useState('');
  const [confidence, setConfidence] = useState('Medium');
  const [evaluatorNotes, setEvaluatorNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTheme) {
      setThemeScope(editingTheme.theme_scope || 'category_specific');
      setCategoryNumber(editingTheme.category_number || String(defaultCategory || 1));
      setThemeTitle(editingTheme.theme_title || editingTheme.theme_name || '');
      setTextualObservation(editingTheme.textual_observation || editingTheme.observation_text || '');
      setThemeInterpretation(editingTheme.theme_interpretation || editingTheme.professional_hypothesis || '');
      setIntegrativeHypothesis(editingTheme.integrative_hypothesis || editingTheme.final_integrative_hypothesis || '');
      setSupportingText(parseItemNumbers(editingTheme.supporting_item_numbers).join(', '));
      setContradictingText(parseItemNumbers(editingTheme.contradicting_item_numbers).join(', '));
      setConfidence(editingTheme.confidence || 'Medium');
      setEvaluatorNotes(editingTheme.evaluator_notes || '');
    } else {
      setThemeScope('category_specific');
      setCategoryNumber(String(defaultCategory || 1));
      setThemeTitle('');
      setTextualObservation('');
      setThemeInterpretation('');
      setIntegrativeHypothesis('');
      setSupportingText('');
      setContradictingText('');
      setConfidence('Medium');
      setEvaluatorNotes('');
    }
    setFormError('');
  }, [open, editingTheme, defaultCategory]);

  const handleSave = async () => {
    if (!themeTitle.trim()) { setFormError('חובה להזין כותרת תמה.'); return; }
    if (!textualObservation.trim()) { setFormError('חובה להזין תצפית טקסטואלית.'); return; }
    if (!themeInterpretation.trim()) { setFormError('חובה להזין פרשנות תמטית.'); return; }

    const supporting = textToNumbers(supportingText);
    if (supporting.length === 0) { setFormError('חובה לציין לפחות פריט תומך אחד.'); return; }
    if (themeScope === 'category_specific' && !categoryNumber) { setFormError('חובה לבחור קטגוריה.'); return; }

    const contradicting = textToNumbers(contradictingText);

    setSaving(true);
    setFormError('');

    try {
      const data = {
        theme_scope: themeScope,
        category_number: themeScope === 'category_specific' ? String(categoryNumber) : null,
        theme_title: themeTitle.trim(),
        textual_observation: textualObservation.trim(),
        theme_interpretation: themeInterpretation.trim(),
        integrative_hypothesis: integrativeHypothesis.trim() || null,
        supporting_item_numbers: supporting,
        contradicting_item_numbers: contradicting,
        confidence,
        evaluator_notes: evaluatorNotes.trim() || null,
      };

      if (isEdit) {
        await updateThemeStatus(editingTheme.id, 'edited', userId, data);
      } else {
        await saveManualTheme(assessmentId, userId, data);
      }

      setSaving(false);
      onSuccess();
    } catch (err) {
      setSaving(false);
      setFormError(err.message || 'שגיאה בשמירה');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'עריכת תמה' : 'הוספת תמה ידנית'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">היקף התמה</label>
            <Select value={themeScope} onValueChange={setThemeScope}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="category_specific">קטגוריאלית</SelectItem>
                <SelectItem value="cross_category">בין-קטגוריאלית</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {themeScope === 'category_specific' && (
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">קטגוריה</label>
              <Select value={categoryNumber} onValueChange={setCategoryNumber}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORY_OPTIONS.map(c => <SelectItem key={c.num} value={c.num}>{c.num}. {c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">כותרת התמה *</label>
            <Input value={themeTitle} onChange={e => setThemeTitle(e.target.value)} placeholder="כותרת קצרה..." className="h-9 text-sm" />
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">תצפית טקסטואלית *</label>
            <Textarea value={textualObservation} onChange={e => setTextualObservation(e.target.value)} placeholder="מה מופיע בפועל בתשובות..." rows={3} className="text-sm" />
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">פרשנות תמטית *</label>
            <Textarea value={themeInterpretation} onChange={e => setThemeInterpretation(e.target.value)} placeholder="פרשנות מקצועית זהירה..." rows={3} className="text-sm" />
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">השערה אינטגרטיבית (אופציונלי)</label>
            <Textarea value={integrativeHypothesis} onChange={e => setIntegrativeHypothesis(e.target.value)} rows={2} className="text-sm" />
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">פריטים תומכים — מספרים מופרדים בפסיק *</label>
            <Input value={supportingText} onChange={e => setSupportingText(e.target.value)} placeholder="1, 5, 12..." className="h-9 text-sm" />
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">פריטים סותרים (אופציונלי)</label>
            <Input value={contradictingText} onChange={e => setContradictingText(e.target.value)} placeholder="3, 8..." className="h-9 text-sm" />
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">רמת ביטחון</label>
            <Select value={confidence} onValueChange={setConfidence}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="High">גבוה</SelectItem>
                <SelectItem value="Medium">בינוני</SelectItem>
                <SelectItem value="Low">נמוך</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">הערות מעריך (אופציונלי)</label>
            <Textarea value={evaluatorNotes} onChange={e => setEvaluatorNotes(e.target.value)} rows={2} className="text-sm" />
          </div>

          {formError && <p className="text-xs text-destructive">{formError}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>ביטול</Button>
          <Button size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : isEdit ? 'שמור שינויים' : 'שמור תמה'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}