import { type BusTextEditDecision, send } from './eventBus'
import { isOriginAllowed } from './postMessage'
import { generateUniqueId } from './crypto-utils'

let sessionId: string | undefined
/** Lazily minted so importing this module has no side effects. */
export function getTextEditSessionId(): string {
  return (sessionId ??= generateUniqueId())
}
const control: BusTextEditDecision = { assignedCohort: undefined, capability: 'unsupported', effectiveCohort: 'off' }
const state: { decision: BusTextEditDecision } = { decision: control }

function parseDecision(raw: unknown): BusTextEditDecision | null {
  if (typeof raw !== 'object' || raw === null) return null
  const value: Record<string, unknown> = raw as Record<string, unknown>
  if (value.assignedCohort !== undefined && value.assignedCohort !== 'on' && value.assignedCohort !== 'off') return null
  if (value.capability !== 'pending' && value.capability !== 'supported' && value.capability !== 'unsupported') return null
  if (value.effectiveCohort !== 'on' && value.effectiveCohort !== 'off') return null
  if (value.effectiveCohort === 'on' && (value.capability !== 'supported' || value.assignedCohort !== 'on')) return null
  return { assignedCohort: value.assignedCohort, capability: value.capability, effectiveCohort: value.effectiveCohort }
}

export function getTextEditDecision(): BusTextEditDecision {
  return state.decision
}

export function mayUseTreatment(decision: BusTextEditDecision): boolean {
  return decision.assignedCohort === 'on' && decision.capability !== 'unsupported'
}

function toControl(decision: BusTextEditDecision): BusTextEditDecision {
  return { ...decision, capability: 'unsupported', effectiveCohort: 'off' }
}

export function receiveTextEditCapabilityState(raw: unknown): void {
  state.decision = parseDecision(raw) ?? toControl(state.decision)
}

export function requestTextEditDecision(): Promise<BusTextEditDecision> {
  const clickedAt: number = Date.now()
  const requestId: string = generateUniqueId()
  return new Promise((resolve: (decision: BusTextEditDecision) => void): void => {
    const finish: (decision: BusTextEditDecision) => void = (decision: BusTextEditDecision): void => {
      clearTimeout(timer)
      window.removeEventListener('message', handleResult)
      resolve(decision)
    }
    const handleResult: (event: MessageEvent) => void = (event: MessageEvent): void => {
      if (event.source !== window.parent || !isOriginAllowed(event)) return
      if (event.data?.type !== 'TEXT_EDIT_DECISION_RESULT' || event.data.requestId !== requestId) return
      finish((Date.now() < clickedAt + 1000 ? parseDecision(event.data.decision) : null) ?? toControl(state.decision))
    }
    const timer: ReturnType<typeof setTimeout> = setTimeout((): void => {
      finish(toControl(state.decision))
    }, 1000)
    window.addEventListener('message', handleResult)
    send({ type: 'TEXT_EDIT_DECISION_REQUEST', requestId, clickedAt })
  })
}
