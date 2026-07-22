import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Plus, Edit2, Power, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import AuthorityBadge from './AuthorityBadge';
import KbRecordDialog from './KbRecordDialog';

const RULE_TYPE_LABELS = {
  Category: 'קטגוריה', FocusCode: 'קוד פוקוס', Rejection: 'דחייה',
  Unscorable: 'לא ניתן לציינון', Pathology: 'פתולוגיה', Safety: 'בטיחות',
};

export default function ScoringRulesTab({ records, onRefresh }) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterAuthority, setFilterAuthority] = useState('all');
  const [dialog, setDialog] = useState(null); // null | { record? }

  const filtered = records.filter(r => {
    const matchSearch = !search ||
      r.title?.includes(search) || r.rule_code?.includes(search) || r.definition?.includes(search);
    const matchType = filterType === 'all' || r.rule_type === filterType;
    const matchAuth = filterAuthority === 'all' || r.source_authority === filterAuthority;
    return matchSearch && matchType && matchAuth;
  });

  const handleSave = async (data) => {
    if (data.id) {
      await base44.entities.ScoringRule.update(data.id, data);
    } else {
      await base44.entities.ScoringRule.create(data);
    }
    setDialog(null);
    onRefresh();
  };

  const toggleActive = async (r) => {
    await base44.entities.ScoringRule.update(r.id, { active: !r.active });
    onRefresh();
  };

  return (
    <div>
      {/* Toolbar */}
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <div className="relative flex-1 min-w-40">
          <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="חיפוש..." className="pr-9 text-sm" />
        </div>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-40"><SelectValue placeholder="סוג כלל" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">כל הסוגים</SelectItem>
            {Object.entries(RULE_TYPE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterAuthority} onValueChange={setFilterAuthority}>
          <SelectTrigger className="w-44"><SelectValue placeholder="סמכות" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">כל הסמכויות</SelectItem>
            <SelectItem value="LecturerCorrection">תיקון מרצה</SelectItem>
            <SelectItem value="CourseSlides">שקפי הקורס</SelectItem>
            <SelectItem value="ValidationGuide">מדריך ולידציה</SelectItem>
            <SelectItem value="VerifiedProfessionalSource">מקור מוסמך</SelectItem>
          </SelectContent>
        </Select>
        <Button size="sm" onClick={() => setDialog({})} className="gap-1.5">
          <Plus className="w-4 h-4" />כלל חדש
        </Button>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm rtl-table">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-24">קוד</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-28">סוג</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs">כותרת</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-36">סמכות</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-16">סטטוס</th>
                <th className="px-3 py-2.5 w-20"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground text-sm">לא נמצאו כללים</td></tr>
              )}
              {filtered.map(r => (
                <tr key={r.id} className={`hover:bg-muted/20 transition-colors ${!r.active ? 'opacity-50' : ''}`}>
                  <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.rule_code}</td>
                  <td className="px-3 py-2 text-xs">{RULE_TYPE_LABELS[r.rule_type] || r.rule_type}</td>
                  <td className="px-3 py-2">
                    <p className="font-medium text-foreground">{r.title}</p>
                    {r.definition && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{r.definition}</p>}
                  </td>
                  <td className="px-3 py-2"><AuthorityBadge authority={r.source_authority} /></td>
                  <td className="px-3 py-2">
                    <span className={`text-xs font-medium ${r.active ? 'text-green-700' : 'text-muted-foreground'}`}>
                      {r.active ? 'פעיל' : 'לא פעיל'}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => setDialog(r)} className="text-muted-foreground hover:text-primary">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => toggleActive(r)} className={`hover:text-primary ${r.active ? 'text-muted-foreground' : 'text-amber-500'}`}>
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {dialog !== null && (
        <KbRecordDialog
          entityType="ScoringRule"
          record={dialog.id ? dialog : null}
          onSave={handleSave}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}