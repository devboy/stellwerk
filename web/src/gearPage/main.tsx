// A page to look at one device with: in 3D on the desk, and each side in 2D beside what its data says. It is built by
// itself (`make gear-page`) and no part of the app. The address says which: ?gear=<maker>/<model>&view=above.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { backend, setBackend } from '../backend';
import { modulePictures } from '../backend/pictures';
import type { Gear } from '../generated/contracts';
import { gearSides, gearFace } from '../hardware/gearFace';
import type { GearValues } from '../rack3d/gear/object';
import { DrawnSide, MeasuredSide } from './Side';
import { openStage, type View } from './stage';
import '../app.css';
import '../rack2d/rack2d.css';
import './gearPage.css';

const DEVICES = Object.values(
  import.meta.glob<Gear>('../../../data/gear/*/*/gear.json', { eager: true, import: 'default' }),
);

/** Around a device of this size, `jacks` from where a hand plugs them in, and each side wall that carries something. */
const viewsOf = ({
  size: { widthMm: w, heightMm: h, depthMm: d },
  body,
  back,
  left,
  right,
}: Gear): Record<string, View> => {
  const jacks = back.ports.map(({ xMm }) => body.widthMm / 2 - xMm),
    x = jacks.length ? jacks.reduce((sum, at) => sum + at) / jacks.length : 0;
  return {
    // Someone sitting at the desk.
    seat: { from: [-130, 470, d / 2 + 520], at: [0, h * 0.2, 0] },
    angle: { from: [-w * 0.65, w * 0.9, d / 2 + w], at: [0, h * 0.2, 0] },
    above: { from: [0, w * 1.75, 1], at: [0, 0, 0] },
    behind: { from: [w * 0.3, w * 0.5, -w * 1.45], at: [0, h * 0.4, 0], light: [900, 1500, -1300] },
    jacks: { from: [x + 40, h + 110, -d / 2 - 190], at: [x, h * 0.45, -d / 2], light: [900, 1500, -1300] },
    keys: { from: [-20, 190, d / 2 + 150], at: [10, h * 0.7, d * 0.12] },
    ...(left && { left: { from: [-w / 2 - d * 1.4, h + 90, d * 0.35], at: [-w / 2, h * 0.4, 0] } }),
    ...(right && { right: { from: [w / 2 + d * 1.4, h + 90, d * 0.35], at: [w / 2, h * 0.4, 0] } }),
  };
};

function Page() {
  const asked = new URLSearchParams(window.location.search);
  const [device] = useState(() => DEVICES.find(({ id }) => id === asked.get('gear')) ?? DEVICES[0]!),
    [name, setName] = useState(asked.get('view') ?? 'seat'),
    views = viewsOf(device);
  // Settings, to see that what is noted shows: &values={"crossfader":64}.
  const [values] = useState(() => JSON.parse(asked.get('values') ?? '{}') as GearValues);
  const host = useRef<HTMLDivElement>(null),
    stage = useRef<ReturnType<typeof openStage> | null>(null);
  useEffect(() => {
    const opened = openStage(host.current!, device, values, rests => {
      document.documentElement.dataset.rests = String(rests);
    });
    stage.current = opened;
    return opened.close;
  }, [device, values]);
  useEffect(() => stage.current?.look(views[name] ?? views.seat!), [name, device, values]);
  return (
    <main className="gear-page">
      <nav>
        {DEVICES.map(({ id, manufacturer, model }) => (
          <button key={id} aria-pressed={id === device.id} onClick={() => (window.location.search = `gear=${id}`)}>
            {manufacturer} {model}
          </button>
        ))}
        {Object.keys(views).map(view => (
          <button key={view} data-view={view} aria-pressed={view === name} onClick={() => setName(view)}>
            {view}
          </button>
        ))}
      </nav>
      <div className="stage" ref={host} />
      <div className="sides">
        {gearSides(device).map(side => {
          const definition = gearFace(device, side);
          return (
            <section key={side} data-side={side}>
              <h2>{side}</h2>
              <div className="side">
                <DrawnSide definition={definition} values={values} />
                <MeasuredSide definition={definition} />
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}

const pictures = modulePictures(import.meta.env.BASE_URL, () => undefined);
setBackend({ ...backend(), picture: pictures.of });
await pictures.gearReady(fetch);
createRoot(document.getElementById('root')!).render(<Page />);
