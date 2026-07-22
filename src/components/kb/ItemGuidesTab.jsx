import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Plus, Edit2, Power, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import AuthorityBadge from './AuthorityBadge';
import KbRecordDialog from './KbRecordDialog';

export default function ItemGuidesTab({ records, onRefresh }) {
  const [search, setSearch] = useState('');
  const [filterAuthority, setFilterAuthority] = useState('all');
  const [expanded, setExpanded] = useState(null);
  const [dialog, setDialog] = useState(null);

  const filtered = records.filter(r => {
    const matchSearch = !search || String(r.item_number).includes(search) ||
      r.scoring_purpose?.includes(search) || r.special_notes?.includes(search);
    const matchAuth = filterAuthority === 'all' || r.source_authority === filterAuthority;
    return matchSearch && matchAuth;
  }).sort((a, b) => (a.item_number || 0) - (b.item_number || 0));

  const handleSave = async (data) => {
    if (data.id) {
      await base44.entities.ItemScoringGuide.update(data.id, data);
    } else {
      await base44.entities.ItemScoringGuide.create(data);
    }
    setDialog(null);
    onRefresh();
  };

  const toggleActive = async (r) => {
    await base44.entities.ItemScoringGuide.update(r.id, { active: !r.active });
    onRefresh();
  };

  const Section = ({ label, text }) => text ? (
    <div className="mb-2">
      <p className="text-xs font-semibold text-muted-foreground mb-0.5">{label}</p>
      <p className="text-sm text-foreground leading-relaxed">{text}</p>
    </div>
  ) : null;

  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <div className="relative flex-1 min-w-40">
          <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="חיפוש לפי מספר פריט..." className="pr-9 text-sm" />
        </div>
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
          <Plus className="w-4 h-4" />מדריך חדש
        </Button>
      </div>

      <div className="space-y-2">
        {filtered.length === 0 && (
          <div className="text-center text-muted-foreground py-10 text-sm bg-card border border-border rounded-lg">לא נמצאו מדריכים</div>
        )}
        {filtered.map(r => (
          <div key={r.id} className={`bg-card border border-border rounded-lg overflow-hidden ${!r.active ? 'opacity-50' : ''}`}>
            <div
              className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/20"
              onClick={() => setExpanded(expanded === r.id ? null : r.id)}
            >
              <span className="font-mono text-sm font-bold text-primary w-10 flex-shrink-0">#{r.item_number}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground line-clamp-1">{r.scoring_purpose || 'ללא תיאור'}</p>
              </div>
              <AuthorityBadge authority={r.source_authority} />
              <span className={`text-xs ${r.active ? 'text-green-700' : 'text-muted-foreground'}`}>{r.active ? 'פעיל' : 'לא פעיל'}</span>
              <div className="flex gap-1.5">
                <button onClick={e => { e.stopPropagation(); setDialog(r); }} className="text-muted-foreground hover:text-primary">
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button onClick={e => { e.stopPropagation(); toggleActive(r); }} className={`hover:text-primary ${r.active ? 'text-muted-foreground' : 'text-amber-500'}`}>
                  <Power className="w-3.5 h-3.5" />
                </button>
              </div>
              {expanded === r.id ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
            </div>
            {expanded === r.id && (
              <div className="px-4 pb-4 pt-2 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                <Section label="הנחיות לציון חיובי" text={r.positive_guidance} />
                <Section label="הנחיות לציון שלילי" text={r.negative_guidance} />
                <Section label="הנחיות לדחייה" text={r.rejection_guidance} />
                <Section label="מקרים דו-משמעיים" text={r.ambiguity_notes} />
                {r.special_notes && <div className="sm:col-span-2"><Section label="הערות מיוחדות" text={r.special_notes} /></div>}
              </div>
            )}
          </div>
        ))}
      </div>

      {dialog !== null && (
        <KbRecordDialog
          entityType="ItemScoringGuide"
          record={dialog.id ? dialog : null}
          onSave={handleSave}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}