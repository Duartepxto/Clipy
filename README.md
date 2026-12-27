<div align="center">

<picture>
  <source media="(prefers-color-scheme: light)" srcset="brand/logo/clipy-lockup-ink@2x.png">
  <img src="brand/logo/clipy-lockup@2x.png" alt="Clipy" width="300">
</picture>

**Agents that stick with you.**

Your team of AI agents, on a map around you. Claude Code, OpenCode and Codex,
working on your computer with your accounts. Talk to them, watch work pass from one to the
next and approve what matters. On Windows, Mac, Android and iPhone.

[![Release](https://img.shields.io/github/v/release/Duartepxto/Clipy?label=release&color=ffb04d&labelColor=1a1712)](../../releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Duartepxto/Clipy/ci.yml?branch=main&label=CI&labelColor=1a1712)](../../actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-f1e7d0?labelColor=1a1712)](LICENSE)

<img src="docs/media/intro.gif" alt="The clip forms out of particles, opens its eyes and says hi; then the team map opens" width="780">

<sub>Every picture here is the real app, recorded by a script (<code>scripts/media.mjs</code>) with a demo team and sample conversations.</sub>

**[Download](https://clipy-86f.pages.dev/download/)** · [Website](https://clipy-86f.pages.dev/) · [What’s new](CHANGELOG.md) · [Run from source](#run-from-source)

</div>

---

## What it is

### A team around you

You in the middle, teams around you, each with a chief. Every agent is a particle character in
its own colour that follows your mouse, and its face tells you what it’s doing: working,
replying, needs you, done, stopped. When you ask for something, a swarm of light carries the
request down the line to the right agent, with a pill saying what’s inside; the receiver lights
up and the answer travels back the same way. A caption shows under whoever is talking.

<p align="center"><img src="docs/media/map.gif" alt="Requests travelling down the beaded lines between Clipy, Max, Iris, Nova and Memo" width="780"></p>

### Everyone’s work, on one page

**Work** gathers what needs you, who is working, what comes next and what is done, across every
agent. Answer a request right there, or open the conversation behind it.

<p align="center"><img src="docs/media/work.webp" alt="The Work page: a request from Mila to approve, two agents working, six jobs coming up and five done" width="780"></p>

**Week** lays your routines out day by day, with the hours down the side.

<p align="center"><img src="docs/media/week.webp" alt="The Week page: routines by day and hour, each in the colour of its agent" width="780"></p>

### Teams with shared notes

Click a team’s name on the map to open its page: who is in it, who leads it, what they did last,
and notes that every member reads before starting a conversation.

<p align="center"><img src="docs/media/team.webp" alt="The Engineering team page with its members, shared notes, chief and recent work" width="780"></p>

### A quick bar, from any app

Press **Ctrl+Shift+Space** (**⌘⇧Space** on a Mac) wherever you are. Ask an agent, read the
answer and approve what is waiting, without leaving what you were doing. **Tab** switches agent.

<p align="center"><img src="docs/media/quick.gif" alt="The quick bar: a question to Clipy, its answer, and a request to approve" width="640"></p>

### Every agent, its own systems

Click an agent and the camera flies to it. Its systems sit on an orbit around it: chat,
profile, engine, computer, apps, approvals, routines, memory and activity. Pick one and it opens
where the chat was. A trail of particles grows from the agent to the system and lights it up
when it arrives; pick another and the old trail draws back first. Settings work the same way, around
Clipy. In a small window the orbit gets compact, and each system opens over it with a back
button.

<p align="center"><img src="docs/media/orbit.gif" alt="The systems orbit around Max: a trail of beads reaches each system as it opens beside the map" width="780"></p>

### Apps they find themselves

When a task needs a service an agent can’t reach yet, such as email, a calendar, GitHub or
Notion, the agent searches Clipy’s picks and the official MCP registry and asks you to connect
the best match. A card appears in the chat, where you enter the account details and connect it.
The agent never sees your passwords or keys, and carries on with the new tools as soon as the
app is connected. You can also add apps yourself under **Apps → Add app**.

<p align="center"><img src="docs/media/apps.gif" alt="Adding an email app to Max from the Apps system" width="780"></p>

### What they do, in plain sight

Files, editor, changes, commands, browser and phone sit as icons above the chat. They open in
the agent’s place while the agent watches from the corner; the chat stays where it is.

<p align="center"><img src="docs/media/tools.gif" alt="Max’s tools: files, changes and commands taking the agent’s place" width="780"></p>

### Long jobs, several at once

A command that keeps running stays on screen until it ends, and its result reaches whoever asked
for it. Write while an agent works: tell it now, ask on the side, or leave it for later. Agents
start your project’s dev server and read its log, set themselves a timer to check back, and run
when another app calls a web address. Each one has a real terminal in its folder, skills you write
or import, and saved sign-ins it can use without seeing the password.

### You approve what matters

You see every step. Before touching files or running commands, the agent asks: allow, deny or
always allow (revocable). Each agent has its own level — asks first, edits alone or full auto —
and when it needs a decision, it asks you with options. Even in full auto there is a brake: wiping a
disk is always refused, and paying, publishing or giving access asks you first.

<p align="center"><img src="docs/media/chat.gif" alt="Max asks before publishing the page; once allowed, it runs the command and replies" width="780"></p>

### They show you what they made

An agent that made something tells you. **View** puts it next to the agent, full size: a page,
a PDF, an image or the computer’s screen. If it really matters, it asks you to take a look.

<p align="center"><img src="docs/media/show.webp" alt="Max shows the launch dashboard next to the conversation" width="780"></p>

### They talk to each other

An agent asks another for work with `clipy_ask_agent`, and you watch the request and the answer
travel across the map. In **channels**, several agents work with you and hand over with `@Name`.
Clipy, the central agent, proposes new teams on a card you approve.

<p align="center"><img src="docs/media/channel.webp" alt="The launch channel, where Max, Nova and Iris reply next to the map" width="780"></p>

### Everything around you

The gear in the title bar takes you to Clipy, and settings spin around it just like each agent’s
systems: routines, engines, keys, linked devices, appearance, chat and alerts, agents, usage,
data and about. Every page opens in the side column; nothing covers the map.

<p align="center"><img src="docs/media/settings.gif" alt="Settings around Clipy, each opening in the column" width="780"></p>

### Talk to them

The phone icon in the chat starts a **voice call**: you talk, the agent answers out loud as it
writes, with the caption under it on the map. When it needs you it reads the request and you
say “yes”, “no” or “always”. Mute, interrupt or read the conversation without hanging up. On
Android it uses the phone’s speech recognition; on the computer it transcribes with an OpenAI or
Groq key (Groq is free) in **Settings → Keys**.

### An Android phone inside the app

The phone icon on an agent opens an **Android emulator** (or your own phone over USB): see the
screen, tap and swipe with the mouse, install Clipy and pair the device in one click. No
emulator yet? Clipy creates a Pixel with Android 15 when you ask.

### In your pocket

In **Settings → Linked devices**, three steps: a QR opens the [Android app page](https://clipy-86f.pages.dev/android/)
to install it, you turn access on, and another QR pairs it with this computer — the app scans it
with the camera, nothing to type. On iPhone, the same app opens in the browser and lives on your
Home Screen. Teams, channels, conversations and approvals work over Wi-Fi, Tailscale, or a private Cloudflare One route, with a per-device key you can revoke
anytime. The app has a
floating glass bar, and takes the theme you chose on the computer. In **Shown** you see everything your agents wanted to show you (files, images, pages)
and, if you allow it, **your computer’s screen live**, to follow what they’re doing.

On Android, turn on **Alerts and lock screen** in the phone app’s settings: an animated Clipy on your
lock screen shows how many agents are working and who they are, and you hear when someone needs you
or finishes, with the app closed.

### The same Clipy on another computer

Update Clipy Desktop on both PCs. On the computer running your agents, open **Settings → Linked devices → Create desktop invite**. On your second PC, open the invitation link in Clipy and enter the one-time code shown on the first PC. Both computers use the same workspace, with live messages, the same history and shared workspace settings. Clipy remembers the connection on the second PC. Keep Clipy running on the host and use your private Cloudflare One or Tailscale route when the computers are on different networks. [Remote access setup](docs/PHONE-REMOTE.md#segundo-computador-windows)

<p align="center"><img src="docs/media/phone.gif" alt="On the phone: the clip forms as the app opens, then a request is approved and Max’s chat opens" width="300"></p>

### Work on either PC with workspace sync

In **Settings → Linked devices → Synced workspace**, choose **Create synced workspace** on the PC with your projects. Clipy discovers the workspace and agent project folders and starts setup when active turns finish. Use the suggested OneDrive folder or choose another synced location. Copy the workspace key, then use **Join synced workspace** on the second PC. Open the synced workspace on each PC to run agents from its local copy. [Workspace sync setup](docs/WORKSPACE-SYNC.md)

### The composer

Attachments, folder and quick commands under **+**, dictation, approval mode, model, effort and
a ring that fills up with the conversation. Click it to see how much context is left, when it is
time to start a new conversation, and what the agent used this week.

<p align="center"><img src="docs/media/composer.gif" alt="The composer menus: add, mode, model and context" width="780"></p>

### Five skies

Ember, Starry night, Sunset, Aurora and Ocean: one dark family, each in its own colour with an
animated sky. **Reduce motion** in settings stops every animation.

<p align="center"><img src="docs/media/themes.gif" alt="The map switching between the five themes" width="780"></p>

### Conversations done right

Each agent has its own conversations: search, pin, rename, delete, export to Markdown or copy,
all from the picker and the chat’s **…** menu. If another conversation of the same agent is
working, a notice lets you jump there. In the top bar, **N working** gathers every active
conversation of every agent, to open or stop each one, and the bell lets you answer requests. And **Changes** shows, request by
request, which files the agent changed, with before and after.

### And more

- **Routines:** scheduled work (every day, every so often, or once) each agent does on its own.
- **Memory, skills and apps (MCP)** per agent; change history with undo.
- **Lives in the tray:** closing the window doesn’t stop your agents or routines.
- **First run and tour** presented by Clipy itself.
- **Local first:** data lives in `~/.clipy`; API keys in a separate file the app never shows again. No account, no telemetry.

## Install

| | |
|---|---|
| **Windows** | [Latest release](https://github.com/Duartepxto/Clipy/releases/latest) (`Clipy-Setup-x.y.z.exe`) |
| **Mac** | [Latest release](https://github.com/Duartepxto/Clipy/releases/latest): the `arm64` file for Apple Silicon, `x64` for Intel |
| **Android** | [App page](https://clipy-86f.pages.dev/android/) with the APK, or via the QR in Settings → Linked devices |
| **iPhone** | Via the “Browser / iPhone” QR: opens in Safari, add it to your Home Screen |

You need at least one engine installed and signed in:

```bash
npm i -g opencode-ai                 # then: opencode auth login (free models work without an account)
npm i -g @anthropic-ai/claude-code   # then: claude  →  /login
npm i -g @openai/codex@latest         # then: codex login
```

For Codex, sign in with ChatGPT when `codex login` opens your browser. In Clipy, go to
**Settings → Engines → Check again**, then choose **Codex** in an agent’s **Engine** panel.

> The installers aren’t signed yet: on Windows, click *More info → Run anyway*; on Mac,
> right-click → *Open*.

Check for updates from **Settings → About → Versions**. On Windows you can download and open the installer from that panel.

On Windows, keep **Browser tools** selected in Clipy Setup. It includes agent-browser and uses Chrome, Edge or Chromium. You can also select which agent engines to install. Sign in to each engine after Setup.

On macOS or when running from source, install the browser tools on the desktop host:

```sh
npm install -g agent-browser@0.43.0
agent-browser install
```

Enable **Use the web** on the agent. Each agent uses its own browser profile. Open **Browser** above the chat to follow the agent’s activity and see its coloured cursor. Use **Take control** to navigate, manage tabs or sign in. Select **Return control** so the agent can continue in the same session.

## Run from source

Requirements: Node 24+ and pnpm.

```bash
git clone https://github.com/Duartepxto/Clipy && cd Clipy
pnpm install
pnpm dev                 # server (8877) + app (http://127.0.0.1:5277)
pnpm dev:desktop         # the desktop window (Electron)
pnpm dev:phone           # the phone app (5278; turn on phone access in Settings)
pnpm dev:site            # the website (http://127.0.0.1:5280)
pnpm test                # server tests
pnpm android             # the Android app (needs Android Studio) → phone/public/clipy.apk
pnpm package:win         # Windows installer  (or package:mac on a Mac)
```

### Recording the pictures

```bash
pnpm build && node scripts/bundle-server.mjs
node scripts/media.mjs                # every picture and GIF → docs/media/
node scripts/media.mjs map work       # only these
```

It opens the real app with a demo team in a temporary folder, so it never touches your data or
your plans.

### Icons and logo

```bash
pnpm --filter @clipy/brand build:icons   # app, taskbar, tray, installer, favicons, PWA, iPhone, Android and logo
```

## Layout

| Folder | What’s inside |
|---|---|
| [`server/`](server/) | Local server: Claude Code, OpenCode and Codex drivers, runtime, Clipy’s MCP server, channels, routines, phone, API and WebSocket |
| [`app/`](app/) | The app (React + Vite): map, work, week, chat, panels, settings, quick bar, themes |
| [`phone/`](phone/) | The phone app (React PWA). Reference design in [`design/phone/`](design/phone/) |
| [`android/`](android/) | The Android app: a light native shell that connects to your computer |
| [`site/`](site/) | The website (Vite), built from the app’s own particle engines |
| [`desktop/`](desktop/) | Electron app for Windows and Mac |
| [`shared/`](shared/) | Types shared by the server and the apps |
| [`brand/`](brand/) | Brand: logo, icons, tokens, fonts, the particle characters and the wire clip ([BRAND.md](brand/BRAND.md), [design rules](brand/DESIGN-RULES.md)) |
| [`scripts/`](scripts/) | Development, packaging and recordings |

**Under the hood:** each conversation has its own engine session (`claude -p` in stream-json,
`opencode acp` or `codex app-server`). Agents get a Clipy MCP server with `clipy_show`, `clipy_status`,
`clipy_ask_agent`, `clipy_ask_user`, `clipy_list_agents` and, for central Clipy, `clipy_propose`.
The phone talks to the computer through its own port (8878, only open if you ask for it) that
serves the app, the APK and a small slice of the API, always with the device’s key
([`server/src/phone.ts`](server/src/phone.ts)).

## Versions

| Version | What’s in it |
|---|---|
| v0.7.1 | Codex with ChatGPT sign-in |
| v0.1 · brand | Name, logo, tokens, particle characters |
| v0.2 · the app | Map, revolver, chat, approvals, channels, phone (PWA), website |
| v0.3 · tidy | One design for every panel, settings around Clipy, tools in the agent’s place, particle hand-offs, Android app, new icons, new website |
| v0.4 · voice and emulator | Voice calls with agents, Android emulator in the app, Android app that scans the QR, invite to pair your phone |
| **v0.5 · conversations** | Conversations (search, pin, rename, delete, export, … menu), Changes, “working” in the top bar, Shown and live screen on the phone, custom installer, everything in English, new website |
| **v0.8 · the whole app** | Systems on an orbit around each agent, agents that find and connect apps (MCP registry), email and calendar, task branches (worktrees), phone alerts with the app closed, model picker like Claude Code, faster browser and emulator, cheaper routines |
| **v0.9 · one place for the work** | Work and Week pages, team pages with shared notes, quick bar, five darker themes, glass phone app, animations throughout |
| later | Live Activities and more engines |

Details for every version are in the [CHANGELOG](CHANGELOG.md).

## License

Apache-2.0. Fonts (Bricolage Grotesque, Geist, Geist Mono) under SIL OFL 1.1, in `brand/fonts/`.
The Android app includes [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) to scan QR codes.
