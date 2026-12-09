import { useState, useCallback } from 'react'

export default function useLocalStorage(key, initial) {
  const k = 'pw_' + key
  const [val, setVal] = useState(() => {
    try { return JSON.parse(localStorage.getItem(k)) ?? initial } catch { return initial }
  })
  const set = useCallback(next => {
    setVal(prev => {
      const v = typeof next === 'function' ? next(prev) : next
      try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage unavailable */ }
      return v
    })
  }, [k])
  return [val, set]
}
