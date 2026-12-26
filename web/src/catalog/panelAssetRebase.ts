import type { Control, PanelAssetOriginalFrame, Port } from '../generated/contracts';
import { fitSourceContainRectMm, makePanelImageMapping } from '../hardware/panelImageMapping.ts';
import type { PanelImageRegistration } from '../hardware/panelImageMapping.ts';
import { isIndependentPhysicalControl, resolveControlPhysicalSite } from '../hardware/physicalControlBinding.ts';

export type RebaseAnchor = { domain: 'port'; anchor: Port } | { domain: 'control'; anchor: Control };
export type RebaseSite = {
  kind: 'port' | 'control';
  id: string;
  label: string;
  before: { x: number; y: number };
  proposed: { x: number; y: number };
};
export type RebaseFrame = PanelAssetOriginalFrame;
export type RebaseInput = {
  sourceSha256: string;
  frame: RebaseFrame | undefined;
  currentEnvelopeMm: { width: number; height: number };
  canonicalSizePx: { width: number; height: number };
  nextRegistration: PanelImageRegistration;
  ports: Port[];
  controls: Control[];
};
export type RebaseResult = { eligible: true; sites: RebaseSite[] } | { eligible: false; excluded: string[] };

export function registrationChoiceIsValid(
  choice: 'keep' | 'rebase',
  keptAnchorsValid: boolean,
  preview: RebaseResult | null,
): boolean {
  return choice === 'keep' ? keptAnchorsValid : preview?.eligible === true;
}

const registrationFromFrame = ({
  sourceSizePx,
  cropPx,
  sourceOrientationDeg,
  envelopeMm,
  faceRectMm,
}: PanelAssetOriginalFrame): PanelImageRegistration => ({
  sourceSizePx,
  cropPx,
  sourceOrientationDeg,
  envelopeMm,
  faceRectMm,
});

/** Maps current panel sites through the canonical raster and original-source registration. */
export function rebasePanelAnchors(input: RebaseInput): RebaseResult {
  const { frame, sourceSha256, currentEnvelopeMm, canonicalSizePx, nextRegistration } = input;
  if (
    !frame ||
    !/^[a-f0-9]{64}$/.test(sourceSha256) ||
    !/^[a-f0-9]{64}$/.test(frame.sourceSha256) ||
    frame.sourceSha256 !== sourceSha256
  )
    return { eligible: false, excluded: ['Original source hash does not match a complete saved frame.'] };
  const physicalSites = new Map<string, Control | null>();
  for (const control of input.controls)
    physicalSites.set(
      control.id,
      isIndependentPhysicalControl(control) ? control : resolveControlPhysicalSite(input.controls, control.id),
    );
  const uniquePhysicalSites = new Map(
    [...physicalSites.values()].filter((site): site is Control => Boolean(site)).map(site => [site.id, site]),
  );
  const anchors: RebaseAnchor[] = [
    ...input.ports.map(anchor => ({ domain: 'port' as const, anchor })),
    ...[...uniquePhysicalSites.values()].map(anchor => ({ domain: 'control' as const, anchor })),
  ];
  const unresolvedBindings = input.controls
    .filter(control => control.physicalBinding && !physicalSites.get(control.id))
    .map(control => `control:${control.label} (${control.id})`);
  const oldMapping = makePanelImageMapping(registrationFromFrame(frame));
  const nextMapping = makePanelImageMapping(nextRegistration);
  const contain = fitSourceContainRectMm(canonicalSizePx, currentEnvelopeMm);
  const historicalFit = fitSourceContainRectMm(canonicalSizePx, frame.envelopeMm);
  const currentRasterMapping =
    contain &&
    makePanelImageMapping({
      sourceSizePx: canonicalSizePx,
      cropPx: { x: 0, y: 0, ...canonicalSizePx },
      sourceOrientationDeg: 0,
      envelopeMm: { width: contain.width, height: contain.height },
      faceRectMm: { x: 0, y: 0, width: contain.width, height: contain.height },
    });
  const historicalRasterMapping =
    historicalFit &&
    makePanelImageMapping({
      sourceSizePx: canonicalSizePx,
      cropPx: { x: 0, y: 0, ...canonicalSizePx },
      sourceOrientationDeg: 0,
      envelopeMm: { width: historicalFit.width, height: historicalFit.height },
      faceRectMm: { x: 0, y: 0, width: historicalFit.width, height: historicalFit.height },
    });
  if (!oldMapping || !nextMapping || !contain || !historicalFit || !currentRasterMapping || !historicalRasterMapping)
    return {
      eligible: false,
      excluded: [
        ...input.ports.map(anchor => `port:${anchor.label} (${anchor.id})`),
        ...input.controls.map(anchor => `control:${anchor.label} (${anchor.id})`),
      ],
    };

  const sites: RebaseSite[] = [];
  const excluded: string[] = [...unresolvedBindings];
  const anchorSites = new Map<string, RebaseSite>();
  for (const { domain, anchor } of anchors) {
    const key = `${domain}:${anchor.id}`;
    const { xMm, yMm } = anchor;
    if (
      ![xMm, yMm].every(Number.isFinite) ||
      xMm < contain.x ||
      yMm < contain.y ||
      xMm > contain.x + contain.width ||
      yMm > contain.y + contain.height
    ) {
      excluded.push(`${key} ${anchor.label} (${anchor.id})`);
      continue;
    }
    const currentPixel = currentRasterMapping.envelopeMmToSourcePixel({ x: xMm - contain.x, y: yMm - contain.y });
    const historicalContained = currentPixel && historicalRasterMapping.sourcePixelToEnvelopeMm(currentPixel);
    const historical = historicalContained && {
      x: historicalContained.x + historicalFit.x,
      y: historicalContained.y + historicalFit.y,
    };
    const source = historical && oldMapping.envelopeMmToSourcePixel(historical);
    const proposed = source && nextMapping.sourcePixelToEnvelopeMm(source);
    if (!proposed) {
      excluded.push(`${key} ${anchor.label} (${anchor.id})`);
      continue;
    }
    anchorSites.set(key, {
      kind: domain,
      id: anchor.id,
      label: anchor.label,
      before: { x: xMm, y: yMm },
      proposed: { x: proposed.x, y: proposed.y },
    });
  }
  for (const site of anchorSites.values()) sites.push(site);
  for (const control of input.controls) {
    if (!control.physicalBinding) continue;
    const physicalSite = physicalSites.get(control.id);
    const mapped = physicalSite && anchorSites.get(`control:${physicalSite.id}`);
    if (mapped)
      sites.push({
        kind: 'control',
        id: control.id,
        label: control.label,
        before: { x: control.xMm, y: control.yMm },
        proposed: mapped.proposed,
      });
    else if (physicalSite) excluded.push(`control:${control.label} (${control.id})`);
  }
  return excluded.length ? { eligible: false, excluded } : { eligible: true, sites };
}

export function applyRebase<T extends { id: string; xMm: number; yMm: number }>(
  items: T[],
  sites: RebaseSite[],
  kind: RebaseSite['kind'],
): T[] {
  const positions = new Map(sites.filter(site => site.kind === kind).map(site => [site.id, site.proposed]));
  return items.map(item => {
    const point = positions.get(item.id);
    return point ? { ...item, xMm: point.x, yMm: point.y } : item;
  });
}
