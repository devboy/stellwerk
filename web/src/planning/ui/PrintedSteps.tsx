import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { colorName, toneOf } from '../../model/cableColor';
import type { Step } from '../model/steps';
import './print.css';

export type Printed = { title: string; subtitle: string; note?: string; steps: readonly Step[] };

const HEADINGS: Record<Step['kind'], string> = {
  unplug: 'Unplug',
  'take-out': 'Take out',
  'put-in': 'Put in',
  turn: 'Turn',
  reface: 'Panels',
  plug: 'Cables',
};

/** The list on paper, with boxes to tick. Opens the print dialog of the browser and goes away with it. */
export function PrintedSteps({
  printed: { title, subtitle, note, steps },
  onDone,
}: {
  printed: Printed;
  onDone(): void;
}) {
  useEffect(() => {
    window.addEventListener('afterprint', onDone, { once: true });
    window.print();
    return () => window.removeEventListener('afterprint', onDone);
  }, []);
  const kinds = [...new Set(steps.map(({ kind }) => kind))];
  let number = 0;
  return createPortal(
    <article className="printed-steps">
      <header>
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {note && <p>{note}</p>}
      </header>
      {kinds.map(kind => {
        const own = steps.filter(step => step.kind === kind),
          cables = kind === 'plug' || kind === 'unplug';
        return (
          <section key={kind}>
            <h2>{HEADINGS[kind]}</h2>
            <table>
              {cables && (
                <thead>
                  <tr>
                    <th />
                    <th />
                    <th>From</th>
                    <th>To</th>
                    <th>Colour</th>
                    <th>Tags and note</th>
                  </tr>
                </thead>
              )}
              <tbody>
                {own.map(step => (
                  <tr key={step.key}>
                    <td className="printed-steps__box" />
                    <td className="printed-steps__number">{++number}</td>
                    {step.ends ? (
                      <>
                        {step.ends.map((end, index) => (
                          <td key={index}>
                            <b>{end.module}</b> {end.name}
                            <small>{end.place}</small>
                          </td>
                        ))}
                        <td className="printed-steps__colour">
                          <i style={{ borderColor: step.color }} data-tone={toneOf(step.color)} />
                          {colorName(step.color)}
                          {step.ends[0].pin && step.ends[1].pin && <small>clip lead, pin to pin</small>}
                        </td>
                        <td>
                          {step.tags?.join(', ')}
                          {step.note && <small>{step.note}</small>}
                        </td>
                      </>
                    ) : (
                      <td colSpan={4}>
                        {step.title}
                        {step.detail && <small>{step.detail}</small>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </article>,
    document.body,
  );
}
