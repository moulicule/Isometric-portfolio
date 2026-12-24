# 🏠 Moulik's Room

An interactive, real-time 3D isometric room portfolio webpage powered by **Spline 3D** (`@splinetool/runtime`), **Three.js**, and modern web standards. The served scene is `public/scene.splinecode`. The Projects dialog features CAP, with its interactive case study and build journal, and Designing Dignity, a prosthetics and orthotics service and product design project.

---

## ✨ Features & Interactivity

### 🎮 3D Room Interactions
- **💻 Computer Workstation**: Click the monitor or keyboard to launch the interactive **Project Showcase modal** featuring live demos, tech tags, and code repositories.
- **💡 Bedside Lamp**: Click the lamp or the nightstand to toggle the bedside light ON/OFF. Dynamically modulates the Point Light intensity, casting real-time warm golden radiance across the room.
- **🪑 Swivel Chair**: Click the office chair to trigger a 360-degree spring-damped swivel animation with spatial sound.
- **📚 Bookshelf**: Click the wall bookshelf to open the **Skills & Tech Stack** with categorized proficiencies.
- **🌱 House Plant**: Water the plant to send droplets into its pot and watch its foliage perk up. Hydration starts at 50%, rises 25 points per watering, and drops 10 points per visible minute; hidden tabs pause thirst.
- **🛏️ Fall Asheep** opens when you click the bed. The first sheep waits for you. Tap the illustration or press Space to jump as each sheep approaches the fence. The **?** button brings back the illustrated guide. Each landing adds one to the count. Misses get a playful retry. Tap a grazing sheep to bring it back. Turn on **Auto jump** for hands-free jumps. Tap the scene or switch it off to take over and keep the count.
- **🌤️ Skylight Window**: The room starts at **Cozy Night** and smoothly cycles through **Soft Daylight**, **Pastel Sunset**, and back to night every **10 minutes** once ready. Open Lighting to scrub a horizontal **Day → Sunset → Night** slider; the room and sky update immediately and the cycle continues from that position. Click the skylight or press `1`–`3` to fade into a phase over **1 second**. Fall Asheep holds the room at night until you wake up.
- **🎮 Gaming Controller**: The controller’s Creative Playground pin opens Timescape, a hand-tracked generative-art installation, alongside selected film, motion, and video editing work.
- **⏰ Live Wall Clock**: The hour (`Cylinder 19`) and minute (`Cylinder 18`) hands on the 3D wall clock tick and rotate in real-time according to the user's system clock.
- **👤 Sticky Notes**: Click the colorful sticky notes on the wall to open **About & Contact**, with direct email and LinkedIn links.
- **Markers**: All visible interactions, including About Me, Projects, and Skills, use small circle markers that animate into labels above their objects on hover or keyboard focus, with reduced-motion support.
- **Loading**: About and contact remain available while the room loads. An opaque backdrop covers incomplete rendering; the backdrop and introduction card fade together after assets and rendering are ready.

### 🎧 Procedural Web Audio Engine (100% Offline)
- Synthesizes realistic mechanical switch clicks, hover pops, chair swooshes, and water chimes using the native **Web Audio API**.
- Includes a toggleable **Cozy Lofi Harmonic Synth Pad** with zero external mp3 dependencies.
- Fall Asheep pauses room lofi and has separate music box and effects controls. Closing the game with **×** or Escape restores the previous room audio settings.

### 📐 Camera & Perspectives
- **Isometric (Default)**: Classic isometric architectural angle.
- **Desk Focus**: Zooms directly into the workstation and computer screen.
- **Bed Focus**: Zooms into the cozy reading and sleeping corner.
- **Limited Orbit**: The room stays centered and can rotate up to 15° left or right from its starting view; use the perspective buttons to switch views.

### ⌨️ Keyboard Shortcuts
- `L`: Toggle Bedside Lamp ON / OFF
- `C`: Swivel Office Chair
- `F`: Toggle Fullscreen (where supported)
- `1`: Switch to Day Mode
- `2`: Switch to Sunset Mode
- `3`: Switch to Night Mode
- `ESC`: Close open modals or wake up from Fall Asheep

---

## 🚀 Getting Started

### Prerequisites
- Node.js 20.19+ (20.x), or 22.12+ and npm (`^20.19.0 || >=22.12.0`).

### Development
```bash
# Start Vite development server
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

### Production Build
```bash
# Compile optimized bundle
npm run build

# Preview production build locally
npm run preview
```

`node_modules/`, Vite's dependency cache, and the generated `dist/` directory stay local and are ignored by Git. Keep `package-lock.json` committed; use `npm ci` for a clean dependency install, then `npm run build` for deployment.

### Delivery assets

The optional desk controller has an eight-second download deadline. Failed downloads or mesh construction leave the room usable, and Creative Playground remains available through the dialog navigation. Dialog images load on their first opening; Airlearn and Timescape use smaller WebP thumbnails while their original artwork remains available.

The controller delivery model has 17,730 triangles (328 KB). CAP has 95,611 triangles across 42 meshes (2.74 MB), with its nine inspection components and LCD surface preserved. To prepare a replacement from an original CAD export, run `node scripts/optimize-model.mjs controller original.glb public/models/controller.glb` or `node scripts/optimize-model.mjs cap original.glb public/projects/cap/assets/cap.glb`. Run against the original, never a previously optimized copy. The script uses Three.js's bundled mesh simplifier; it adds no dependency. Run `npm test` and inspect both viewers after replacing either model.

The served room scene contains no legacy `4`-key events or their orphan states. Root-level scene copies are older source backups; copying them over `public/scene.splinecode` would restore those actions.

### Social link previews

The homepage includes static Open Graph and Twitter card metadata in `index.html`, with a 1920 × 1080 JPEG at `public/images/social-preview.jpg`. The canonical and image URLs use `https://mouliks.studio/`; update them if the public domain changes. The preview uses the supplied portfolio artwork, so sharing crawlers can fetch it without running the 3D scene.

Rebuild and deploy to publish changes. After deployment, use [LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/) or [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) to refresh a previously cached preview. These tags apply to the homepage; case-study pages have separate HTML.

### CAP case study

The Projects dialog links to CAP at `/projects/cap/index.html` and its build journal. All of CAP’s editable pages, scripts, styles, vendor libraries, and assets live in the real `public/projects/cap/` folder inside this repository. No external folder or separate CAP server is required.

Edit `public/projects/cap/`, then reopen or refresh the case study from the running portfolio. The card’s full description lives in `src/data.js`; its photo comes from CAP. The former external CAP folder is retained as a backup and is no longer linked to the portfolio.

`npm run build` includes the latest CAP files in the generated `dist/projects/cap/`. `npm run preview` shows that build snapshot. Commit and push the portfolio source together, and configure your hosting service to run `npm run build` and publish `dist/`.

Run `node --test tests/cap.test.mjs` for the case-study checks. See [CAP documentation](docs/cap.md) for source notes and editing details. Do not hand-edit the portfolio’s generated `dist/`.

### Designing Dignity project

The project card in `src/data.js` credits Moulik Nanda and Ishita Sarin’s semester work at BMVSS (Jaipur Foot) and SMS Hospital. It links to the original A3 project overview (18 pages) and A2 design process (62 pages), copied into `public/projects/designing-dignity/`. The thumbnail is a crop of the physical Chappal Lock proof of concept from page 15 of the A3 overview. The supplied research presentation informed the summary; it is not served separately. The service model is proposed and the footwear lock is a prototype.

Keep the PDF files in this repository so the links work in both development and the production build. They load only when opened from the project card. Run `npm run build` and deploy the complete `dist/` directory to publish updates.

### Readiness Regression Checks
```bash
node --test tests/scene-ready.test.mjs
```

---

## 📁 Project Architecture
```
.
├── index.html              # HTML structure with HUD dock, top navigation, & modals
├── public/
│   └── scene.splinecode    # Static Spline 3D binary scene asset
├── src/
│   ├── main.js             # Spline runtime controller, raycasting, camera transitions & UI
│   ├── scene-ready.js      # Asset/render readiness before revealing the room
│   ├── audio.js            # Procedural Web Audio API sound synthesis engine
│   ├── data.js             # Project showcase, skills, and developer profile data
│   └── style.css           # Tactile cream UI styles, animations, and responsive layouts
└── package.json            # Project dependencies (@splinetool/runtime, three, gsap, @vercel/analytics, vite)
```
