/**
 * Admin panel: Scoring cost and usage summary per assessment
 */
import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { AlertCircle } from 'lucide-react';

export default function ScoringCostSummary({ assessmentId }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSummary();
  }, [assessmentId]);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const routeLogs = await base44.entities.ScoringRouteLog.filter(
        { assessment_id: assessmentId },
        'item_number',
        100
      );

      const aiScorings = await base44.entities.AIScoring.filter(
        { assessment_id: assessmentId },
        'created_date',
        100
      );

      const data = {
        total_items: 0,
        deterministic_results: 0,
        approved_example_matches: 0,
        cache_hits: 0,
        ai_calls_required: 0,
        ai_calls_performed: 0,
        ai_calls_failed: 0,
        percentage_avoided: 0,
        route_breakdown: {},
      };

      routeLogs.forEach(log => {
        data.total_items++;
        if (log.route_type === 'BlankDeterministic' || log.route_type === 'DeterministicRule') {
          data.deterministic_results++;
        } else if (log.route_type === 'ExactApprovedExample') {
          data.approved_example_matches++;
        } else if (log.route_type === 'ValidatedCache') {
          data.cache_hits++;
        } else if (log.ai_call_required) {
          data.ai_calls_required++;
        }

        if (log.ai_call_performed) data.ai_calls_performed++;

        data.route_breakdown[log.route_type] = (data.route_breakdown[log.route_type] || 0) + 1;
      });

      data.ai_calls_failed = aiScorings.filter(s => s.status === 'Failed').length;
      data.percentage_avoided =
        data.total_items > 0
          ? Math.round(((data.deterministic_results + data.approved_example_matches + data.cache_hits) / data.total_items) * 100)
          : 0;

      setSummary(data);
    } catch (err) {
      console.error('Error loading cost summary:', err);
    }
    setLoading(false);
  };

  if (loading) {
    return <div className="text-muted-foreground text-sm">טוען סיכום עלויות...</div>;
  }

  if (!summary) {
    return <div className="text-destructive text-sm">שגיאה בטעינת נתוני העלויות</div>;
  }

  const chartData = [
    {
      name: 'דטרמיניסטי',
      count: summary.deterministic_results,
      fill: '#10b981',
    },
    {
      name: 'דוגמה מאושרת',
      count: summary.approved_example_matches,
      fill: '#3b82f6',
    },
    {
      name: 'מטמון',
      count: summary.cache_hits,
      fill: '#8b5cf6',
    },
    {
      name: 'AI בוצע',
      count: summary.ai_calls_performed,
      fill: '#f59e0b',
    },
    {
      name: 'AI נכשל',
      count: summary.ai_calls_failed,
      fill: '#ef4444',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-card border border-border rounded-lg px-3 py-2">
          <p className="text-xs text-muted-foreground mb-1">סך הכל פריטים</p>
          <p className="text-lg font-bold text-foreground">{summary.total_items}</p>
        </div>

        <div className="bg-green-50 border border-green-200 rounded-lg px-3 py-2">
          <p className="text-xs text-green-700 mb-1">יעילות</p>
          <p className="text-lg font-bold text-green-700">{summary.percentage_avoided}%</p>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
          <p className="text-xs text-blue-700 mb-1">דטרמיניסטי</p>
          <p className="text-lg font-bold text-blue-700">{summary.deterministic_results}</p>
        </div>

        <div className="bg-purple-50 border border-purple-200 rounded-lg px-3 py-2">
          <p className="text-xs text-purple-700 mb-1">מטמון</p>
          <p className="text-lg font-bold text-purple-700">{summary.cache_hits}</p>
        </div>

        <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
          <p className="text-xs text-orange-700 mb-1">AI בוצע</p>
          <p className="text-lg font-bold text-orange-700">{summary.ai_calls_performed}</p>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-card border border-border rounded-lg p-4">
        <h3 className="font-semibold text-foreground text-sm mb-4">התפלגות התוצאות</h3>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 12 }}
              angle={-45}
              textAnchor="end"
              height={100}
            />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip formatter={(value) => value} />
            <Bar dataKey="count" fill="#3b82f6" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Details Table */}
      <div className="bg-card border border-border rounded-lg p-4 space-y-3">
        <h3 className="font-semibold text-foreground text-sm mb-3">פרטים</h3>

        <div className="space-y-2 text-xs">
          <div className="flex justify-between items-center py-2 border-b border-border">
            <span className="text-muted-foreground">דטרמיניסטי + מאושר</span>
            <span className="font-semibold text-foreground">
              {summary.deterministic_results + summary.approved_example_matches}
            </span>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-border">
            <span className="text-muted-foreground">קריאות ל-AI נדרשות</span>
            <span className="font-semibold text-foreground">{summary.ai_calls_required}</span>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-border">
            <span className="text-muted-foreground">קריאות ל-AI בוצעו</span>
            <span className="font-semibold text-foreground text-orange-600">
              {summary.ai_calls_performed}
            </span>
          </div>

          <div className="flex justify-between items-center py-2 border-b border-border">
            <span className="text-muted-foreground">קריאות נכשלות</span>
            <span className="font-semibold text-foreground text-destructive">
              {summary.ai_calls_failed}
            </span>
          </div>

          <div className="flex justify-between items-center py-2 bg-green-50 rounded px-2">
            <span className="text-green-700 font-semibold">קריאות שהוחסכו</span>
            <span className="font-bold text-green-700">
              {summary.total_items - summary.ai_calls_performed}
            </span>
          </div>
        </div>
      </div>

      {/* Note */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-start gap-2 text-xs text-blue-700">
        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <p>
          עלות כוללת תחושב רק כאשר תורי AI פעוליים. עכשיו כוללות הן כשלים בלבד בגלל שהספק מוגבל.
        </p>
      </div>
    </div>
  );
}