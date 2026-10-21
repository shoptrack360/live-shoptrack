import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('FullStory preview injection', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.stubEnv('MODE', 'development')
    const previewDocument: Document = document.implementation.createHTMLDocument()
    previewDocument.head.innerHTML = '<script src="/src/main.tsx"></script>'
    vi.stubGlobal('document', previewDocument)
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('loads the recorder once with its organization and iframe opt-in already set', async () => {
    const previewWindow: Record<string, unknown> = {
      location: { hostname: 'project.preview.test-godaddy.com' },
      top: {},
    }
    vi.stubGlobal('window', previewWindow)

    const { injectFullStory } = await import('../fullstory-injector')
    injectFullStory()

    const scripts: NodeListOf<HTMLScriptElement> = document.querySelectorAll('script[src="https://edge.fullstory.com/s/fs.js"]')
    expect(scripts).toHaveLength(1)
    expect(scripts[0].async).toBeTruthy()
    expect(scripts[0].crossOrigin).toBe('anonymous')
    expect(previewWindow).toMatchObject({
      _fs_org: 'YKBRC',
      _fs_namespace: 'FS',
      _fs_run_in_iframe: true,
      __FULLSTORY_INJECTED__: true,
    })
    expect(previewWindow.FS).toBeTypeOf('function')
  })

  it.each(['loading', 'complete'] as const)('does not poll for an unavailable recorder method while the document is %s', async (readyState: DocumentReadyState) => {
    const previewWindow: Record<string, unknown> = {
      location: { hostname: 'project.preview.test-godaddy.com' },
      top: {},
    }
    vi.stubGlobal('window', previewWindow)
    vi.spyOn(document, 'readyState', 'get').mockReturnValue(readyState)

    await import('../fullstory-injector')
    document.dispatchEvent(new Event('DOMContentLoaded'))
    await vi.advanceTimersByTimeAsync(30_000)

    expect(document.querySelectorAll('script[src="https://edge.fullstory.com/s/fs.js"]')).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    ['localhost', 'development'],
    ['127.0.0.1', 'development'],
    ['project.preview.test-godaddy.com', 'production'],
  ])('does not inject on %s in %s mode', async (hostname: string, mode: string) => {
    const previewWindow: Record<string, unknown> = { location: { hostname }, top: {} }
    vi.stubGlobal('window', previewWindow)
    vi.stubEnv('MODE', mode)

    await import('../fullstory-injector')

    expect(document.querySelector('script[src="https://edge.fullstory.com/s/fs.js"]')).toBeNull()
    expect(previewWindow.FS).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })
})
