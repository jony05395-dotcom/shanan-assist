/**
 * Shanan Assist — AI Provider Configuration Panel (AI-Cost-2B-Builder)
 *
 * Admin-only panel for selecting the active AI provider.
 * Options: Base44 (default), MockAI (test-only), OpenAI via Base44 Backend
 * Function, External OpenAI Proxy.
 *
 * The source of truth is the AIProviderSettings entity (global, app-wide).
 * localStorage is used only as a temporary UI cache.
 *
 * The OPENAI_API_KEY is NEVER stored in the app — only in Base44 Secrets.
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Shield, Bot, FlaskConical, Cloud, Server, ArrowLeft, AlertTriangle, CheckCircle2, Save, Loader2, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  PROVIDERS,
  PROVIDER_LABELS,
  getProviderConfig,
  getProviderAvailability,
  saveGlobalProviderConfig,
  saveConnectionTestResult,
  loadGlobalProviderConfig,
} from '@/lib/providers/providerConfig';
import { testBase44BackendConnection } from '@/lib/providers/Base44OpenAIBackendProvider';
import { testOpenAIProxyConnection } from '@/lib/providers/ExternalOpenAIProxyProvider';

export default function AIProviderConfig() {
  const navigate = useNavigate();
  const initialConfig = getProviderConfig();

  const [selectedProvider, setSelectedProvider] = useState(initialConfig.provider);
  const [proxyUrl, setProxyUrl] = useState(initialConfig.openai_proxy_url || '');
  const [backendEnabled, setBackendEnabled] = useState(initialConfig.base44_backend_function_enabled || false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [user, setUser] = useState(null);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    loadGlobalProviderConfig().then(() => {
      const cfg = getProviderConfig();
      setSelectedProvider(cfg.provider);
      setProxyUrl(cfg.openai_proxy_url || '');
      setBackendEnabled(cfg.base44_backend_function_enabled || false);
    }).catch(() => {});
  }, []);

  const externalConfigured = proxyUrl && proxyUrl.startsWith('http');
  const isExternal = selectedProvider === PROVIDERS.EXTERNAL_OPENAI_PROXY;
  const isBackend = selectedProvider === PROVIDERS.BASE44_OPENAI_BACKEND;
  const canSave = !isExternal || externalConfigured;

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      let result;
      if (isBackend) {
        result = await testBase44BackendConnection();
      } else {
        result = await testOpenAIProxyConnection(proxyUrl);
      }
      setTestResult(result);
      if (user?.id) {
        saveConnectionTestResult({
          status: result.success ? 'Success' : 'Failed',
          providerName: result.provider_name,
          modelName: result.model_name,
          usageAvailable: result.usage_returned,
        }).catch(() => {});
      }
    } catch (err) {
      setTestResult({ success: false, error: err.message || 'שגיאה לא ידועה' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (isExternal && !externalConfigured) return;
    setSaving(true);
    try {
      await saveGlobalProviderConfig({
        provider: selectedProvider,
        proxyUrl,
        backendEnabled: isBackend || backendEnabled,
        userId: user?.id,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setTestResult({ success: false, error: err.message || 'שמירה נכשלה' });
    } finally {
      setSaving(false);
    }
  };

  const providerOptions = [
    {
      value: PROVIDERS.BASE44,
      label: PROVIDER_LABELS[PROVIDERS.BASE44],
      icon: Bot,
      description: 'ספק ברירת המחדל לייצור. משתמש באינטגרציית Base44 InvokeLLM.',
      available: true,
    },
    {
      value: PROVIDERS.MOCK,
      label: PROVIDER_LABELS[PROVIDERS.MOCK],
      icon: FlaskConical,
      description: 'ספק לבדיקה בלבד. לא מבצע קריאות AI אמיתיות. מוחרג מפיילוט רשמי.',
      available: true,
    },
    {
      value: PROVIDERS.BASE44_OPENAI_BACKEND,
      label: PROVIDER_LABELS[PROVIDERS.BASE44_OPENAI_BACKEND],
      icon: Server,
      description: 'קריאה ל-OpenAI דרך פונקציית שרת מאובטחת. מפתח ה-API נשמר ב-Base44 Secrets בלבד.',
      available: true,
    },
    {
      value: PROVIDERS.EXTERNAL_OPENAI_PROXY,
      label: PROVIDER_LABELS[PROVIDERS.EXTERNAL_OPENAI_PROXY],
      icon: Cloud,
      description: 'ספק דרך פרוקסי צד-שרת חיצוני (Vercel / Render / Cloud Run).',
      available: externalConfigured,
    },
  ];

  return (
    <div className="max-w-2xl mx-auto" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/')} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <div>
            <h1 className="text-xl font-heading font-bold text-foreground">הגדרות ספק AI</h1>
            <p className="text-sm text-muted-foreground">שליטה בספק ה-AI הפעיל לציינון פריטים</p>
          </div>
        </div>
        <Shield className="w-5 h-5 text-primary" />
      </div>

      {/* Admin-only + global note */}
      <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-sm text-blue-800 mb-6">
        <Shield className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
        <span>
          הגדרות אלו חלות על כלל משתמשי האפליקציה. מפתח OpenAI אינו נשמר באפליקציה אלא רק ב-Base44 Secrets / שרת ה-Backend.
        </span>
      </div>

      {/* Provider selection */}
      <div className="space-y-3 mb-6">
        {providerOptions.map(opt => {
          const isSelected = selectedProvider === opt.value;
          const Icon = opt.icon;
          return (
            <button
              key={opt.value}
              onClick={() => setSelectedProvider(opt.value)}
              className={`w-full text-right rounded-xl border p-4 transition-all ${
                isSelected
                  ? 'border-primary bg-primary/5 shadow-md'
                  : 'border-border bg-card hover:border-primary/30'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background: isSelected
                      ? 'hsl(var(--primary) / 0.15)'
                      : 'hsl(var(--muted))',
                  }}
                >
                  <Icon className={`w-5 h-5 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-foreground">{opt.label}</span>
                    {!opt.available && opt.value === PROVIDERS.EXTERNAL_OPENAI_PROXY && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/30">
                        מושבת
                      </span>
                    )}
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-primary mr-auto" />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{opt.description}</p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* External proxy URL */}
      {isExternal && (
        <div className="mb-6 space-y-3">
          <div className="rounded-lg border border-border p-4 bg-muted/30">
            <label className="text-sm font-semibold text-foreground mb-1 block">
              כתובת נקודת קצה (URL) של פרוקסי OpenAI
            </label>
            <p className="text-xs text-muted-foreground mb-3">
              כתובת ה-URL של שירות ה-backend החיצוני שישמש כפרוקסי ל-OpenAI.
              מפתח ה-API של OpenAI חייב להישמר אך ורק בשרת ה-backend ולעולם לא בקוד הקצה.
            </p>
            <Input
              value={proxyUrl}
              onChange={e => setProxyUrl(e.target.value)}
              placeholder="https://your-backend.example.com/api/shanan/openai/batch-score"
              className="text-sm"
              dir="ltr"
            />
          </div>

          {!externalConfigured && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-700">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-500" />
              <span>
                ספק OpenAI חיצוני עדיין לא הוגדר. ניתן להמשיך להשתמש במצב Base44, ב-OpenAI דרך פונקציית השרת, או בבדיקת AI מדומה.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Current availability */}
      <div className="rounded-lg border border-border p-3 mb-6 text-xs">
        <p className="text-muted-foreground mb-1">סטטוס נוכחי:</p>
        {(() => {
          const avail = getProviderAvailability(selectedProvider);
          return (
            <p className={avail.available ? 'text-green-600' : 'text-amber-600'}>
              {avail.available ? '✓ זמין' : '⚠ לא זמין'}
              {avail.reason && <span className="block mt-1 text-muted-foreground">{avail.reason}</span>}
            </p>
          );
        })()}
      </div>

      {/* Connection test (backend function or external proxy) */}
      {(isBackend || (isExternal && externalConfigured)) && (
        <div className="rounded-lg border border-border p-4 mb-6 bg-muted/30">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-foreground">בדיקת חיבור OpenAI</span>
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestConnection}
              disabled={testing}
              className="gap-1.5"
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {testing ? 'בודק...' : 'בדוק חיבור'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mb-2">
            הבדיקה שולחת בקשה סינתטית זעירה בלבד — לא נשלחים נתוני הערכה אמיתיים.
          </p>
          {testResult && (
            <div className="space-y-2 text-xs">
              {testResult.success ? (
                <div className="flex items-start gap-2 text-green-600">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span className="font-semibold">החיבור הצליח</span>
                </div>
              ) : (
                <div className="flex items-start gap-2 text-red-600">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span className="font-semibold">החיבור נכשל: {testResult.error}</span>
                </div>
              )}
              {testResult.provider_name && (
                <div className="flex justify-between text-muted-foreground">
                  <span>ספק:</span>
                  <span className="font-medium text-foreground">{testResult.provider_name}</span>
                </div>
              )}
              {testResult.model_name && (
                <div className="flex justify-between text-muted-foreground">
                  <span>מודל:</span>
                  <span className="font-medium text-foreground">{testResult.model_name}</span>
                </div>
              )}
              {testResult.success && (
                <>
                  <div className="flex justify-between text-muted-foreground">
                    <span>טוקנים הוחזרו:</span>
                    <span className="font-medium text-foreground">
                      {testResult.usage_returned ? 'כן' : 'לא זמין מספק זה'}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>אימות סכמה:</span>
                    <span className="font-medium text-foreground">
                      {testResult.schema_valid ? 'עבר' : 'נכשל'}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Save button */}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate('/')}>ביטול</Button>
        <Button
          onClick={handleSave}
          disabled={!canSave || saving}
          className="gap-1.5"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          {saving ? 'שומר...' : saved ? 'נשמר' : 'שמור הגדרות'}
        </Button>
      </div>

      {/* Privacy notice */}
      <div className="mt-8 text-xs text-muted-foreground text-center">
        מפתח OpenAI API אינו מאוחסן בקוד הקצה, בבסיס הנתונים, או ב-localStorage.
        המפתח חייב לחיות אך ורק ב-Base44 Secrets ונקרא על ידי פונקציית השרת בלבד.
      </div>
    </div>
  );
}