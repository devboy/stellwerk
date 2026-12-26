import type { Port } from '../generated/contracts';

export function portVisualKind(port: Port): 'jack' | 'contact' {
  return port.physicalType === 'contact' ? 'contact' : 'jack';
}
