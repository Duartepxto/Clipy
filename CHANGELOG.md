# Changelog

## v0.6.0 — in English, and a new website · 2026-11-16

### Changed
- **Everything is in English now:** the desktop app, the phone app, the Android shell (first-run, pairing and offline screens), server messages, the agents’ own instructions, voice calls and the README. Dates use English formats. Agents still reply in whatever language you write to them in, and voice approvals understand “yes / no / always” in English and Portuguese.
- **A new website** built from the app’s own engines instead of recordings: the bronze clip in the hero, a **live team map** you can play with (ask for something and watch the hand-offs fly between particle agents, switch between the five skies), a **chat that runs by itself** with real approval, show-and-tell and team-proposal cards you can click, the **systems revolver** you can spin, and the phone home screen with a voice call. One type family (Geist) and one accent throughout. The Android page and the share image match it.
- The trailer is no longer part of the website.

## v0.5.8 — trailer, installer and fresh recordings · 2026-11-16

### Added
- **New trailer** (1:16, 1080p) with a script in [docs/TRAILER.md](docs/TRAILER.md), narration from a neural voice (`scripts/trailer-voice.mjs`) and synthesized music that ducks under the voice.
- **An installer with Clipy’s face:** welcome and finish pages in the brand’s dark, with the bronze Clipy under a spotlight, our own copy and header, and a link to the website at the end. On Mac, the .dmg window has its own background (“Drag Clipy to Applications”).

### Changed
- **Every recording of the app is from the current version** (website and README).

## v0.5.7 — The Bronze Edition · 2026-11-16

### Added
- **New website, “The Bronze Edition”**, laid out like a magazine: a frame where Clipy forms out of particles and opens as you scroll, a fixed index, seven chapters, word-by-word headings and app recordings in windows that straighten as you scroll.
- **Phone showcase video** (`docs/media/showcase-phone.mp4`), in one take and really working: intro, pairing with the code, home, tabs, a new conversation with Clipy and its answer. `scripts/showcase-web.mjs` records it again.

### Fixed
- **On Android, the home buttons and the bottom bar didn’t respond** when the tap landed on the icon: the press-to-shrink effect cancelled the click in the WebView. They now dim instead of shrinking.
- A long press on a button selected its text and could open a web search; the interface is no longer selectable (messages still are).
- Old “wants to show you” labels for screens stayed on the map forever; now only what agents show, and only for the last day.
- The map controls (Legend, zoom, Fit) hide while an agent is open instead of sitting under the wheel.

## v0.5.6 — tidy-up and details · 2026-11-15

A pass over everything, in [docs/ANALISE.md](docs/ANALISE.md).

### Changed
- **Phone:** a single tab bar with a pill that slides to the chosen tab; pages fade in without the bar flickering. Home buttons no longer repeat the tab bar (Talk, Write, See the screen). Empty states with the logo (“All caught up”).
- **Android first run:** screens slide in and out sideways and the step indicator slides between them.
- **The logo everywhere:** top bar and About page on the computer, Settings on the phone, the website bar. New `logo-mark.svg`.
- The chat’s … menu no longer repeats “New conversation”.

### Fixed
- On Android 15 the app sat under the status bar.

## v0.5.5 — bronze and stage · 2026-11-15

### Changed
- **Clipy turns bronze** (logo, icons, intro and website).
- **A better intro:** the light from above pools softly on the floor, the clip reflects on the floor and fades, and the particles at the back are blurred (depth of field), like an object on a stage.
- **Phone home without the big number:** in its place, the live particle Clipy with a greeting and a line about what’s going on (“All quiet”, “2 agents working”, “Someone needs you”).

## v0.5.4 — golden Clipy · 2026-11-15

### Changed
- **Clipy turns gold:** darker particles at the back, lighter at the front. In the intro, a soft light from above reveals it; once formed, a band of light sweeps across it like a reflection on metal, and calmly repeats now and then.
- **An opening every time you open the app**, on the computer and the phone: Clipy forms and its name appears below; on the phone a tap skips it.
- **Golden icons and logo** everywhere (app, installer, tray, favicon, PWA, Android).
- **Website** with the same golden Clipy and intro, on the home page and the Android page.

## v0.5.3 — Clipy is made of particles · 2026-11-15

### Changed
- **New intro, on phone and computer:** Clipy is a 3D volume of particles around the wire of the clip. It starts as a cloud that slowly gathers while turning, then breathes and sways in perspective, each point in its own little orbit, with twinkles and a few brighter points. The eyes open and follow the phone’s tilt (or the mouse). A tap sends a wave through the particles.
- **New logo and icons:** the clip drawn in metallic particles, on a darker, cleaner background, for the app, installer, favicon, PWA and Android icon; small sizes keep the solid stroke so they stay legible.
- A calmer first Android screen.

## v0.5.2 — the new phone app · 2026-11-15

### Added
- **Particle intro on the phone**, in the Android app and the web app (iPhone).
- **Android first screen redone:** hi → “Connect to your computer” → scan the QR (its own camera screen with a frame) or type the code → connecting.

### Changed
- **Phone app in a banking-app style:** your avatar, search and settings on top; who’s working; round buttons; requests waiting for you in a highlighted card; team filters as pills; agents and channels in rounded cards; a bottom tab bar with large titles on each page.
- QR scanner without the sweeping line.

## v0.5.1 · 2026-11-15

### Changed
- **“About you” left the settings wheel** and **Routines** took its place: every agent’s scheduled work in one place, with the next run, run now and on/off. Your name and the text about you moved to the bottom of the Agents page.
- The gear opens on **Phone** (install and pair the app) instead of “About you”.

## v0.5.0 — conversations, changes and a phone that sees everything · 2026-11-15

### Added
- **Proper conversations.** The conversation picker has search, pinned at the top, who’s working and, on each row, pin, rename and delete (with confirmation; files stay). The chat’s **… menu** gathers new conversation, rename, pin, copy and export to Markdown, stop, archive and delete, plus shortcuts to the agent’s profile, engine, memory, approvals and activity. Double-click the conversation name to rename it.
- **Another conversation working:** if the same agent is busy in another conversation, a notice under the header takes you there.
- **“N working” in the top bar:** every active conversation of every agent, with what each is doing, who needs you, and open or stop.
- **Changes** (a new tool above the chat): which files the agent changed, grouped by your request, with before and after and one click to open the file.
- **Phone → Shown:** a gallery of everything agents showed you (image thumbnails, files, pages), filterable by agent, with a viewer; chat cards open it.
- **Your computer’s screen live on the phone**, to see what agents are doing. Off by default: Settings → Phone → Show the screen on the phone.
- **Website online** at [duartepxto.github.io/clipy-site](https://duartepxto.github.io/clipy-site/) with a **page to install the Android app** (APK, steps and QR). `scripts/publish-site.mjs` publishes everything.

### Changed
- **Settings → Phone in three steps:** 1) a QR that opens the app page on the website, 2) turn on access, 3) a QR to pair the app with this computer.
- On the phone, the list shows what was said before you open a conversation, and an empty chat points to conversations with teammates and to what the agent showed you.

### Fixed
- Creating the emulator failed on Windows when Git’s `tar` came first in PATH.
- The phone app could enter a render loop with computed lists.

## v0.4.0 — talk, emulator and QR pairing · 2026-11-13

### Added
- **Voice calls with agents**, on computer and phone. You talk, the agent answers out loud sentence by sentence (without waiting for the end), the caption shows under it on the map and the top bar shows the call (with “Hang up”). It reads approvals and questions out loud and you answer by voice (“yes”, “no”, “always”, or the option). Mute, interrupt, and switch from the call to the conversation without hanging up.
  - Android: the phone’s own speech recognition, no keys.
  - Computer: records, detects silence and transcribes with an **OpenAI or Groq** key (Groq has a free plan).
- **Android emulator inside the app:** the phone icon on an agent opens an emulator (or a USB phone). It boots headless, streams the screen, lets you tap and swipe with the mouse, has Back/Home/Recents/Power, typing, **install Clipy** on the device and **pair it** in one click. No emulator? It creates a Pixel 8 with Android 15.
- **The Android app scans the QR with the camera** to pair, nothing to type.
- **An invite on the map**, “Take your agents with you”, while no phone is paired. **A QR on the website** to download the Android app.
- Releases also attach `Clipy-Android.apk`.

### Fixed
- The phone panel never found `adb` when it wasn’t in PATH (the usual case on Windows): it now looks in Android Studio’s SDK.

## v0.3.0 — the tidy app · 2026-11-11

### Added
- **Android app** (`android/`): a light native shell that connects to your computer, remembers it and has its own page when it doesn’t answer. `pnpm android` builds it.
- **Hand-offs on the map as a swarm of particles** that follow the line with a trail and a pill saying what’s inside; the receiver turns and lights up.
- **A caption under whoever is talking.**
- **Agents look at your mouse.**
- **Settings around Clipy:** the wheel takes you to Clipy and settings spin around it; each page opens in the column.
- **New icons** from the wire clip, and a new logo in light and dark.
- **New website** in the app’s colours.

### Changed
- **An agent’s settings open where the chat is** (Profile, Engine, Computer, Apps, Approvals, Routines, Memory, Activity).
- **One design for every panel.**
- Neutral selected states across the app; amber only for what needs you.
- **Live tools take the agent’s place**, with the agent in the corner showing its state.

### Fixed
- Welcome screen: the clip sat over the text and the name field.
- The installed app was missing the window and tray icons.

## v0.2.0 — the app · 2026-11-10

The first version usable end to end: map, real agents, chat, tools and installers.

### Added
- **Runtime** with two engines on your computer: Claude Code and OpenCode (via ACP), resumable conversations, approvals, routines, channels and memory.
- **Map** of particle agents with straight links, trackpad/pinch/keyboard navigation and labelled data travelling between them.
- **Revolver** of systems around each agent.
- **Tools on top:** screen, files, text editor, commands, browser and Android phone (via adb).
- **Composer:** + menu, dictation, mode, model, effort and a context-and-usage ring.
- **Ask to look:** `clipy_show` with `look` opens the result for you or lets you know.
- Themes with an animated sky, an intro and onboarding.
- **Phone app** (PWA, `phone/`): teams, channels and direct messages, approvals, conversations with work steps, approval and question cards, proposals and shown files. Pairs by QR or code (single use, 5 min), one key per device, revocable from the computer.
- `clipy_ask_user`: the agent asks a question with options and waits for your answer, on computer or phone.
- **Website** and **trailer**, and recordings of the real app (`scripts/record.mjs`, `scripts/encode.mjs`).
- Windows and macOS installers (CI) and server tests.

## v0.1.0 — brand · 2026-11-10

The first version of Clipy (formerly Solar).

### Added
- Name and concept **Clipy**: “Agents that stick with you.”
- Logo: the clip symbol with eyes, wordmark in Bricolage Grotesque, light and dark lockups, generated in code.
- App icon in SVG, PNG (16–1024 px) and `.ico`.
- Design tokens (`brand/tokens.css`).
- A living mascot: the particle character engine, with 9 shapes and 7 states (`brand/mascot/clipy-particles.js`).
- Interactive brand book (`brand/index.html`) and guide (`brand/BRAND.md`).
