import { useEffect, useRef } from 'react';
import type { CableSide } from '../model/cableInHand';
import type { FilmCamera } from '../rack3d/view/filmCamera';
import type { FilmPlates } from '../rack3d/view/filmPlates';
import type { Action, Workbench } from './api';

export type WorkbenchReport = {
  hand: {
    kind: Workbench['hand']['kind'];
    cable?: unknown;
    modules?: { ids: readonly string[]; leader: string; aim: unknown; error: string | null };
  };
  selection: Workbench['selection'];
  part: Workbench['part'];
  view: Workbench['view'];
  sheet: string | null;
  focusedId: string | null;
  menuCableId: string | null;
  saving: boolean;
  atRest: boolean;
  /** No device's back is coming up or going down. */
  backsStill: boolean;
  actions: { id: string; keys: readonly string[]; possible: boolean }[];
  /** Client pixels, or null when it is out of view. */
  place(
    kind: 'jack' | 'control' | 'plug' | 'module' | 'cable' | 'holder' | 'steel' | 'grip',
    id?: string,
    part?: string,
  ): { x: number; y: number } | null;
  /** In 3D: every jack in client pixels and in the scene, and the ends of every drawn cable. */
  jacks(): { key: string; at: { x: number; y: number } | null; world: readonly number[] }[];
  lines(): { id: string | null; ends: readonly (readonly number[])[]; middle: readonly number[] }[];
  /** In 3D: how many times a cable has been worked out so far. */
  hung(): number;
};

declare global {
  interface Window {
    __stellwerkTest?: {
      studio(): WorkbenchReport;
      /** In 3D: the camera for a script that films the app, see `tools/trailer`. */
      camera(): (FilmCamera & FilmPlates) | null;
    };
  }
}

const centre = (element: Element | null | undefined) => {
  const box = element?.getBoundingClientRect();
  return box && box.width > 0 && getComputedStyle(element!).visibility !== 'hidden'
    ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    : null;
};

/** Lets browser tests see what the studio is doing, in a build made with VITE_TEST_HOOKS. It only reads, but for the camera it lends to a film. */
export function useTestHook(
  workbench: Workbench,
  menuCableId: string | null,
  actions: readonly Action[],
  saving: boolean,
) {
  const latest = useRef({ workbench, menuCableId, actions, saving });
  latest.current = { workbench, menuCableId, actions, saving };
  useEffect(() => {
    if (!import.meta.env.VITE_TEST_HOOKS) return;
    const studio = (): WorkbenchReport => {
      const {
          workbench: { hand, selection, part, view, sheet, focusedId, scene3D },
          menuCableId,
          actions: all,
          saving: busy,
        } = latest.current,
        three = scene3D(),
        facts = three?.inspect;
      const canvas = document.querySelector('[data-testid=rack3d-canvas]')?.getBoundingClientRect();
      return {
        hand:
          hand.kind === 'cable'
            ? { kind: 'cable', cable: hand.cable }
            : hand.kind === 'modules'
              ? {
                  kind: 'modules',
                  modules: {
                    ids: hand.modules.ids,
                    leader: hand.modules.leader,
                    aim: hand.drop.aim,
                    error: hand.drop.error,
                  },
                }
              : { kind: 'empty' },
        selection,
        part,
        view,
        sheet,
        focusedId,
        menuCableId,
        saving: busy,
        atRest:
          !busy &&
          (view === '2D'
            ? !document.getAnimations().some(({ playState }) => playState === 'running')
            : !!three?.atRest()),
        actions: all.map(({ id, keys = [], when }) => ({ id, keys, possible: !when || when() })),
        backsStill: facts?.backsStill() ?? true,
        jacks: () =>
          (facts?.jacks() ?? []).map(({ key, at, world }) => ({
            key,
            at: at && canvas ? { x: canvas.left + at[0], y: canvas.top + at[1] } : null,
            world,
          })),
        lines: () => facts?.lines() ?? [],
        hung: () => facts?.hung() ?? 0,
        place(kind, id = '', detail = '') {
          if (kind === 'grip') return centre(document.querySelectorAll('.grip button')[detail === 'to' ? 1 : 0]);
          const edge = kind === 'holder' && centre(document.querySelector(`.edge-holder [data-color="${id}"]`));
          if (edge) return edge;
          if (view === '3D') {
            const at = !facts
              ? null
              : kind === 'jack' || kind === 'control'
                ? facts.site(id, detail)
                : kind === 'plug'
                  ? facts.plug(id, detail as CableSide)
                  : facts[kind](id);
            return at && canvas ? { x: canvas.left + at[0], y: canvas.top + at[1] } : null;
          }
          const name = CSS.escape(id);
          if (kind === 'control')
            return centre(document.querySelector(`[data-testid="rack-control-${name}-${CSS.escape(detail)}"]`));
          if (kind === 'jack')
            return centre(document.querySelector(`[data-testid="rack-port-${name}-${CSS.escape(detail)}"]`));
          if (kind === 'plug')
            return centre(document.querySelector(`.rack2d-plug[data-cable-id="${name}"][data-side="${detail}"]`));
          if (kind === 'module') return centre(document.querySelector(`[data-instance-id="${name}"] .rack2d-panel`));
          const line =
              kind === 'cable'
                ? document.querySelector<SVGPathElement>(`[data-connection-id="${name}"] .rack2d-cable`)
                : null,
            matrix = line?.getScreenCTM(),
            middle = line?.getPointAtLength(line.getTotalLength() / 2);
          return matrix && middle ? { x: middle.x * matrix.a + matrix.e, y: middle.y * matrix.d + matrix.f } : null;
        },
      };
    };
    window.__stellwerkTest = { studio, camera: () => latest.current.workbench.scene3D()?.filmCamera ?? null };
    return () => {
      delete window.__stellwerkTest;
    };
  }, []);
}
