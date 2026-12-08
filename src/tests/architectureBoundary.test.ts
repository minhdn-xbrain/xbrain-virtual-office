import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  isCallExpression,
  isExportDeclaration,
  isExternalModuleReference,
  isIdentifier,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isStringLiteralLikeNode,
  SyntaxKind,
  type Node,
} from 'typescript/unstable/ast';
import { API } from 'typescript/unstable/sync';

const root = fileURLToPath(new URL('../../', import.meta.url));
const src = join(root, 'src');
const config = join(root, 'tsconfig.json');
const files = readdirSync(src, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));
const knownPaths = new Set(files);
const sharedRuntimeFiles = ['world', 'minigames']
  .flatMap((domain) => readdirSync(join(root, 'shared', domain), { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));

function moduleRoot(path: string): string | undefined {
  return /^modules\/(?:activities\/[^/]+|[^/]+)/.exec(path)?.[0];
}

function isFrontendUiTarget(target: string): boolean {
  if (/^(?:ui|world\/scene)(?:\/|\.[cm]?[jt]sx?$)/.test(target)) return true;
  const feature = moduleRoot(target);
  if (!feature) return false;
  const featurePath = target.slice(feature.length);
  return /\/ui(?:\/|\.[cm]?[jt]sx?$)/.test(featurePath) || /^\/index\.[cm]?[jt]sx?$/.test(featurePath);
}

function localTarget(file: string, specifier: string): string | undefined {
  let stem: string;
  if (specifier.startsWith('.')) stem = resolve(dirname(file), specifier);
  else if (specifier.startsWith('@/')) stem = resolve(root, specifier.slice(2));
  else if (specifier.startsWith('/src/')) stem = resolve(root, specifier.slice(1));
  else return undefined;

  const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts'];
  const candidates = [
    stem,
    ...extensions.map((ext) => stem + ext),
    ...extensions.map((ext) => join(stem, 'index' + ext)),
  ];
  if (/\.(?:mjs|cjs|js|jsx)$/.test(stem)) {
    candidates.push(...extensions.map((ext) => stem.replace(/\.[^.]+$/, ext)));
  }
  const found = candidates.find((candidate) => knownPaths.has(candidate));
  return found && relative(src, found).split(sep).join('/');
}

function importSpecifier(node: Node): string | undefined {
  let expression: Node | undefined;
  if (isImportDeclaration(node) || isExportDeclaration(node)) expression = node.moduleSpecifier;
  else if (isExternalModuleReference(node)) expression = node.expression;
  else if (isImportTypeNode(node) && isLiteralTypeNode(node.argument)) expression = node.argument.literal;
  else if (
    isCallExpression(node) &&
    (node.expression.kind === SyntaxKind.ImportKeyword ||
      (isIdentifier(node.expression) && node.expression.text === 'require'))
  ) {
    expression = node.arguments[0];
  }
  return expression && isStringLiteralLikeNode(expression) ? expression.text : undefined;
}

const packages = /^(?:react(?:-dom)?|three|@react-three\/[^/]+|zustand|@types\/(?:react|three))(?:$|\/)/;
const browserGlobals = new Set(['window', 'document', 'localStorage', 'sessionStorage', 'indexedDB']);
const isKernel = (path: string) => path.startsWith('kernel/');
const isDomain = (path: string) => Boolean(moduleRoot(path)) && path.includes('/domain/');

const graph = new Map<string, string[]>();
const moduleViolations: string[] = [];
const purityViolations: string[] = [];
const worldViolations: string[] = [];
const sharedRuntimeViolations: string[] = [];

const api = new API();
try {
  const snapshot = api.updateSnapshot({ openProjects: [config] });
  const project = snapshot.getProject(config);
  assert.ok(project, 'The TypeScript project must load to scan architecture boundaries');

  for (const file of files) {
    const path = relative(src, file).split(sep).join('/');
    const source = project.program.getSourceFile(file);
    assert.ok(source, `The architecture scan must parse ${path}`);
    const fromModule = moduleRoot(path);
    const pure = isKernel(path) || isDomain(path);
    const edges: string[] = [];
    graph.set(path, edges);

    function inspect(node: Node): void {
      if (pure && isIdentifier(node) && browserGlobals.has(node.text)) {
        purityViolations.push(`${path} uses ${node.text}`);
      }
      const specifier = importSpecifier(node);
      if (specifier) {
        const target = localTarget(file, specifier);
        if (pure && packages.test(specifier)) purityViolations.push(`${path} imports ${specifier}`);
        if (target) {
          edges.push(target);
          const toModule = moduleRoot(target);
          if (
            toModule &&
            ((fromModule && fromModule !== toModule) ||
              (!fromModule && !path.startsWith('tests/') && target !== `${toModule}/index.ts`))
          ) {
            moduleViolations.push(`${path} → ${target}`);
          }
          if (pure && !isKernel(target) && !(isDomain(target) && fromModule === toModule)) {
            purityViolations.push(`${path} → ${target}`);
          }
          if (path.startsWith('world/') && toModule) worldViolations.push(`${path} → ${target}`);
        }
      }
      node.forEachChild(inspect);
    }

    inspect(source);
  }
  for (const file of sharedRuntimeFiles) {
    const path = relative(root, file).split(sep).join('/');
    const source = project.program.getSourceFile(file);
    assert.ok(source, `The architecture scan must parse ${path}`);

    function inspectSharedRuntime(node: Node): void {
      const specifier = importSpecifier(node);
      if (specifier) {
        const target = localTarget(file, specifier);
        if (
          packages.test(specifier) ||
          (target && (/^(app|infrastructure)\//.test(target) || isFrontendUiTarget(target)))
        ) {
          sharedRuntimeViolations.push(`${path} → ${target ? `src/${target}` : specifier}`);
        }
      }
      node.forEachChild(inspectSharedRuntime);
    }

    inspectSharedRuntime(source);
  }
  snapshot.dispose();
} finally {
  api.close();
}

test('kernel and modules have no circular dependencies, including type imports', () => {
  const visited = new Set<string>();
  const stack: string[] = [];
  const cycles: string[] = [];

  function visit(file: string): void {
    const activeIndex = stack.indexOf(file);
    if (activeIndex >= 0) {
      const cycle = stack.slice(activeIndex);
      if (cycle.some((entry) => isKernel(entry) || moduleRoot(entry))) {
        cycles.push([...cycle, file].join(' → '));
      }
      return;
    }
    if (visited.has(file)) return;
    stack.push(file);
    for (const target of graph.get(file) ?? []) visit(target);
    stack.pop();
    visited.add(file);
  }

  for (const file of graph.keys()) visit(file);
  assert.deepEqual(cycles, []);
});

test('modules use kernel contracts across domains and expose only their public entry points', () => {
  assert.deepEqual(moduleViolations, []);
});

test('kernel and domain code stay independent of browser and rendering frameworks', () => {
  assert.deepEqual(purityViolations, []);
});

test('the world reads projections and never imports business modules directly', () => {
  assert.deepEqual(worldViolations, []);
});

test('frontend import classification catches scene, feature UI, and feature barrels without banning domain leaves', () => {
  const blocked = [
    'ui/modals/WelcomeScreen.tsx',
    'world/scene/OfficeScene.tsx',
    'modules/inventory/ui/InventoryTab.tsx',
    'modules/commerce/marketplace/ui/MarketPane.tsx',
    'modules/activities/minigames/index.ts',
  ];
  const allowed = ['world/map/officeMapData.ts', 'modules/inventory/domain/itemCatalog.ts', 'kernel/types/activity.ts'];
  for (const path of blocked) assert.ok(isFrontendUiTarget(path), path);
  for (const path of allowed) assert.ok(!isFrontendUiTarget(path), path);
});

test('shared world and minigame code do not import frontend composition, adapters, or rendering', () => {
  assert.deepEqual(sharedRuntimeViolations, []);
});

// Existing cross-runtime command modules still under src/app are not frontend composition.
const legacyWorkerAppImports = new Set([
  'database/secretSantaRepository.ts:app/secretSantaOperation.ts',
  'routes/minigames.ts:app/runtimeCommandPolicy.ts',
  'services/commandIntent.ts:app/commandEvidence.ts',
  'services/commandIntent.ts:app/runtimeCommandPolicy.ts',
  'services/officeCommands.ts:app/assetAdminOperation.ts',
  'services/officeCommands.ts:app/assetGiftOperation.ts',
  'services/officeCommands.ts:app/commandEvidence.ts',
  'services/officeCommands.ts:app/giftCampaignOperation.ts',
  'services/officeCommands.ts:app/giftCampaignScheduleOperation.ts',
  'services/officeCommands.ts:app/marketOperation.ts',
  'services/officeCommands.ts:app/officeCommands.ts',
  'services/officeCommands.ts:app/runtimeCommandPolicy.ts',
  'services/officeCommands.ts:app/shopOfferOperation.ts',
]);

test('Worker production code does not add dependencies on frontend composition or UI', () => {
  const worker = join(root, 'worker');
  const workerConfig = join(root, 'tsconfig.worker.json');
  const workerApi = new API();
  const snapshot = workerApi.updateSnapshot({ openProjects: [workerConfig] });
  try {
    const project = snapshot.getProject(workerConfig);
    assert.ok(project);
    const violations = new Set<string>();
    for (const entry of readdirSync(worker, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
      const file = join(entry.parentPath, entry.name);
      const path = relative(worker, file).split(sep).join('/');
      if (path.startsWith('tests/')) continue;
      const source = project.program.getSourceFile(file);
      assert.ok(source, 'The architecture scan must parse worker/' + path);

      function inspect(node: Node): void {
        const specifier = importSpecifier(node);
        const target = specifier && localTarget(file, specifier);
        const edge = path + ':' + target;
        if (
          specifier &&
          (packages.test(specifier) ||
            (target &&
              (isFrontendUiTarget(target) || (target.startsWith('app/') && !legacyWorkerAppImports.has(edge)))))
        ) {
          violations.add('worker/' + path + ' → ' + (target ? 'src/' + target : specifier));
        }
        node.forEachChild(inspect);
      }

      inspect(source);
    }
    assert.deepEqual([...violations].sort(), []);
  } finally {
    snapshot.dispose();
    workerApi.close();
  }
});
