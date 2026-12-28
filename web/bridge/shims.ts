/**
 * Stands in for the MCP SDK's platform module in the bundle. The SDK's own brings a JSON Schema compiler for checking
 * what a client's user answers to a question, which the bridge never asks; the calls it takes are checked by the page.
 */
export { default as process } from 'node:process';

export class DefaultJsonSchemaValidator {
  getValidator(): never {
    throw new Error('The bridge asks the client for nothing that would need checking.');
  }
}
