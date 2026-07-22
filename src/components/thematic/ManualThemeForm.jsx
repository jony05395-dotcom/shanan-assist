/**
 * Manual thematic finding entry — used as the manual fallback for the thematic
 * stage (works fully when AI is unavailable). Creates a ThematicFinding marked
 * as a professional manual addition.
 */
import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const CATEGORIES = ['1', '2', '3', '4', '5', '6', 'CrossCategory'];

export default function ManualThemeForm({ assessmentId, user, onClose, onSuccess }) {
  const [themeName, setThemeName] = useState('');
  const [category, setCategory] = useState('CrossCategory');
  const [observation, setObservation] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [confidence, setConfidence] = useState('Medium');
  const [supportingItems, setSupportingItems] = useState('');
  const [saving, setSaving] = useState(false);

  const canSave = themeName.trim() && observation.trim();

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    const itemNums = supportingItems
      .split(/[,\s]+/).map(n => parseInt(n, 10)).filter(n => !isNaN(n));
    await base44.entities.ThematicFinding.create({
      assessment_id: assessmentId,
      category_number: category,
      theme_name: themeName.trim(),
      observation_text: observation.trim(),
      final_observation_text: observation.trim(),
      final_theme_text: themeName.trim(),
      theme_text: themeName.trim(),
      integrative_hypothesis: hypothesis.trim(),
      final_integrative_hypothesis: hypothesis.trim(),
      professional_hypothesis: hypothesis.trim(),
      confidence,
      final_confidence: confidence,
      supporting_item_numbers: JSON.stringify(itemNums),
      source_type: 'ProfessionalManual',
      review_status: 'ManuallyAdded',
      reviewed_by_user_id: user?.id,
      reviewed_at: new Date().toISOString(),
      approved_by: user?.id,
      approved_at: new Date().toISOString(),
      audit_notes: `נוספה ידנית ב-${new Date().toLocaleString('he-IL')}`,
    });
    setSaving(false);
    onSuccess?.();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">הוספת תמה ידנית</h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">שם התמה *</label>
            <input
              className="w-full h-9 px-3 rounded border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              value={themeName} onChange={e => setThemeName(e.target.value)} placeholder="כותרת תיאורית קצרה"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">קטגוריה</label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c === 'CrossCategory' ? 'בין-קטגוריאלי' : `קטגוריה ${c}`}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">רמת ביטחון</label>
              <Select value={confidence} onValueChange={setConfidence}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="High">גבוהה</SelectItem>
                  <SelectItem value="Medium">בינונית</SelectItem>
                  <SelectItem value="Low">נמוכה</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">תצפית מבוססת טקסט *</label>
            <textarea
              className="w-full h-20 px-3 py-2 rounded border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              value={observation} onChange={e => setObservation(e.target.value)} placeholder="מה מופיע בפועל בתשובות"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">השערה אינטגרטיבית</label>
            <textarea
              className="w-full h-20 px-3 py-2 rounded border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              value={hypothesis} onChange={e => setHypothesis(e.target.value)} placeholder="פרשנות מקצועית זהירה (לא אבחנה)"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">פריטים תומכים (מספרים מופרדים בפסיק)</label>
            <input
              className="w-full h-9 px-3 rounded border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              value={supportingItems} onChange={e => setSupportingItems(e.target.value)} placeholder="למשל: 3, 12, 27"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-border">
          <Button variant="outline" size="sm" onClick={onClose}>ביטול</Button>
          <Button size="sm" onClick={handleSave} disabled={!canSave || saving} className="gap-1.5">
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            שמור תמה
          </Button>
        </div>
      </div>
    </div>
  );
}