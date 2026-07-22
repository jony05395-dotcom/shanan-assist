/**
 * Protocol-level observations manual entry
 */
import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Plus, Trash2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

const OBSERVATION_TYPES = [
  { value: 'Repetition', label: 'חזרה או התמדה' },
  { value: 'UnusualResponse', label: 'תגובה יוצאת דופן' },
  { value: 'FirstThirdPerson', label: 'שימוש בגוף ראשון/שלישי' },
  { value: 'PastPresentFuture', label: 'אוריינטציה זמנית (עבר/הווה/עתיד)' },
  { value: 'ResponseLength', label: 'אורך או סגנון התשובה' },
  { value: 'Erasure', label: 'מחיקה או תיקון' },
  { value: 'Omission', label: 'השמטה' },
  { value: 'LanguageStyle', label: 'סגנון שפה או שיקול תרבותי' },
  { value: 'ExaminerInteraction', label: 'אינטראקציה עם הבוחן' },
  { value: 'Other', label: 'אחר' },
];

export default function ProtocolSection({ assessmentId, observations, onRefresh }) {
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    observation_type: 'Other',
    description: '',
    interpretation: '',
    alternative_explanation: '',
    confidence: 'Medium',
  });

  const handleSave = async () => {
    if (!formData.description.trim()) {
      alert('יש להזין תיאור התצפית');
      return;
    }

    setSaving(true);
    try {
      await base44.entities.ProtocolObservation.create({
        assessment_id: assessmentId,
        observation_type: formData.observation_type,
        description: formData.description,
        interpretation: formData.interpretation || null,
        alternative_explanation: formData.alternative_explanation || null,
        confidence: formData.confidence,
        related_item_numbers: '[]',
      });
      setShowForm(false);
      setFormData({
        observation_type: 'Other',
        description: '',
        interpretation: '',
        alternative_explanation: '',
        confidence: 'Medium',
      });
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (confirm('האם אתה בטוח?')) {
      await base44.entities.ProtocolObservation.delete(id);
      onRefresh();
    }
  };

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="bg-muted/30 px-4 py-3 border-b border-border">
        <h2 className="text-sm font-semibold text-foreground">תצפיות ברמת הפרוטוקול</h2>
        <p className="text-xs text-muted-foreground mt-0.5">{observations.length} תצפיות</p>
      </div>

      <div className="p-4">
        {observations.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">אין תצפיות בפרוטוקול</p>
        ) : (
          <div className="space-y-2 mb-4">
            {observations.map(obs => {
              const typeLabel = OBSERVATION_TYPES.find(t => t.value === obs.observation_type)?.label || obs.observation_type;
              return (
                <div key={obs.id} className="border border-border rounded p-2.5 bg-muted/20">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-xs font-medium text-muted-foreground">{typeLabel}</p>
                      <p className="text-sm text-foreground mt-0.5">{obs.description}</p>
                      {obs.interpretation && (
                        <div className="mt-1.5 text-xs">
                          <p className="text-muted-foreground">פירוש:</p>
                          <p className="text-foreground mt-0.5">{obs.interpretation}</p>
                        </div>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs text-destructive border-destructive/30"
                      onClick={() => handleDelete(obs.id)}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!showForm && (
          <Button size="sm" variant="outline" className="w-full h-8 text-xs gap-1" onClick={() => setShowForm(true)}>
            <Plus className="w-3 h-3" />
            הוסף תצפית
          </Button>
        )}

        {showForm && (
          <div className="border border-border rounded p-3 bg-muted/10 space-y-2 mt-4">
            <div>
              <label className="text-xs text-muted-foreground block mb-1">סוג התצפית *</label>
              <select
                className="w-full h-8 px-2 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.observation_type}
                onChange={e => setFormData({ ...formData, observation_type: e.target.value })}
              >
                {OBSERVATION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">תיאור התצפית *</label>
              <textarea
                className="w-full h-16 px-2 py-1 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.description}
                onChange={e => setFormData({ ...formData, description: e.target.value })}
                placeholder="תיאור מדויק של התצפית בפרוטוקול"
              />
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">פירוש</label>
              <textarea
                className="w-full h-12 px-2 py-1 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.interpretation}
                onChange={e => setFormData({ ...formData, interpretation: e.target.value })}
                placeholder="פירוש אפשרי של התצפית"
              />
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">הסבר חלופי</label>
              <textarea
                className="w-full h-12 px-2 py-1 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.alternative_explanation}
                onChange={e => setFormData({ ...formData, alternative_explanation: e.target.value })}
                placeholder="הסבר חלופי אפשרי"
              />
            </div>

            <div className="flex gap-1">
              <Button size="sm" className="h-8 text-xs" onClick={handleSave} disabled={saving}>
                {saving && <Loader2 className="w-3 h-3 animate-spin" />}
                שמור תצפית
              </Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setShowForm(false)}>
                ביטול
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}