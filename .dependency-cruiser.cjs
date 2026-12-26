// Architecture rules (DDD + hexagonal), checked in CI by `pnpm depcruise`.
// Protected file: any change goes through the human (CODEOWNERS).

const SRC = '^apps/([^/]+)/src';
const NOT_TEST = '\\.spec\\.tsx?$|/test/|/__fixtures__/';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment:
        'The domain imports only its own domain and the shared-kernel: ' +
        'no npm package, no Node module, no AWS, no framework, no other layer.',
      severity: 'error',
      from: { path: `${SRC}/([^/]+)/domain/`, pathNot: NOT_TEST },
      to: { pathNot: ['^apps/$1/src/$2/domain/', '^apps/$1/src/shared-kernel/'] },
    },
    {
      name: 'shared-kernel-is-pure',
      comment: 'The shared-kernel depends on nothing.',
      severity: 'error',
      from: { path: `${SRC}/shared-kernel/`, pathNot: NOT_TEST },
      to: { pathNot: '^apps/$1/src/shared-kernel/' },
    },
    {
      name: 'application-not-to-adapters',
      comment: 'The application layer only knows ports, never infrastructure.',
      severity: 'error',
      from: { path: `${SRC}/[^/]+/application/`, pathNot: NOT_TEST },
      to: { path: '^apps/$1/src/[^/]+/(infrastructure|interface)/' },
    },
    {
      name: 'no-cross-context',
      comment:
        'A bounded context does not import the inside of another one: ' +
        'go through events or through the shared-kernel.',
      severity: 'error',
      from: { path: `${SRC}/([^/]+)/`, pathNot: NOT_TEST },
      to: { path: '^apps/$1/src/[^/]+/', pathNot: '^apps/$1/src/($2|shared-kernel)/' },
    },
    {
      name: 'react-only-in-interface',
      comment: 'React stays in the interface layer and the src/ root files (ADR 0005).',
      severity: 'error',
      from: { path: '^apps/web/src/', pathNot: '^apps/web/src/([^/]+/interface/|[^/]+$)' },
      to: { path: '(^|/)node_modules/(@types/)?react(-dom)?/' },
    },
    {
      name: 'maplibre-only-in-infrastructure',
      comment: 'The code stays agnostic of the map library (ADR 0005).',
      severity: 'error',
      from: { path: '^apps/web/', pathNot: '^apps/web/src/[^/]+/infrastructure/' },
      to: { path: '(^|/node_modules/)maplibre-gl(/|$)' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: 'reports|\\.stryker-tmp|\\.config\\.(ts|mjs)$' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
  },
};
