export const meta = {
  name: 'dpacer-feature',
  description: 'dpacer.app loop: design, build (UI and backend in parallel), playtest, fix. Never commits or pushes.',
  whenToUse: 'Ship a feature or fix for dpacer.app. Pass args as {task: "what to build"}.',
  phases: [
    { title: 'Design', detail: 'pace-designer writes the spec and splits it into UI and backend work' },
    { title: 'Build', detail: 'ui and infrastructure run in parallel on separate files' },
    { title: 'Playtest', detail: 'debug checks it; builders fix failures (max 2 rounds)' },
    { title: 'Market', detail: 'marketer drafts launch copy once playtest passes (skip with {market: false})' },
  ],
}

const task = typeof args === 'string' ? args : args && args.task
if (!task) throw new Error('Pass args as {task: "what to build"}')

const SPEC = {
  type: 'object',
  properties: {
    spec: { type: 'string', description: 'Rules, edge cases, test cases' },
    uiWork: { type: 'string', description: 'What ui should do, files in src/ or recap/. Empty if none.' },
    backendWork: { type: 'string', description: 'What infrastructure should do, files in api/, infra/, garmin libs. Empty if none.' },
  },
  required: ['spec', 'uiWork', 'backendWork'],
}

const REPORT = {
  type: 'object',
  properties: {
    pass: { type: 'boolean' },
    bugs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          owner: { type: 'string', enum: ['ui', 'backend'] },
          repro: { type: 'string' },
        },
        required: ['owner', 'repro'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['pass', 'bugs'],
}

phase('Design')
const design = await agent(
  `Task for dpacer.app: ${task}\n\nWrite the spec. Split it into uiWork and backendWork so the two can be built in parallel with no overlapping files. Leave a field empty if that side has no work.`,
  { agentType: 'pace-designer', phase: 'Design', schema: SPEC },
)

phase('Build')
const builds = await parallel([
  () => design.uiWork.trim()
    ? agent(`Spec:\n${design.spec}\n\nYour part:\n${design.uiWork}\n\nImplement it and its tests. Report files changed.`, { agentType: 'ui', phase: 'Build', label: 'ui' })
    : null,
  () => design.backendWork.trim()
    ? agent(`Spec:\n${design.spec}\n\nYour part:\n${design.backendWork}\n\nImplement it and its tests. Report files changed. Do not deploy.`, { agentType: 'infrastructure', phase: 'Build', label: 'infrastructure' })
    : null,
])
log(`Build done: ${builds.filter(Boolean).length} builder(s) ran`)

phase('Playtest')
let report
for (let round = 1; round <= 3; round++) {
  report = await agent(
    `Playtest this change for dpacer.app (round ${round}).\nTask: ${task}\nSpec:\n${design.spec}\n\nRun the unit tests and click through the flow in the preview browser, desktop and mobile. Report pass/fail and bugs with the owner (ui or backend).`,
    { agentType: 'debug', phase: 'Playtest', label: `playtest r${round}`, schema: REPORT },
  )
  if (!report || report.pass || report.bugs.length === 0 || round === 3) break
  const ui = report.bugs.filter(b => b.owner === 'ui').map(b => b.repro).join('\n')
  const be = report.bugs.filter(b => b.owner === 'backend').map(b => b.repro).join('\n')
  await parallel([
    () => ui ? agent(`Fix these playtest bugs:\n${ui}`, { agentType: 'ui', phase: 'Playtest', label: 'ui fix' }) : null,
    () => be ? agent(`Fix these playtest bugs:\n${be}`, { agentType: 'infrastructure', phase: 'Playtest', label: 'backend fix' }) : null,
  ])
}

let marketing = null
const passed = !!(report && report.pass)
if (passed && !(args && args.market === false)) {
  phase('Market')
  marketing = await agent(
    `A new dpacer.app change just passed playtest.\nTask: ${task}\nSpec:\n${design.spec}\n\nDecide if this is worth telling runners about. If yes, draft: a short post for 2 running communities (check each one's self-promo rules), one line for the site or recap meta if it fits, and one measurable experiment. Drafts only, do not post or send anything. If it is not worth announcing, say so in one sentence.`,
    { agentType: 'marketer', phase: 'Market', label: 'marketer' },
  )
}

return {
  passed,
  marketingDrafts: marketing,
  remainingBugs: report ? report.bugs : 'debug returned nothing',
  notes: report && report.notes,
  next: 'Big Brain: review the diff, then commit and push only if the user says so (push = deploy).',
}
