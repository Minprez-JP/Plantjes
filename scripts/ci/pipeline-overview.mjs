import { appendFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

// Job keys match the ids in .github/workflows/ci.yml, so `needs` results can be looked up.
const jobs = [
  { key: 'verify', name: 'Audit, test, and build', blocking: true },
  { key: 'secret-scan', name: 'gitleaks', blocking: true },
  { key: 'browser-egress', name: 'Browser no-egress', blocking: true },
  { key: 'zap-baseline', name: 'ZAP baseline', blocking: true },
  { key: 'markdown-lint', name: 'Markdown lint', blocking: false },
]

const resultLabels = {
  success: 'Passed',
  failure: 'Failed',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
}

const zapRiskLabels = {
  3: 'High',
  2: 'Medium',
  1: 'Low',
  0: 'Informational',
}

const htmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => htmlEscapes[char])
}

export function summarizeVitest(report, repositoryRoot = root) {
  const files = (report.testResults ?? []).map((file) => {
    const assertions = file.assertionResults ?? []
    const count = (...statuses) => assertions.filter((assertion) => statuses.includes(assertion.status)).length
    const failures = assertions
      .filter((assertion) => assertion.status === 'failed')
      .map((assertion) => ({
        name: assertion.fullName ?? assertion.title ?? '(unnamed test)',
        message: (assertion.failureMessages ?? []).join('\n').slice(0, 800),
      }))
    if (file.status === 'failed' && !failures.length && file.message) {
      failures.push({ name: '(suite)', message: String(file.message).slice(0, 800) })
    }
    const passed = count('passed')
    const failed = count('failed')
    const skipped = count('skipped', 'pending', 'todo')
    // A file whose tests are all skipped is not a pass. Skips are often set by
    // job configuration (for example SKIP_BROWSER_EGRESS), so the row says so.
    const status = file.status === 'failed' || failed > 0
      ? 'failed'
      : passed === 0 && skipped > 0
        ? 'skipped'
        : 'passed'
    return {
      file: relative(repositoryRoot, file.name ?? '(unknown file)').split(sep).join('/'),
      status,
      passed,
      failed,
      skipped,
      failures,
    }
  })
  return { files }
}

export function summarizeMarkdownLint(text) {
  const summary = text.match(/^Summary:\s*(\d+)\s+(?:issues?|error\(s\))(?:\s+in\s+(\d+)\s+files?)?/m)
  const linted = text.match(/^Linting:\s*(\d+)\s+files?/m)
  const files = [...new Set([...text.matchAll(/^(.+?\.md):\d+/gm)].map((match) => match[1].trim()))]
  return {
    linted: linted ? Number(linted[1]) : null,
    issues: summary ? Number(summary[1]) : files.length,
    issueFiles: summary?.[2] ? Number(summary[2]) : files.length,
    files,
  }
}

export function summarizeZap(report) {
  const sites = Array.isArray(report.site) ? report.site : report.site ? [report.site] : []
  const counts = { High: 0, Medium: 0, Low: 0, Informational: 0, Unknown: 0 }
  for (const site of sites) {
    for (const alert of site.alerts ?? []) {
      const label = zapRiskLabels[Number(alert.riskcode)] ?? 'Unknown'
      counts[label] += 1
    }
  }
  return {
    sites: sites.map((site) => String(site['@name'] ?? '(unnamed site)')),
    alerts: Object.values(counts).reduce((total, value) => total + value, 0),
    counts,
  }
}

export function summarizeSecurity(summary) {
  return {
    generatedAt: summary.generatedAt ?? null,
    runtimeVulnerabilities: summary.auditVulnerabilities ?? null,
    allVulnerabilities: summary.allAuditVulnerabilities ?? null,
    filesLinted: summary.filesLinted ?? null,
    lintErrors: summary.lintErrors ?? null,
    lintWarnings: summary.lintWarnings ?? null,
  }
}

export function parseJobResults(needsJson) {
  const needs = JSON.parse(needsJson || '{}')
  return jobs.map((job) => ({ ...job, result: needs[job.key]?.result ?? 'unknown' }))
}

function readContext(env) {
  const repository = env.GITHUB_REPOSITORY ?? 'local'
  const runUrl = env.GITHUB_SERVER_URL && env.GITHUB_RUN_ID
    ? `${env.GITHUB_SERVER_URL}/${repository}/actions/runs/${env.GITHUB_RUN_ID}`
    : null
  return {
    repository,
    branch: env.GITHUB_REF_NAME ?? 'local',
    sha: (env.GITHUB_SHA ?? 'local').slice(0, 12),
    runUrl,
    generatedAt: new Date().toISOString(),
  }
}

function listFiles(directory) {
  let entries
  try {
    entries = readdirSync(directory, { recursive: true })
  } catch {
    return []
  }
  return entries.filter((entry) => statSync(resolve(directory, entry)).isFile())
}

export function collectReports(directory) {
  const data = { artifacts: [], testRuns: [], security: null, zap: null, markdown: null, problems: [] }

  for (const entry of listFiles(directory)) {
    const [artifact] = entry.split(sep)
    if (!data.artifacts.includes(artifact)) data.artifacts.push(artifact)

    const name = basename(entry)
    const path = resolve(directory, entry)
    try {
      if (name === 'summary.json') {
        const summary = JSON.parse(readFileSync(path, 'utf8'))
        if (summary.auditVulnerabilities !== undefined) data.security = summarizeSecurity(summary)
      } else if (name === 'zap-report.json') {
        data.zap = { artifact, ...summarizeZap(JSON.parse(readFileSync(path, 'utf8'))) }
      } else if (/^vitest-.*\.json$/.test(name)) {
        data.testRuns.push({ artifact, ...summarizeVitest(JSON.parse(readFileSync(path, 'utf8'))) })
      } else if (name === 'markdownlint.txt') {
        const output = readFileSync(path, 'utf8')
        data.markdown = { artifact, ...summarizeMarkdownLint(output), output }
      }
    } catch (error) {
      data.problems.push(`${entry} could not be read: ${error.message}`)
    }
  }

  return data
}

function renderBadge(text, className) {
  return `<span class="badge ${className}">${escapeHtml(text)}</span>`
}

function statusBadge(status) {
  const labels = { passed: 'Passed', failed: 'Failed', skipped: 'Skipped' }
  return renderBadge(labels[status] ?? 'Unknown', status === 'passed' ? 'passed' : status === 'failed' ? 'failed' : 'neutral')
}

function resultBadge(result) {
  const label = resultLabels[result] ?? 'Unknown'
  const className = result === 'success' ? 'passed' : result === 'failure' ? 'failed' : 'neutral'
  return renderBadge(label, className)
}

function renderJobs(jobResults) {
  const rows = jobResults.map((job) => `
        <tr>
          <td>${escapeHtml(job.name)}</td>
          <td>${resultBadge(job.result)}</td>
          <td>${job.blocking ? 'Yes' : 'No, warnings never block'}</td>
        </tr>`).join('')
  return `
    <section>
      <h2>Jobs</h2>
      <table>
        <thead><tr><th scope="col">Job</th><th scope="col">Result</th><th scope="col">Blocking</th></tr></thead>
        <tbody>${rows}
        </tbody>
      </table>
    </section>`
}

function renderTests(testRuns) {
  if (!testRuns.length) {
    return `
    <section>
      <h2>Tests</h2>
      <p>No test reports were found for this run.</p>
    </section>`
  }

  const allFiles = testRuns.flatMap((run) => run.files.map((file) => ({ ...file, artifact: run.artifact })))
  const totals = allFiles.reduce(
    (sum, file) => ({
      passed: sum.passed + file.passed,
      failed: sum.failed + file.failed,
      skipped: sum.skipped + file.skipped,
    }),
    { passed: 0, failed: 0, skipped: 0 },
  )
  const rows = allFiles.map((file) => `
        <tr>
          <td>${escapeHtml(file.artifact)}</td>
          <td>${escapeHtml(file.file)}</td>
          <td>${statusBadge(file.status)}</td>
          <td>${file.passed}</td>
          <td>${file.failed}</td>
          <td>${file.skipped}</td>
        </tr>`).join('')
  const failures = allFiles.flatMap((file) => file.failures.map((failure) => `
        <li>
          <strong>${escapeHtml(file.file)}</strong>: ${escapeHtml(failure.name)}
          <pre>${escapeHtml(failure.message)}</pre>
        </li>`)).join('')

  return `
    <section>
      <h2>Tests</h2>
      <p>${totals.passed} passed, ${totals.failed} failed, ${totals.skipped} skipped across ${allFiles.length} test file(s).</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Run</th><th scope="col">File</th><th scope="col">Status</th>
            <th scope="col">Passed</th><th scope="col">Failed</th><th scope="col">Skipped</th>
          </tr>
        </thead>
        <tbody>${rows}
        </tbody>
      </table>
      ${failures ? `<h3>Failures</h3><ul>${failures}\n      </ul>` : ''}
    </section>`
}

function renderVulnerabilities(vulnerabilities) {
  if (!vulnerabilities) return 'Not available'
  return `${vulnerabilities.total ?? 0} total (critical ${vulnerabilities.critical ?? 0}, high ${vulnerabilities.high ?? 0}, moderate ${vulnerabilities.moderate ?? 0}, low ${vulnerabilities.low ?? 0})`
}

function renderSecurity(security) {
  if (!security) {
    return `
    <section>
      <h2>Security</h2>
      <p>No security report was found for this run.</p>
    </section>`
  }
  return `
    <section>
      <h2>Security</h2>
      <dl>
        <dt>Runtime dependency audit</dt><dd>${escapeHtml(renderVulnerabilities(security.runtimeVulnerabilities))}</dd>
        <dt>All dependency audit (including dev)</dt><dd>${escapeHtml(renderVulnerabilities(security.allVulnerabilities))}</dd>
        <dt>Security lint</dt><dd>${escapeHtml(`${security.lintErrors ?? 0} error(s), ${security.lintWarnings ?? 0} warning(s) in ${security.filesLinted ?? 0} file(s)`)}</dd>
      </dl>
    </section>`
}

function renderZap(zap) {
  if (!zap) {
    return `
    <section>
      <h2>ZAP baseline</h2>
      <p>No ZAP report was found for this run.</p>
    </section>`
  }
  const counts = Object.entries(zap.counts)
    .map(([label, count]) => `<li>${escapeHtml(label)}: ${count}</li>`)
    .join('')
  return `
    <section>
      <h2>ZAP baseline</h2>
      <p>${zap.sites.length} site(s) scanned, ${zap.alerts} alert(s).</p>
      <ul>${counts}</ul>
    </section>`
}

function renderMarkdown(markdown) {
  if (!markdown) {
    return `
    <section>
      <h2>Markdown lint</h2>
      <p>No markdown lint output was found for this run.</p>
    </section>`
  }
  const fileList = markdown.files.length
    ? `<ul>${markdown.files.map((file) => `<li>${escapeHtml(file)}</li>`).join('')}</ul>`
    : '<p>No files with warnings.</p>'
  return `
    <section>
      <h2>Markdown lint</h2>
      <p>${markdown.issues} warning(s) in ${markdown.issueFiles} file(s) out of ${markdown.linted ?? 'an unknown number of'} linted. Non-blocking by policy.</p>
      ${fileList}
      <details>
        <summary>Full markdownlint output</summary>
        <pre>${escapeHtml(markdown.output)}</pre>
      </details>
    </section>`
}

export function renderOverview(data) {
  const { context, jobs: jobResults, testRuns, security, zap, markdown, artifacts, problems } = data
  const runLink = context.runUrl
    ? `<a href="${escapeHtml(context.runUrl)}">Workflow run</a>`
    : 'Local run'
  const artifactList = artifacts.length
    ? `<ul>${artifacts.map((name) => `<li>${escapeHtml(name)}</li>`).join('')}</ul>`
    : '<p>No artifacts were downloaded.</p>'
  const problemList = problems.length
    ? `<section><h2>Problems</h2><ul>${problems.map((problem) => `<li>${escapeHtml(problem)}</li>`).join('')}</ul></section>`
    : ''

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <meta name="referrer" content="no-referrer">
  <title>Plantjes pipeline overview</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem; color: #1d1d1b; background: #fbfaf6; line-height: 1.5; }
    h1 { font-size: 1.6rem; margin-bottom: 0.25rem; }
    h2 { font-size: 1.2rem; margin-top: 2rem; border-bottom: 1px solid #c9c6ba; padding-bottom: 0.25rem; }
    table { border-collapse: collapse; width: 100%; margin-top: 0.5rem; }
    th, td { text-align: left; padding: 0.4rem 0.6rem; border-bottom: 1px solid #e2dfd4; vertical-align: top; }
    th { font-weight: 600; }
    pre { white-space: pre-wrap; background: #f1efe6; padding: 0.5rem; overflow-x: auto; font-size: 0.85rem; }
    .badge { display: inline-block; padding: 0.1rem 0.5rem; border-radius: 0.3rem; font-weight: 600; font-size: 0.85rem; }
    .passed { background: #d8ecd2; color: #1d4a14; }
    .failed { background: #f5d4d0; color: #6b1a10; }
    .neutral { background: #e6e4dc; color: #3a3a34; }
    dt { font-weight: 600; margin-top: 0.4rem; }
    dd { margin-left: 0; }
    a:focus-visible, summary:focus-visible { outline: 3px solid #1d4a14; outline-offset: 2px; }
  </style>
</head>
<body>
  <header>
    <h1>Plantjes pipeline overview</h1>
    <p>${escapeHtml(context.repository)} · branch ${escapeHtml(context.branch)} · commit ${escapeHtml(context.sha)} · ${runLink}</p>
    <p>Generated ${escapeHtml(context.generatedAt)}</p>
  </header>
  <main>
    ${renderJobs(jobResults)}
    ${renderTests(testRuns)}
    ${renderSecurity(security)}
    ${renderZap(zap)}
    ${renderMarkdown(markdown)}
    <section>
      <h2>Artifacts in this run</h2>
      ${artifactList}
    </section>
    ${problemList}
  </main>
</body>
</html>
`
}

export function renderStepSummary(data) {
  const { context, jobs: jobResults, testRuns, markdown } = data
  const testFiles = testRuns.flatMap((run) => run.files)
  const failed = testFiles.reduce((total, file) => total + file.failed, 0)
  const passed = testFiles.reduce((total, file) => total + file.passed, 0)
  const rows = jobResults.map((job) => {
    const label = resultLabels[job.result] ?? 'Unknown'
    return `| ${job.name} | ${label} | ${job.blocking ? 'Yes' : 'No'} |`
  })
  const lines = [
    '## Pipeline overview',
    '',
    '| Job | Result | Blocking |',
    '| --- | --- | --- |',
    ...rows,
    '',
    `Tests: ${passed} passed, ${failed} failed across ${testFiles.length} file(s).`,
  ]
  if (markdown) {
    lines.push(`Markdown lint: ${markdown.issues} warning(s) in ${markdown.issueFiles} file(s). Non-blocking by policy.`)
  }
  lines.push('')
  if (context.runUrl) {
    lines.push(`Open the [workflow run](${context.runUrl}) and download the \`pipeline-overview-*\` artifact for the full HTML report.`)
  } else {
    lines.push('Download the `pipeline-overview-*` artifact for the full HTML report.')
  }
  return `${lines.join('\n')}\n`
}

function main() {
  const [reportsArgument = 'artifacts/pipeline/reports', outputArgument = 'artifacts/pipeline/index.html'] = process.argv.slice(2)
  const reports = collectReports(resolve(root, reportsArgument))
  const data = {
    ...reports,
    jobs: parseJobResults(process.env.NEEDS_JSON),
    context: readContext(process.env),
  }

  const outputPath = resolve(root, outputArgument)
  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, renderOverview(data))

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, renderStepSummary(data))
  }
  console.log(`Pipeline overview written to ${outputPath}`)
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : ''
if (invokedPath === fileURLToPath(import.meta.url)) main()
