import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import { agentOrigin } from '../src/agent/wire/protocol.ts';

/** Everything the app loads is its own: a rack from a link or a file can never make it ask another server. */
function policy(
  agentPorts: readonly number[],
  inline: { scripts: string[]; styles: string[]; styleAttributes: string[] },
) {
  const hashes = (texts: string[]) =>
    texts.map(text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`);
  return Object.entries({
    'default-src': ["'none'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'", ...hashes(inline.scripts)],
    'worker-src': ["'self'"],
    'style-src': ["'self'", ...hashes(inline.styles)],
    ...(inline.styleAttributes.length && { 'style-src-attr': ["'unsafe-hashes'", ...hashes(inline.styleAttributes)] }),
    'img-src': ["'self'", 'blob:', 'data:'],
    'media-src': ["'self'", 'blob:'],
    'font-src': ["'self'"],
    // The only addresses off the page's own origin: agent bridges on this device.
    'connect-src': ["'self'", 'blob:', 'data:', ...agentPorts.map(agentOrigin)],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
  })
    .map(([directive, sources]) => `${directive} ${sources.join(' ')}`)
    .join('; ');
}

const found = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map(([, text]) => text!).filter(Boolean);

/** Puts the policy into the built start page. The development server is left alone: it injects scripts of its own. */
export const contentSecurityPolicy = (agentPorts: readonly number[]): Plugin => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: html => [
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: policy(agentPorts, {
            scripts: found(html, /<script\b(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g),
            styles: found(html, /<style\b[^>]*>([\s\S]*?)<\/style>/g),
            styleAttributes: found(html, /\sstyle="([^"]*)"/g),
          }),
        },
        injectTo: 'head-prepend',
      },
    ],
  },
});
