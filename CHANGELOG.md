# Changelog

## 0.10.0

**Long jobs**
- What each turn costs is counted right. Before, long conversations were counted several times over in Usage and in daily limits.
- Work that keeps running in the background stays open: Clipy shows it, never cuts it short, and a teammate who asked for it gets the real result, not “I’ll tell you when it’s done”.
- Claude’s questions arrive as a card with the options. Before, the answer never reached the agent.
- Write while an agent works: tell it now, ask on the side without disturbing it, or leave it for when it’s done.
- Auto mode has a brake. Commands that wipe a disk are always refused; paying, publishing and giving access ask you first. An agent that repeats the same step with the same result is told to try another way, then stopped.
- Lighter starts, huge outputs trimmed (the full text is kept for three days), and long conversations summed up while that is still cheap.
- Clipy tells you when the Claude session has expired or Claude Code is too old.

**Tools**
- Project servers: an agent starts `npm run dev`, reads its log and opens it in the browser. You see and stop them in the project page and next to the terminal.
- A real terminal in each agent’s folder.
- Timers: an agent can come back later to check on something, and you see when.
- Agents can send a message to your phone.
- Routines that run when another app calls a web address.
- Skills you write, import from a folder or from GitHub, and tools you turn off per agent.
- Saved sign-ins: the agent asks, Clipy types the password in the agent’s browser, and the agent never sees it.
- **Suggest a team** reads a project folder and proposes who should work on it.
- Memory is tidied at night, with Undo.

**Phone**
- The Android app has its own alerts, with the app closed and without Cloudflare: when someone needs you, or has finished and what they did. **Allow** asks you to unlock the phone first; **Deny** works right away.
- On the lock screen, an animated Clipy shows how many agents are working, who they are and for how long.
- On the home screen, whoever is working circles Clipy. Tap one to open the conversation.
- An agent’s face travels from the list to the conversation, the list slides when the order changes, and answered requests show your decision before they leave.
- The back gesture always goes back inside Clipy before leaving the app.

## 0.9.0

- **Work** shows what needs you, who is working, what comes next and what is done. **Week** shows your routines day by day. Both open from the title bar, next to Map and Projects.
- Click a team's name on the map to open its page: members, chief, recent work and notes that every member reads.
- Quick bar: press Ctrl+Shift+Space (⌘⇧Space on a Mac) in any app to ask an agent, read the reply and answer requests. The shortcut used to bring Clipy to the front.
- Answer requests from the bell without opening the conversation.
- Answer from the alert: when an agent needs your permission, the phone alert has **Allow** and **Deny**. Allow only shows when the whole request fits in the alert; for longer ones, open Clipy. Works in Chrome on Android with the secure link. On iPhone, tap the alert to open Clipy.
- Alerts now say what the agent is asking for.
- Routines that look before they spend: **Watch my inbox** and **Keep an eye on a site** check for new mail, or for a change in the site, without calling the model. The agent only runs when there is something, or when the check fails. Settings → Routines shows how many runs were saved.
- Fewer boxes, and five darker themes that share the same tones: near-black Ember, dark blue, plum, green and petrol. Lines on the map and around each agent are beaded, with sparks where someone is working.
- Pages, columns and search animate when they close as well as when they open. **Reduce motion** in settings now stops every animation.
- On Windows, the window buttons follow the theme.
- Scroll bars are just a thin dark grey bar, without a track or arrows, also in the pages agents show you.
- Phone: a floating bar with icons, glass surfaces, and the theme you chose on the computer. The home screen reaches the top edge and draws faster on Android.
- The context panel shows how full the conversation is, tells you when to start a new one, and sums up the week.
- Tidier small windows: page names no longer sit under the status, and labels around the orbit are no longer cut.
- Characters no longer disappear when you switch panels.
- A new site: a short home page that shows the team and the app, the story of the project, the identity, the phone app, and a download page that opens on your system. It is also much lighter to scroll.
- Update checks and download links use the public Clipy repository. The old address had stopped answering.

## 0.8.1

- The orbit around each agent, and around Clipy in settings, is livelier. When you pick a system, a trail of particles grows from the agent to it, and the system lights up as the trail arrives. Picking another first draws the old trail back into the agent. A few sparks circle the open system.
- Clicking a system on the orbit always opens it; before, a click could only make it twitch.
- The open system no longer has a second ring, and the trail runs behind the character to its centre. The orbit is larger on tall screens.
- Adding an app no longer turns the window blank, and the **Add app** button is no longer cut off.
- The memory editor uses normal-size text again.
- New recordings on the site and in the README.

## 0.8.0

- The team map stays the main screen. Open **Projects** from the title bar to see each project's folder, agents, Git status and recent work.
- Settings sit on an orbit around Clipy, and each agent's systems (chat, profile, engine, computer, apps, approvals, routines, memory, activity) sit on an orbit around that agent. In a small window the orbit is compact, and each system opens over it with a back button.
- The agent browser responds faster: the address bar, tabs, back and reload skip a program start, and the picture streams at up to 30 frames a second.
- The Android emulator shows its screen in under a second; before, a cold emulator could show nothing. If the emulator stops while starting, the panel says why.
- Choose models as in Claude Code: each model has a short description, including Fable 5.2 and Opus 5.5 with 1M context. Effort ranges from Low to Max.
- Give a task its own Git branch: the agent works in a separate worktree. Review the diff, then merge or discard it.
- Turn on phone alerts that arrive with the app closed when an agent needs you, finishes your task or a routine has news. Alerts need a secure connection, such as Cloudflare Access.
- Agents find apps on their own. When a task needs email, a calendar, GitHub, Notion or another service, the agent searches Clipy’s picks and the official MCP registry. It then asks you to connect the app on a card in the chat. Enter the account details there; the agent never sees them.
- Add email (IMAP/SMTP: Gmail, iCloud, Yahoo, Fastmail), calendar (CalDAV), GitHub, Notion and web search apps for an agent from **Apps → Add**.
- Welcome screen checks which engines are ready. Start with a team or with Clipy only.
- Light routines run on a smaller, cheaper model. Replies from several helpers reach the agent that asked in one turn.
- Errors appear once. Account errors, such as subscription access that is turned off, are not retried.
- Clearer labels and empty states. The phone app is in English throughout.

## 0.7.16

- Workspace sync copies ASAR archives as project files. Retry setup to resume a workspace blocked by an ASAR error.

## 0.7.15

- Workspace sync automatically includes agent project folders. Set up once with OneDrive or a synced folder of your choice.
- Setup waits for active turns, resumes on its own and survives a restart. Use **Show active work** to see the turns that are still running.
- The model and effort controls expand their options inside the same composer panel.

## 0.7.14

- Sync a workspace between PCs using OneDrive or another synced folder. Each PC can run its agents from a local copy of the conversations, settings and selected project files.
- Clipy encrypts saved versions and keeps divergent copies when both computers make changes before syncing.

## 0.7.13

- One button in chat shows the current model and reasoning effort. Open it to choose a model or change the effort.
- The agent Browser resizes the page to fit its panel, so sites can reflow when you move the divider or expand the Browser.

## 0.7.12

- Open your laptop’s live workspace in Clipy Desktop on a second computer. Both computers share the team map, conversations, queues, agent settings and workspace preferences.
- Create a desktop invite under **Settings → Linked devices**, share the link and enter its one-time code in the app. Clipy saves the encrypted session and reopens the linked workspace on restart.

## 0.7.11

- Windows downloads use the version in the installer filename.
- Check for updates under **Settings → About → Versions**. On Windows, download the verified installer and choose when to open it.
- The website’s **Versions** section refreshes the download links on request.

## 0.7.10

- Windows Setup includes Browser tools by default. Choose Codex, Claude Code or OpenCode on the tools page if you want Setup to install them.
- Open the same live agents and conversations on a second computer through **Settings → Linked devices**. The computer that owns the workspace runs the agents.
- Chat opens wider with readable model and effort selectors. Waiting messages sit above the composer with edit, remove and send-next actions. Stopping a turn pauses the queue.
- Long tool output and the Working list stay within their panels.

## 0.7.8

- The desktop app opens with the Clipy particle animation and greets your profile by name while it loads.
- Each agent’s Browser has tabs, an address bar, an expanded view and manual control for signing in. The agent’s coloured cursor shows where it clicks.
- Browser actions wait while you have control and resume after you hand the same session back.

## 0.7.7

- Auto is the default for new agents, onboarding and agent proposals.
- Queued turns use the selected approval mode after a change.

## 0.7.6

- Open an agent’s Browser panel to watch and interact with its live browser session. The browser runs in the background.

## 0.7.5

- Auto mode lets agents carry out routine work in assigned projects. Clipy still escalates sensitive actions through Working.

## 0.7.4

- Prevent a second copy of the same delegation while the first one is running.
- Deliver the reply in the original conversation when a synchronous wait expires.
- Point the Android installation QR to the Clipy site on Cloudflare Pages.

## 0.7.3

- The bronze character from the intro now appears on the app, installer, Android launcher and website.
- Add MCP tools once under Settings → Keys → Shared tools. Agents can still configure their own tools.
- Agents can check active work before delegating. Clipy recognizes plain local commits in verified assigned repositories, and a manually run routine updates its schedule.
- Windows discovers the current native agent-browser package directly.

## v0.7.2 — agent browsers and team conversations · 2026-11-19

- Agents with web access can operate a visible browser with a dedicated profile.
- Review pending approvals in Working and find delegated conversations in the team section. Replies stay on the original request card.
- Working agents glow on the map. The focused view dims surrounding connections.
- Mobile snapshots skip desktop engine discovery. Android keeps native actions on trusted local pages.

## v0.7.1 — Codex with ChatGPT sign-in · 2026-11-18

- Choose Codex as an agent engine and sign in with your ChatGPT account through `codex login`.
- Codex streams replies into Clipy, resumes conversations and connects to Clipy’s MCP tools.

## v0.7.0 — agents that hand work on, remember and undo · 2026-11-18

### Added
- **Asking a teammate doesn’t block any more.** An agent asks, ends its turn, and the answer comes back to its conversation on its own (“[Reply from Nova]”), with what Clipy saw the teammate do — commands run, files changed — next to what it says. Requests are saved, so nothing is lost when Clipy closes. Loops (A → B → A), chains deeper than four agents, repeated requests and “thank you” turns are refused.
- **Clipy handles failures.** When an agent’s work stops with an error, Clipy hears about it in its *Incidents* conversation and retries it (twice at most), fixes a setting it can change (like a model that doesn’t exist), or tells you in a sentence what only you can fix. On by default (Settings → Agents).
- **Clipy runs the app for you.** Ask it to change a setting, an agent, a team or a routine and it does it with its own tools; anything that raises an agent’s powers, deletes or runs on its own asks you on a card first.
- **Structured permissions (“baby-seat”).** Before anything sensitive an agent asks with `clipy_request_permission`: reversible, local and in-scope work is allowed by Clipy’s rules; the rest comes to you as an approval card — never as chat. See [docs/BABY-SEAT.md](docs/BABY-SEAT.md).
- **Undo what an agent changed.** Before each turn Clipy takes a snapshot of the agent’s folder (in a separate git store; the folder gets no `.git`). If files changed, the conversation shows “Changed N files · Undo” — and Redo.
- **Memory for every agent.** `MEMORY.md` with dated facts that can expire, a 200-line / 24 KB limit with an archive, topic notes, and a `memory_update` tool; secrets are never written. Before each of your messages the agent recalls the notes and past conversations that answer it; facts worth keeping are noticed in the background; long conversations get summaries. Clipy can search and read every past conversation.
- **Team folders.** Each team has a shared folder and `TEAM.md` notes every member sees.
- **Queue and interrupt.** A message sent while an agent works waits in the queue with *Interrupt & send now* and *Remove* under it. The queue survives closing Clipy; stale approvals expire; work cut by a restart picks up again.
- **Usage that means something.** Cost per model (estimated from API prices on a subscription), a weekly bar against a limit you set, and the real 5-hour and weekly windows as Claude Code reports them. `scripts/uso.ps1` shows it in a terminal.
- **Search inside messages** from ⌘K.
- **Dragging a team’s Chief moves the whole team**; members still move on their own.

### Changed
- **When Claude’s plan limit is reached**, the conversation pauses and picks up by itself when the window resets, instead of failing turn after turn. Retries depend on the error: a busy service waits 30 s, a network error retries at once, a missing model or sign-in doesn’t retry.
- A turn with no activity for 10 minutes gets a note; at 45 minutes Clipy stops it and treats it as a failure.
- Lines between agents are straight again.
- On Android the app now draws under the status bar instead of leaving an empty strip at the top.
- The website’s demos are rebuilt from the app itself (map, chat, revolver) and the phone shows a real recording.
- Claude Code’s own hidden memory is turned off for agents, so everything an agent remembers is in its notes.

### Fixed
- **Messages only said “erro”.** Conversations started on OpenCode tried to resume a session Claude Code can’t open; Clipy now only resumes sessions of the right engine, and errors show the real message.
- **Text in the map’s pills was drawn twice** (a shadow offset copied it 6 px below); the reply pill now carries the actual reply instead of repeating “resposta”.
- **Repeated text under a reply in the chat** — the “working…” line no longer echoes the answer’s first sentence.
- Stopping or interrupting a turn no longer shows a false error, and text cut mid-stream is saved.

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
