export const SBOM_AUTHOR = 'Minprez-JP'

// The commit date keeps the SBOM reproducible: the same commit always gives the
// same timestamp, unlike the generation time.
export function buildProvenance({ sha, committedAt, env = {}, generator }) {
  const timestamp = new Date(committedAt)
  if (Number.isNaN(timestamp.valueOf())) throw new Error(`Invalid commit timestamp: ${committedAt}`)
  return {
    author: SBOM_AUTHOR,
    timestamp: timestamp.toISOString(),
    sourceHash: { alg: 'SHA-1', content: sha },
    context: [
      { name: 'security:generator', value: generator },
      { name: 'security:commit', value: sha },
      { name: 'security:committed-at', value: timestamp.toISOString() },
      { name: 'security:workflow-run', value: env.GITHUB_RUN_ID ?? 'local' },
      { name: 'security:trigger', value: env.GITHUB_EVENT_NAME ?? 'local' },
    ],
  }
}

export function applyProvenance(bom, provenance) {
  const enriched = JSON.parse(JSON.stringify(bom))
  enriched.metadata ??= {}
  enriched.metadata.authors = [{ name: provenance.author }]
  enriched.metadata.timestamp = provenance.timestamp
  enriched.metadata.lifecycles = [{ phase: 'build' }]
  enriched.metadata.component ??= {}
  enriched.metadata.component.hashes = [provenance.sourceHash]
  enriched.metadata.properties = [
    ...(enriched.metadata.properties ?? []).filter(
      (property) => !provenance.context.some((entry) => entry.name === property.name),
    ),
    ...provenance.context,
  ]
  return enriched
}

export function validateProvenance(bom, label) {
  const errors = []
  if (!bom.metadata?.authors?.some((author) => author.name?.trim())) {
    errors.push(`${label}: metadata.authors is missing`)
  }
  if (!bom.metadata?.timestamp || Number.isNaN(Date.parse(bom.metadata.timestamp))) {
    errors.push(`${label}: metadata.timestamp is missing or invalid`)
  }
  if (!bom.metadata?.lifecycles?.length) errors.push(`${label}: metadata.lifecycles is missing`)

  const hashes = bom.metadata?.component?.hashes ?? []
  if (!hashes.some((hash) => hash.alg && /^[0-9a-f]+$/i.test(hash.content ?? ''))) {
    errors.push(`${label}: metadata.component (the application) has no hash with algorithm and content`)
  }

  const properties = new Set((bom.metadata?.properties ?? []).map((property) => property.name))
  for (const name of ['security:commit', 'security:committed-at', 'security:workflow-run', 'security:trigger']) {
    if (!properties.has(name)) errors.push(`${label}: generation context ${name} is missing`)
  }
  return errors
}
