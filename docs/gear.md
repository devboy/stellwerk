# Entering a device

Gear is what stands beside the racks: samplers, drum machines, mixers. A device is a body of a few figures with a top, a
back and, if something is there, a front, a left and a right side. Each side is made of the same jacks, controls and screens as a module, so
everything that draws, builds and patches modules takes it as it is. The Octatrack MKII is the example to follow:

| file                                       | what                                       |
| ------------------------------------------ | ------------------------------------------ |
| `data/gear/<maker>/<model>/gear.json`      | body, jacks, controls, screens: facts only |
| `tools/faceplates/gear/<model>.top.json`   | what is printed on the top                 |
| `tools/faceplates/gear/<model>.back.json`  | what is printed on the back                |
| `tools/faceplates/gear/<model>.front.json` | the same for a front, `.left` and `.right` |

```sh
node tools/faceplates/draw.mjs /tmp/faces <maker>/<model>.top <maker>/<model>.back <maker>/<model>.raised   # draw and check
make gear-page                                                                                              # build the page to look at it
node --experimental-strip-types web/tools/gearPictures.ts build/gear /tmp/pictures <maker>/<model>          # and take pictures of it
go test ./data                                                                                              # do the facts hold together
```

## 1. Measure

Take the maker's manual: its drawings of the top and the back usually have the right proportions. The real width from
the data sheet gives the scale. Look at drawings and photographs, never trace them, and keep none of them.

- **Everything is in millimetres from the top left corner of its side, as someone looking at that side sees it.** For the
  top and the front that is from the front; for the back it is from behind; for a side wall from beside it, so the front of
  the device is on the right of its left wall. Under a sloping top a side wall is measured from the height of its higher end. The first jack from the left in the maker's
  drawing of the back is the first from the left here.
- The order of the jacks matters most: a cable goes where the label says. Check it against the labels along the rear edge
  of the top, if there are any; they run the other way round.
- What a manual does not say, such as a colour, say in your pull request, so that someone with the device can look.

## 2. `gear.json`

| field                                   | meaning                                                                                                                                                         |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                    | `<maker>/<model>`, the same as the folder                                                                                                                       |
| `description`                           | what it is, in a few words                                                                                                                                      |
| `size`                                  | what it takes up with knobs, jacks and feet: the maker's figures. What it is deeper than the body sticks out at the back, but for keys that hang over the front |
| `body.widthMm`, `depthMm`               | the case alone                                                                                                                                                  |
| `body.heightMm`                         | the height of the back, without feet                                                                                                                            |
| `body.frontHeightMm`                    | only where the top slopes, down or up to the front                                                                                                              |
| `body.edgeMm`, `feetMm`                 | how far edges are rounded, how high the feet are                                                                                                                |
| `body.recesses`                         | flat fields sunk into the case, a list of `{ side, marginsMm, depthMm, cornerMm }`, one for a side at most: see below                                           |
| `body.color`, `finish`                  | paint; `finish` is `metal` for bare metal                                                                                                                       |
| `top`, `back`, `front`, `left`, `right` | `{ finish, ports, controls, screens, screwHeads, sockets }`; the last four only if something is there. Left and right are those of someone in front of it       |
| `top.keyboard`                          | the piano keys of a synthesizer: see below                                                                                                                      |
| `sources`                               | where the figures are from                                                                                                                                      |

The top is as deep as its slope is long, so measure along it. The sides take their size from the body; it is not repeated.

A field lies on the `top`, `front`, `left` or `right`. `marginsMm` is `{ top, right, bottom, left }`, how far it stays from
each edge of its side as someone looking at that sees it; `depthMm` may be all but the floor of the case. Where a margin is
left out, the field runs out over that edge: a panel between two cheeks that stand 7 mm higher is
`{ "side": "top", "marginsMm": { "left": 27, "right": 27 }, "depthMm": 7 }`, a key well across the front
`{ "side": "top", "marginsMm": { "top": 167 }, "depthMm": 19 }`. A side may have several fields that do not meet.
`cornerMm` rounds the corners, where no field of the device runs out over an edge. What stands in a field stands on its
floor; everything on the side is measured as if it were flat.

`ports` and `controls` are those of a module; [Drawing a faceplate](faceplates.md) lists their fields. An id is used once
on the whole device, for a cable and a setting name it without its side. Only what a patch cable, a MIDI cable or a USB
cable or an HDMI link between devices goes into is a port. Power sockets, card slots and vents are drawn (see below). Sockets:

| `socket`                                           | what                                                 | `diameterMm`                     |
| -------------------------------------------------- | ---------------------------------------------------- | -------------------------------- |
| none                                               | 3.5 mm                                               | the nut                          |
| `6.35`                                             | quarter-inch                                         | the nut or ring                  |
| `din`, `din-ring`                                  | five-pin, on a flange with screws or in a plain ring | the flange or ring               |
| `xlr`                                              | three pins in an output, three holes in an input     | the ring                         |
| `combo`                                            | XLR and quarter-inch in one                          | the ring                         |
| `rca`                                              | phono, `color` its insulator                         | the shell, usually 8.3           |
| `usb-a`, `usb-b`, `usb-c`, `usb-mini`, `usb-micro` | `color` its tongue, where it is not the usual one    | its width: about 14, 12, 9, 8, 8 |
| `hdmi`, `hdmi-mini`, `toslink`                     | full size HDMI; mini HDMI; an optical socket         | its width, about 15, 11 and 10   |
| `pin`                                              | a bare pin that a crocodile clip holds on to         | the washer around it             |

A pin takes only a clip lead. Its `direction` is `both` where the maker gives none. The hardware draws it, so the faceplate drawing has no ring of its own under it.

Controls that gear has and modules rarely do:

- A key is a `button` with a `keycap`; a pad to be played is one with `"grip": "pad"`.
- A crossfader is a `fader` with `"axis": "horizontal"` and `"grip": "crossfader"`. `travelMm` is the slot, in which the cap
  moves: a slot of 57 with a cap of 12 travels 45. `capLengthMm` runs along the travel, `capWidthMm` across it.
- A power rocker is a `switch` with a `keycap`. Its first option is the upper end, or the right one with `"axis": "horizontal"`.
  It has no `bezel`, `nut`, `nutColor` or `turnDeg`, and its `keycap` no `point` or `flat`: its frame is always black.
- `riseMm` is how far a knob, footswitch or key stands above its side, where that is not usual for its width: 14 for a
  footswitch, 9 to 12 for a flat wheel. Read it off the maker's drawing from the side.
- Give controls that stand somewhere a `min`, `max` and `default`; an endless `encoder` has none.
- A dark window is a `screens` entry with a `color`; the display behind it is a second one on top.
- A ground terminal is a `screwHeads` entry.

Piano keys are one `keyboard` on the top, neither control nor port, drawn and built from these facts:

| field                      | meaning                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `first`, `keys`            | the lowest note, `C` to `B`, and how many keys, black ones too: `"F"` and 37. It begins and ends with a white key |
| `x`, `y`, `widthMm`        | the top left corner of the field that the white keys fill, and its width with the gaps                            |
| `whiteMm`, `blackMm`       | how long white and black keys are. White ones may hang over the front edge; `size.depthMm` includes that          |
| `riseMm`                   | how far the white keys stand above the top, 8 without it                                                          |
| `whiteColor`, `blackColor` | where they are not ivory and black                                                                                |

## 3. The descriptions

They are written like those of modules and under the same rules, above all: no logo, no lettering that imitates the
maker's, nothing traced. The key under `variants` is `<maker>/<model>.top`, `.back`, `.front`, `.left` or `.right`. What differs:

- `"title": false` or `"sign": false` leaves out the model or the maker where that side does not print it.
- Lettering on keys and rockers is written with `"over": true`. The 3D view lays it on top of the key.
- Nothing is printed on a `keyboard`, and lettering that runs into it is told. Keys that hang over the edge are cut off there in 2D.
- `leds` also takes bars, for meters: `w` and `h` in place of `d`.
- A DC socket is a dark `box` with two `ring`s, a card slot a dark `box`.

The back is described once, as seen from behind. When it is folded up for someone in front of the device, every jack is
straight above its real place, so left and right change sides; that drawing (`<maker>/<model>.raised`) is made from the
same description, with the words the right way round. Lettering that is printed upside down on a back, `"rotate": 180`, is
upright there. Draw and look at both.

## 4. Look at it

`make gear-page` builds a page that is no part of the app: the device on the desk, and each side beside an outline drawn
from the facts alone, with its measures. Serve `build/gear` and open `gear.html?gear=<maker>/<model>`, or let
`gearPictures.ts` take the pictures. A device is done when

- `draw.mjs` says "no overlapping or missing labels" for every side,
- the outline agrees with the maker's figures and the jacks with the order in the manual,
- one recognises it without reading its name, and it is as light or dark as the real one.
