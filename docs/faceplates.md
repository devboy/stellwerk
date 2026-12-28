# Drawing a faceplate

Stellwerk draws its own module faces. A face is made from two things: what the library knows about the module
(`data/library/<maker>/<model>/module.json`) and a short description of what is printed on it
(`tools/faceplates/modules/<name>.json`). The build draws every face; a module without a description gets a plain one
with its parts named, so nothing has to be drawn for a new module to work.

```sh
npm --prefix web ci                                                   # once
node tools/faceplates/draw.mjs /tmp/faces <maker>/<model>             # draw one and list what is wrong
```

It writes a PNG and an SVG and reports lettering that touches lettering, a part, a line, a frame or a screw, jacks and
controls without a name, and rules that fit nothing. A face is done when it says "no overlapping or missing labels" and
you have looked at it.

| option                              | what                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| `--parts`                           | lists ids, shapes, positions and sizes of jacks and controls: start here            |
| `--photos dir`                      | puts your own photograph beside the drawing, from the folder of your Stellwerk data |
| `--grid`                            | a 5 mm grid over that comparison                                                    |
| `--zoom x,y,w,h`                    | that region of both, large, with a 1 mm grid: measure here                          |
| `--all`, `--set`, `--overview file` | faces without a description, all side by side, a small sheet of many                |

## What may be drawn

- Facts: size, position, kind and colour of parts, what labels say, which parts belong together.
- Nothing is traced or vectorised, and no piece of a photograph goes into a file. A photograph is only looked at.
- No logo, no lettering that imitates a maker's, no copied illustration or ornament. Names are set in plain type.
- What may follow the original: lines that show a function, frames that group, plain technical signs (arrows, wave
  shapes, ticks, scales), colours, and where labels and parts are.
- What may not: anything drawn for its own sake or with an individual form, such as sunbursts, spirals, groups of dots,
  shaped title badges, drawn letterforms or unusual key outlines. The test: is what we drew the same kind of figure as
  the maker's at that place? Then it goes, even if its lines differ: his stars are not ours in another number. A
  different figure of our own may stay, also where he has something. Plain is always fine.

## Parts belong to the library

What a part is, how large it is and what colour it has goes into `module.json`, because the 3D view builds its bodies
from the same fields. A colour that differs between faceplates goes into that variant: of a jack
`color`, `sleeveColor` and `nutColor`; of a control `color`, `bodyColor`, `capFinish`, `bodyFinish`, `markColor`,
`bezel`, `collar`, `nutColor` and `skirt` (its `color`, `ink`, `dot`, `ribs`, `knob`; with `color` and `knob` it gives a control one), and for other knobs `diameterMm`, `grip`, `flutes`, `mark`, `faceShare`;
of the module `screws`, `screwColor` and `screens`.

The module itself also says what else is on the panel:

| field        | meaning                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `screens`    | `{ x, y, width, height, color }`: the glass of a display, dark without a colour                                           |
| `screws`     | mounting places; `screwColor` for screws that are not bare metal                                                          |
| `screwHeads` | `{ x, y, diameterMm, color, drive }`: screws that are seen but hold no rail; `drive` `slot` or `hex`, a cross without one |
| `sockets`    | `{ socket, x, y, widthMm, turnDeg, color }`: sockets that are seen but take no patch cable; `socket` as on a jack         |

| field                                                 | on                   | meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `diameterMm`                                          | jack, control        | size as seen on the panel (nut, knob, button, toggle nut); for a fader, the slot width                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `riseMm`                                              | knob, button, toggle | how far it stands out of the panel with all it stands on (a skirt, the ring of a double knob), from the panel to its top; without it what is usual for its size. The drawing stays the same, the 3D view builds it so. None on a `touchpad`, a fader or slide, or a `drive`                                                                                                                                                                                                                                                                           |
| `color`, `bodyColor`                                  |                      | cap or coloured collar; grip of a knob                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `capFinish`, `bodyFinish`                             | knob, button         | `metal` or `plastic`; a `capFinish` `clear` (buttons too) is a see-through cap with a lamp in it, lit in `color`                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `grip`, `flutes`                                      | knob, fader          | `knurled`, `fluted`, `scalloped`, `notched` (a ring of broad shallow notches), `keyed` (four narrow ones), `lobed` (six glossy lobes meeting in points), `smooth`, `beak`, `faceted`, `bar` (a handle across it); for a fader cap `ball` (oval) `lit` (a lamp of `markColor` in it) `rounded` (a smooth cap with a line of `markColor`) or `crossfader` (a tall one, hollowed on both sides). A button with a `keycap` takes `pad`, a soft one to be played. A joystick takes `stick`, a long one in a round well. `flutes` counts the cuts or facets |
| `mark`, `markColor`, `faceShare`                      | knob                 | pointer: `line`, `dot` (on the face), `pip` (dot on the grip), `tab`, `stripe` (a thin line on the grip and skirt, from the face to the rim), `bar` (raised, out to the rim of a skirt), `lug`, `triangle`, `ridge` (moulded on a skirt that turns, from the knob to its rim), `none`; share of the radius the face takes                                                                                                                                                                                                                             |
| `skirt`                                               | knob                 | `{ color, knob, ink, dot, sign, ribs, finish }`: a wider round foot; `knob` is the share of `diameterMm` the knob on it takes. With `ink` a numbered dial that stands still; without, a flange that turns with the knob, a `tab` running to its rim, `dot` marking it (`sign` `triangle` for a triangle), `ribs` notches in its rim, `finish` `clear` for a see-through one                                                                                                                                                                           |
| `keycap`, `bezel`                                     | button, switch       | `{ widthMm, heightMm, oval, dish, point, flat }`; rim colour. A `flat` touchpad is part of the panel, without rim or gloss. `point` `left` or `right` makes a triangular key. A switch with a keycap is a rocker; a `touchpad` with one is a flat strip or plate for a finger                                                                                                                                                                                                                                                                         |
| `collar`                                              | toggle               | ring under the lever                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `nut`                                                 | toggle               | `round` for a round nut in place of the hex one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `nutColor`                                            | toggle               | a nut that is not bare metal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `turnDeg`                                             | toggle               | turn of its hex nut where it is not the usual 18 degrees, as for a jack's (the 3D view draws toggle nuts round)                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `startDeg`, `endDeg`                                  | knob, rotary         | clock angles of the ends of the turn, clockwise from 12 (`30`, `330`: the gap at the top, resting down); without them `-150`, `150`                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `drive`                                               | knob                 | a trimmer: only a screw head of `diameterMm`, `slot` or `hex`, turning with its value                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `nut`, `turnDeg`, `socket`, `sleeveColor`, `nutColor` | jack                 | `nut` `hex`, `slotted` (a smooth round one with two notches) or `round` (without), and its turn; `socket` `din` (five pins on a metal flange with two screws, the key turning with `turnDeg`), `din-ring` (the same in a plain wide ring, `color` it black) or `6.35` (quarter-inch hole, `diameterMm` the nut) or `bnc` (bayonet socket with two studs, `turnDeg` turning them), and those of [gear](gear.md), lying unless `turnDeg` turns them; `sleeveColor` of a threaded collar around the hole, `nutColor` of a nut that is not bare metal     |
| `capWidthMm`, `capLengthMm`, `axis`, `angleDeg`       | slot, lever          | cap size and direction of travel                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

The top, back and front of a device beside the racks are drawn the same way; [Entering a device](gear.md) says how.

A `keyboard`, a row of piano keys, is on the panel too; [Entering a device](gear.md) lists its fields.

Positions, ids, jack names and settings are the library's too. Never move a part in a description.

A socket is a port only if a cable of the patch goes into it, with `socket` and the `signal` it carries (`USB` for data or power from or to other gear). An HDMI socket that links one device to another is a port, a video output is not. That one, and one for a memory stick, firmware or loading files, or for a signal the library has no word for yet (optical), is none: it is one of the module's `sockets`.

A MIDI jack of any size has `"signal": "MIDI"` (beside another use as `"clock / MIDI"`); a USB socket that carries it says `"USB / MIDI"`, one for power or other data only `"USB"`. On a 3.5 or 6.35 mm MIDI jack, `midiType` says `"A"`, `"B"`, `"switchable"` (a switch or setting) or `"both"` (takes either by itself) where the maker states it, and is left out where nothing does: it is never guessed.

`level` is `"line"` or `"modular"` where the maker states what a jack works at; line outs, headphone outs and line inputs of output, input and mixer modules say `"line"`. It is never guessed. Without it a 6.35 mm, XLR, combo or RCA socket is line level, a jack of an ordinary module is modular, and a jack of a module that connects to the outside (`does` has `connection`) or is labelled main, master, line or phones is unknown, so that nothing is said about its level.

## The description

One file per layout, named after the module. All lengths in millimetres from the top left corner.

```jsonc
{
  "variants": { "<maker>/<model>": { "panel": "#…", "ink": "#…", "finish": "brushed", "myRole": "#…" } },
  "maker": "…", "name": "…",        // only if the panel prints something else than the library says
  "title": { "at": [x, y], "cap": 3.4, "length": 22, "align": "start" },
  "sign":  { "at": [x, y], "cap": 2 },          // the maker's name, where the panel has its logo
  "screwStyle": "hole",                          // round; "oval" a short slot; "notch" one open to the upper or lower edge; default "slot"
  "type": { "all": { "weight": 700 } },          // weight 200–900, "width", "track"
  "parts": [ … ], "leds": [ … ], "print": [ … ], "motifs": [ … ]
}
```

`type` sets the lettering by style, except the maker's name, which is set alike on every face: `type.maker` is ignored.
Where one face has to set it otherwise, give `sign` its `weight`, `width`, `slant` or `track`.

**Colours.** Every colour in `parts`, `leds`, `print` and `motifs` is written `"$role"` and defined in the palette under
`variants`, so that a black and a silver faceplate share one layout: add an entry named `<maker>/<model>/<variant>` with
the same roles. `panel` and `ink` are required. Take the panel as light as it is (bright aluminium is about `#dcdde0` to
`#e6e6e6`).

**Finish.** `brushed`, `anodised`, `powder` or `satin`. The material lies under the print; do not draw grain yourself.

### parts: how parts are named

`{ "match": "vca*Level", … }`; `match` is an id, a glob, a list, or `shape:glob` (`jack:*`, `knob:pitch`, needed when a
jack and a control share an id). Later rules override earlier ones. In `label`, `*` is what the glob's `*` matched.

| key                                                                | meaning                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `label`, `at`, `gap`                                               | name; `below` (default), `above`, `left`, `right`; distance from the part |
| `labelCap`, `labelLength`, `labelColor`, `labelStyle`, `labelLead` | as for text                                                               |
| `unnamed`                                                          | `true` only if the panel prints no name there                             |

### leds

`{ "x", "y", "d", "color", "lit", "shape" }`, or a bar with `w` and `h` in place of `d`; `shape` `lens` (a clear lens with rings), `diamond` or `square`, a round dome without one.

### print

Text: `{ "text": "LEVEL", "at": [x,y] | "partId" | ["partId",dx,dy], "cap", "length" }`, or with `"side"` of a part.
Also `color`, `align` (`start`, `middle`, `end`), `style` (`title`, `heading`, `label`, `small`), `weight`, `lead` (a sign
in front, such as `"down"`), `badge` (`{ fill, shape: box|pill|circle, width, height, r }`), `rotate` (degrees clockwise;
-90 reads upward), `slant`, `over` (on top of the parts, for lettering on keys). `text` may be a list of lines. Always
give `cap` (height of a capital) and `length`: the font's width follows the length. Beyond the font's own letters there are `♭`, `♯`, `Δ` and the subscript digits `₀` to `₉`.

| mark      | form                                                                                                                                                |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| line      | `{ "line": [p, p, …], "radius", "dash": "dashed\|dotted", "weight": "hair\|rule\|frame\|heavy", "arrow": "end\|start\|both", "headStyle": "open" }` |
| curve     | `{ "curve": [p, c1, c2, p], "arrow" }`                                                                                                              |
| shape     | `{ "shape": [p, …], "fill", "radius", "color", "opacity", "speckle" }`: a filled area                                                               |
| box       | `{ "box": [x,y,w,h], "fill", "radius", "free": true }` or `{ "around": [ids], "padX", "padTop", "padBottom" }`                                      |
| ring, arc | `{ "ring": p, "r", "fill" }`, `{ "arc": p, "r", "from", "to", "dots", "arrow": "start\|end\|both" }` (degrees clockwise from 12)                    |
| dial      | `{ "dial": p, "r", "count", "length", "every", "from", "to", "numbers", "cap" }`: ticks around a knob                                               |
| scale     | `{ "scale": "faderId", "side": "left\|right", "count", "offset", "length", "every", "numbers", "cap" }`                                             |
| icon      | `{ "icon": name, "at": p, "size" }`: `saw ramp tri square pulse sine steps random exp lin glide down up left right peaks:LH`                        |
| dot       | `{ "dot": p, "r" }`                                                                                                                                 |

`"headStyle": "open"` makes the arrow heads of a `line`, `curve` or `arc` two small strokes, for short ones.

Points may also be `{ "x": "partA", "y": "partB" }`. Repeat marks per channel with
`{ "each": "cv*", "marks": [ … "vca*Level" … ] }` (`*` is what matched, `"@"` the matched part itself).

### motifs: our own ornament

The files in `tools/faceplates/motifs/` are the ornaments there are, each described at its top. A new one is a new file
with a default export `(plate, params, keepouts) => svg`, deterministic.

`tools/faceplates/modules/quad-vca.json` is a plain panel to start from; `archers-rig.json` one with ornament.

## Keep the set consistent

No own line weights, fonts, shadows or materials. Check that the face is recognisable without reading its name, that
panel and parts are as light or dark as the real ones, and that every label is there and about as large as on the panel.
