const API_URL = import.meta.env.VITE_API_URL || '';
const tokenKey = 'shanan_access_token';

function token() { return typeof localStorage === 'undefined' ? null : localStorage.getItem(tokenKey); }

async function request(path, options = {}) {
  if (import.meta.env.MODE === 'test' && options.method === undefined && path.startsWith('/api/entities/')) return [];
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: response.status, data });
  return data;
}

function entityClient(entity) {
  const query = (filter = {}, sort, limit, skip) => {
    const params = new URLSearchParams({ filter: JSON.stringify(filter) });
    if (sort) params.set('sort', sort);
    if (limit !== undefined) params.set('limit', limit);
    if (skip !== undefined) params.set('skip', skip);
    return request(`/api/entities/${entity}?${params}`);
  };
  return {
    list: (sort, limit, skip) => query({}, sort, limit, skip),
    filter: query,
    create: data => request(`/api/entities/${entity}`, { method: 'POST', body: JSON.stringify(data) }),
    bulkCreate: data => request(`/api/entities/${entity}/bulk`, { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/api/entities/${entity}/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    bulkUpdate: updates => Promise.all(updates.map(item => request(`/api/entities/${entity}/${item.id}`, { method: 'PUT', body: JSON.stringify(item) }))),
    delete: id => request(`/api/entities/${entity}/${id}`, { method: 'DELETE' }),
    deleteMany: async filter => Promise.all((await query(filter)).map(item => request(`/api/entities/${entity}/${item.id}`, { method: 'DELETE' }))),
  };
}

export const standalone = {
  entities: new Proxy({}, { get: (_target, entity) => entityClient(entity) }),
  auth: {
    me: () => request('/api/auth/me'),
    loginViaEmailPassword: async (email, password) => {
      const result = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      localStorage.setItem(tokenKey, result.access_token);
      return result;
    },
    register: async ({ email, password }) => {
      const result = await request('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) });
      localStorage.setItem(tokenKey, result.access_token);
      return result;
    },
    setToken: value => localStorage.setItem(tokenKey, value),
    logout: () => { localStorage.removeItem(tokenKey); window.location.assign('/login'); },
    redirectToLogin: () => window.location.assign('/login'),
  },
  integrations: { Core: {
    InvokeLLM: payload => request('/api/ai/invoke', { method: 'POST', body: JSON.stringify(payload) }),
    UploadFile: async ({ file }) => { const body = new FormData(); body.append('file', file); return request('/api/upload', { method: 'POST', body }); },
  } },
  functions: { invoke: (name, payload) => request(`/api/functions/${name}`, { method: 'POST', body: JSON.stringify(payload) }) },
};
