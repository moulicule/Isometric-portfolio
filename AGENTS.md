# Project Handoff Guide

## Git lock hygiene

- For read-only inspection, use `git --no-optional-locks status` (or `GIT_OPTIONAL_LOCKS=0`) to avoid optional index writes.
- Apply `GIT_OPTIONAL_LOCKS=0` to every agent-run Git inspection command, including commands inside scripts. This suppresses optional writes only; required Git locks must remain enabled.
- This workspace's sandbox can make `.git` read-only. Request the required elevated access before starting Git writes (`add`, `commit`, `reset`, `checkout`, etc.); do not first attempt them in the restricted sandbox. After a permission failure, check for a leftover lock before retrying.
- Run Git operations that write the index or repository one at a time. Await completion; do not background them or overlap them with another agent or Git UI operation.
- Never create `.git/*.lock` files manually. Git creates temporary locks during normal writes; do not disable its locking or delete an active lock.
- If an operation is interrupted or reports a lock error, inspect the exact lock and check for an active Git operation/open file owner before removing it. Remove only a confirmed stale lock; if ownership is uncertain, leave it and report the blocker.
- Before handing off after Git writes, confirm the command has exited and no stale lock from that operation remains. Do not delete `package-lock.json` to resolve a Git lock error.

## What this project is

This is a static Vite site: an interactive isometric-room portfolio. It has **no backend, database, authentication, API routes, server functions, or environment variables**. Everything runs in the browser.

The architecture is intentionally small:

```text
index.html + src/style.css       DOM shell and visual UI
src/main.js                      application controller and scene integration
src/scene-motion.js              chair, clock, and plant motion/progress
src/room-palette.js              plum walls and table-matched bed wood, applied before readiness
src/day-night-cycle.js           ten-minute lighting phase calculation
src/scene-ready.js               asset/render readiness gate for the loading card
public/scene.splinecode          3D room loaded at runtime
public/projects/cap/             editable CAP case study, journal, and static assets
src/data.js                      static portfolio/modal content
src/audio.js                     local procedural Web Audio engine
dist/                            generated production output; never hand-edit
```

## Commands

```bash
npm install
npm run dev
npm run build
npm run preview
```

`npm run build` rebuilds `dist/`, including hashed assets. The current build can emit Vite's large-chunk advisory; that is a warning, not a failure. The readiness adapter also has dependency-free regression checks: `node --test tests/scene-ready.test.mjs`.

## Libraries and ownership boundaries

| Concern | Implementation | Notes |
| --- | --- | --- |
| Bundling/dev server | Vite | No framework, TypeScript, or test runner. |
| 3D scene loading/rendering/input | `@splinetool/runtime` | Owns WebGL/WebGPU rendering, the Spline scene graph, and native camera controls. |
| Scene inspection/raycasting/math | `three` | Imported separately in `src/main.js`; used for `Raycaster`, `Vector3`, camera interpolations, and colors. |
| Hotspot reveal animations | `gsap` | Reversible timelines for circle-to-pin reveals; honors reduced motion. |
| Sound | Native Web Audio API | Implemented in `src/audio.js`; no media files or audio service. |
| Application UI | Browser DOM + CSS | All modals, tooltips, pins, dock controls, and overlays are custom DOM. |

The project does not use any external backend. The social/project URLs in `src/data.js` are ordinary links. Contact uses a direct `mailto:` link to `PORTFOLIO_DATA.developer.email`, opening the visitor's email app.

## Files to edit

- `index.html` — fixed DOM shell and all button/modal IDs.
- `src/main.js` — lifecycle, camera behavior, scene object lookups, interactions, rendering loop, modals, and event listeners.
- `src/scene-motion.js` — chair swivel, local-time wall clock, visible-time plant hydration controllers. Checks: `node --test tests/scene-motion.test.mjs`.
- `src/day-night-cycle.js` — ten-minute night → day → sunset → night timing and smooth blend calculation. Checks: `node --test tests/day-night-cycle.test.mjs`.
- `src/scene-ready.js` — awaits scene media/fonts, material resources, completed renderer frames, GPU submission, and browser presentation before dismissing the card.
- `src/style.css` — all responsive and visual styling.
- `src/room-palette.js` — applies the interior wall palette and matches bed-frame wood to the table before the controller/readiness gate. Walls use muted dark plum `#66516F` with a lilac-gray depth tint `#9C8AA8`. Explicit child names under `Walls` exclude the trim, whose material is shared with the floor. The wooden `Bed/Empty Object 2` group uses `#916A53`, matching the authored wood color of `Table/Cube 8`; its depth tint is neutralized to remove the extra red cast. Bedding stays separate. All other objects retain their authored materials, including floor texture strength. Uses proxy `material.layers` edits because the shorthand `color` setter does not reliably refresh Spline 2.0.60 rendering. Keeps geometry, transforms, light layers, and scene assets intact. Revalidate wall targets when replacing the scene. Checks: `node --test tests/room-palette.test.mjs` (uses the installed Spline decoder; revalidate its import on runtime upgrades).
- `src/data.js` — developer profile, projects, and skills rendered into modals.
- `public/projects/cap/` — the source files for CAP’s static case study and build journal. This is a real folder committed with the portfolio; the former external CAP folder is only a backup and is no longer linked. Edit here, then rebuild/redeploy the portfolio for hosted updates. Notes: `docs/cap.md`. Checks: `node --test tests/cap.test.mjs`.
- `src/audio.js` — the procedural `SoundEngine` singleton.
- `public/scene.splinecode` — the runtime scene asset actually fetched by the app at `/scene.splinecode`.
- `scene.splinecode` and `scene (1).splinecode` — source/copy assets. Do not assume editing either changes the served scene; copy the finalized asset into `public/scene.splinecode` if the scene is updated.

## Startup and lifecycle (`src/main.js`)

1. `initPage()` renders portfolio content and binds DOM navigation/dialog controls immediately, then starts `init()`.
2. `init()` dynamically imports the Spline runtime, creates its `Application`, and awaits `splineApp.load('/scene.splinecode')`. Renderer construction/import/load failures are caught without blocking About or contact.
3. It reads the runtime scene/camera, applies the default and responsive zoom, configures camera controls, and caches scene references/hotspots/lighting.
4. `setupSceneInput()` binds canvas input **after Spline**. This preserves the wheel handler order: app capture → Spline wheel handling → app boundary feedback.
5. The app enters `data-scene-state="preparing"`: the canvas can render behind the still-visible card, while room input remains inert. `waitForSceneReady()` awaits image/video/font resources and checks material resources and pending WebGPU work on Spline's `rendered` events. It requires two consecutive complete frames, GPU queue completion when applicable, and a browser presentation frame. Only then does the app enter `ready`, enable Enter the studio, and start `animateLoop()`. Explicit entry animates the intro card onto the visible broad face of `Sticky Notes/Cube 73` over 750ms. The About Me ring projects the same face center, while raycasting targets the group. The bottom, top-left, and top-right controls fade in over 400ms starting as the paper lands. The room stays inert until that fade completes. Completion sets `data-room-entered="true"`, enables room controls and shortcuts, and dismisses the card and backdrop.

The static HTML introduction includes the name, design focus, master's status, direct email, and LinkedIn link. Keep the initial name/email values in sync with `PORTFOLIO_DATA.developer`; `renderContent()` updates them when JavaScript runs. Enter the studio is the primary action and contains the loading label and spinner until readiness. View projects opens the existing dialog independently of the room download. The main navigation stays hidden and inert until studio entry on every screen size. No replacement renderer is used on failure. The card instead explains the error and offers Reload room; after 12 seconds a stalled load also offers reload, which disappears on success. Projects, dialog navigation, and contact stay usable in both cases.

Canvas, hotspots, utility controls, and the dock stay inert until explicit room entry. `setBaseInert()` preserves modal background state when updating interactivity. Readiness leaves an open dialog and its focus intact. Closing Projects restores focus to View projects on the introduction. Entering the room moves focus to the Projects navigation button. Each fresh page load shows the introduction again.

After readiness, `splineApp.stop()` pauses the invisible room until entry starts. The app loop keeps the sky cycle running but skips room lighting writes, render requests, clock, plant, and marker updates. Entry calls `play()` and immediately applies the current sky phase before revealing the canvas. Cloud animation frames measure all SVG bounds before changing any row text.

`Application.load()` alone is insufficient for visual readiness in Spline 2.0.60: media/fonts and WebGPU shaders may still be pending. The readiness adapter temporarily uses Spline's continuous render mode and restores its original mode afterward. Do not hide the preparing canvas with opacity/visibility/display: that can defer rendering and prevent completion. Instead, `#loadingBackdrop` covers the preparing canvas, with the decorative sky above it from boot. Once ready, the cover hides and the canvas stays transparent until entry, then fades in beneath the sky as the card moves. The sky returns behind the canvas at readiness so the room occludes it. Reduced motion or a missing landing target uses the short card/room fade. Resizing or hiding the page during flight settles the room immediately. Navigation and dialogs stay above the backdrop. The adapter uses runtime internals (`_sharedAssetsManager`, `_renderer`, pending pipeline flags); revalidate them when upgrading Spline. Stalled/failed readiness keeps the contact card and backdrop available and routes to the existing error/reload state after 60 seconds; the deadline never hides them.

## Spline scene contract

`setupSceneReferences()` depends on these exact Spline object names. Renaming any of them in Spline silently breaks its corresponding feature.

| Spline object name | Used for |
| --- | --- |
| `Chair` | Chair rotation animation and chair hotspot |
| `Cube 50`, `Cube 49`, `Cube 48` inside `Chair`; `Cylinder 12` | Swiveling seat, back support, backrest; fixed center-post pivot |
| `Bed Table` | Lamp hotspot |
| `Point Light 2`, `Point Light 3` | Bedside lamp intensity |
| `Directional Light`, `Directional Light 2` | Theme sun/sky lighting |
| `Computer`, `Bed`, `Plant`, `Books`, `Window`, `Sticky Notes` | Hotspot targets |
| `Cylinder 5` through `Cylinder 9` inside `Plant`; `Cylinder 2` | Foliage motion; fixed upper-pot watering pivot |
| `Clock`, `Cylinder 19`, `Cylinder 18` | Live clock and its hour/minute hands |

Chair and clock transforms use handles from `Application.findObjectById()`. The underlying Spline objects have `matrixAutoUpdate=false`; writing directly to their rotations does not commit a rendered transform. Keep the raw cached objects for raycasting and hotspot geometry. Clock hands are scoped to `Clock` and orbit its center while preserving the face tilt and each hand's depth. The clock updates once per second from the visitor's local time, including minute/second contributions to the hour hand. Chair animation turns only the seat and back around the fixed center post; legs and wheels remain stationary. Every tap adds a full turn and retargets from the current pose over 1.2 seconds, with no cooldown. After completing the turns, each part returns to its authored transform.

`HOTSPOTS` is the one source of truth for custom DOM pins. All visible hotspots, including About Me, Projects, and Skills, use warm cream (`#EEE0C5`) concentric-circle markers with translucent plum fill contained inside the outer ring and no exterior halo or shadow. They reveal labels above their objects on object/marker hover or keyboard focus. GSAP animates ring/label transforms and opacity on reversible timelines; projected geometry bounds set the default label clearance while the circle anchor stays fixed. Projects, Skills, Chair, Plant, Bed, and Lamp use calibrated `revealOffsetY` heights so labels stay close to the interaction area; the lamp clears its shade above the bedside-table pivot. Reduced-motion users get the same raised labels immediately. `pin: false` keeps the Window interaction without a DOM marker. Each entry maps a scene name/object cache key to an action. Pins use projected 3D positions in `updateHotspots()`. Scene clicking is not handled by Spline events here: the app raycasts the Spline scene with Three's `Raycaster` and walks parents in `findInteractiveParent()`.

`activateHotspot()` handles both scene clicks and DOM pin activation. A hotspot's optional `cameraPreset` starts the existing smooth camera transition before its action: Computer, Chair, and Sticky Notes focus Desk; Bed focuses Bed before opening Fall Asheep. The Camera View menu selection stays synchronized with these transitions.

## Camera behavior: preserve this carefully

The camera is an orthographic Spline camera. Its preset transforms are in `CAMERA_PRESETS`; `setCameraPreset()` interpolates position, quaternion, and zoom itself rather than invoking a Spline preset. All layouts apply `cameraZoomScale` to each preset zoom. `syncResponsiveCameraZoom()` fits the served room's base footprint (`OVERVIEW_FRAME_SIZE`, currently 840px including orbit margin) around the canvas center and above the dock, retaining safe-area edge spacing without reserving the full height of the side utility column. A canvas `ResizeObserver` rescales current zoom and active animations without resetting the original rotation limits.

The current requested interaction rules are:

- Rotation is enabled.
- Panning is disabled.
- Touch rotation uses one finger; two fingers retain pinch zoom through Spline's existing controls.
- Horizontal and vertical rotation are limited to ±15° around the initial camera view.
- The limits use Spline's elastic mode for a small boundary bounce.
- Zooming out is bounded at 70% of the default zoom for the current viewport (`ZOOM_BOUNDS.min`).
- Zooming out while already at that minimum triggers a short custom zoom bounce; the upper bound still permits the desk and bed preset zooms.

`configureCameraControls()` accesses `splineApp._controls?.orbitControls`. `_controls` is a runtime implementation detail, but it is the current practical integration point. Do **not** replace this wholesale with Three `OrbitControls`: that would create competing input systems and break Spline's camera ownership.

The critical control settings are:

```js
orbitControls.enableRotate = true;
orbitControls.enablePan = false;
orbitControls.zoomLimitsEnabled = true;
orbitControls.rotationLimitsMode = 3; // constrain both axes
orbitControls.rotationSoftLimit = 2;  // elastic feedback
```

The properties `minTheta`, `maxTheta`, `minPhi`, and `maxPhi` are Spline runtime-specific angles; merely setting them does nothing unless `rotationLimitsMode` is nonzero. The initial configuration also sets `rotationRangeFactor` to 3° to make the rotational boundary firm.

`startZoomLimitBounce()` and the `wheel` capture/bubble listeners provide feedback that the Spline control does not natively provide for orthographic zoom limits. Do not remove the capture listener: it records the pre-Spline zoom value, which is how the code knows that the user was already at the boundary.

Spline's elastic rotation mode temporarily clears its internal `isPointerDown` flag once an edge is reached. `keepOrbitDragActive()` restores that flag while the user is still holding a pointer button, so a user can immediately drag back in the opposite direction without releasing and clicking again. Keep this listener paired with the elastic rotation configuration.

When changing preset zoom values, update `CAMERA_PRESETS`; `ZOOM_BOUNDS.max` is derived from the largest preset and the current responsive scale. If changing the default view or scene asset, update `CAMERA_PRESETS.iso` and `DEFAULT_CAM_ZOOM`, recalibrate `OVERVIEW_FRAME_SIZE`, and re-evaluate the 70% minimum.

## Application features (`src/main.js`)

Automatic day/night lighting updates at most once per 100ms. The same blend updates the page background, cloud tint/opacity, and star opacity. Spline initializes its background with `setBackgroundColor('transparent')`, then updates `activePage.bgColor` with explicit sRGB `setRGB()` values to retain the interpolated RGB for fog without RGBA parser warnings (revalidate this runtime internal on upgrades); `#skyAtmosphere` sits behind the canvas, is decorative/inert, and is visible from boot, including while the room loads. Three SVG clouds use rows of monospaced dots sampled from the cloud silhouette. In `src/cloud-wake.js`, hover leaves a trail of ASCII characters that fades back to dots over 1.2 seconds. Clicking or tapping a cloud sends an expanding ring of characters through it. Reduced motion keeps the dots static. The clouds drift and 24 fixed stars use CSS styling; compact layouts show two clouds and 12 stars. Only six stars twinkle, reduced motion stops drift/twinkle, and `visibilitychange` pauses decorative animations while hidden. Manual fade snapshots must include the visible cloud tint and cloud/star opacities so interrupted fades do not jump. Manual fades and camera/object animations keep their full frame cadence; raw camera transitions explicitly request rendering independently of lighting. Hotspot label sizes are cached by `ResizeObserver`, and positions use transforms that refresh only when the camera, object, viewport, or label size changes. Open dialogs suspend marker projection; closing refreshes it.

| Area | Functions | Behavior |
| --- | --- | --- |
| Lighting/theme | `setTheme`, `cycleTheme`, `setupLightingAndTheme`, `updateDayNightCycle` | Boots at muted-plum Night (`#51495E`); after readiness, blends Night → pale-mint Day (`#D8E8E7`) → dusty rose Sunset (`#DEA6B6`) → Night over ten minutes. Manual theme selection fades the current background and lighting into the selected phase over 1 second, then resumes the cycle; repeated clicks retarget from the visible colours. Fall Asheep fades to Night, holds it, and resumes from Night on exit. |
| Lamp | `toggleLamp`, `updateLampLighting` | Sets the two named Spline point-light intensities. |
| Chair | `spinChair` + `animateLoop` | Swivels the seat and back over one full revolution, leaving the base fixed. |
| Plant | `waterPlant` | Starts at 50% hydration; watering adds 25 points with droplets and foliage sway. Loses one point per six visible seconds, pauses while hidden, and gives a contented reaction at 100%. |
| Fall Asheep | `toggleZenMode` | Opens a native modal dialog at night, pauses room lofi and focuses the jump button. The top-right close button or Escape stops the game and restores focus and room audio settings. |
| Modals | `openModal`, `closeAllModals`, `trapModalFocus`, `renderContent` | Renders trusted static data, opens named dialogs, makes background content inert, contains keyboard focus, and restores the opener on close. |
| Contact | `renderContent` | Renders a direct email link from `PORTFOLIO_DATA.developer.email`; no form or simulated submission. |

`src/sheepish.js` runs the timing game shared by the Bed and `zen-preview.html`. The card uses `src/sheepish.html`, `src/sheepish.css` and canvas illustrations in `src/sheep-ink.js`. The illustrations look like plum crayon on the cream card. `pen()` layers a soft wax edge, a firm core and paper flecks. The flecks are a canvas pattern painted per shape under its current transform, so the texture travels, tilts and squashes with each part of the sheep; never apply the grain to the whole canvas. Lines switch between three seeded redraws about five times a second, so a given pose and time always draws the same picture. The moon and its stars use the same strokes on a second canvas (`.sheep-sky`), shown only in tall layouts. `createInk()` also shares the grain with the title and count through the `--crayon-grain` CSS mask. All text stays in Nunito. Each session starts at zero. Auto jump times jumps for the current sheep and shares the manual count. Only the first-jump tutorial flag persists in local storage when available. The question mark reopens the guide. Hidden tabs pause the game and its sounds. Reduced motion resolves manual jumps immediately. The music box and effects in `src/sheep-audio.js` share the room audio context. Effects start with the room mute setting.

Plant progress lives only in memory. Its controller rejects extra activations during an animation. A fixed DOM effect pool projects watering droplets independently of Pins visibility. Reduced motion applies progress immediately, and visibility changes settle accepted actions back into resting poses. The plant pin says “Water Plant” with a 💧 icon; accessible names retain hydration and action status. Hovering the plant or its pin uses local watering-can SVG cursors, with a tilted pouring cursor during watering and a red cross at 100% hydration. The watering cursor returns as hydration drops. A compact cream-framed blue vertical meter with five main measurement marks and four shorter intermediate marks, without an inset icon or visible percentage, appears beside the projected plant bounds on object/pin hover, keyboard focus, or for four seconds after accepted watering, including with Pins off. Touch hover is ignored so the meter can dismiss after a tap. Dialogs, Fall Asheep, and hidden pages hide the meter. GSAP fades the meter and gently lifts/scales its inner surface on entry, then contracts it on exit; overwrite retargets from the current pose, while reduced motion, dialogs, Fall Asheep, and hidden pages settle immediately. Camera projection owns the outer transform. The fill uses an inset clip so 100% covers the whole track without a pale cap. Its 22 × 76px dimensions are shared by CSS and the placement calculation in `positionPlantMeter()`.

`src/desk-controller.js` loads `public/models/controller.glb` before the readiness gate and creates Spline-owned custom meshes with the model's colors. The download aborts after eight seconds; a failed optional controller returns null and removes any partially created group so the room can still become ready. Creative Playground remains available through dialog navigation. Its placement and width are calibrated directly to the desk surface in the scene asset. Its meshes share the `Gaming Controller` group, returned to `objects.controller` so both raycasting and the Creative Playground pin open the `funProjects` dialog. `PORTFOLIO_DATA.funProjects` supplies its cards; Timescape assets and exhibition notes live in `public/projects/timescape/`. Recalibrate its placement if the desk moves. `scripts/optimize-model.mjs` prepares delivery GLBs from the original untextured exports with the installed Three.js simplifier; never feed it an already optimized delivery copy. Model budgets and the removal of the served scene's legacy key-4 events/states are checked by `tests/model-assets.test.mjs`. The root scene copies predate that event cleanup.

`renderContent()` keeps dialog image URLs in `data-src`; `openModal()` assigns them once on first opening. `index.html` preloads the CAP cover, About portrait, and all three Creative Playground covers at low priority before JavaScript runs, using the exact URLs from `src/data.js`. The introduction shares About's compressed WebP portrait so opening About reuses that download. The first cover in each project grid and the About portrait load eagerly at high priority when their dialog opens; other covers remain lazy. CAP, Airlearn, and Timescape use WebP thumbnails; original photos remain available. Delivery encoding notes and sizes: `docs/image-loading.md`.

## Input and UI behavior

- Hover raycasts use only the latest `pointermove` once per animation frame and never run while dragging. Release-position picking stays immediate. Overlapping DOM marker targets choose the nearest visible circle for pointer activation; keyboard activation and revealed labels retain their own targets.
- A movement distance over 6 pixels sets `isDragging`, preventing a drag from firing the click action on release.
- Active pointer IDs keep multi-touch gestures from activating hotspots until every pointer lifts. `pointercancel` and `lostpointercapture` clear tracking without activating a hotspot; the next primary tap works normally. Checks: `node --test tests/main.test.mjs`.
- Only primary-button `pointerup` activates a hotspot; right click does not activate scene interactions, and the browser context menu is suppressed on the canvas.
- Activation raycasts at the release position, so touch taps work without a preceding hover.
- The canvas uses `touch-action: none` so browser gestures do not cancel room rotation, and a grab cursor.
- `setupEventListeners()` binds navigation, sound, theme, camera, quick actions, fullscreen, modal closing, and keyboard shortcuts.
- Keyboard shortcuts: `L` lamp, `C` chair spin, `F` fullscreen (standard or legacy WebKit where supported), `1`–`3` themes. Fullscreen has no on-screen button. Shortcuts ignore editable fields, composition, repeats, modifier chords, open dialogs, and any open dock menu.
- Escape closes the active dialog, then the open dock menu, with one active layer per keypress. Fall Asheep handles Escape through the native dialog cancel event. It has no effect when none are active.
- Dialog backdrops start inert. `openModal()` saves the background's inert state and focuses the dialog after it becomes visible. Tab/Shift+Tab wrap through the close button, scrollable content region, and links. Closing restores the opener; a matching navigation button is the fallback if a resized/hidden hotspot cannot receive focus.
- Lighting opens a horizontal native range slider: Day at 0, Sunset at 50, Night at 100. Its thick gradient track contains sun, sunset, and moon icons at the start, middle, and end, inside a snug pill-shaped panel. The 30px thumb has 4px clearance on every side within the 38px track, with the sun and moon icons aligned to its inset endpoints. Sun and sunset icons glow gold under the thumb, while the moon glows blue; phase names remain available to screen readers. Slider input blends the room, sky, cloud tint, and star opacity from their visible values over 400ms with GSAP power2.out easing, retargeting smoothly on repeated input; the automatic cycle resumes from the selected position after the fade. Reduced motion applies the selection immediately. The slider synchronizes with the automatic cycle even while its panel is open; manual input still updates it immediately. During the automatic Night → Day leg, it switches directly from Night to Day at the halfway blend threshold so dawn never appears as Sunset. The slider retains native arrow/Home/End controls. Its native thumb is transparent beneath a decorative DOM thumb: GSAP eases that thumb over 160ms, retargeting from its current position, while accessible values update immediately. Icon glow follows the visible thumb. A slight thumb squash on press springs back on release, cancellation, or blur; closing the panel, hiding the page, or enabling reduced motion settles it immediately. The percent-based thumb rail retains the 4px endpoint clearance through resize. Camera View and Interactions keep menu keyboard navigation. All three panels share toggle, outside-click, Escape, and focus-leaving dismissal; closed panels are inert. Camera options use `menuitemradio` and `aria-checked`. Lighting keeps a light-bulb icon; Camera View keeps a camera icon. Lamp uses `aria-checked`; audio and Pins controls synchronize `aria-pressed` with their visual states.

## Audio (`src/audio.js`)

`sound` is an exported singleton of `SoundEngine`. Its first user gesture initializes/resumes `AudioContext`, keeping it compatible with browser autoplay restrictions.

- `playSwitch`, `playPop`, `playWhoosh`, `playWaterPour` synthesize short effects; watering is a quiet half-second trickle with sparse, soft droplets, a warm low-pass filter, and rounded fades. Keep it gentle rather than a bright, pressurized spray.
- `toggleAmbient` creates a recurring lofi chord loop using oscillators.
- `toggleMute` mutes sound effects only; lofi playback and its gain are independent.
- Lofi starts, keeps playing, and fades out through its own control even while effects are muted. Gain changes cancel pending fades when toggling lofi. Checks: `node --test tests/audio.test.mjs`.

Keep all audio local unless the task explicitly asks for externally hosted media.

## Styling and layout (`src/style.css`)

The CSS owns the full-screen canvas layering, tactile cream panels, dock, hotspots, tooltip, loader, modals, and responsive breakpoints. Main-site UI uses local Nunito (`public/fonts/`, with its OFL license), plum text, lilac actions, and pistachio accents; these stay stable across the room's lighting phases. Dialogs use a lightly tinted backdrop, a fixed header, and scrolling content. Desktop dialogs are bounded by 1040px, 84vw, and 90dvh. Projects use two columns on wide layouts and one in compact layouts; Skills uses six grouped list panels. Project cards show the full `description`, tags, and links immediately, without disclosures or repeated short summaries; the static `summary` fields remain available in the data. Cards use 16:9 thumbnails and compact spacing. About places contact below the biography in the left column and the photo across the right column on desktop, then stacks on compact layouts. Narrow tabs share `--section-gap` with the animated selection indicator. About Me, Skills, and Projects navigation buttons always show their labels on desktop and mobile. UI elements sit above the canvas and selectively use `pointer-events` so canvas interaction remains reachable. Before changing z-index or pointer-event rules, verify hotspot clicks and dock buttons still work.

Compact layouts (width up to 840px or height up to 500px) use 44px utility controls and 44px-high dock buttons with visible `.dock-label` spans. Markers start visible on both desktop and mobile. The three dock menus fit on one row on phones; dropdown menus stay within the viewport. At widths up to 400px, dock text and spacing shrink and chevrons hide. The Pins button sits first in the top-right controls, above Lofi and toggles keyboard-accessible circle markers. Circles stay anchored to their objects, with expanded labels kept inside the viewport. The app uses dynamic viewport height and safe-area spacing.

Dialog close targets are 44px, content is selectable, and scroll regions are focusable. Small phones use tighter dialog padding; skill grids shrink to available width. Dialog/menu visibility becomes immediate on opening; descendant hover transitions exclude inherited visibility so focus is available immediately.

## Safe change workflow

1. Change source files only; never manually modify `dist/`.
2. If editing the 3D model, preserve the scene object-name contract above and copy the intended `.splinecode` into `public/`.
3. Run `npm run build`.
4. Check `git diff --check`.
5. Manually check at least: scene load, all three camera presets, constrained orbit/pan/zoom, one hotspot, lamp, themes, modal opening, and mobile/touch behavior.

## Common pitfalls

- Do not add a backend to implement an existing local interaction; there is none to integrate with.
- Do not treat `dist/` as source. Its filenames are content hashes and will change on each build.
- Do not remove `@splinetool/runtime` because the scene is not plain Three.js content.
- Do not expect `threeScene` or `threeCamera` before `await splineApp.load(...)` resolves.
- Do not rename Spline nodes without updating both `objects` and `HOTSPOTS`.
- Do not use Spline controls and a separate camera controller simultaneously.
- `src/data.js` content is inserted via template strings. Keep it trusted/static or add escaping before accepting remote/user-authored content.
