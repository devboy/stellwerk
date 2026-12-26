import { backend } from '../backend';
import { panelAssetURL } from '../client/assets';
import type { Definition, Source } from '../generated/contracts.ts';
import { panelAssetSourceIsValid } from '../model/libraryDraft';
import { SOURCE_PROBLEM } from './panelImageProblem';
import type { PanelAsset } from './useAnchorMove';

export type Permission = NonNullable<PanelAsset['permission']>;

/** The source as it is stored: trimmed, and without an empty licence. Throws if it is no web address. */
export function checkedSource({ url, label, license }: Source): Source {
  const source = { url: url.trim(), label: label.trim(), ...(license?.trim() ? { license: license.trim() } : {}) };
  if (!panelAssetSourceIsValid(source)) throw new Error(SOURCE_PROBLEM);
  return source;
}

function trusted(definition: Definition, asset: PanelAsset): PanelAsset {
  if (!panelAssetURL({ ...definition, panelAsset: asset })) throw new Error('The picture could not be stored.');
  return asset;
}

/** Stores a picture just as it was picked. */
export async function uploadAsIs(
  definition: Definition,
  image: Blob,
  source: Source,
  permission: Permission | '',
): Promise<PanelAsset> {
  const { path } = await backend().addPicture({ image });
  return trusted(definition, { path, source, permission: permission || undefined });
}

/** Stores a picture that was fitted to cover the panel exactly. */
export async function uploadFitted(
  definition: Definition,
  png: Blob,
  source: Source,
  permission: Permission | '',
): Promise<PanelAsset> {
  const { path } = await backend().addPreparedPicture({ png });
  return trusted(definition, { path, source, registration: 'mapped', permission: permission || undefined });
}
