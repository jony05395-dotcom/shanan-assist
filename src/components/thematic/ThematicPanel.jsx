/**
 * Single category thematic panel
 * Allows creating/editing themes for one category
 */
import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, Trash2, Plus, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { validateThematicFinding, validateCrossCategoryTheme } from './ValidationEngine';
import { THEMATIC_CATEGORY_LABELS, CATEGORY_LABELS } from '@/lib/categoryLabels';

const getCategoryLabel = (categoryNum) => {
  if (categoryNum === 'CrossCategory') return 'תמות בין-קטגוריאליות';
  return THEMATIC_CATEGORY_LABELS[categoryNum] || '';
};

export default function ThematicPanel({ categoryNum, items, allThemes, assessmentId, user, onRefresh }) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    theme_name: '',
    observation_text: '',
    professional_hypothesis: '',
    alternative_explanation: '',
    supporting_item_numbers: '[]',
    counterevidence_item_numbers: '[]',
    confidence: 'Medium',
  });

  const [selectedSupport, setSelectedSupport] = useState(new Set());
  const [selectedCounter, setSelectedCounter] = useState(new Set());
  const [errors, setErrors] = useState([]);

  const categoryThemes = allThemes.filter(t => String(t.category_number) === String(categoryNum));

  const handleSave = async () => {
    const findingData = {
      assessment_id: assessmentId,
      category_number: String(categoryNum),
      theme_name: formData.theme_name,
      observation_text: formData.observation_text,
      professional_hypothesis: formData.professional_hypothesis || null,
      alternative_explanation: formData.alternative_explanation || null,
      supporting_item_numbers: JSON.stringify(Array.from(selectedSupport)),
      counterevidence_item_numbers: JSON.stringify(Array.from(selectedCounter)),
      confidence: formData.confidence,
      source_type: 'Human',
      review_status: 'Draft',
    };

    let { valid, errors: valErrors } = validateThematicFinding(findingData);

    // Extra validation for cross-category themes
    if (valid && categoryNum === 'CrossCategory') {
      const supportingItems = items.filter(it => Array.from(selectedSupport).includes(it.item_number));
      const crossVal = validateCrossCategoryTheme(findingData, supportingItems);
      valid = crossVal.valid;
      valErrors = [...valErrors, ...crossVal.errors];
    }

    if (!valid) {
      setErrors(valErrors);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await base44.entities.ThematicFinding.update(editingId, findingData);
      } else {
        await base44.entities.ThematicFinding.create(findingData);
      }
      setShowForm(false);
      setEditingId(null);
      setFormData({
        theme_name: '',
        observation_text: '',
        professional_hypothesis: '',
        alternative_explanation: '',
        supporting_item_numbers: '[]',
        counterevidence_item_numbers: '[]',
        confidence: 'Medium',
      });
      setSelectedSupport(new Set());
      setSelectedCounter(new Set());
      setErrors([]);
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (confirm('האם אתה בטוח?')) {
      await base44.entities.ThematicFinding.delete(id);
      onRefresh();
    }
  };

  const handleEdit = (theme) => {
    setEditingId(theme.id);
    setFormData({
      theme_name: theme.theme_name,
      observation_text: theme.observation_text,
      professional_hypothesis: theme.professional_hypothesis || '',
      alternative_explanation: theme.alternative_explanation || '',
      supporting_item_numbers: theme.supporting_item_numbers,
      counterevidence_item_numbers: theme.counterevidence_item_numbers,
      confidence: theme.confidence,
    });
    try {
      setSelectedSupport(new Set(JSON.parse(theme.supporting_item_numbers || '[]')));
      setSelectedCounter(new Set(JSON.parse(theme.counterevidence_item_numbers || '[]')));
    } catch {
      setSelectedSupport(new Set());
      setSelectedCounter(new Set());
    }
    setShowForm(true);
  };

  return (
    <div className="border border-border rounded-lg overflow-hidden bg-card mb-4">
      {/* Header */}
      <div className="bg-muted/30 px-4 py-3 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">
          {getCategoryLabel(categoryNum)}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">{categoryThemes.length} תמות</p>
      </div>

      {/* Content */}
      <div className="p-4">
        {categoryThemes.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-2">אין תמות בקטגוריה זו</p>
        ) : (
          <div className="space-y-2 mb-4">
            {categoryThemes.map(theme => (
              <div key={theme.id} className="border border-border rounded p-2 bg-muted/20">
                <div
                  className="flex items-start justify-between cursor-pointer"
                  onClick={() => setExpanded(prev => ({ ...prev, [theme.id]: !prev[theme.id] }))}
                >
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">{theme.theme_name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {JSON.parse(theme.supporting_item_numbers || '[]').length} פריטים תומכים
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className={`text-[10px] px-2 py-0.5 rounded ${
                      theme.review_status === 'Approved' ? 'bg-green-100 text-green-700' :
                      theme.review_status === 'Rejected' ? 'bg-red-100 text-red-700' :
                      'bg-amber-100 text-amber-700'
                    }`}>
                      {theme.review_status === 'Draft' ? 'טיוטה' : theme.review_status === 'Approved' ? 'אושר' : 'דחוי'}
                    </span>
                    {expanded[theme.id] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </div>

                {expanded[theme.id] && (
                  <div className="mt-3 border-t border-border pt-3 space-y-2">
                    <Field label="תצפית מבוססת טקסט" value={theme.observation_text} />
                    {theme.professional_hypothesis && <Field label="השערה מקצועית" value={theme.professional_hypothesis} />}
                    {theme.alternative_explanation && <Field label="הסבר חלופי" value={theme.alternative_explanation} />}
                    <Field label="רמת ביטחון" value={theme.confidence} />
                    <div className="text-xs text-muted-foreground">
                      <span>פריטים תומכים: {JSON.parse(theme.supporting_item_numbers || '[]').join(', ')}</span>
                    </div>
                    <div className="flex gap-1 mt-2">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleEdit(theme)}>ערוך</Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs text-destructive border-destructive/30" onClick={() => handleDelete(theme.id)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {!showForm && (
          <Button size="sm" variant="outline" className="w-full h-8 text-xs gap-1" onClick={() => setShowForm(true)}>
            <Plus className="w-3 h-3" />
            הוסף תמה
          </Button>
        )}

        {showForm && (
          <div className="border border-border rounded p-3 bg-muted/10 space-y-2 mt-4">
            {errors.length > 0 && (
              <div className="bg-destructive/10 border border-destructive/30 rounded p-2">
                {errors.map((err, i) => (
                  <div key={i} className="flex gap-2 text-xs text-destructive">
                    <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-0.5" />
                    {err}
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="text-xs text-muted-foreground block mb-1">שם התמה *</label>
              <input
                className="w-full h-8 px-2 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.theme_name}
                onChange={e => setFormData({ ...formData, theme_name: e.target.value })}
                placeholder="לדוגמה: מטרות בתחום אקדמי"
              />
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">תצפית מבוססת טקסט *</label>
              <textarea
                className="w-full h-16 px-2 py-1 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.observation_text}
                onChange={e => setFormData({ ...formData, observation_text: e.target.value })}
                placeholder="תיאור מדויק המבוסס על תוכן התשובות"
              />
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">השערה מקצועית</label>
              <textarea
                className="w-full h-12 px-2 py-1 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.professional_hypothesis}
                onChange={e => setFormData({ ...formData, professional_hypothesis: e.target.value })}
                placeholder="פירוש או הסבר מקצועי"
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

            <div>
              <label className="text-xs text-muted-foreground block mb-1">בחר פריטים תומכים *</label>
              <div className="grid grid-cols-3 gap-1 max-h-24 overflow-y-auto border border-border rounded p-2 bg-card">
                {items.map(item => (
                  <label key={item.id} className="flex items-center gap-1 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedSupport.has(item.item_number)}
                      onChange={e => {
                        const newSet = new Set(selectedSupport);
                        if (e.target.checked) {
                          newSet.add(item.item_number);
                        } else {
                          newSet.delete(item.item_number);
                        }
                        setSelectedSupport(newSet);
                      }}
                    />
                    {item.item_number}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">רמת ביטחון</label>
              <select
                className="w-full h-8 px-2 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={formData.confidence}
                onChange={e => setFormData({ ...formData, confidence: e.target.value })}
              >
                <option value="High">גבוה</option>
                <option value="Medium">בינוני</option>
                <option value="Low">נמוך</option>
              </select>
            </div>

            <div className="flex gap-1">
              <Button size="sm" className="h-8 text-xs" onClick={handleSave} disabled={saving}>
                {editingId ? 'עדכן' : 'שמור'} תמה
              </Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}>
                ביטול
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({ label, value }) {
  if (!value) return null;
  return (
    <div className="text-xs">
      <p className="text-muted-foreground">{label}:</p>
      <p className="text-foreground mt-0.5">{value}</p>
    </div>
  );
}