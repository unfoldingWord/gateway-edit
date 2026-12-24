import { defineConfig, loadEnv, transformWithEsbuild } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Load env file based on `mode` in the current working directory.
  // Set the third parameter to '' to load all env regardless of the `VITE_` prefix.
  const env = loadEnv(mode, process.cwd(), '')

  // sibling repos used from their local src (see scripts/use-local-deps.sh)
  const localRepos = [
    ['VITE_USE_LOCAL_RCL', 'translation-helps-rcl'],
    ['VITE_USE_LOCAL_SCRIPTURE_RCL', 'single-scripture-rcl'],
    ['VITE_USE_LOCAL_GITEA_TOOLKIT', 'gitea-react-toolkit'],
    ['VITE_USE_LOCAL_SCRIPTURE_RESOURCES_RCL', 'scripture-resources-rcl'],
    ['VITE_USE_LOCAL_SCRIPTURE_TSV', 'uw-scripture-tsv'],
  ].filter(([flag]) => env[flag] === 'true')
    .map(([, repo]) => path.resolve(__dirname, '..', repo, 'src') + path.sep)
  const isLocalRepoJs = (id) => id.endsWith('.js') && localRepos.some(dir => id.startsWith(dir))

  return {
    plugins: [
      // the local RCL sources put JSX in .js files, which Vite only compiles as plain JS
      localRepos.length && {
        name: 'local-rcl-jsx-in-js',
        enforce: 'pre',
        transform(code, id) {
          if (!isLocalRepoJs(id.split('?')[0])) {
            return null
          }
          return transformWithEsbuild(code, id, { loader: 'jsx', jsx: 'automatic' })
        },
      },
      react(),
      {
        name: 'rcl-local-warning',
        configResolved() {
          if (env.VITE_USE_LOCAL_RCL === 'true') {
            console.log('\x1b[33m%s\x1b[0m', '⚠️  Using local translation-helps-rcl from ../translation-helps-rcl/src');
          }
          if (env.VITE_USE_LOCAL_SCRIPTURE_RCL === 'true') {
            console.log('\x1b[33m%s\x1b[0m', '⚠️  Using local single-scripture-rcl from ../single-scripture-rcl/src');
          }
          if (env.VITE_USE_LOCAL_GITEA_TOOLKIT === 'true') {
            console.log('\x1b[33m%s\x1b[0m', '⚠️  Using local gitea-react-toolkit from ../gitea-react-toolkit/src');
          }
          if (env.VITE_USE_LOCAL_SCRIPTURE_RESOURCES_RCL === 'true') {
            console.log('\x1b[33m%s\x1b[0m', '⚠️  Using local scripture-resources-rcl from ../scripture-resources-rcl/src');
          }
          if (env.VITE_USE_LOCAL_SCRIPTURE_TSV === 'true') {
            console.log('\x1b[33m%s\x1b[0m', '⚠️  Using local uw-scripture-tsv from ../uw-scripture-tsv/src');
          }
        }
      }
    ],
    resolve: {
      alias: {
        'translation-helps-rcl': env.VITE_USE_LOCAL_RCL === 'true'
          ? path.resolve(__dirname, '../translation-helps-rcl/src')
          : 'translation-helps-rcl',
        'single-scripture-rcl': env.VITE_USE_LOCAL_SCRIPTURE_RCL === 'true'
          ? path.resolve(__dirname, '../single-scripture-rcl/src')
          : 'single-scripture-rcl',
        'gitea-react-toolkit': env.VITE_USE_LOCAL_GITEA_TOOLKIT === 'true'
          ? path.resolve(__dirname, '../gitea-react-toolkit/src')
          : 'gitea-react-toolkit',
        'scripture-resources-rcl': env.VITE_USE_LOCAL_SCRIPTURE_RESOURCES_RCL === 'true'
          ? path.resolve(__dirname, '../scripture-resources-rcl/src')
          : 'scripture-resources-rcl',
        'uw-scripture-tsv': env.VITE_USE_LOCAL_SCRIPTURE_TSV === 'true'
          ? path.resolve(__dirname, '../uw-scripture-tsv/src')
          : 'uw-scripture-tsv',
        '@': path.resolve(__dirname, './src'),
        '@components': path.resolve(__dirname, './src/components'),
        '@context': path.resolve(__dirname, './src/context'),
        '@hooks': path.resolve(__dirname, './src/hooks'),
        '@utils': path.resolve(__dirname, './src/utils'),
        '@common': path.resolve(__dirname, './src/common'),
        '@styles': path.resolve(__dirname, './src/styles'),
      },
      extensions: ['.js', '.jsx', '.ts', '.tsx', '.json', '.css'],
      // when sibling repos are aliased locally, use this app's single copy of these packages
      dedupe: [
        'react', 'react-dom',
        '@mui/material', '@mui/icons-material', '@mui/styles', '@emotion/react', '@emotion/styled',
        '@material-ui/core', '@material-ui/icons', '@material-ui/lab', '@material-ui/styles',
      ],
    },
    css: {
      modules: {
        localsConvention: 'camelCase',
      },
    },
    optimizeDeps: {
      esbuildOptions: {
        // the dependency scan also reads the local RCL sources, so let it parse JSX in .js files
        ...(localRepos.length ? { loader: { '.js': 'jsx' } } : {}),
        plugins: [
          {
            // single-scripture-rcl's dist imports TypeScript types as values (e.g.
            // ScriptureALignmentEditProps), which esbuild rejects when pre-bundling.
            // Loading it as TSX drops imports that are only used as types.
            name: 'single-scripture-rcl-type-imports',
            setup(build) {
              build.onLoad({ filter: /single-scripture-rcl[\\/]dist[\\/].*\.js$/ }, async (args) => ({
                contents: await fs.promises.readFile(args.path, 'utf8'),
                loader: 'tsx',
              }))
            },
          },
        ],
      },
      // only scan the app entry, not stray HTML such as the coverage reports
      entries: ['index.html'],
      exclude: ['canvas'],
      include: [
        '@material-ui/core',
        '@material-ui/core/styles',
        '@material-ui/icons',
      ],
    },
    define: {
      'process.env': {
        NODE_ENV: JSON.stringify(mode),
        NEXT_PUBLIC_BUILD_NUMBER: JSON.stringify(
          process.env.NEXT_PUBLIC_BUILD_NUMBER || ''
        ),
        NEXT_PUBLIC_BUILD_BRANCH: JSON.stringify(
          process.env.NEXT_PUBLIC_BUILD_BRANCH || ''
        ),
        NEXT_PUBLIC_BUILD_CONTEXT: JSON.stringify(
          process.env.NEXT_PUBLIC_BUILD_CONTEXT || ''
        ),
        VITE_USE_LOCAL_RCL: JSON.stringify(env.VITE_USE_LOCAL_RCL === 'true'),
        VITE_USE_LOCAL_SCRIPTURE_RCL: JSON.stringify(env.VITE_USE_LOCAL_SCRIPTURE_RCL === 'true'),
        VITE_USE_LOCAL_GITEA_TOOLKIT: JSON.stringify(env.VITE_USE_LOCAL_GITEA_TOOLKIT === 'true'),
        VITE_USE_LOCAL_SCRIPTURE_RESOURCES_RCL: JSON.stringify(env.VITE_USE_LOCAL_SCRIPTURE_RESOURCES_RCL === 'true'),
      },
    }
  }
})
