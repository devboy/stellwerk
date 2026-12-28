# How Stellwerk is used

The same rules hold in 2D and 3D. Code: `web/src/workbench` (state, actions, keys, sheets), `web/src/views/rackGesture.ts` (the pointer), `web/src/model/cableInHand.ts` and `moduleInHand.ts` (the hand).

## State

There are no modes. What a click does follows from what is in the hand.

| Hand | Click | Drag |
|---|---|---|
| empty | selects (module, jack, control, cable); on nothing it deselects; on the cable holder it takes a cable | moves the camera |
| cable | on a jack it plugs in the free end; on the holder it puts back; elsewhere nothing happens and the plug shakes | moves the camera, cable stays in hand |
| modules | puts them down where the frame shows; if they don't fit, nothing happens | moves the camera, modules stay in hand |
| a device | puts it down where it is shown; if it doesn't fit there, it says why | moves the camera, the device stays in hand |

- On a computer too slow for the 3D studio (its graphics are drawn by the processor, or it takes long over a small test or its first pictures) the app opens in 2D and says so, with "Try 3D anyway"; 3D then comes with lighter sharpness and without the studio around it. A start screen that lasts says what it is doing, and after ten seconds offers "Open in 2D instead".
- Shift-click adds a module or a cable to the selection or takes it out. Shift-drag draws a box around modules; it does not collect cables. While cables are selected, Shift is for cables: one close by wins over what is behind it, and a Shift-click that only hits a module or nothing changes nothing. Right-drag or Space-drag pans. In 2D the rack stays in the picture and below the bars at the top: while it fits into the window it can't leave it, and once it is larger its edge comes in by 12 % of the window at most, slowing down before it ends there.
- Double-click on a module goes into focus. Out again: a double-click on it, a click on the dark beside the group, "Back" at the bottom, F or Escape. The module stays selected.
- Double-click on a device, or F with it chosen, looks at it closely: from above, with room for its back. Its knobs turn there; F, Escape or another double-click go back to where one was. The signal world steps aside for it, as for a module.
- Focus lies over whatever is open: the signal world, the patch guide, the history, a comparison or a panel beside the rack steps aside, and leaving focus brings it back as it was, with its camera. The lists and sheets that lie over the whole rack close. Asking to see other modules, or for the signal world, leaves focus.
- In focus the module is always framed the same, straight on beside the words, wherever the camera was. Scrolling goes from there to close enough to read the smallest print and a little back, a drag moves along the module, and it never leaves the picture. 0 shows it whole again. While the module lies under the words beside it, they step back; Tab brings them out on ground of their own. Leaving goes back to where the camera was.

## Zoom in 2D

A pinch, or the wheel with ⌘ or Ctrl, zooms towards the pointer; the plain wheel and a drag move. On a touch screen two fingers pinch. In the lower right corner stand zoom out, fit and zoom in, which do what -, 0 and + do, on a phone and on what is only looked at too. One can zoom out as far as the whole rack or desk in view, which is how it opens, and in to more than twice the size of the real thing on a laptop. Each rack keeps how it was looked at until the page is left; 0 and the fit button show all on the desk, and pressed again the rack at hand. The control goes up above the time line while that is there.

## Room for panels

A panel that stays beside the rack (the list of cables, "All racks", "Space and power", the patch guide, the bar of the case and every other sheet) moves the rack into the part of the picture it leaves free, and closing it brings the rack back. A view you have turned or come close to keeps its direction and closeness; only a rack that was wholly in sight and would no longer fit is drawn further back. The lists to pick a module from, the bars at the top and the module in focus move nothing.

## The first steps

A newcomer gets one line at the start of the action bar, one step at a time, and each goes by doing it: looking around (drag, scroll or a click on a module, told in the words of the view: in 2D the wheel moves and a pinch or a turn with Ctrl or ⌘ comes closer), then taking a cable, then, once in 2D, "Pinch or ⌘-scroll to zoom" for whoever has not zoomed there, then adding a module, and once that was done it names the way to gear and racks, once. After the first plug it offers the sounds once. It is never over the rack and never a second line. Done or closed, it does not come back in this browser. Who takes a cable straight away is not sent back to looking around. Rules in `workbench/lessons.ts`.

On the first visit of the public page a card stands low over the picture once the flight has landed: "Start your own rack", "Bring your ModularGrid rack" and "Just look around". The rack can be turned and clicked beside it. It stays until one is chosen or Escape, also over a reload; opening a file or a shared link ends it, too. It never comes to who has been here, came with a link or is on a phone; "Show the welcome again" is in About.

## Names, grips and the cable menu

Everything that floats at the pointer or at a plug is placed by one rule in `web/src/overlays`, the same in 2D and 3D: nothing lies on anything else, everything stays inside the picture, a grip stays on what it takes and a name makes way. A name keeps its side while the pointer or the camera moves. A menu beside a cable or a thing on the desk stands where it opened until it is closed, whatever moves under it; only when it grows past the edge of the picture does it make way for that. The menu of a cable opens where both plugs stay to be seen, also once the backs of the devices have come up and the field for tags is open, and then where it covers little of the cable. Where the picture is too small for both, the plug the cable was clicked near stays free. It never opens over the bars. While the menu of a cable is open, the picture names, lifts and lights nothing under the pointer, and a press means what it always does. A module's name is written once: where it is on the rack already (on the selected module, in 2D, in focus), the name of a knob or jack stands alone.

## Keyboard and screen readers

Enter with nothing selected selects the first module, the arrows go on from there, J goes through its jacks and Escape leaves; only with nothing selected do the arrows move the camera. A screen reader is told what the rack holds, what is selected, what is in the hand and where it would land.

## Phones

A phone or small tablet (coarse pointer in a narrow or low window) gets the picture to look at, to turn with one finger and to bring closer or slide with two, and one bar at the top: the mark, the name of what is shown and 2D or 3D. Nothing there selects or changes anything, and there is no menu.

The name opens a list at the foot of the window: the examples, on a desk with more than one thing the whole desk and each rack and device to go to, and that one's own is built on a laptop, with a link to leave feedback beside it. A desk that comes into view this way is seen whole. A rack from a link has the same bar, marked "Link", and the list says what it is.

## The bar at the top left

- A rack or a device named in the bar comes to hand or is chosen, and the camera goes to that one thing, also when it was at hand already.
- The logo says who this is and does nothing.
- The name of the rack in view opens all racks, to switch between them, then "New rack…", "Open…" and what belongs to the open one: rename, save it to a file, duplicate as a variation, compare, case, space and power, lock, delete. Before the name stands "Variation" if it is one, and a lock while its modules are locked. A name that is too long is cut off and shows in full on pointing at it.
- Behind the name stands a word only when there is something to say: Saving, Not saved, Unsaved change, Reload needed.
- The menu sign holds the rest: patch, show and share, studio. What each of the two menus lists is data in `web/src/workbench/projectMenus.ts`.
- By keyboard: Tab to a button, Enter, Space or the down arrow opens its menu, the arrows move in it, Escape or Tab leaves.

## Racks and variations

There are racks, and under a rack its variations: copies of it, to try something without touching it. Nothing has to be saved before switching; each rack keeps its own undo.

- The rack menu lists every rack with how many modules it holds, variations set in under their rack, a tick at the open one. A click or Enter switches. With more than eight, typing narrows the list down.
- "Duplicate as variation" (I) opens the copy with its name ready to be typed over, where the name stands. "Rename" does the same for the open rack.
- "New desk…" in the menu opens the page of a new rack, which starts a desk of its own; the desk shown stays under All racks, and a notice says so with the way back. "New rack…" from the + of a desk adds to that desk. A new rack is called after its case until it is named.
- "New rack…" asks which case (the kinds by their own names, and the open rack's case as "Like …" if it is none of them), how big (width and rows, starting at a common size of the kind) and a name that is filled in, and starts it empty with the module library of the open one. Each card shows its case, empty, in the size chosen and to one scale, and the chosen one stands behind the sheet. On a phone the sheet takes the whole width. "Create rack" makes it; asked for from a desk it reads "Put it on the desk". "From ModularGrid…" beside it brings a whole rack instead.
- B, "All racks" (also in the menu sign), is the same list beside the rack: pointing at one shows it; each can be renamed, duplicated and deleted, a variation made a rack of its own, and what was deleted brought back.
- "Delete…" asks once and names what goes: a rack takes its variations with it. The last rack stays, and a locked one has to be unlocked first. "Undo" in the line at the bottom brings it back. A deleted rack keeps its place on the desk, unseen, with its cables: the desk stays with its devices, and however the rack is brought back, it stands there again; until then no device can be added or moved to its place. Where another window has it in view, that one says so and offers "Bring it back".
- "Compare with…" (M) lays two racks over each other. From there: rebuild one like the other step by step, make it like the other (how it was stays as a variation), or go through what changed in the open one (Z).
- "Lock modules" holds modules and case of one rack in place, the one that is built. Locking another frees it.
- A rack from a link or from a file is added to the list and opened.
- "Open…" also lists the examples that ship with Stellwerk. Choosing one adds a copy of it as a file would, also a second time.
- "Save this rack to a file" gives one `.stellwerk` file to send to somebody. "Open…", or dropping a file on the page, takes it and every older kind: project file, everything-file, ModularGrid list.
- A `.stellwerk` file of a rack that is here already changes nothing until asked. The sheet says whether it goes on from yours, is older, or both changed it, shows what differs, and offers "Take it", "Keep as a variation" and "Cancel" ("Keep yours" first for an older one). One Undo takes a taken rack back. While the modules are locked, only a variation can take one that is built differently.
- "Save this desk to a file" gives the desk with its racks. Opening it: a desk that touches nothing here comes in at once, as a desk of its own. Else one sheet shows every rack (new, the same, newer, older, both changed) with its choice, and what differs on the desk, with "Theirs" or "Yours". "Open it" does all of it, one Undo takes it back; racks that are new stay in the list. A cable of the desk that loses its jack is named before, here and for a newer rack that stands on a desk, and hangs loose after.
- A project file does not say which rack it is. It comes in as a new rack, and the line that says so offers "This is a newer …" if a rack has its name.
- The page opens with the rack used last in this browser, and a reload keeps the window's own. If that one is deleted, the rack it was a variation of opens, or else the first. A link wins.

In a window narrower than 1280 px the logo is its mark alone.

## A rack from ModularGrid

"Import a rack from ModularGrid…" (rack menu, search, "New rack…") or the CSV file of a rack's data sheet dropped anywhere on the page opens one screen: the name, a case that holds the file's rows (changeable), and what was found, what is not in the library yet and what is left out: 1U modules the library doesn't know, in rows of which it knows none. Where a module is in doubt it can be picked from suggestions; nothing is guessed. Nothing is saved before "Start", which makes a rack of its own. What has no place in the case lies on the desk. A module that is not in the library stands as a plain panel with its size and power, and gets its real look when the rack is opened with a library that has it.

## Tags

A tag is any word. A cable can have any number of them, and there is nothing else: no groups, no types, no list to choose from. Tagging never changes the colour of a cable; a tag has a colour and a note of its own, a new one the palette colour the fewest tags have. The project stores a tag as a patch path, so what was called a signal before is a tag. A cable between things on the desk takes tags in the same way: the desk stores them, and a tag of the same name as one of the rack at hand is that tag, in one list, with one filter. Changing it changes it for both, in one step. Another rack keeps its own until it is at hand.

- **S**, "Tag" or a click on an offered tag in the cable menu opens the field. After each tag it is empty, has the keyboard and offers more, so several go on in a row. What the cable has is not offered again. Upper and lower case make no difference.
- With nothing typed the field offers the tags used lately, the latest first and also those of other racks, then the rest there are. Typing narrows them: tags that are here first, then those from elsewhere, last the text itself as a new one. Enter or Tab takes the marked one, which is the first as soon as something is typed; the arrows mark another. A comma adds just what is typed.
- Backspace in the empty field takes the last tag off again. Escape closes the field, and once more the menu.
- Nothing is tagged by itself. A copied cable gets the tags of the original, and a cable that is plugged from the rack onto the desk, or back, keeps its own.
- With several cables selected the menu shows their tags; a dashed one is only on some of them, and a click on its word puts it on all. The colour row and keys colour all of them, Remove and Delete remove all of them. Every step is one undo.
- The patch overview (P) lists all tags with their number of cables. A click shows only the cables with this tag, a click on another one only those with both; a tag that would leave none is quiet. The others step back in 2D, 3D and the signal world, a line at the top says what is shown, and its button or Escape shows all again. Search finds a tag and shows its cables. This only looks and saves nothing.
- A tag is renamed, coloured, noted and deleted in the overview. Taking the name of another tag joins the two, after asking. Deleting a tag leaves its cables.

## The signal world

On a desk the signal world and the patch guide take in everything that is cabled: the modules of every rack, the devices and the speakers. A module of another rack says which one; a step of the guide there, or on a device, comes close to its two jacks, and a device's back stands up to show the ones it has there. Names never lie over one another: each stands under its module, or over it where that is nearer.

The light runs as long as the world is open. A hidden tab gets no frames; with animations off it stands still. The flow is a quiet second to the modules: a cable keeps its thickness, and only the light inside it moves, in its own colour (a lighter shade of it where the cable is dark), so that rhythm, edges and fineness tell the kinds apart without colour:

- Audio: a bright line trembling inside a cable that is faintly lit all along.
- CV: slow, soft changes between darker and lighter.
- Gate: calm light that is on or off, with a dim cable between; a trigger is a short one.
- Clock: small sparks, equally far apart, all clocks in step.
- Unknown: a faint glow that moves.

There is one tempo: blocks start on the clock's grid. The jack a signal runs into lifts a little with what arrives. Cables asked for show a little more light than the whole patch does. One bar holds the kinds in the patch and then the tags, which scroll if they don't fit. A click on a kind shows only its cables, together with the tags asked for, and the line at the top says so. It holds until the world is closed. A cable pointed at says its kind. A kind is what the cable's two jacks agree on; a multiple copies what is fed into it.

## Panels

A module that comes with several faceplates, black and silver for one, is one module. Its details have "Panel" with a small picture of each; a module with one look has no such choice. Another panel keeps the place, cables, settings, tags and note, is one change and one undo, and counts as a change of the build, so a locked rack refuses it. With several modules of the same kind selected, search offers "Panel of 3 modules: Black".

Adding a module lists it once. Its panels stand in its row; Tab and Shift+Tab, or a click on a name, go through them, and the chosen one stands in the row in front of the rack. A word such as "black" or "silver" picks the panel. Without one, the panel taken last for this module comes first. One that lies on the desk has the panel it has.

The module editor lists the panels, adds and names them, and takes a picture for each. The default panel is the module itself: what is edited below it is that panel.

## A module that is not in the library

It stands as a grey blank panel of its width with its screws, says which module it is, and keeps its jacks, cables and settings, in both views, in the patch guide and on a share page. It is not offered for adding, and the library does not list it. Its details say what can be done: import it, look in the library, or replace it with a module of the same width that has all its jacks and every control that was written down. Once it is imported, it stands there as before.

## The case

"Case…" (rack menu, search) or a double-click on the body of the case opens case mode, in 2D and 3D. A bar takes the place of the hint line: the cases of the library by name (and the rack's own case where the library has none like it), width in HP and rows. Doepfer goes from 42 to 208 HP with 84, 104, 126 and 168 at hand, 1 to 6 upright rows, base on or off. The Case From Lake is built to order: 42 to 168 HP with 84, 104 and 126 at hand, 4 to 6 rows, which come and go in the upright part. The folding case is two equal halves: 42 to 208 HP, 1 to 3 rows in each half, always the same in both, and the upper half stands 60 to 90 degrees over the desk, 80 unless chosen otherwise. A rack with an odd number of rows leaves its last row empty there. The skiff is a low box that lies on the desk: 42 to 168 HP with 62, 84, 104, 126 and 168 at hand, one or two 3U rows in one plane, 40 to 90 mm deep with 45, 60 and 75 at hand, flat or raised 7 or 15 degrees at the back. It is seen from above, and the cable holder stands on a post beside it. Where the maker has a name for the chosen size, the bar shows it, and only then are its supply figures and outer sizes given. A case of the rack's own, which the library has not got, has one size; it offers the Doepfer case in the same size.

- On a case of the library there is a handle at the right side for the width, a small plus on the left edge at every place a row can go (on top, between two rows, below) and a minus beside every row that can go, quiet until the pointer is on its row. Pointing at a plus or tabbing to it shows the gap, and it offers "3U row" or "1U row". Dragging the handle sizes in steps of 1 HP and settles on the common widths; its label says the size and how many modules would not fit, and those are marked. The camera stays still during a drag and frames the new size afterwards. With the handle focused the arrows change the width by 1 HP, with Shift from one common width to the next.
- "Done" (Enter) saves it as one change, one undo. "Back" (Esc), another sheet or leaving the page keeps the rack as it was. Meanwhile the rack itself can't be worked on; V, 0, + and - still work.
- Nothing is lost. What no longer fits goes to the desk and keeps its settings and cables; what fits does not move. A row added with "Rows" in the bar goes on top. A locked module that would have to leave has to be unlocked first, and a locked rack refuses changes of its case.
- A module goes only into a row of its format: 3U, Intellijel 1U or Pulp Logic 1U. A new 1U row is Intellijel; the row says so and takes the other with one click. "Rows" counts the 3U rows; a case with a 1U row says its height in U. Every row of the upright part can have 1U neighbours; the base of a case has none. In the folding case both halves get the row. A case whose maker builds no 1U (Doepfer, Case From Lake) becomes the user's own with its first 1U row, at the same size and look, without the maker's name, model and supply figures; taking the last one away gives the maker's case back.

## Power and depth

W, "Space and power", says what the rack takes from each rail and, where Case settings give the supplies, how much of them that is. A sum with a module of unknown draw in it reads "at least", and the modules are named. Modules on the desk and planned ones are not counted; a line says what they would add, and pointing at one shows its draw beside each rail. A rail is coloured only when it is over its supply; from 80 percent it says "nearly full". Depth is checked against the room given in Case settings, only where both numbers are known. Current is given in whole mA, rounded up, and long lists of names fold after five. Each kind of case keeps its own supplies and depths, so changing to the other case and back loses nothing. A module's own numbers stand beside its name in focus, and are edited with the module type.

## Picking up takes two steps

1. A click selects. A module then shows a grip at its top edge, a cable shows one beside each plug.
2. The grip, or **G**, takes it into the hand. After the grip, a click only puts it down once the pointer has moved 8 px away, so a double-click on a grip never plugs in or moves anything. The first click of a double-click may show a grip right under the pointer; the second one then still opens the module and takes nothing. No button has to be held. Dragging the grip works too: letting go over a place puts it down.

A new cable starts only from the holder or with **C**. Taken from the holder, or with C over nothing, both its ends are free: the first jack takes one end and saves nothing, the second jack finishes the cable and saves once. With C over a jack one end is in that jack already, and a click right there doesn't take it out again before the pointer has moved 8 px. **Q** or **Cmd+D** (Ctrl+D) copies into the hand, or empties the hand. With modules selected it copies those, as one block that keeps their distances and which of them are turned, without cables. Without a selection it copies what is under the pointer. **A** finds a module and puts it into the hand.

Notes and names save when their field is left, with a message and Undo.

Escape puts everything back. Putting something back where it was saves nothing. Every placement is one save and one undo.

## The desk

One rack is used as it always was; the only new thing is a quiet + on the free desk. It shows while the hand is empty and nothing is chosen, and not in focus, beside a sheet, in photo mode or on a phone. In the flat view it stands right of everything on the desk, and a view of the whole keeps room for it. With the second thing on it the desk is there; there is nothing to set up.

- The + on the desk, "Add gear or a rack…" in the rack menu and in the bar, Shift+A and a way over from "Add a module" offer the gear, each with its outline to scale; search finds it by name, as in "octa", and the devices added last are on top once more. A rack comes from "New rack…", "From a file…" or "One of your racks…", which lists those that are not on this desk. A chosen device goes to the next free place; no question is asked.
- A click on a device chooses it and shows its grip. The grip or G takes it in the hand: the pointer or the arrows move it (25 mm, with Shift 100 mm), R turns it by 15 degrees (Shift+R back), a click or Enter puts it down, Escape puts it back, Delete takes it off the desk. Where it would stand on another thing or beyond the desk, the bar says why and it stays in the hand. The rack stays where it is. Cables from a thing to itself travel with it exactly as they hang; those that lead elsewhere follow with their ends and hang anew once it is down.
- A device's back lies flat behind it until it is needed, and then folds up so that its jacks can be reached from the front: with a cable in the hand, on the device the pointer comes to (it stays up while the pointer travels to it and over it; by keys, on the device of the chosen jack); while a jack on it is the chosen one, as J goes through them with an empty hand; while a cable plugged into that back is the chosen one; and while the patch guide shows a step with an end on it. Pointing at a device, choosing, moving or framing it leaves it flat.
- A jack of a device or a speaker is marked and named like one of a module ("BeatStep Pro · CV 1 - 1 cable", "Left speaker · Input"), and a cable in hand rings every one it may go into.
- Y goes from thing to thing and to the speakers, J through the jacks of the chosen one, C takes a cable from that jack and Enter plugs the one in hand into it.
- A cable between two jacks of the rack is the rack's, as ever. Every other one belongs to the desk: it is named with its device, as in "Octatrack MKII, In A", says where its two plugs differ, has a colour, tags and a note, and is listed in the patch under "On the desk". A click on its plug chooses it, as on the rack, and a drag pulls that end out. The plug at each end is that of the socket it is in, on a module as on a device, and a plug of digital data (USB, HDMI, optical) only goes into its own kind, in a rack as between things.
- A cable whose jack is gone stays, loose, under the name the jack had; a click on a jack plugs it in again, Delete removes it.
- Knobs, faders and switches of the chosen device are turned as those of a module in focus, and saved; a drag over any other device moves the picture.
- Undo goes back in the order things were done, on the desk and in the rack alike. A device taken off comes back with its cables.
- A selected module offers "On the desk" (D) and "Remove" (Delete). Only one that is owned can lie on the desk. A locked module or rack refuses both and offers to unlock.
- What is of the studio is always wholly on the desk: where the desk shrinks or moves from under one, it goes to the nearest free place; the desk never grows for it. Where the app chooses its place, that is never before a rack or a device, seen from the seat; put there by hand, it stays.
- Modules stay in their rack. Locking a rack holds its modules and case; it can still be patched.
- A thing with an action of its own: the click does the action, never selects it. A click on the cable holder or a cable in it takes a cable, the speakers are ends for cables, the + opens its choice. So a click on a cable in the holder takes it, and only a click on its steel chooses it; plant, lamp, cactus and headphones have no action, and a click chooses them.
- The cable holder hangs at the left of the first rack. Chosen, it offers "Other side" and "Stand on the desk"; as a stand it is moved like the rest of the studio (G) and offers "Hang on the rack". A case too low to hang it on has the stand only. It holds no cables that count: it is there to take a new one from.

## Pins and clip leads

Some instruments are patched with bare pins and crocodile clips. A clip lead goes from pin to pin and a patch cable from jack to jack; nothing joins the two. A clip lead is taken, plugged, coloured, tagged, noted, listed and undone as a cable is.

- The cable holder offers clip leads beside the cables while something in view has pins. **C** over a pin takes a clip lead from it; **C** over nothing takes a lead that is whatever its first end goes into.
- A pin takes up to four clips. They fan out around it, so each can be pointed at; none is on top.
- Where neither pin says which way the signal goes, the two are written with a dash instead of an arrow, and the lead is called "clip lead, pin to pin".

## Modules in the hand

They snap to HP. Free stretches they fit into are framed all the time. A 1U module for which the case has no row of its format makes the case open an empty one at every place; the one it is put into stays, in the same save as the module, and the bar offers "Add a 1U row". The arrows and the next free place go only to rows that take what is in the hand. When no row of the case has room for them, even with everything slid together, the bar says so once and offers the desk and a wider case. A module that has no place yet is offered the first free one; the pointer takes over as soon as it moves. At the pointer there are three cases, shown and written before the click: free; fits if neighbours slide into free space (they show it, and slide back when the pointer leaves); doesn't fit, with the reason, and a click does nothing. Several modules from the desk, or some from the desk and some from the rack, stand side by side in the hand. Locked modules never slide. Neighbours never change their order and are never swapped.

## What happens to the hand when something interrupts

Nothing in the hand is ever saved by an interruption.

| Interruption | Hand |
|---|---|
| 2D/3D, focus, whole rack, search, overview of keys | keeps it |
| case mode | empty, nothing is saved |
| window loses focus, pointer leaves, a drag of the grip is broken off | keeps it, nothing is put down |
| letting go of a dragged grip where it doesn't fit | keeps it, nothing is put down |
| letting go of it where it came from | empty, nothing is saved |
| Escape, Q, Undo or Redo (these first empty the hand and do nothing else) | empty |
| Escape while search or keys are open | closes them first, the hand stays full |
| library, case settings, racks, photo mode and every other sheet | empty |
| another rack is opened | empty, selection cleared |
| undo or redo with a device in the hand | it goes back first, and nothing else happens |
| reload of the page | empty, the project is as last saved |
| another window of this browser saved | the rack follows it; keeps it, or is empty if the cable, jack or module is gone |
| something else saved, such as another program: the click is refused with a message | keeps it until the project is loaded again; then empty if the cable, jack or module is gone |
| a save is still running | further placing clicks are ignored |

## Your data

With the server, racks live in its data folder. The page without a server keeps them in the browser: the same racks, saved patches, locked rack, own modules and pictures. A window follows what another window of the same browser saves; if both change the same thing at once, the second one is refused and keeps its copy.

- "Save everything to a file" (menu) gives one file with all racks and variations, saved patches, own modules and pictures. Opening it asks first, offers to save what is there, and then replaces all of it. "Undo" brings back what was there, until something is changed.
- The page without a server shows how safe the work is under "Save everything to a file" in the menu: how old the latest file is, whether something changed since, and whether the browser keeps its own copy.
- Where the browser deletes what a page keeps when it is not visited (Safari, after seven days), one sentence says so after the first change, with the button that saves the file. It says it again on coming back while a change is in no file, once a visit. A browser that has promised to keep the data deletes nothing, and nothing is said.
- Elsewhere it says once, after some real work, that the work is only in this browser, and that the browser has not promised to keep it, if it has not. Every reminder waits for another question to be answered and for the picture to have arrived. It says each time the browser is nearly full. A save that does not fit is refused with the reason and the unsaved copy is kept.
- The browser is asked by itself to keep the data only where that puts no question to the user. Where it would, the reminder and the menu offer it, and it is asked when that is pressed.
- Whoever comes back to find the racks gone finds "Open…" in the menu of the rack's name too.
- A module's picture: say whose it is (your own, open licence, the maker's with permission, may not be passed on) and where it is from, on one line, then choose the file. Straightening and cropping are as before.

## Sharing

U, "Share a link or a page".

- The link carries the rack itself behind the `#`: modules and variants, places, cables, colours, tags, also those of desk cables, knob positions, the case, and notes only if asked. Nothing is uploaded. Modules the public library does not have travel as blank stand-ins of their width with the jacks that have a cable; the sheet names them before. A link over 8000 characters is too long for many apps, and the sheet offers the rack as a file instead.
- Opening a link shows the rack to look at, like a comparison, with "Link" before its name in the bar. "Make it mine" adds it to your racks; "Close" or Escape goes back to your rack. A broken link, or one of a newer Stellwerk, says so.
- With more than one rack on the desk the link carries the desk: every rack, the gear, where each stands and the cables between them; "This rack" sends the one at hand alone. It opens to look at, in 3D and 2D, and "Make it mine" adds its racks and puts up a desk of your own.
- A page of its own is a folder of plain files; with the server it is written to your computer, without it you download it as one zip file.

## Photo mode

H opens it. The rack stands in a frame, with the photo or film and the format below; M shows everything else, H leaves only the picture. In a photo, dragging turns the camera, the wheel goes closer and a click focuses there. It shows 3D while it is open, and closing it gives back the view one came from. Sharing (U) takes its pictures of the studio unseen: the view, also the flat one, stays where it is.

With gear or another rack beside it, photos and films show the whole desk, or "Rack" for the one at hand. A tall picture looks along the desk, and "Following a signal" goes from thing to thing along the cables between them.

A film runs at once, live and in a loop, as it will be saved. It has its own camera: a click in the picture or Space plays and pauses, dragging does nothing. On the bar below, the handle shows any moment while it is dragged, and the two markers cut the film: the loop runs between them and only that part is saved, at least one second of it; a double click sets a marker back. Length makes the film slower or faster. With animations off it does not start by itself.

Faceplates, cables and names that a film or a prepared shot is about are always sharp. Blur, in a film, is "Soft background" or "Everything sharp".

| Key | In photo mode |
|---|---|
| Esc | back, or stop the film being saved |
| V | photo or film |
| Enter | save |
| F, L, G | next format, light, tag |
| B | photo: more blur; film: soft background or everything sharp |
| M, H | more settings, only the picture |
| 1-8 | photo: prepared shots |
| arrows, + and - | photo: camera |
| Space | film: play, pause |
| left, right (with Shift) | film: 0.1 s (1 s) back or on |

## What stands in the light

One rule for 2D and 3D: `views/stageLight.ts`. At rest, and with something selected, the picture stays as bright as it is.

- A cable that steps back, for whatever reason and in 2D and 3D, becomes see-through so that the jacks under it can be read, and lays no shadow; its plugs keep more of themselves. Pointing at it brings it forward.
- A click takes what is seen on top: a cable drawn across a jack is chosen there, and the jack is reached beside it. With a cable in hand it is the jack that is meant.
- A chosen cable says where it goes: all others step back, in the rack and between the things on a desk, its two jacks are ringed and the menu names them. Choosing another cable moves this, several chosen with Shift all stay, and clicking beside them or Escape ends it. This includes the cable that was just plugged in.
- Cable in the hand: the rack sinks into dusk, other cables step back, every jack its plug goes into gets a ring, in 2D and 3D: a whole line around an input, a broken one around an output, stronger where it completes the cable, a step dimmer where a plug is in it already and in a rack that is not worked on; the module it starts from and the one under the pointer are lit.
- Focus: the module comes to the front, what feeds it stands on its left, what it feeds on its right, joined by their cables. In 2D the same, laid flat. Only what stands there can be patched; F steps back with the cable still in hand.
- Adding a module: what is found stands on the desk in front of the rack, in one row in the order of the list, the chosen one in the middle. Pointing at the list, the arrow keys, the wheel and dragging move the row; it never changes its order. A click on a module brings it to the middle, a double click or Enter takes it in hand, a click beside the row or Escape leaves.
- Words are found in names first, then in makers, then in descriptions, where only the beginning of a word counts and VCF, VCO and VCA also stand for filter, oscillator and amplifier; with several words, each may be found in another of these. A module listed for its description shows that part of it. Notes about how an entry was imported are not descriptions. Labels of jacks only count while nothing else fits.

Everything that lies over the picture and covers part of it carries `data-covers`, and the camera leaves that part free.

Switching between 2D and 3D is one movement of everything the flat view draws: every rack's modules, the devices and their cables go from where they stand to where they lie on the picture and back, while the rest of the studio, the speakers with it, sinks into the dark. In 2D the speakers are drawn only while a cable is in one of them or the cable in the hand could go there. With animations off one view fades into the other.

The switch "Animations" under Display alone decides what moves, including the sway of the cables. It is on by default whatever the system says, on purpose. Whoever has "Reduce motion" set is offered the calmer way once, in the first step. Switched off, everything arrives at once in the same end state.

A drag that begins exactly on a visible plug, with nothing in front of it, takes that plug along while the button is held. Let go inside the ring of a jack, or beside all rings exactly on a plug that is in it already (a click reaches 20 px around it), it goes in once the plug was pulled 16 px away, except right where the drag began. In 3D the jack whose ring is under the pointer always wins, whatever plug stands in front of it; it gets a larger, brighter ring and its name, and no jack is named that wouldn't be taken. It goes in with one save, one undo. Anywhere else it goes back and nothing is saved, and so do Escape, another window and a lost pointer. A cable dragged off the holder does the same: let go on a jack it is in there with one end and the other stays in the hand, anywhere else it goes back; a slip of less than 16 px that stays on the holder counts as a click. The holder takes back whatever cable is in the hand, by a click or by letting go on it, and nothing dragged ever goes through what lies over the picture. Every other drag turns the view and never moves anything that isn't in the hand. The first three times someone drags at a module, a line at the pointer says how it is moved.

A cable that was just plugged in stays selected, with its menu. The notice after undo and redo says what was taken back or made again. Only its button takes clicks; what lies under it can still be reached.

Every view that has the picture to itself begins its bar with "Esc Back"; sheets have a close button. A button pressed with the mouse gives the keyboard back.

The camera turns by share of the window height, so it feels the same on every screen, and stays in front of the rack and above the desk. The view it opens with, and "Whole rack" returns to, takes in the racks and devices standing beside the rack, the nearest first, while the rack keeps more than half of its size by itself. It lands in what is free of the bars and, on a first visit, of the welcome card; closing the card moves nothing. When the rack is as good as out of the picture, the hint line begins with "0 Whole rack", and Escape with nothing left to close goes there too.

A knob position is how the knob stands, never a typed number. On the module in focus, drag a knob or slider (up or right is more) or click a switch; the wheel turns the chosen one, and N, the arrows and Backspace do all of it from the keyboard. The part is labelled in a musician's words: "2 o'clock", "6.5 of 10", "up". Double-click forgets a knob or slider. One turn is one undo. The sheet lists what is noted. Endless encoders, knobs without a pointer, touch pads and buttons without states have no position. What an earlier version saved that names no position is kept in the module's note. What is noted of a module's menu stands there as "In its menu: …" and can be removed. The patch guide and the printed steps are about cables and modules only. The rule is in `model/knobPosition.ts`.

## Keys

One registry: `Action` in `workbench/api.ts`. Key presses, hint line, search and the overview of keys read the same list. The first action that is possible right now takes the key; two actions with one key are never possible at the same time (checked in `workbench/coreActions.test.ts`). While a sheet is open only its own actions (`during`) and Escape take keys. Nothing fires while typing, while an input method is composing, or when the key operates the focused button.

| Key | Does |
|---|---|
| C | take a cable; over a jack it starts there |
| 1-9, 0 | colour of the cable in hand, or of the selected ones; without either 9 and 0 move the view |
| G | pick up what is selected (over a cable: the nearer plug); with nothing selected the plug under the pointer |
| Shift+G | move to an exact place, typed |
| Q, Cmd+D (Ctrl+D) | copy the selected modules, else what is under the pointer, into the hand; empty a full hand |
| A | add a module |
| Tab, Shift+Tab | while adding a module: its next, previous panel |
| F, double-click | focus on the selected module, and back |
| E | go to the other end of the cable |
| J, Shift+J | next, previous jack of the module |
| N, then arrows, Backspace | in focus: next knob or switch, turn it, forget it |
| Enter | plug in at the chosen jack, put modules down; with nothing selected, select the first module |
| arrows | next module; with modules in hand 1 HP or one row; with nothing selected the camera |
| Shift+left, right | with modules in hand: next place they fit |
| R, L, D | turn, lock, put on the desk |
| S, N | tags of the selected cables, note of the cable |
| Delete, Backspace | remove the selected cables or modules, each module with its cables, in the rack or on the desk; one Undo brings them back |
| K | cables: all, only of what is selected (with nothing selected, of what is pointed at), none |
| P | the whole patch |
| V | 2D or 3D |
| B, I, M, O, T, W | all racks, duplicate as variation, compare, saved patches, guide, space and power |
| X, Z | signal world, go through what changed |
| H, U | photo mode, share a link or a page |
| 0, + and - | everything on the desk (again: the rack at hand), closer, further |
| Shift+A, Y | put something on the desk; next thing on it |
| 9 | 100% (2D) |
| Shift+1 to 4 | front, angled, side, studio |
| Cmd+K, Cmd+F or / | search modules, jacks, cables and commands |
| Cmd+Z, Shift+Cmd+Z | undo, redo |
| ? | all keys; held down it labels what is on the screen |

Left to the browser: Cmd+0, Cmd+1.

## Where ideas come from

- Click to take, click to place, no button held: Blender, SketchUp, VCV Clarity. Changed: the first click only selects, because two stray clicks must not change anything.
- Q as a pipette that also empties the hand: Factorio.
- Free, makes room, doesn't fit with a reason: Satisfactory; neighbours computed from their original places on every step: VCV Rack.
- Only sensible jacks lit, snapping in screen pixels, name at the pointer: VCV, Voltage, Unreal.
- Shift on the placing click keeps a cable in hand: Max.
- One hint line with a few entries, four or for selected modules six, of which a narrow window drops the last; keys beside every command: Bitwig, Blender, Linear.
