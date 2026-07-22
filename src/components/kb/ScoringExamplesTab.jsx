import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Plus, Edit2, Power, Search, Bot, BotOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import AuthorityBadge from './AuthorityBadge';
import { ScoreBadge, FocusBadge } from './ScoreBadge';
import KbRecordDialog from './KbRecordDialog';

const AUTHORITY_RANK = {
  LecturerCorrected: 0, CourseManual: 1, ValidationGuide: 2,
  VerifiedExample: 3, AmbiguousExample: 4, ExcludedExample: 5,
};

const AI_BLOCKED = ['AmbiguousExample', 'ExcludedExample'];

export default function ScoringExamplesTab({ records, onRefresh }) {
  const [search, setSearch] = useState('');
  const [filterAuthority, setFilterAuthority] = useState('all');
  const [filterScore, setFilterScore] = useState('all');
  const [filterAI, setFilterAI] = useState('all');
  const [dialog, setDialog] = useState(null);

  const filtered = records.filter(r => {
    const matchSearch = !search || String(r.item_number).includes(search) ||
      r.example_response?.includes(search) || r.explanation?.includes(search);
    const matchAuth = filterAuthority === 'all' || r.authority_level === filterAuthority;
    const matchScore = filterScore === 'all' || r.proposed_score === filterScore;
    const matchAI = filterAI === 'all' ||
      (filterAI === 'approved' && r.approved_for_ai) ||
      (filterAI === 'not_approved' && !r.approved_for_ai);
    return matchSearch && matchAuth && matchScore && matchAI;
  }).sort((a, b) => {
    if (a.item_number !== b.item_number) return (a.item_number || 0) - (b.item_number || 0);
    return (AUTHORITY_RANK[a.authority_level] ?? 9) - (AUTHORITY_RANK[b.authority_level] ?? 9);
  });

  const handleSave = async (data) => {
    // Enforce: ambiguous/excluded cannot be approved_for_ai
    if (AI_BLOCKED.includes(data.authority_level)) data.approved_for_ai = false;
    if (data.id) {
      await base44.entities.ScoringExample.update(data.id, data);
    } else {
      await base44.entities.ScoringExample.create(data);
    }
    setDialog(null);
    onRefresh();
  };

  const toggleActive = async (r) => {
    await base44.entities.ScoringExample.update(r.id, { active: !r.active });
    onRefresh();
  };

  const toggleAI = async (r) => {
    if (AI_BLOCKED.includes(r.authority_level)) return;
    await base44.entities.ScoringExample.update(r.id, { approved_for_ai: !r.approved_for_ai });
    onRefresh();
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <div className="relative flex-1 min-w-40">
          <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="חיפוש..." className="pr-9 text-sm" />
        </div>
        <Select value={filterScore} onValueChange={setFilterScore}>
          <SelectTrigger className="w-28"><SelectValue placeholder="ציון" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">כל הציונים</SelectItem>
            {['Plus','Minus','R1','R2','R3','US'].map(s => (
              <SelectItem key={s} value={s}>{s === 'Plus' ? '+' : s === 'Minus' ? '−' : s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterAuthority} onValueChange={setFilterAuthority}>
          <SelectTrigger className="w-44"><SelectValue placeholder="סמכות" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">כל הסמכויות</SelectItem>
            <SelectItem value="LecturerCorrected">תיקון מרצה</SelectItem>
            <SelectItem value="CourseManual">מדריך הקורס</SelectItem>
            <SelectItem value="ValidationGuide">מדריך ולידציה</SelectItem>
            <SelectItem value="VerifiedExample">דוגמה מאומתת</SelectItem>
            <SelectItem value="AmbiguousExample">דו-משמעית</SelectItem>
            <SelectItem value="ExcludedExample">מוחרגת</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterAI} onValueChange={setFilterAI}>
          <SelectTrigger className="w-36"><SelectValue placeholder="אישור AI" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">הכל</SelectItem>
            <SelectItem value="approved">מאושר ל-AI</SelectItem>
            <SelectItem value="not_approved">לא מאושר</SelectItem>
          </SelectContent>
        </Select>
        <Button size="sm" onClick={() => setDialog({})} className="gap-1.5">
          <Plus className="w-4 h-4" />דוגמה חדשה
        </Button>
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm rtl-table">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-14">פריט</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs">תשובה לדוגמה</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-16">ציון</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-36">סמכות</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-16">AI</th>
                <th className="px-3 py-2.5 w-20"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground text-sm">לא נמצאו דוגמאות</td></tr>
              )}
              {filtered.map(r => {
                const isBlocked = AI_BLOCKED.includes(r.authority_level);
                const rowBg = r.authority_level === 'ExcludedExample' ? 'bg-red-50/30' :
                              r.authority_level === 'AmbiguousExample' ? 'bg-amber-50/30' : '';
                return (
                  <tr key={r.id} className={`hover:bg-muted/20 transition-colors ${!r.active ? 'opacity-50' : ''} ${rowBg}`}>
                    <td className="px-3 py-2 font-mono text-sm font-medium text-primary">#{r.item_number}</td>
                    <td className="px-3 py-2">
                      <p className="text-foreground leading-snug">{r.example_response}</p>
                      {r.explanation && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{r.explanation}</p>}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1">
                        <ScoreBadge score={r.proposed_score} />
                        <FocusBadge focus={r.focus_code} />
                      </div>
                    </td>
                    <td className="px-3 py-2"><AuthorityBadge authority={r.authority_level} /></td>
                    <td className="px-3 py-2">
                      {isBlocked ? (
                        <span title="לא ניתן לאשר דוגמה זו ל-AI">
                          <BotOff className="w-4 h-4 text-red-400" />
                        </span>
                      ) : r.approved_for_ai ? (
                        <button onClick={() => toggleAI(r)} title="מאושר — לחץ להסרת אישור">
                          <Bot className="w-4 h-4 text-green-600" />
                        </button>
                      ) : (
                        <button onClick={() => toggleAI(r)} title="לא מאושר — לחץ לאישור">
                          <Bot className="w-4 h-4 text-muted-foreground/40" />
                        </button>
                      )}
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
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {dialog !== null && (
        <KbRecordDialog
          entityType="ScoringExample"
          record={dialog.id ? dialog : null}
          onSave={handleSave}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}