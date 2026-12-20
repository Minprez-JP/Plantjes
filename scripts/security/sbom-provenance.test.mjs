// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { applyProvenance, buildProvenance, validateProvenance } from './sbom-provenance.mjs'

const sha = '70d31a4fbf3b0c2e9e6a1d8f4b7c5e2a9d3f6b10'
const committedAt = '2026-12-20T14:09:37+01:00'

function provenance(env = {}) {
  return buildProvenance({ sha, committedAt, env, generator: '@cyclonedx/cyclonedx-npm@7.0.1' })
}

function bareBom() {
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.7',
    metadata: { component: { type: 'application', name: 'plantjes', version: '1.5.3' } },
    components: [],
  }
}

describe('buildProvenance', () => {
  it('derives the timestamp from the commit date in UTC', () => {
    expect(provenance().timestamp).toBe('2026-12-20T13:09:37.000Z')
  })

  it('uses the commit SHA as the application hash', () => {
    expect(provenance().sourceHash).toEqual({ alg: 'SHA-1', content: sha })
  })

  it('names the author and records local context when not run in CI', () => {
    const { author, context } = provenance()
    expect(author).toBe('Minprez-JP')
    expect(context).toContainEqual({ name: 'security:workflow-run', value: 'local' })
    expect(context).toContainEqual({ name: 'security:trigger', value: 'local' })
  })

  it('records the workflow run and trigger in CI', () => {
    const { context } = provenance({ GITHUB_RUN_ID: '123', GITHUB_EVENT_NAME: 'push' })
    expect(context).toContainEqual({ name: 'security:workflow-run', value: '123' })
    expect(context).toContainEqual({ name: 'security:trigger', value: 'push' })
  })

  it('rejects an invalid commit date', () => {
    expect(() => buildProvenance({ sha, committedAt: 'not a date', generator: 'x' })).toThrow('Invalid commit timestamp')
  })
})

describe('applyProvenance and validateProvenance', () => {
  it('adds every required field to a bare SBOM', () => {
    const bom = applyProvenance(bareBom(), provenance({ GITHUB_RUN_ID: '9', GITHUB_EVENT_NAME: 'pull_request' }))

    expect(bom.metadata.authors).toEqual([{ name: 'Minprez-JP' }])
    expect(bom.metadata.timestamp).toBe('2026-12-20T13:09:37.000Z')
    expect(bom.metadata.lifecycles).toEqual([{ phase: 'build' }])
    expect(bom.metadata.component.hashes).toEqual([{ alg: 'SHA-1', content: sha }])
    expect(validateProvenance(bom, 'test')).toEqual([])
  })

  it('does not duplicate context properties when applied twice', () => {
    const once = applyProvenance(bareBom(), provenance())
    const twice = applyProvenance(once, provenance())
    const names = twice.metadata.properties.map((property) => property.name)

    expect(new Set(names).size).toBe(names.length)
  })

  it('reports each missing field', () => {
    const errors = validateProvenance(bareBom(), 'bare')

    expect(errors).toEqual(expect.arrayContaining([
      'bare: metadata.authors is missing',
      'bare: metadata.timestamp is missing or invalid',
      'bare: metadata.lifecycles is missing',
      'bare: metadata.component (the application) has no hash with algorithm and content',
      'bare: generation context security:commit is missing',
    ]))
  })
})
