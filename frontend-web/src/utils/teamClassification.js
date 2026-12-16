export function isHeadquartersTeam(type, code = '') {
  const normalizedType = String(type || '').trim().toUpperCase()
  if (normalizedType === 'FIELD RESCUERS' || normalizedType === 'FIELD TEAM') return false
  if (['HQ', 'HQCC', 'HEADQUARTERS'].includes(normalizedType)) return true
  return String(code || '').trim().toUpperCase() === 'HQCC'
}

export function teamClassification(type, code = '') {
  return isHeadquartersTeam(type, code) ? 'Headquarters' : 'Field Rescuers'
}
