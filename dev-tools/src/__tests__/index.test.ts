/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../components/DevelopmentMode', (): { default: () => null } => ({ default: (): null => null }))
vi.mock('../DevToolsProvider', (): { default: () => null } => ({ default: (): null => null }))
vi.mock('../vite-plugin', (): { devToolsPlugin: () => null } => ({ devToolsPlugin: (): null => null }))
vi.mock('../iframe-booting', (): { postIframeBootingBeacon: () => null } => ({ postIframeBootingBeacon: (): null => null }))
vi.mock('../fullstory-injector', (): { injectFullStory: () => null } => ({ injectFullStory: (): null => null }))
vi.mock('../utils/edit-mode-timer-pause', (): Record<string, never> => ({}))
vi.mock('../utils/unsupportedApiWrappers', (): { installUnsupportedApiWrappers: () => null } => ({ installUnsupportedApiWrappers: (): null => null }))

afterEach(function cleanUp(): void {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  document.head.innerHTML = ''
  document.body.innerHTML = ''
})

describe('injectDevelopmentMode', function injectDevelopmentModeTests(): void {
  it('injects dev-tools styles before returning for an existing toolbar', async function injectsStyles(): Promise<void> {
    vi.useFakeTimers()
    vi.stubEnv('MODE', 'development')
    document.body.innerHTML = '<div id="airo-dev-tools-injected"></div>'

    const { injectDevelopmentMode }: typeof import('../index') = await import('../index')
    injectDevelopmentMode()

    expect(document.getElementById('airo-dev-tools-styles')?.textContent)
      .toContain('--color-text-secondary:')
  })
})
