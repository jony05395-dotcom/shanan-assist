/**
 * Shanan Assist — AI Provider Configuration (AI-Cost-2B-Builder)
 *
 * Controls which AI provider is active for item-scoring batch calls.
 * Default: base44 (production).
 *
 * The source of truth is the AIProviderSettings entity (global, app-wide).
 * localStorage is used only as a temporary UI cache, synced from the entity.
 *
 * The OPENAI_API_KEY is NEVER stored here, in entities, in localStorage, or in
 * any frontend state. It lives only in Base44 Secrets and is read by the
 * openaiBatchScore backend function via Deno.env.get().
 */
import { base44 } from '@/api/base44Client';

export const PROVIDERS = {
  BASE44: 'base44',
  MOCK: 'mock',
  BASE44_OPENAI_BACKEND: 'base44_openai_backend',
  EXTERNAL_OPENAI_PROXY: 'external_openai_proxy',
};

export const PROVIDER_LABELS = {
  [PROVIDERS.BASE44]: 'Base44',
  [PROVIDERS.MOCK]: 'MockAI לבדיקה',
  [PROVIDERS.BASE44_OPENAI_BACKEND]: 'OpenAI דרך Base44 Backend Function',
  [PROVIDERS.EXTERNAL_OPENAI_PROXY]: 'OpenAI Proxy חיצוני',
};

const STORAGE_KEY = 'shanan_ai_provider_config';
const SINGLETON_ID = 'default';

const DEFAULT_CONFIG = {
  provider: PROVIDERS.BASE44,
  openai_proxy_url: '',
  base44_backend_function_enabled: false,
};

// ─── LocalStorage cache (temporary UI state) ─────────────────────────────────

export function getProviderConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function getActiveProvider() {
  return getProviderConfig().provider || PROVIDERS.BASE44;
}

export function setActiveProvider(provider) {
  const config = getProviderConfig();
  config.provider = provider;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function setOpenAIProxyUrl(url) {
  const config = getProviderConfig();
  config.openai_proxy_url = url || '';
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function setBase44BackendEnabled(enabled) {
  const config = getProviderConfig();
  config.base44_backend_function_enabled = !!enabled;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

// ─── Global entity config (source of truth) ──────────────────────────────────

/**
 * loadGlobalProviderConfig — fetches the global AIProviderSettings entity
 * and syncs it into the localStorage cache. Call on app load.
 * Falls back silently to existing localStorage if the entity is unreachable.
 */
export async function loadGlobalProviderConfig() {
  try {
    const records = await base44.entities.AIProviderSettings.filter(
      { singleton_id: SINGLETON_ID }, '-updated_date', 1
    );
    if (records.length > 0) {
      const s = records[0];
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        provider: s.active_provider || PROVIDERS.BASE44,
        openai_proxy_url: s.external_proxy_url || '',
        base44_backend_function_enabled: s.base44_backend_function_enabled || false,
      }));
    }
  } catch {
    // Entity not yet created or not accessible — use localStorage defaults
  }
}

/**
 * saveGlobalProviderConfig — writes the config to the AIProviderSettings
 * entity (source of truth) and updates the localStorage cache.
 * Admin-only: caller must verify user.role === 'admin'.
 */
export async function saveGlobalProviderConfig({ provider, proxyUrl, backendEnabled, userId }) {
  const data = {
    singleton_id: SINGLETON_ID,
    active_provider: provider || PROVIDERS.BASE44,
    external_proxy_url: proxyUrl || '',
    base44_backend_function_enabled: !!backendEnabled,
    provider_display_name: PROVIDER_LABELS[provider] || provider,
    updated_at: new Date().toISOString(),
    updated_by: userId || null,
  };

  const existing = await base44.entities.AIProviderSettings.filter(
    { singleton_id: SINGLETON_ID }, '-updated_date', 1
  );

  if (existing.length > 0) {
    await base44.entities.AIProviderSettings.update(existing[0].id, data);
  } else {
    await base44.entities.AIProviderSettings.create(data);
  }

  // Sync localStorage cache
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    provider: data.active_provider,
    openai_proxy_url: data.external_proxy_url,
    base44_backend_function_enabled: data.base44_backend_function_enabled,
  }));
}

/**
 * saveConnectionTestResult — stores the last connection test result in the entity.
 * Admin-only: caller must verify user.role === 'admin'.
 */
export async function saveConnectionTestResult({ status, providerName, modelName, usageAvailable }) {
  const data = {
    last_connection_test_at: new Date().toISOString(),
    test_status: status,
    test_provider_name: providerName || null,
    test_model_name: modelName || null,
    test_usage_available: !!usageAvailable,
  };

  const existing = await base44.entities.AIProviderSettings.filter(
    { singleton_id: SINGLETON_ID }, '-updated_date', 1
  );

  if (existing.length > 0) {
    await base44.entities.AIProviderSettings.update(existing[0].id, data);
  }
}

// ─── Availability checks ─────────────────────────────────────────────────────

export function isExternalProxyConfigured() {
  const config = getProviderConfig();
  return !!(config.openai_proxy_url && config.openai_proxy_url.startsWith('http'));
}

export function isBase44BackendEnabled() {
  const config = getProviderConfig();
  return !!config.base44_backend_function_enabled;
}

export function getProviderAvailability(provider) {
  if (provider === PROVIDERS.BASE44) {
    return { available: true, reason: null };
  }
  if (provider === PROVIDERS.MOCK) {
    return { available: true, reason: null };
  }
  if (provider === PROVIDERS.BASE44_OPENAI_BACKEND) {
    // The backend function and secret are configured server-side.
    // If the secret is missing, the function returns a clear error.
    return { available: true, reason: null };
  }
  if (provider === PROVIDERS.EXTERNAL_OPENAI_PROXY) {
    const configured = isExternalProxyConfigured();
    return {
      available: configured,
      reason: configured
        ? null
        : 'ספק OpenAI חיצוני עדיין לא הוגדר. ניתן להמשיך להשתמש במצב Base44, ב-OpenAI דרך פונקציית השרת, או בבדיקת AI מדומה.',
    };
  }
  return { available: false, reason: `ספק לא מוכר: ${provider}` };
}

export const EXTERNAL_PROXY_NOT_CONFIGURED_MESSAGE =
  'ספק OpenAI חיצוני עדיין לא הוגדר. ניתן להמשיך להשתמש במצב Base44, ב-OpenAI דרך פונקציית השרת, או בבדיקת AI מדומה.';