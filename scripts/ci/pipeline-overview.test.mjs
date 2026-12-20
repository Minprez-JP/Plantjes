// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  escapeHtml,
  parseJobResults,
  renderOverview,
  renderStepSummary,
  summarizeMarkdownLint,
  summarizeVitest,
  summarizeZap,
} from './pipeline-overview.mjs'

const root = '/repo'

describe('escapeHtml', () => {
  it('escapes markup characters in report values', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">&\'')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;',
    )
  })
})

describe('summarizeVitest', () => {
  it('counts assertions and keeps failure messages', () => {
    const summary = summarizeVitest({
      testResults: [{
        name: '/repo/scripts/ci/example.test.mjs',
        status: 'failed',
        assertionResults: [
          { fullName: 'works', status: 'passed', failureMessages: [] },
          { fullName: 'breaks <b>', status: 'failed', failureMessages: ['expected 1 to be 2'] },
          { fullName: 'waits', status: 'pending', failureMessages: [] },
        ],
      }],
    }, root)

    expect(summary.files).toEqual([{
      file: 'scripts/ci/example.test.mjs',
      status: 'failed',
      passed: 1,
      failed: 1,
      skipped: 1,
      failures: [{ name: 'breaks <b>', message: 'expected 1 to be 2' }],
    }])
  })

  it('marks a file with only skipped tests as skipped, not passed', () => {
    const summary = summarizeVitest({
      testResults: [{
        name: '/repo/scripts/security/browser-no-egress.test.mjs',
        status: 'passed',
        assertionResults: [{ fullName: 'browser regression', status: 'skipped', failureMessages: [] }],
      }],
    }, root)

    expect(summary.files[0]).toMatchObject({ status: 'skipped', passed: 0, skipped: 1 })
  })

  it('reports a suite-level failure without assertions', () => {
    const summary = summarizeVitest({
      testResults: [{ name: '/repo/a.test.mjs', status: 'failed', message: 'import failed', assertionResults: [] }],
    }, root)

    expect(summary.files[0].failures).toEqual([{ name: '(suite)', message: 'import failed' }])
  })
})

describe('summarizeMarkdownLint', () => {
  it('reads the summary and the files with warnings', () => {
    const output = [
      'markdownlint-cli2 v0.25.0 (markdownlint v0.42.2)',
      'Linting: 41 files',
      'AGENTS.md:4:81 error MD013/line-length Line length',
      'README.md:3:81 error MD013/line-length Line length',
      'README.md:5:1 error MD033/no-inline-html Inline HTML',
      'Summary: 3 issues in 2 files',
    ].join('\n')

    expect(summarizeMarkdownLint(output)).toEqual({
      linted: 41,
      issues: 3,
      issueFiles: 2,
      files: ['AGENTS.md', 'README.md'],
    })
  })

  it('reports zero issues when the linter finds none', () => {
    const summary = summarizeMarkdownLint('Linting: 41 files\nSummary: 0 error(s)\n')

    expect(summary.issues).toBe(0)
    expect(summary.files).toEqual([])
  })
})

describe('summarizeZap', () => {
  it('counts alerts by risk level', () => {
    const summary = summarizeZap({
      site: [{
        '@name': 'http://127.0.0.1:4173',
        alerts: [{ riskcode: '3' }, { riskcode: '1' }, { riskcode: '1' }],
      }],
    })

    expect(summary.sites).toEqual(['http://127.0.0.1:4173'])
    expect(summary.alerts).toBe(3)
    expect(summary.counts.High).toBe(1)
    expect(summary.counts.Low).toBe(2)
  })
})

describe('parseJobResults', () => {
  it('maps needs results to job names and marks lint as non-blocking', () => {
    const jobs = parseJobResults(JSON.stringify({
      verify: { result: 'success' },
      'markdown-lint': { result: 'success' },
    }))

    expect(jobs.find((job) => job.key === 'verify')).toMatchObject({ result: 'success', blocking: true })
    expect(jobs.find((job) => job.key === 'markdown-lint')).toMatchObject({ result: 'success', blocking: false })
    expect(jobs.find((job) => job.key === 'zap-baseline').result).toBe('unknown')
  })
})

describe('renderOverview', () => {
  const data = {
    context: {
      repository: 'Minprez-JP/Plantjes',
      branch: 'docs--markdown-cleanup',
      sha: 'abcdef123456',
      runUrl: 'https://github.com/Minprez-JP/Plantjes/actions/runs/1',
      generatedAt: '2026-12-20T00:00:00.000Z',
    },
    jobs: parseJobResults(JSON.stringify({ verify: { result: 'failure' } })),
    testRuns: [{
      artifact: 'tests-verify',
      files: [{ file: 'a.test.mjs', status: 'failed', passed: 0, failed: 1, skipped: 0, failures: [{ name: '<script>', message: 'boom' }] }],
    }],
    security: null,
    zap: null,
    markdown: null,
    artifacts: ['tests-verify'],
    problems: [],
  }

  it('renders a self-contained page without scripts or external requests', () => {
    const html = renderOverview(data)

    expect(html).toContain('<!doctype html>')
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toMatch(/https?:\/\/(?!github\.com)/)
    expect(html).toContain('&lt;script&gt;')
  })

  it('shows failed jobs with text, not only colour', () => {
    expect(renderOverview(data)).toContain('>Failed<')
  })
})

describe('renderStepSummary', () => {
  it('links the workflow run and lists job results', () => {
    const summary = renderStepSummary({
      context: { runUrl: 'https://github.com/Minprez-JP/Plantjes/actions/runs/1' },
      jobs: parseJobResults(JSON.stringify({ verify: { result: 'success' } })),
      testRuns: [],
      markdown: null,
    })

    expect(summary).toContain('## Pipeline overview')
    expect(summary).toContain('| Audit, test, and build | Passed | Yes |')
    expect(summary).toContain('https://github.com/Minprez-JP/Plantjes/actions/runs/1')
  })
})
