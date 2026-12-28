/** The tools the agent is offered: one per declared edit, made from the list it is handed, and the two of the link. */
import type { Tool } from '@modelcontextprotocol/server';
import type { Shape } from '../src/model/edits/list.ts';
import { CONNECT_DESCRIPTION } from './words.ts';

export type Declaration = { name: string; title: string; description: string; reads: boolean; params: Shape };

/** The declared edits, and how a shape reads as JSON Schema. */
export type EditList = { edits: readonly Declaration[]; schemaOf(shape: Shape): object };

const LINK_TOOLS: Tool[] = [
  {
    name: 'connect',
    title: 'Connect to Stellwerk',
    description: CONNECT_DESCRIPTION,
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string', description: 'The pairing code, like XXXX-XXXX.' } },
      required: ['code'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: 'disconnect',
    title: 'Disconnect from Stellwerk',
    description: 'Ends the link to the Stellwerk page.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false },
  },
];

export const toolsOf = ({ edits, schemaOf }: EditList): Tool[] => [
  ...edits.map(({ name, title, description, reads, params }) => ({
    name,
    title,
    description,
    inputSchema: schemaOf(params) as Tool['inputSchema'],
    annotations: { readOnlyHint: reads },
  })),
  ...LINK_TOOLS,
];
