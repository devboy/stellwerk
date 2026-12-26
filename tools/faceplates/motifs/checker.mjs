import { path } from '../svg.mjs';

/** A chessboard of small diamonds that fades towards one end, over the given areas `[x, y, width, height]`. */
export default function checker(plate, { color, areas, pitch = 2.6, size = 0.75, opacity = 0.45 }) {
  return areas
    .map(([left, top, width, height]) => {
      const bands = [[], [], [], []];
      for (let row = 0; row * pitch <= height; row += 1) {
        for (let column = row % 2; column * pitch <= width; column += 2) {
          const x = left + column * pitch,
            y = top + row * pitch;
          bands[Math.min(3, Math.floor(((row * pitch) / height) * 4))].push(
            `M${x.toFixed(2)} ${(y - size).toFixed(2)}l${size} ${size}l${-size} ${size}l${-size} ${-size}z`,
          );
        }
      }
      return bands
        .map((marks, band) =>
          path(marks.join(''), { fill: color, 'fill-opacity': Math.round(opacity * (1 - band * 0.2) * 100) / 100 }),
        )
        .join('');
    })
    .join('');
}
