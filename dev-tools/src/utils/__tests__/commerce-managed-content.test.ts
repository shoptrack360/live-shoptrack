/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest';
import { findCommerceManagedContentRoot, isCommerceManagedContent } from '../commerce-managed-content';

afterEach((): void => {
  document.body.replaceChildren();
});

describe('Commerce content ownership', (): void => {
  it('protects cart content portalled outside the storefront component wrapper', (): void => {
    document.body.innerHTML = `
      <main><h1 id="merchant-heading">Our store</h1></main>
      <div data-dev-source-origin="commerce" id="component-wrapper"></div>
      <div class="commerce-storefront">
        <div role="dialog" id="cart">
          <h2>Your cart</h2><p><strong id="product">Product name</strong></p>
          <img id="product-image" src="/product.jpg" />
        </div>
      </div>`;
    const cart: HTMLElement | null = document.getElementById('cart');
    const product: HTMLElement | null = document.getElementById('product');
    const image: HTMLElement | null = document.getElementById('product-image');

    expect(findCommerceManagedContentRoot(product)).toBe(cart);
    expect(findCommerceManagedContentRoot(image)).toBe(cart);
    expect(isCommerceManagedContent(cart)).toBe(true);
    expect(isCommerceManagedContent(product)).toBe(true);
    expect(isCommerceManagedContent(document.getElementById('merchant-heading'))).toBe(false);
  });

  it('leaves ordinary dialogs and host content outside the SDK dialog editable', (): void => {
    document.body.innerHTML = `
      <div role="dialog"><p id="merchant-dialog">About our store</p></div>
      <div class="commerce-storefront"><h2 id="outside-dialog">Store heading</h2></div>`;

    expect(isCommerceManagedContent(document.getElementById('merchant-dialog'))).toBe(false);
    expect(isCommerceManagedContent(document.getElementById('outside-dialog'))).toBe(false);
  });

  it('preserves explicit Commerce root ownership', (): void => {
    document.body.innerHTML = '<article data-dev-source-origin="commerce" id="root"><p id="child">Product</p></article>';
    const root: HTMLElement | null = document.getElementById('root');

    expect(findCommerceManagedContentRoot(document.getElementById('child'))).toBe(root);
    expect(isCommerceManagedContent(root)).toBe(true);
  });

  it('returns no ownership for a missing element', (): void => {
    expect(findCommerceManagedContentRoot(null)).toBeNull();
    expect(isCommerceManagedContent(null)).toBe(false);
  });
});
