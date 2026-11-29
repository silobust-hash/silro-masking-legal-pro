import { defineConfig } from 'tsdown';

// Peer/optional dependencies — consumers install these as needed.
// Never inline into the bundle; tsdown raises a build ERROR otherwise.
const PEER_EXTERNALS = ['react', 'express', 'xlsx', 'jszip', 'mammoth', 'pdf-parse', 'tesseract.js'];

export default defineConfig([
  // Library build: ESM (.mjs) + CJS (.js), dual types via postbuild
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    outDir: 'dist',
    external: PEER_EXTERNALS,
    fixedExtension: false,
    outputOptions: {
      codeSplitting: false,
    },
    outExtensions({ format }) {
      return { js: format === 'cjs' ? '.js' : '.mjs' };
    },
  },
  // CLI build
  {
    entry: { 'index.cli': 'src/cli/index.ts' },
    format: ['cjs'],
    outDir: 'dist',
    dts: false,
    external: PEER_EXTERNALS,
    banner: '#!/usr/bin/env node',
    outputOptions: {
      codeSplitting: false,
    },
  },
  // Pattern testing CLI build
  {
    entry: ['src/cli/test-pattern.ts'],
    format: ['cjs'],
    outDir: 'dist/cli',
    dts: false,
    external: PEER_EXTERNALS,
    banner: '#!/usr/bin/env node',
    outputOptions: {
      codeSplitting: false,
    },
  },
  // Worker thread (WorkerPool loads dist/workers/worker.js)
  {
    entry: ['src/workers/worker.ts'],
    format: ['cjs'],
    outDir: 'dist/workers',
    dts: false,
    external: PEER_EXTERNALS,
    outputOptions: {
      codeSplitting: false,
    },
  },
  // React subpath: openredaction/react (bundles core + hooks, react external)
  {
    entry: ['src/integrations/react.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    outDir: 'dist',
    clean: false,
    external: PEER_EXTERNALS,
    fixedExtension: false,
    outputOptions: {
      codeSplitting: false,
    },
    outExtensions({ format }) {
      return { js: format === 'cjs' ? '.js' : '.mjs' };
    },
  },
  // Node HTTP: APIServer + PrometheusServer (node:http) — not in main entry
  {
    entry: ['src/server.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    outDir: 'dist',
    clean: false,
    external: PEER_EXTERNALS,
    fixedExtension: false,
    outputOptions: {
      codeSplitting: false,
    },
    outExtensions({ format }) {
      return { js: format === 'cjs' ? '.js' : '.mjs' };
    },
  },
]);
