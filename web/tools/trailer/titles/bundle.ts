import { fileURLToPath } from 'node:url';
import { build, type Rollup } from 'vite';

/** The title page as one script and one style sheet, the app's font inside it. */
export type PageCode = { script: string; style: string };

export async function bundlePage(page: URL): Promise<PageCode> {
  const built = await build({
    configFile: false,
    root: fileURLToPath(new URL('.', page)),
    logLevel: 'error',
    publicDir: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      minify: false,
      // The page reads the motion tokens as they are written.
      cssMinify: false,
      lib: {
        entry: fileURLToPath(page),
        formats: ['iife'],
        name: 'titlePage',
        cssFileName: 'titles',
      },
    },
  });
  const [{ output }] = [built].flat() as Rollup.RollupOutput[];
  const style = output.find(file => file.type === 'asset' && file.fileName.endsWith('.css')) as Rollup.OutputAsset;
  return { script: output[0].code, style: String(style.source) };
}
