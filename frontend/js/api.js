const MAIN_API = 'http://localhost:5000/api';
const AI_API = 'http://localhost:3001/api';

async function apiRequest(baseUrl, endpoint, method = 'GET', body = null) {
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json' };
  if (token && token !== 'demo-token') headers['Authorization'] = `Bearer ${token}`;

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  try {
    const res = await fetch(`${baseUrl}${endpoint}`, options);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  } catch (err) {
    if (err.name === 'TypeError') throw new Error('Cannot connect to server. Please ensure backends are running.');
    throw err;
  }
}

// Project API
const ProjectAPI = {
  getAll: (search) => apiRequest(MAIN_API, `/projects${search ? `?search=${search}` : ''}`),
  get: (id) => apiRequest(MAIN_API, `/projects/${id}`),
  create: (data) => apiRequest(MAIN_API, '/projects', 'POST', data),
  update: (id, data) => apiRequest(MAIN_API, `/projects/${id}`, 'PUT', data),
  delete: (id) => apiRequest(MAIN_API, `/projects/${id}`, 'DELETE'),
  duplicate: (id) => apiRequest(MAIN_API, `/projects/${id}/duplicate`, 'POST')
};

// AI API
const AIAPI = {
  chat: (message, context) => apiRequest(AI_API, '/architecture/chat', 'POST', { message, context }),
  generate: (requirements, preferences, constraints) =>
    apiRequest(AI_API, '/architecture/generate', 'POST', { requirements, preferences, constraints }),
  analyze: (architecture) => apiRequest(AI_API, '/architecture/analyze', 'POST', { architecture }),
  optimize: (architecture, goals) =>
    apiRequest(AI_API, '/architecture/optimize', 'POST', { architecture, optimizationGoals: goals })
};