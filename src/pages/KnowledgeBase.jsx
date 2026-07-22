import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { BookOpen, Loader2, Lock } from 'lucide-react';
import LinkKbToItemsButton from '@/components/kb/LinkKbToItemsButton';
import ScoringRulesTab from '@/components/kb/ScoringRulesTab';
import ItemGuidesTab from '@/components/kb/ItemGuidesTab';
import ScoringExamplesTab from '@/components/kb/ScoringExamplesTab';
import SafetyRulesTab from '@/components/kb/SafetyRulesTab';

const TABS = [
  { key: 'rules',    label: 'כללים כלליים' },
  { key: 'guides',   label: 'מדריכי פריטים' },
  { key: 'examples', label: 'דוגמאות ציינון' },
  { key: 'safety',   label: 'כללי בטיחות' },
];

export default function KnowledgeBase() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('rules');
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [data, setData] = useState({
    rules: [], guides: [], examples: [], safety: [],
  });

  useEffect(() => {
    const init = async () => {
      const user = await base44.auth.me();
      if (user?.role !== 'admin') {
        setIsAdmin(false);
        setLoading(false);
        return;
      }
      setIsAdmin(true);
      await loadAll();
    };
    init();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    const [rules, guides, examples, safety] = await Promise.all([
      base44.entities.ScoringRule.list('-created_date', 200),
      base44.entities.ItemScoringGuide.list('item_number', 200),
      base44.entities.ScoringExample.list('item_number', 500),
      base44.entities.SafetyRule.list('-created_date', 100),
    ]);
    setData({ rules, guides, examples, safety });
    setLoading(false);
  };

  const refreshTab = async (key) => {
    if (key === 'rules') {
      const rules = await base44.entities.ScoringRule.list('-created_date', 200);
      setData(prev => ({ ...prev, rules }));
    } else if (key === 'guides') {
      const guides = await base44.entities.ItemScoringGuide.list('item_number', 200);
      setData(prev => ({ ...prev, guides }));
    } else if (key === 'examples') {
      const examples = await base44.entities.ScoringExample.list('item_number', 500);
      setData(prev => ({ ...prev, examples }));
    } else if (key === 'safety') {
      const safety = await base44.entities.SafetyRule.list('-created_date', 100);
      setData(prev => ({ ...prev, safety }));
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto text-center py-20">
        <Lock className="w-10 h-10 text-muted-foreground mx-auto mb-4" />
        <h2 className="text-xl font-heading font-bold text-foreground mb-2">גישה מוגבלת</h2>
        <p className="text-muted-foreground text-sm">דף זה זמין למנהלי מערכת בלבד.</p>
      </div>
    );
  }

  const counts = {
    rules: data.rules.length,
    guides: data.guides.length,
    examples: data.examples.length,
    safety: data.safety.length,
  };

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <BookOpen className="w-7 h-7 text-primary flex-shrink-0" />
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground">בסיס הידע המקצועי</h1>
          <p className="text-sm text-muted-foreground">כללי ציינון, מדריכי פריטים, דוגמאות מאושרות וכללי בטיחות</p>
        </div>
      </div>

      {/* Maintenance */}
      <LinkKbToItemsButton onDone={loadAll} />

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`bg-card border rounded-lg p-3 text-center transition-all hover:border-primary/50 ${tab === t.key ? 'border-primary ring-1 ring-primary/20' : 'border-border'}`}
          >
            <p className={`text-2xl font-bold ${tab === t.key ? 'text-primary' : 'text-foreground'}`}>{counts[t.key]}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{t.label}</p>
          </button>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border mb-5 overflow-x-auto">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              tab === t.key
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
            <span className="mr-2 text-xs text-muted-foreground">({counts[t.key]})</span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'rules' && (
        <ScoringRulesTab records={data.rules} onRefresh={() => refreshTab('rules')} />
      )}
      {tab === 'guides' && (
        <ItemGuidesTab records={data.guides} onRefresh={() => refreshTab('guides')} />
      )}
      {tab === 'examples' && (
        <ScoringExamplesTab records={data.examples} onRefresh={() => refreshTab('examples')} />
      )}
      {tab === 'safety' && (
        <SafetyRulesTab records={data.safety} onRefresh={() => refreshTab('safety')} />
      )}
    </div>
  );
}