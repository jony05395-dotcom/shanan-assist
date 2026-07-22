import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogFooter, DialogDescription
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';

const ERROR_CATEGORIES = [
  'ציון שגוי',
  'קוד פוקוס שגוי',
  'בטחון שגוי',
  'טעות הנמקה',
  'שגיאה במשוב',
  'אחר',
];

export default function PilotItemEditDialog({ item, open, onOpenChange, onSave }) {
  const [comment, setComment] = useState(item?.evaluator_comment || '');
  const [errorCat, setErrorCat] = useState(item?.error_category || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await base44.entities.PilotItemComparison.update(item.id, {
        evaluator_comment: comment,
        error_category: errorCat || null,
      });
      onSave?.();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>עריכת פריט {item?.item_number}</DialogTitle>
          <DialogDescription>
            AI: {item?.ai_score || '—'} | בן אדם: {item?.human_final_score || '—'} | הסכם: {item?.agreement_status || '—'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-foreground mb-2">קטגוריית שגיאה</label>
            <Select value={errorCat} onValueChange={setErrorCat}>
              <SelectTrigger>
                <SelectValue placeholder="בחר קטגוריה..." />
              </SelectTrigger>
              <SelectContent>
                {ERROR_CATEGORIES.map(cat => (
                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-2">הערה מעריך</label>
            <Textarea
              value={comment}
              onChange={e => setComment(e.target.value)}
              placeholder="הוסף הערה..."
              className="h-24"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>ביטול</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-1.5">
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            שמור
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}