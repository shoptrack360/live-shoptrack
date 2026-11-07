import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { transformSync } from '@babel/core';
import { chromium, type Browser, type Page } from '@playwright/test';
import { build, type Rollup } from 'vite';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

import sourceMapper from '../src/index.js';
import { editGalleryInSubprocess } from '../../../../agents/src/utils/gallery-edit-subprocess.js';
import type { BusElementDeletePayload } from '../../dev-tools/src/utils/eventBus.js';

const repo: string = resolve(import.meta.dirname, '../../../..');
let browser: Browser;
let fixture: string;

beforeAll(async (): Promise<void> => {
  fixture = await mkdtemp(join(tmpdir(), 'airo-gallery-delete-'));
  browser = await chromium.launch({ headless: true });
});
afterAll(async (): Promise<void> => {
  await browser?.close();
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

/** A local preview fixture, with the real mapper, React renderer and delete dispatcher.
 * Builder confirmation, HTTP routing and workspace commits have separate focused tests.
 */
async function previewBundle(source: string, contentModule: string = ''): Promise<string> {
  const mapped: string | undefined | null = transformSync(source, {
    filename: '/app/src/Gallery.tsx', parserOpts: { plugins: ['jsx'] },
    plugins: [[sourceMapper, { formatBoundTextRuntime: false }]], configFile: false, babelrc: false,
  })?.code;
  if (!mapped) throw new Error('Fixture instrumentation failed');
  const entry: string = join(fixture, 'entry.tsx');
  await writeFile(entry, `
    import React from ${JSON.stringify(join(repo, 'app/node_modules/react/index.js'))};
    import { ContentListContext } from ${JSON.stringify(join(repo, 'app-templates/v8/content-lib/src/ContentListContext.tsx'))};
    import { createRoot } from ${JSON.stringify(join(repo, 'app/node_modules/react-dom/client.js'))};
    import { classifyDeleteStrategy, dispatchElementDelete } from ${JSON.stringify(join(repo, 'app-templates/v8/dev-tools/src/utils/delete-strategy.ts'))};
    import { extractSlotPath, reconcileMediaSlotElement, setVersionedMediaSlotImageSource } from ${JSON.stringify(join(repo, 'app-templates/v8/dev-tools/src/utils/media-slot-dom.ts'))};
    window.versionImages = () => {
      document.querySelectorAll('img').forEach(image => {
        const slot = extractSlotPath(image.src);
        if (!slot) return;
        const versioned = new URL(image.src);
        versioned.searchParams.set('_v', '7');
        setVersionedMediaSlotImageSource(image, versioned.toString());
        reconcileMediaSlotElement(image, slot.slotPath, false, 12345);
      });
    };
    ${mapped.replace('export default ', '')}
    createRoot(document.getElementById('root')).render(<Gallery />);
    window.addEventListener('message', event => { if (event.data.type === 'DELETE_ELEMENT') window.selection = event.data.data; if (event.data.type === 'DELETE_CONTENT_ITEM') window.contentDeletion = event.data.data; });
    document.addEventListener('click', event => {
      if (event.target.tagName !== 'IMG') return;
      const strategy = classifyDeleteStrategy(event.target);
      window.strategy = strategy.type;
      dispatchElementDelete(event.target, strategy);
    });
  `);
  const bundles = await build({
    configFile: false, root: fixture, logLevel: 'silent',
    plugins: [{
      name: 'fixture-content',
      resolveId: (id: string): string | undefined => id === 'virtual:content' ? id : undefined,
      load: (id: string): string | undefined => id === 'virtual:content' ? contentModule : undefined,
    }],
    esbuild: { jsx: 'automatic', jsxDev: false },
    resolve: { alias: [
      { find: /^react$/, replacement: join(repo, 'app/node_modules/react/index.js') },
      { find: 'react/jsx-runtime', replacement: join(repo, 'app/node_modules/react/jsx-runtime.js') },
    ] },
    define: { 'process.env.NODE_ENV': JSON.stringify('production'), 'import.meta.env.VITE_PARENT_ORIGIN': JSON.stringify('*') },
    build: { target: 'esnext', write: false, minify: false, lib: { entry, formats: ['iife'], name: 'GalleryFixture' } },
  }) as Rollup.RollupOutput | Rollup.RollupOutput[];
  const bundle: Rollup.RollupOutput = Array.isArray(bundles) ? bundles[0]! : bundles;
  const chunk: Rollup.OutputChunk | undefined = bundle.output.find((output: Rollup.OutputAsset | Rollup.OutputChunk): output is Rollup.OutputChunk => output.type === 'chunk');
  if (!chunk) throw new Error('Fixture build did not emit JavaScript');
  return chunk.code;
}

async function deleteSelection(source: string, selection: BusElementDeletePayload): Promise<string> {
  const result = await editGalleryInSubprocess(source, {
    selector: 'img', loopItem: selection.loopItem,
    elementInfo: { tagName: 'img', selector: 'img', devContext: selection.devContext! },
  });
  expect(result.processResult.success).toBe(true);
  return result.updatedCode!;
}

describe('gallery delete in Chromium', () => {
  it('keeps wrapped content-list images on the deterministic content deletion path', async (): Promise<void> => {
    const source: string = `const products = [{ id: 'one', src: '/one.jpg' }, { id: 'two', src: '/two.jpg' }, { id: 'three', src: '/three.jpg' }];
export default function Gallery() { return <ContentListContext field="products">{products.map(product => <img key={product.id} src={product.src} />)}</ContentListContext>; }`;
    const page: Page = await browser.newPage();
    try {
      const bundle: string = await previewBundle(source);
      await page.route('http://gallery.test/', async (route): Promise<void> => {
        await route.fulfill({ contentType: 'text/html', body: `<div id="root"></div><script>${bundle.replaceAll('</script', '<\\/script')}</script>` });
      });
      const errors: string[] = [];
      page.on('pageerror', (error: Error): void => { errors.push(error.message); });
      await page.goto('http://gallery.test/');
      await page.waitForFunction(() => document.querySelectorAll('img').length === 3, undefined, { timeout: 5000 }).catch((error: unknown): never => { throw new Error(JSON.stringify(errors), { cause: error }); });
      await page.locator('img').nth(1).click({ timeout: 5000 });
      expect(await page.evaluate(() => (window as unknown as { strategy: string }).strategy)).toBe('content-item');
      await page.waitForFunction(() => 'contentDeletion' in window, undefined, { timeout: 5000 });
      expect(await page.evaluate(() => (window as unknown as { contentDeletion: unknown }).contentDeletion)).toEqual({ collectionKey: 'products', itemId: null, itemIndex: 1 });
      expect(await page.locator('img').count()).toBe(3);
      expect(await page.evaluate(() => 'selection' in window)).toBe(false);
    } finally {
      await page.close();
    }
  });

  it.each([
    '<><img src={src}/></>',
    '<><Photo src={src}/></>',
    '<Photo src={src}/>',
    '<><img src={src}/><span>{src}</span><img src={src}/></>',
    '<React.Fragment>{true && <><><img src={src}/></></>}</React.Fragment>',
    'true ? <><img src={src}/></> : <><img src={src}/></>',
  ])('refuses nested fragment images without borrowing the outer collection: %s', async (fragment: string): Promise<void> => {
    const source: string = `import { home } from 'virtual:content';
function Photo({src}) { return <img src={src}/>; }
export default function Gallery() { return <main>{home.groups.map(group => <section><h1>{group.id}</h1>{group.images.map(({src}) => ${fragment})}</section>)}</main>; }`;
    const contentModule: string = `export const home = { groups: [
      { id: 'group-one', images: [{ src: '/one.jpg' }, { src: '/two.jpg' }] },
      { id: 'group-two', images: [{ src: '/three.jpg' }, { src: '/four.jpg' }] },
    ] };`;
    const page: Page = await browser.newPage();
    try {
      const bundle: string = await previewBundle(source, contentModule);
      await page.route('http://gallery.test/', async (route): Promise<void> => {
        await route.fulfill({ contentType: 'text/html', body: `<div id="root"></div><script>${bundle.replaceAll('</script', '<\\/script')}</script>` });
      });
      await page.goto('http://gallery.test/');
      await page.locator('img').first().waitFor();
      const imageCount: number = await page.locator('img').count();
      await page.locator('img').first().click({ timeout: 5000 });
      await page.waitForFunction(() => 'strategy' in window);
      expect(await page.evaluate(() => (window as unknown as { strategy: string }).strategy)).toBe('agent-fallback');
      await page.waitForFunction(() => 'selection' in window);
      const selection: BusElementDeletePayload = await page.evaluate(() => (window as unknown as { selection: BusElementDeletePayload }).selection);
      expect(selection.skipAst).toBe(true);
      expect(selection.loopItem).toBeUndefined();
      expect(await page.evaluate(() => 'contentDeletion' in window)).toBe(false);
      expect(await page.locator('section').count()).toBe(2);
      expect(await page.locator('img').count()).toBe(imageCount);
      expect(await page.locator('h1').allTextContents()).toEqual(['group-one', 'group-two']);
    } finally {
      await page.close();
    }
  });

  for (const [versioned, primitive] of [[false, false], [false, true], [true, false], [true, true]] as const) {
    it.each([0, 2, 5])(`deletes only item %i through ${primitive ? 'agent-fallback' : 'conformable-item'} dispatch${versioned ? ' after preview media-version rewrites' : ''} and survives refresh`, async (itemIndex: number): Promise<void> => {
      const sources: string[] = ['one', 'two', 'three', 'four', 'five', 'six'].map((name: string): string => versioned ? `/airo-assets/images/gallery/${name}?crop=wide#detail` : `/${name}.jpg`);
      const array: string = JSON.stringify(primitive ? sources : sources.map((src: string): { src: string } => ({ src })));
      const source: string = `const photos = ${array};\nexport default function Gallery() { return <section><h1>Earlier manual edit</h1>{photos.map(photo => <img src={${primitive ? 'photo' : 'photo.src'}} />)}</section>; }`;
      const page: Page = await browser.newPage();
      try {
        const rendered: { bundle: string } = { bundle: await previewBundle(source) };
        await page.route('http://gallery.test/', async (route): Promise<void> => {
          await route.fulfill({ contentType: 'text/html', body: `<div id="root"></div><script>${rendered.bundle.replaceAll('</script', '<\\/script')}</script>` });
        });
        const errors: string[] = [];
        page.on('pageerror', (error: Error): void => { errors.push(error.message); });
        await page.goto('http://gallery.test/');
        await page.waitForFunction(() => document.querySelectorAll('img').length === 6, undefined, { timeout: 5000 }).catch((error: unknown): never => { throw new Error(JSON.stringify(errors), { cause: error }); });
        if (versioned) {
          await page.evaluate(() => (window as unknown as { versionImages: () => void }).versionImages());
          expect(await page.locator('img').nth(itemIndex).getAttribute('src')).toContain('_v=7');
          expect(await page.locator('img').nth(itemIndex).getAttribute('src')).toContain('_t=12345');
        }
        const selectedSrc: string = await page.locator('img').nth(itemIndex).evaluate((image: HTMLImageElement): string => image.currentSrc || image.src);
        await page.locator('img').nth(itemIndex).click({ timeout: 5000 });
        await page.waitForFunction(() => 'selection' in window);
        const selection: BusElementDeletePayload = await page.evaluate(() => (window as unknown as { selection: BusElementDeletePayload }).selection);
        expect(await page.evaluate(() => (window as unknown as { strategy: string }).strategy)).toBe(primitive ? 'agent-fallback' : 'conformable-item');
        expect(selection).toMatchObject({ skipAst: true, imageUrl: selectedSrc, loopItem: { arrayName: 'photos', itemIndex, imageSrc: sources[itemIndex] } });
        const updated: string = await deleteSelection(source, selection);
        expect(updated).toContain(primitive ? '<img src={photo} />' : '<img src={photo.src} />');
        rendered.bundle = await previewBundle(updated);
        await page.reload();
        await page.locator('img').nth(4).waitFor();
        expect(await page.locator('img').evaluateAll((images: Element[]): (string | null)[] => images.map((image: Element): string | null => image.getAttribute('src')))).toEqual(sources.filter((_src: string, index: number): boolean => index !== itemIndex));
        expect(await page.locator('h1').textContent()).toBe('Earlier manual edit');
        // Adding an item after deletion still uses the unchanged shared image template.
        const added: string = updated.replace('const photos = [', `const photos = [${primitive ? '"/new.jpg"' : '{src:"/new.jpg"}'}, `);
        rendered.bundle = await previewBundle(added);
        await page.reload();
        await page.locator('img').nth(5).waitFor();
        expect(await page.locator('img').first().getAttribute('src')).toBe('/new.jpg');
      } finally {
        await page.close();
      }
    }, 30_000);
  }
});
