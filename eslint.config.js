import { createRequire } from 'node:module';
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';

const require = createRequire(import.meta.url);

function optionalServerImportRule() {
  try {
    require.resolve('eslint-plugin-no-unsanitized');
  } catch (error) {
    if (error?.code === 'MODULE_NOT_FOUND') return {};
    throw error;
  }
  return {
    plugins: { 'no-unsanitized': require('eslint-plugin-no-unsanitized') },
    rules: { 'no-unsanitized/method': 'warn' },
  };
}

// Older stock components use these ambient types without imports. Preview sync
// can update their lint config while preserving the customer's copy of the source.
const stockAmbientTypes = new Set([
  'React', 'NodeJS', 'MessageEvent', 'HTMLLIElement', 'HTMLOListElement',
  'HTMLUListElement', 'HTMLTextAreaElement',
]);

const typeOnlyReferenceRuleId = 'airo/type-only-reference';
const typeOnlyReference = {
  meta: { messages: { erased: 'The stock template uses this ambient type.' } },
  create({ sourceCode, report }) {
    return {
      'Program:exit'(program) {
        for (const { identifier, isValueReference } of sourceCode.getScope(program).through) {
          if (!isValueReference && stockAmbientTypes.has(identifier.name)) {
            report({ node: identifier, messageId: 'erased' });
          }
        }
      },
    };
  },
};

// ESLint applies inline directives to the core rule before we drop type-only reports.
const ignoreTypeOnlyUndefinedNames = {
  meta: { name: 'airo-ignore-type-only-undefined-names' },
  supportsAutofix: true,
  preprocess(text) {
    return [text];
  },
  postprocess([messages]) {
    const typeOnlyLocations = new Set(
      messages
        .filter(({ ruleId }) => ruleId === typeOnlyReferenceRuleId)
        .map(({ line, column }) => `${line}:${column}`),
    );
    return messages.filter(({ ruleId, line, column }) =>
      ruleId !== typeOnlyReferenceRuleId &&
      (ruleId !== 'no-undef' || !typeOnlyLocations.has(`${line}:${column}`)),
    );
  },
};

export default [
  {
    // Platform CI lints the preview harness separately.
    ignores: ['dist', 'node_modules', '.next', '.vite', 'dev-tools/'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        global: 'readonly',
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        CustomEvent: 'readonly',
        Element: 'readonly',
        Event: 'readonly',
        MouseEvent: 'readonly',
        EventTarget: 'readonly',
        HTMLElement: 'readonly',
        HTMLAnchorElement: 'readonly',
        HTMLDivElement: 'readonly',
        HTMLButtonElement: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLSpanElement: 'readonly',
        HTMLParagraphElement: 'readonly',
        HTMLHeadingElement: 'readonly',
        HTMLTableElement: 'readonly',
        HTMLTableSectionElement: 'readonly',
        HTMLTableRowElement: 'readonly',
        HTMLTableCellElement: 'readonly',
        HTMLTableCaptionElement: 'readonly',
      },
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...tseslint.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  {
    // These APIs are available in both the browser and the Node SSR runtime.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.d.ts'],
    languageOptions: {
      globals: {
        AbortController: 'readonly',
        clearTimeout: 'readonly',
        fetch: 'readonly',
        queueMicrotask: 'readonly',
        setTimeout: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
      },
    },
  },
  {
    files: [
      'src/components/CookieBanner.tsx',
      'src/components/ui/{breadcrumb,pagination,resizable,skeleton,sonner,textarea}.tsx',
      'src/layouts/Dashboard.tsx',
      'src/server/entry.ts',
    ],
    plugins: { airo: { rules: { 'type-only-reference': typeOnlyReference } } },
    processor: ignoreTypeOnlyUndefinedNames,
    rules: { [typeOnlyReferenceRuleId]: 'error' },
  },
  {
    // The cookie banner checks for a browser window before reading location.
    files: ['src/components/CookieBanner.tsx'],
    languageOptions: { globals: { location: 'readonly' } },
  },
  {
    files: ['src/server/**/*.{ts,tsx}', 'src/entry-server.{ts,tsx}'],
    ignores: ['**/*.d.ts'],
    languageOptions: {
      globals: {
        AbortSignal: 'readonly',
        clearImmediate: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        setImmediate: 'readonly',
      },
    },
  },
  {
    // Run the scanner rule on the stock entry so lint:fix preserves its
    // suppression on the optional database import. Older caches can lack the plugin.
    files: ['src/server/entry.ts'],
    ...optionalServerImportRule(),
  },
  {
    files: ['dev-tools/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { lib: ['es2022', 'dom', 'dom.iterable'] },
      globals: {
        cancelAnimationFrame: 'readonly',
        clearInterval: 'readonly',
        clearTimeout: 'readonly',
        crypto: 'readonly',
        devicePixelRatio: 'readonly',
        fetch: 'readonly',
        getComputedStyle: 'readonly',
        history: 'readonly',
        Image: 'readonly',
        innerHeight: 'readonly',
        innerWidth: 'readonly',
        location: 'readonly',
        performance: 'readonly',
        queueMicrotask: 'readonly',
        requestAnimationFrame: 'readonly',
        scrollX: 'readonly',
        scrollY: 'readonly',
        setInterval: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
];
