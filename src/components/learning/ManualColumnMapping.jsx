/**
 * Manual Column Mapping — fallback when automatic detection fails.
 * Allows the user to manually select which column maps to which field.
 * Re-runs normalization on the selected columns.
 */
import { useState } from 'react';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { reparseWithManualMapping } from '@/lib/learningProtocolParser';

const FIELD_LABELS = [
  { key: 'item_number', label: 'מספר פריט', required: true },
  { key: 'category_number', label: 'קטגוריה' },
  { key: 'response_text', label: 'תשובה', required: true },
  { key: 'human_score', label: 'ציון אדם' },
  { key: 'focus_code', label: 'קוד פוקוס' },
  { key: 'pathology_flag', label: 'דגל פתולוגיה' },
  { key: 'reasoning', label: 'נימוק/הערות' },
];

export default function ManualColumnMapping({ parseResult, onReparse }) {
  const headerRow = parseResult?.rawHeaderRow || [];
  const dataRows = parseResult?.rawDataRows || [];
  const [mapping, setMapping] = useState({});
  const [applying, setApplying] = useState(false);

  // Build column options from the header row
  const columnOptions = headerRow.map((h, i) => ({
    value: i,
    label: h ? `${String(h).substring(0, 30)} (עמודה ${i + 1})` : `(עמודה ${i + 1})`,
  }));

  const handleSelect = (field, value) => {
    setMapping((prev) => ({ ...prev, [field]: value === '' ? null : Number(value) }));
  };

  const handleApply = async () => {
    if (mapping.item_number == null || mapping.item_number < 0) return;
    if (mapping.response_text == null || mapping.response_text < 0) return;
    setApplying(true);
    try {
      const result = reparseWithManualMapping(headerRow, dataRows, mapping);
      onReparse(result);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 space-y-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-amber-900 text-sm">נדרש אישור מיפוי עמודות</p>
          <p className="text-xs text-amber-800 mt-1">
            הזיהוי האוטומטי לא הצליח למפות את כל העמודות כראוי. בחר ידנית את העמודות הנכונות ולאחר מכן אשר את המיפוי.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {FIELD_LABELS.map((field) => (
          <div key={field.key}>
            <label className="text-xs font-medium text-amber-900 block mb-1">
              {field.label}
              {field.required && <span className="text-red-600 mr-1">*</span>}
            </label>
            <select
              value={mapping[field.key] ?? ''}
              onChange={(e) => handleSelect(field.key, e.target.value)}
              className="w-full text-sm border border-amber-300 rounded px-2 py-1.5 bg-white"
            >
              <option value="">— לא ממופה —</option>
              {columnOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button
          size="sm"
          onClick={handleApply}
          disabled={applying || mapping.item_number == null || mapping.response_text == null}
          className="gap-1.5"
        >
          {applying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          אישור מיפוי ונרמול מחדש
        </Button>
      </div>
    </div>
  );
}
