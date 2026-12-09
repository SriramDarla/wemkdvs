const BASE = import.meta.env.VITE_API_URL || ''

async function apiJson(path, options) {
  const r = await fetch(`${BASE}${path}`, options)
  if (!r.ok) {
    let detail = `HTTP ${r.status}`
    try {
      const j = await r.json()
      if (j.detail) detail = j.detail
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail)
  }
  return r.json()
}

export const fetchOverview = () => apiJson('/api/overview')
export const fetchPlaybackFrames = ({ split = 'test_2019', offset = 0, limit = 120, stride = 12 } = {}) =>
  apiJson(`/api/playback/frames?split=${split}&offset=${offset}&limit=${limit}&stride=${stride}`)
export const fetchTopology = () => apiJson('/api/network/topology?include_elements=true')
export const fetchSensors = () => apiJson('/api/network/sensors')
export const fetchBenchmarkLeaks = () => apiJson('/api/benchmark/leaks')
export const fetchTelemetry = ({ split = 'test_2019', category = 'pressures', offset = 0, limit = 96, stride = 12, columns = '' } = {}) => {
  const params = new URLSearchParams({ split, category, offset: String(offset), limit: String(limit), stride: String(stride) })
  if (columns) params.set('columns', columns)
  return apiJson(`/api/telemetry?${params.toString()}`)
}
export const fetchSimulations = () => apiJson('/api/simulations')
export const fetchSimulationDetail = (scenarioId, limit = 289) => apiJson(`/api/simulations/${scenarioId}?limit=${limit}`)
export const runCustomSimulation = (payload) =>
  apiJson('/api/simulations/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
export const fetchEvaluation = () => apiJson('/api/models/evaluation')
export const fetchForecasts = (split = 'test_2019', offset = 0) => apiJson(`/api/forecasts?split=${split}&offset=${offset}`)
export const fetchDataSources = () => apiJson('/api/data-sources')
export const fetchIncidents = () => apiJson('/api/incidents')

export const runInference = (split, rowIndex, topK = 5) =>
  apiJson('/api/inference/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ split, row_index: rowIndex, top_k: topK }),
  })

export const createIncident = (payload) =>
  apiJson('/api/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

export const updateIncident = (id, payload) =>
  apiJson(`/api/incidents/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
