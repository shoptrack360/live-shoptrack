import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyCheckpoint } from '../checkpoint-client'

describe('checkpoint application acknowledgment', () => {
  afterEach(() => { delete window.__airoVisualSource })

  it.each([false, true])('acknowledges verified source only without concurrent invalidation (%s)', async (invalidated) => {
    const listeners = new Map<string, (data: unknown) => void>()
    const emit = (event: string, data: unknown): void => { listeners.get(event)?.(data) }
    const send = vi.fn((event: string, data: { id: string }): void => {
      if (event === 'airo:hmr-checkpoint') emit('airo:hmr-checkpoint-result', { id: data.id, status: 'dispatched', updates: [] })
    })
    const hot = {
      on: vi.fn((event: string, callback: (data: unknown) => void): void => { listeners.set(event, callback) }),
      off: vi.fn((event: string): void => { listeners.delete(event) }),
      send,
    } as unknown as NonNullable<ImportMeta['hot']>
    const refreshSource = vi.fn(async (): Promise<string> => 'target')
    refreshSource.mockImplementationOnce(async () => 'target')
    refreshSource.mockImplementationOnce(async () => {
      // An event can arrive during source attestation even when its revision matches.
      if (invalidated) emit('airo:checkpoint-invalidated', {})
      window.__airoVisualSource = { initialRevision: 'target', revision: 'target' }
      return 'target'
    })
    const result = applyCheckpoint(hot, refreshSource)
    if (invalidated) {
      await expect(result).rejects.toThrow('reload_required')
      expect(send).not.toHaveBeenCalledWith('airo:hmr-checkpoint-applied', expect.anything())
    } else {
      await expect(result).resolves.toBeUndefined()
      expect(send).toHaveBeenCalledWith('airo:hmr-checkpoint-applied', { id: send.mock.calls[0][1].id })
    }
    expect(listeners.size).toBe(0)
  })
})
