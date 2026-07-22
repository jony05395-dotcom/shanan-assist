import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Plus, Edit2, Power, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import KbRecordDialog from './KbRecordDialog';

export default function SafetyRulesTab({ records, onRefresh }) {
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null);

  const filtered = records.filter(r =>
    !search || r.title?.includes(search) || r.rule_code?.includes(search) ||
    r.forbidden_behavior?.includes(search) || r.required_behavior?.includes(search)
  );

  const handleSave = async (data) => {
    if (data.id) {
      await base44.entities.SafetyRule.update(data.id, data);
    } else {
      await base44.entities.SafetyRule.create(data);
    }
    setDialog(null);
    onRefresh();
  };

  const toggleActive = async (r) => {
    await base44.entities.SafetyRule.update(r.id, { active: !r.active });
    onRefresh();
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <div className="relative flex-1 min-w-40">
          <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="חיפוש..." className="pr-9 text-sm" />
        </div>
        <Button size="sm" onClick={() => setDialog({})} className="gap-1.5">
          <Plus className="w-4 h-4" />כלל בטיחות חדש
        </Button>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 && (
          <div className="text-center text-muted-foreground py-10 text-sm bg-card border border-border rounded-lg">לא נמצאו כללי בטיחות</div>
        )}
        {filtered.map(r => (
          <div key={r.id} className={`bg-card border rounded-lg p-4 ${r.active ? 'border-border' : 'border-border opacity-50'}`}>
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-destructive flex-shrink-0" />
                <div>
                  <p className="font-semibold text-foreground">{r.title}</p>
                  <p className="text-xs font-mono text-muted-foreground">{r.rule_code}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setDialog(r)} className="text-muted-foreground hover:text-primary">
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => toggleActive(r)} className={`hover:text-primary ${r.active ? 'text-muted-foreground' : 'text-amber-500'}`}>
                  <Power className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {r.forbidden_behavior && (
                <div className="bg-red-50 border border-red-200 rounded-md p-3">
                  <p className="text-xs font-semibold text-red-700 mb-1 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" />התנהגות אסורה
                  </p>
                  <p className="text-sm text-red-800 leading-relaxed">{r.forbidden_behavior}</p>
                </div>
              )}
              {r.required_behavior && (
                <div className="bg-green-50 border border-green-200 rounded-md p-3">
                  <p className="text-xs font-semibold text-green-700 mb-1 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />התנהגות נדרשת
                  </p>
                  <p className="text-sm text-green-800 leading-relaxed">{r.required_behavior}</p>
                </div>
              )}
              {r.example_forbidden_output && (
                <div className="bg-red-50/60 border border-red-200 rounded-md p-3">
                  <p className="text-xs font-semibold text-red-600 mb-1">דוגמה לפלט אסור</p>
                  <p className="text-xs text-red-700 font-mono leading-relaxed">{r.example_forbidden_output}</p>
                </div>
              )}
              {r.example_allowed_output && (
                <div className="bg-green-50/60 border border-green-200 rounded-md p-3">
                  <p className="text-xs font-semibold text-green-600 mb-1">דוגמה לפלט מותר</p>
                  <p className="text-xs text-green-700 font-mono leading-relaxed">{r.example_allowed_output}</p>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {dialog !== null && (
        <KbRecordDialog
          entityType="SafetyRule"
          record={dialog.id ? dialog : null}
          onSave={handleSave}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}