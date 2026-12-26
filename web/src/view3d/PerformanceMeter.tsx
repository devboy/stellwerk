import { useEffect, useRef } from 'react';
import { createFrameMeter, type FrameReading } from '../rack3d/frameMeter';
import { pictureFrames } from '../frames/pictureFrames';
import type { FrameObserver } from '../rack3d/frameLoop';

export type PerformanceSource = {
  /** Reports frames to the observer until called again with null. */
  watchFrames(observer: FrameObserver | null): void;
  pictureFacts(): { pixelRatio: number; drawCalls: number; gpuMs: number | null };
};

const UPDATE_MS = 250;
const GRAPH = { width: 232, height: 34, topMs: 50, lineMs: 1000 / 60 };

function drawGraph(canvas: HTMLCanvasElement, { history }: FrameReading, idle: boolean) {
  const context = canvas.getContext('2d'),
    ratio = window.devicePixelRatio || 1;
  if (!context) return;
  canvas.width = GRAPH.width * ratio;
  canvas.height = GRAPH.height * ratio;
  context.scale(ratio, ratio);
  const y = (ms: number) => GRAPH.height - Math.min(1, ms / GRAPH.topMs) * GRAPH.height;
  const step = GRAPH.width / 120;
  context.globalAlpha = idle ? 0.4 : 1;
  history.forEach((ms, index) => {
    context.fillStyle = ms > GRAPH.lineMs * 1.5 ? '#e39a5b' : '#fbfaf6';
    context.fillRect(GRAPH.width - (history.length - index) * step, y(ms), Math.max(1, step - 0.3), GRAPH.height);
  });
  context.fillStyle = 'rgba(236, 232, 221, 0.55)';
  context.fillRect(0, y(GRAPH.lineMs), GRAPH.width, 0.75);
}

/** Shows how smoothly the 3D view runs. It only listens to frames that are drawn anyway and never asks for one. */
export function PerformanceMeter({ source }: { source: PerformanceSource }) {
  const rate = useRef<HTMLElement>(null),
    slowest = useRef<HTMLSpanElement>(null),
    details = useRef<HTMLDivElement>(null),
    graph = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let shown = '';
    const meter = createFrameMeter(() => pictureFrames.pace().pictureMs);
    source.watchFrames(meter);
    const update = () => {
      const reading = meter.read(performance.now()),
        facts = source.pictureFacts(),
        idle = reading.fps === null;
      const texts = [
        idle ? 'idle' : `${Math.round(reading.fps!)}, ${reading.even ? 'even' : 'uneven'}`,
        `${idle ? '' : `slowest ${reading.slowest!.toFixed(1)} ms · `}${Math.round(1000 / pictureFrames.pace().refreshMs)} Hz · ×${Number(facts.pixelRatio.toFixed(2))}`,
        `${facts.drawCalls} draw calls${facts.gpuMs === null ? '' : ` · GPU ${facts.gpuMs.toFixed(1)} ms`}${reading.missed ? ` · ${reading.missed} missed` : ''}`,
      ] as const;
      const next = texts.join('|');
      if (idle && next === shown) return;
      shown = next;
      rate.current!.textContent = texts[0];
      slowest.current!.textContent = texts[1];
      details.current!.textContent = texts[2];
      drawGraph(graph.current!, reading, idle);
    };
    const timer = window.setInterval(update, UPDATE_MS);
    update();
    return () => {
      window.clearInterval(timer);
      source.watchFrames(null);
    };
  }, [source]);
  return (
    <aside className="rack3d__meter" aria-label="Performance meter">
      <div>
        <strong ref={rate} />
        <span ref={slowest} />
      </div>
      <canvas ref={graph} style={{ width: GRAPH.width, height: GRAPH.height }} />
      <div className="rack3d__meterDetails" ref={details} />
    </aside>
  );
}
