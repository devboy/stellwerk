import {
  operationsOver,
  VERSION_PATH,
  wires,
  type Backend,
  type ContractError,
  type OperationName,
} from '../generated/contracts.ts';
import { versioned } from './versioned.ts';
import { drawnFaces } from './drawnFaces.ts';
import { BackendError } from './errors.ts';

const PANEL_PATH = /^panels\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|webp|jpg|jpeg|avif)$/;

/** Set at build time: the pictures in public/panels that this build ships. */
declare const __SHIPPED_PANELS__: readonly string[];

async function failure(response: Response): Promise<BackendError> {
  const text = await response.text();
  try {
    const body = JSON.parse(text) as Partial<ContractError>;
    if (body.kind && body.error) return new BackendError(body as ContractError);
  } catch {
    /* A guard in front of the API answers in plain text. */
  }
  return new BackendError({ kind: 'storage', error: text.trim() || `The server answered with ${response.status}.` });
}

function requestFor(name: OperationName, request: object) {
  const wire = wires[name],
    headers: Record<string, string> = {},
    plain: Record<string, unknown> = {},
    form = new FormData();
  let path = wire.path,
    body: BodyInit | undefined,
    parts = false;
  const json = (value: unknown) => {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(value);
  };
  const files: { name: string; content: Blob }[] = [];
  for (const [field, value] of Object.entries(request)) {
    if (value === undefined) continue;
    const [kind, detail] = (wire.fields[field] ?? '').split(',') as [string, string?];
    if (kind === 'rack') {
      if (value !== 'rack') path = VERSION_PATH.replace('{rack}', value as string) + path;
    } else if (kind === 'revision') headers['If-Match'] = value as string;
    else if (kind === 'made-in') headers['X-Stellwerk-Version'] = value as string;
    else if (kind === 'body') json(value);
    else if (kind === 'raw') {
      headers['Content-Type'] = detail!;
      body = value as Blob;
    } else if (kind === 'part') {
      parts = true;
      form.append(detail!, value instanceof Blob ? value : JSON.stringify(value));
    } else if (kind === 'parts') files.push(...(value as typeof files));
    else plain[field] = value;
  }
  // Further files follow the declared parts.
  for (const file of files) form.append(file.name, file.content);
  if (parts) body = form;
  else if (Object.keys(plain).length) json(plain);
  if (wire.method !== 'GET') headers['X-Stellwerk-Write'] = '1';
  return { url: `/api/${path}`, init: { method: wire.method, headers, body } };
}

async function answerOf(name: OperationName, response: Response): Promise<unknown> {
  const wire = wires[name];
  if (wire.reply === 'none') return undefined;
  if (wire.reply === 'file') {
    const content = await response.blob();
    return {
      name: /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? name,
      mediaType: content.type,
      content,
    };
  }
  const value = (await response.json()) as Record<string, unknown>;
  if (!wire.revision) return value;
  const revision = response.headers.get('ETag') ?? '';
  return wire.body ? { [wire.body]: value, revision } : { ...value, revision };
}

/** The server mode: every operation is a request to the Go server this app came from. */
export function httpBackend(fetcher: typeof fetch = (input, init) => fetch(input, init)): Backend {
  const drawn = drawnFaces('/');
  const operations = operationsOver(async (name, request, signal) => {
    // The views ask for pictures at once, so the faces are known before the first rack is handed out.
    if (name === 'loadRack') await drawn.ready(fetcher);
    const { url, init } = requestFor(name, request),
      response = await fetcher(url, { ...init, signal });
    if (!response.ok) throw await failure(response);
    return answerOf(name, response);
  });
  const { writePage, revealPage, ...everywhere } = operations;
  return {
    ...everywhere,
    computer: { writePage, revealPage },
    picture(module) {
      const path = module.panelAsset?.path;
      if (!path || !PANEL_PATH.test(path) || (!path.startsWith('panels/local-') && !__SHIPPED_PANELS__.includes(path)))
        return drawn.of(module);
      return {
        full: `/${path}`,
        get display() {
          return versioned(`/${path.replace(/^panels\//, 'panels/display/')}`);
        },
      };
    },
  };
}
