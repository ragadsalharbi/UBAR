# عُبار — Ubar Game · Code Documentation

A real-time multiplayer web game lobby built with **Vanilla JavaScript ES Modules** and **Firebase Realtime Database**. No build tools, no frameworks — just plain HTML, CSS, and JS served directly by Firebase Hosting.

---

## Table of Contents

1. [How the App Works (Big Picture)](#1-how-the-app-works-big-picture)
2. [Project File Tree](#2-project-file-tree)
3. [Firebase Data Structure](#3-firebase-data-structure)
4. [Screen Flow (User Journey)](#4-screen-flow-user-journey)
5. [File-by-File Reference](#5-file-by-file-reference)
   - [index.html](#indexhtml)
   - [js/firebase-config.js](#jsfirebase-configjs)
   - [js/state.js](#jsstatejs)
   - [js/utils.js](#jsutilsjs)
   - [js/router.js](#jsrouterjs)
   - [js/firebase-db.js](#jsfirebase-dbjs)
   - [js/app.js](#jsappjs)
   - [js/screens/_shared.js](#jsscreens_sharedjs)
   - [js/screens/choose.js](#jsscreenschoosejs)
   - [js/screens/count.js](#jsscreenscountjs)
   - [js/screens/join-code.js](#jsscreensjoin-codejs)
   - [js/screens/share-code.js](#jsscreensshare-codejs)
   - [js/screens/story.js](#jsscreensstoryjs)
   - [js/screens/name.js](#jsscreensnamejs)
   - [js/screens/lobby-screen.js](#jsscreenslobby-screenjs)
   - [js/screens/playing.js](#jsscreensplayingjs)
   - [games/ubar-word/game.js](#gamesubar-wordgamejs)
   - [games/ubar-word/game-db.js](#gamesubar-wordgame-dbjs)
   - [games/ubar-word/game-engine.js](#gamesubar-wordgame-enginejs)
6. [Module Dependency Map](#6-module-dependency-map)
7. [Visual design & image assets](#7-visual-design--image-assets)
8. [Addendum: changelog summary](#8-addendum-changelog-summary)
9. [Word game (كلمة العرب) — complete reference](#9-word-game-كلمة-العرب--complete-reference)

---

## 1. How the App Works (Big Picture)

The app is a **Single-Page Application (SPA)**. There is one HTML page (`index.html`) and all the different "pages" you see (the home screen, lobby, name input, etc.) are actually just `<div>` elements that get shown or hidden — only one is visible at a time.

**Startup sequence (what happens when you open the website):**

1. The browser loads `index.html`, which only contains an empty `<div id="app">`.
2. `app.js` runs immediately (it's loaded as a `<script type="module">`).
3. `app.js` takes the HTML template from every screen module and inserts it all into `#app` at once. Every screen is now in the DOM but invisible.
4. `app.js` tells the router to "register" each screen so the router knows its ID.
5. `app.js` calls `init()` on every screen to attach button click handlers.
6. `app.js` runs `restoreSession()` to check `localStorage` and decide which screen to show first (i.e., are you a returning player who got disconnected?).

**Key concepts to understand:**

| Concept | Explanation |
|---|---|
| **Screen Module** | A JS file that exports one object with `template` (the HTML), `init()` (wires buttons), and optionally `mount()` (runs every time the screen becomes visible). |
| **Router** | A tiny helper that shows one screen at a time by toggling a CSS `active` class. |
| **State** | A single shared JS object (`state`) that all modules read and write. Holds the current player's ID, name, room code, etc. |
| **Firebase listeners** | After joining the lobby, the app subscribes to real-time Firebase changes. When any player claims a slot, Firebase pushes the update to everyone instantly. |
| **localStorage** | Stores the player's identity (ID, name, room code, slot) so they can reconnect if they refresh the page. |

---

## 2. Project File Tree

```
UBAR/
│
├── index.html                  ← The only HTML page (just a shell)
├── firebase.json               ← Firebase Hosting config
│
├── css/
│   └── style.css               ← Design tokens, body backgrounds, lobby + story layouts
│
├── images/                     ← UI backgrounds and lobby assets
│   ├── bg_landscape.png        ← Default body background (landscape)
│   ├── bg_portrait.png         ← Default body background (portrait)
│   ├── story1.jpeg             ← Full-screen story/intro screen background
│   ├── eyes.png                ← Mascot (lobby header + most menu screens)
│   ├── game1.jpeg              ← Lobby game-card banner
│   ├── laheeb.jpeg / kuthban.jpeg  ← Team title icons (اللهيب / الكثبان)
│   ├── axe-left.png / axe-right.png ← Bridge axe sprites (movement direction)
│   ├── game-background.jpg     ← Word game body background (landscape)
│   ├── game-background-phone.jpg ← Word game body background (portrait)
│   ├── theEndOfTheStory.jpeg   ← Results screen story-ending overlay
│   ├── locked game.jpeg        ← Locked second game card
│   ├── settings.jpeg           ← Settings tab icon
│   ├── unused player place.jpeg ← Empty slot avatar
│   └── exit logo.jpeg          ← Leave-session button icon
│
├── js/
│   ├── app.js                  ← ENTRY POINT — bootstraps the whole app
│   ├── firebase-config.js      ← Connects to Firebase
│   ├── firebase-db.js          ← ALL database operations
│   ├── router.js               ← Shows/hides screens
│   ├── state.js                ← Shared app state + localStorage keys
│   ├── utils.js                ← Small helper functions
│   │
│   └── screens/
│       ├── _shared.js          ← Reusable SVG snippets (eyes mascot, nav buttons)
│       ├── choose.js           ← Home screen: "Create" or "Join"
│       ├── count.js            ← Host picks player count (2/4/6/8)
│       ├── join-code.js        ← Guest enters 5-letter room code
│       ├── share-code.js       ← Host sees room code to share
│       ├── story.js            ← Intro story screen (story1.jpeg + floating text)
│       ├── name.js             ← Player enters their name
│       ├── lobby-screen.js     ← Main lobby with slot grid
│       └── playing.js          ← "Game starting" screen
│
└── games/
    └── ubar-word/
        ├── index.html          ← Word game page (?room= & ?player=)
        ├── game.js             ← UI, phases, timers, bridge axe, results screen
        ├── game.css            ← Word game layout (bridge, timers, RTL card)
        ├── game-db.js          ← Firebase reads/writes + axe normalization on read
        ├── game-engine.js      ← Host-only: validation, axe moves, match logic
        ├── bridge-pos.js       ← Symmetric axe scale −5…0…+5 + legacy migration
        ├── normalize.js        ← Arabic answer normalization
        ├── questions-service.js ← Question pool + difficulty filter
        ├── data/
        │   └── questions_seed.json  ← Source-of-truth question list (easy/mid/hard)
        └── scripts/
            ├── seed-questions.mjs   ← Transforms seed JSON → questions-db.json
            └── questions-db.json    ← Firebase-ready flat object (upload with CLI)
```

---

## 3. Firebase Data Structure

Everything is stored under one path in Firebase Realtime Database: `rooms/{roomCode}/`.

```
rooms/
  ABCDE/                        ← Room code (5 uppercase letters)
    game/
      status:         "lobby"   ← "lobby" | "playing" | "ended" (word round over)
      phase:          "waiting" ← "waiting" in lobby; "playing" / "ended" during ubar-word
      maxPlayers:     6         ← Total players allowed (2, 4, 6, or 8); reconciled with slots/ keys
      hostId:         "uuid"    ← UUID of the current host player
      difficulty:     "mixed"   ← easy | mid | hard | mixed (host lobby)
      timerDuration:  8000      ← ms per word question (host; mid/hard pick seconds in lobby)
      axePosition:    0         ← Bridge centre (−5…+5 symmetric scale; see §9.3)
      (many more fields appear during ubar-word: scores, currentTurn, currentWord/*,
       wordsSeen/*, lastCorrect/*, correctHistory/*, playerStats/*, gameStartTime,
       gameDuration, timerStart, timerDuration, usedQuestions/*, winner, endReason, …)
      lastReset:      timestamp ← Written when host resets; triggers reload for all
    
    players/
      {playerId}/               ← UUID generated in the browser
        name:     "Ahmed"
        slot:     "teamA_1"     ← Which slot this player occupies
        isHost:   false
        joinedAt: timestamp
        priority: 0.342         ← Random number — used for host election
        disconnectedAt: null | timestamp  ← Set by onDisconnect; cleared on reconnect
    
    slots/
      teamA_1:  "{playerId}"    ← Who is sitting in this slot (or null if empty)
      teamA_2:  null
      teamA_3:  "{playerId}"
      teamB_1:  null
      teamB_2:  "{playerId}"
      teamB_3:  null

    answers/                    ← Per-player answer payloads during a word (cleared each new word)
      {playerId}: { text, seq, submittedAt }

  — ubar-word live fields (appear once a round starts) —

    game/phase:           "playing" | "ended"
    game/axePosition:     -5 … 0 … +5   ← symmetric scale; 0 = centre (axe hidden in UI)
    game/currentTurn:     "teamA" | "teamB" | null  ← last team to score (not a turn lock)
    game/scores/teamA:    0..N         ← correct answers by اللهيب
    game/scores/teamB:    0..N         ← correct answers by الكثبان
    game/wordsSeen/teamA: 1..N         ← questions advanced (both teams increment together)
    game/wordsSeen/teamB: 1..N
    game/lastCorrect/     { word, answer, team, playerId, seq }
    game/correctHistory/  { [seq]: { word, answer, team, playerId } }  ← full round log
    game/playerStats/     { [playerId]: { correct: N } }  ← per-player leaderboard
    game/currentWord/     { questionId, word, hint, seq }
    game/timerStart:      serverTimestamp | null  ← host writes after correct-answer reveal
    game/timerDuration:   3000..120000   ← ms per question (from lobby)
    game/gameDuration:    180000         ← total match length (3 minutes default)
    game/gameStartTime:   serverTimestamp
    game/usedQuestions/   { [questionId]: true }
    game/winner:          "teamA" | "teamB" | "draw" | null
    game/endReason:       null | "host_left" | "host_ended_early"
```

**Important Firebase behaviors used:**

- **`onDisconnect` (presence):** When a browser closes or loses connection unexpectedly, Firebase sets `players/{id}/disconnectedAt` (it does **not** delete the player or free the slot immediately). After **`DISCONNECT_GRACE_MS`** (15 minutes), `pruneExpiredDisconnects()` removes expired players and frees their slots. Intentional **الخروج من الجلسة** still deletes the player record immediately via `leaveRoom()`.
- **`clearDisconnectedAt()` / `attachPresenceDisconnectHooks()`:** Called on reconnect (`restoreSession`, word-game boot) so a returning player is active again and a fresh `onDisconnect` hook is registered.
- **`runTransaction`**: Used for slot-claiming to prevent two players from grabbing the same slot at the same moment (race condition protection).
- **`onValue`**: Opens a real-time subscription — the callback fires immediately with current data, then fires again every time the data changes.

---

## 4. Screen Flow (User Journey)

```
App starts
    │
    ▼
restoreSession() checks localStorage
    │
    ├─ No saved room ──────────────► screen-choose (home screen)
    │
    ├─ Saved room, status=lobby or ended ──► screen-lobby (reconnect; ended = round over, room still open)
    │
    └─ Saved room, status=playing ► screen-playing → games/ubar-word/index.html (word game in progress)


HOST path:
  screen-choose
      │ click "إنشاء جلسة"
      ▼
  screen-count  (pick 2/4/6/8 players)
      │ click "التالي" → handleCreateGame() runs
      ▼
  screen-share-code  (shows the 5-letter room code)
      │ click "التالي"
      ▼
  screen-story  (Ghubran intro)
      │ click "التالي"
      ▼
  screen-name  (enter your name)
      │ click "التالي" → enterLobby() runs
      ▼
  screen-lobby  ← real-time listeners start here
      │ host clicks "بدء اللعبة"
      ▼
  screen-playing


GUEST path:
  screen-choose
      │ click "الانضمام للجلسة"
      ▼
  screen-join-code  (enter 5-letter code)
      │ click "التالي" → handleJoinGame() runs
      ▼
  screen-story  (same intro)
      │
      ▼
  screen-name
      │
      ▼
  screen-lobby  (waits for host to start)
      │ Firebase listener fires when status → "playing"
      ▼
  screen-playing
```

---

## 5. File-by-File Reference

---

### `index.html`

The HTML shell for the entire app. It contains almost nothing — just the `<head>` and an empty `<body>`.

**What it does:**
- Loads the Cairo Arabic font from Google Fonts.
- Links `css/style.css`.
- Contains `<div id="app"></div>` — this is the container where all screen HTML will be injected by JavaScript.
- Loads `js/app.js` as `type="module"` (this starts the whole application).

**Why it's almost empty:** All the screen HTML lives inside the JS screen modules as template strings. `app.js` injects them all into `#app` on startup. This keeps each screen's HTML, JS logic, and event listeners grouped together in one file.

---

### `js/firebase-config.js`

**Purpose:** Initializes the Firebase connection and exports the database instance.

**Exports:**
- `db` — The Firebase Realtime Database instance. Every other module that talks to Firebase imports this.

**What it does:**
1. Calls `initializeApp(firebaseConfig)` with the project's credentials.
2. Calls `getDatabase(app)` to get a reference to the Realtime Database.
3. Exports `db` so other files can use it.

> **Note:** The `firebaseConfig` object (API key, project ID, etc.) is safe to be public for a client-side Firebase app — security is enforced through Firebase Security Rules on the server, not by hiding these values.

---

### `js/state.js`

**Purpose:** The single source of truth for all shared data in the app. Instead of passing data between functions as parameters, all modules just import and read/write this one object.

**Exports:**

#### `state` (object)

All fields in the state object:

| Field | Type | Description |
|---|---|---|
| `playerId` | string \| null | UUID that uniquely identifies this browser tab's player. Generated with `crypto.randomUUID()`. |
| `playerName` | string \| null | The name the player typed in. |
| `roomCode` | string \| null | The 5-letter room code (e.g. `"ABCDE"`). |
| `maxPlayers` | number | Total number of players the room supports. Default: `6`. |
| `mySlot` | string \| null | The slot this player is sitting in (e.g. `"teamA_2"`). |
| `currentHostId` | string \| null | The `playerId` of whoever is currently the host. Updated by Firebase listener. |
| `cachedSlots` | object | Local copy of `slots/` from Firebase. Maps slot ID → player ID or null. Updated every time Firebase pushes a change. |
| `cachedPlayers` | object | Local copy of `players/` from Firebase. Maps player ID → player data object. |
| `SLOT_IDS` | array | List of all slot IDs for the current room (e.g. `["teamA_1", "teamA_2", "teamA_3", "teamB_1", "teamB_2", "teamB_3"]`). Rebuilt when `maxPlayers` changes. |
| `reloading` | boolean | Guard flag: set to `true` before calling `location.reload()` to prevent duplicate reloads. |
| `unsubscribers` | array | Holds the unsubscribe functions returned by Firebase `onValue()` listeners. Calling them all stops listening. Used when leaving the lobby. |

#### `KEYS` (object)

A map of `localStorage` key names. Using constants instead of raw strings prevents typos.

| Key | localStorage name | What it stores |
|---|---|---|
| `KEYS.ID` | `"ubar_playerId"` | Player's UUID |
| `KEYS.NAME` | `"ubar_playerName"` | Player's display name |
| `KEYS.SLOT` | `"ubar_mySlot"` | Which slot the player occupied |
| `KEYS.ROOM` | `"ubar_roomCode"` | The room code |
| `KEYS.ISHOST` | `"ubar_isHost"` | `"true"` if this player created the room |

---

### `js/utils.js`

**Purpose:** Small, pure helper functions used in multiple places. None of these talk to Firebase.

**Functions:**

#### `escapeHtml(text)`
- **What it does:** Converts player-provided text (their name) into safe HTML by replacing characters like `<`, `>`, `&` with their HTML entity equivalents.
- **Why it matters:** Without this, a player named `<script>alert('hacked')</script>` could inject JavaScript into everyone's lobby. This prevents XSS attacks.
- **How it works:** Creates a temporary `<div>`, sets `.textContent` (which auto-escapes), then reads back `.innerHTML` (which gives the escaped version).

#### `generateRoomCode()`
- **What it does:** Returns a random 5-character uppercase string (e.g. `"AK3NP"`).
- **Why those characters:** Uses the alphabet minus `O` and `I` (which look like `0` and `1`), to avoid confusion when players read the code aloud.

#### `buildSlotIds(n)`
- **What it does:** Given a total player count `n`, returns an array of slot ID strings.
- **Example:** `buildSlotIds(6)` → `["teamA_1", "teamA_2", "teamA_3", "teamB_1", "teamB_2", "teamB_3"]`
- **How it works:** Puts half the slots in team A, half in team B.

#### `isMobilePhone()`
- **What it does:** Returns `true` if the screen width or height is ≤ 900px. Used to detect phone-sized screens.

#### `isPortrait()`
- **What it does:** Returns `true` if the device is in portrait orientation (taller than wide).

#### `clearLocalPlayerData()`
- **What it does:** Removes all 5 UBAR-related keys from `localStorage`. Called when the player leaves a room or the session becomes stale.

#### `safeReload()`
- **What it does:** Clears `localStorage` and reloads the page, but only if a reload isn't already in progress (checked via `state.reloading`).
- **Why the guard:** The `attachPersistentResetWatcher` Firebase listener can fire multiple times. Without the guard, it could trigger multiple simultaneous reloads.

#### `shakeInput(inputEl)`
- **What it does:** Briefly shakes an input field left and right (CSS animation) and focuses it. Used to signal invalid input visually without a popup.
- **How it works:** Adds the CSS class `shake`, which triggers a keyframe animation, then removes it after 400ms.

---

### `js/router.js`

**Purpose:** Manages which screen is visible. The whole routing system is just 30 lines.

**How screens work:** Every screen is a `<div class="screen">`. CSS makes all `.screen` elements invisible by default. The `.active` class makes one visible. The router switches which one has `active`.

**Functions:**

#### `register(id, screenModule)`
- **What it does:** Stores a screen module in a `Map` keyed by the screen's HTML element ID (e.g. `"screen-lobby"`).
- **Called by:** `app.js` during startup for every screen.

#### `showScreen(id)`
- **What it does:** 
  1. Removes `active` from every `.screen` element (hides them all).
  2. Adds `active` to the `<div>` with the given `id` (shows just that one).
  3. Looks up the screen module in the registry and calls its `mount()` method if it has one.
- **Called by:** `app.js` and any screen that needs to navigate to another screen.
- **`mount()` vs `init()`:** `init()` runs once at startup to attach event listeners. `mount()` runs every time a screen becomes visible — useful for refreshing displayed data (e.g., showing the current room code when the lobby opens).

---

### `js/firebase-db.js`

**Purpose:** The single place where all Firebase database read/write operations live. No other file directly calls Firebase SDK functions (except `firebase-config.js`). This keeps database logic organized and easy to find.

**The `R` helper object (ref shortcuts):**

```js
export const R = {
  game:    (path = "") => ref(db, `rooms/${state.roomCode}/game${path ? "/" + path : ""}`),
  players: (path = "") => ref(db, `rooms/${state.roomCode}/players${path ? "/" + path : ""}`),
  slots:   (path = "") => ref(db, `rooms/${state.roomCode}/slots${path ? "/" + path : ""}`),
};
```

Pass `R.game("status")` for a child path, or `R.game()` for the whole `game/` node. It always reads `state.roomCode` dynamically so the path stays correct after joining a room.

---

**Functions:**

#### `initRoomStructure(count)`
- **Called by:** Host only, inside `handleCreateGame()` in `app.js`.
- **What it does:** Writes the initial structure to Firebase for a new room.
  - Under `game/`: sets `status: "lobby"`, `phase: "waiting"`, `maxPlayers: count`, `axePosition: 0`, `difficulty: "mixed"`, `timerDuration: 8000` (and related lobby defaults).
  - Under `slots/`: writes all slot IDs (built with `buildSlotIds(count)`) set to `null`.
- **Why it checks before writing:** It first reads `game/status` and `slots/` to see if they already exist. If the host accidentally refreshes mid-setup, this prevents wiping existing data.
- **Stale room migration:** If the room already exists and is still in the lobby (`status: "lobby"` or `phase: "waiting"`) but `axePosition` is the old centre value `5` or `6`, it is rewritten to `0` so the word game does not start at the wrong end of the bridge.

#### `syncRoomPlayerCapFromFirebase()`
- **Called by:** `lobby-screen.js` `mount()` (async, before attaching lobby listeners).
- **What it does:** Reads `game/` and `slots/`, compares `maxPlayers` to the **number of slot keys**. If they disagree (e.g. stale `6` with only two physical slots after a refresh), writes the correct `maxPlayers` to Firebase and returns that count so the grid builds correctly.

#### `readLobbyGameForSettings()`
- **Called by:** `lobby-screen.js` after `syncRoomPlayerCapFromFirebase()`.
- **What it does:** One-shot `get()` of `game/` so host UI (difficulty chips, per-question seconds) can sync before `listenToGameLobbySettings` fires.

#### `setGameField(field, value)`
- **Called by:** Lobby host UI (difficulty buttons, question-time chips, etc.).
- **What it does:** `update(R.game(), { [field]: value })` — shallow merge at `game/`.

#### `listenToGameLobbySettings(onUpdate)`
- **Called by:** `lobby-screen.js` `mount()`.
- **What it does:** Subscribes to the whole `game/` node and passes `{ difficulty, timerDurationMs }` into the callback so the host settings tab stays in sync (difficulty chips + per-question second chips).

#### `cancelAllDisconnectHooks()`
- **Called by:** `playing.js` right before navigating every client to `games/ubar-word/`.
- **What it does:** Cancels pending `onDisconnect` handlers for the player, room, `hostId`, and current slot so the WebSocket close from navigation does **not** wipe slots for everyone.

#### `performReset()`
- **Called by:** Host when clicking "العودة إلى اللوبي" and confirming.
- **What it does:** Deletes the entire room (`rooms/{roomCode}`) from Firebase by setting it to `null`. Before deleting, it writes a `lastReset` timestamp — the `attachPersistentResetWatcher` listener on all clients will catch this write and trigger a page reload for everyone.

#### `tryClaimHost()`
- **Called by:** When entering the lobby, after a player leaves, or when the host disconnects.
- **What it does:** Elects a new host from the current players using a "priority" election system.
  1. Reads all current players from Firebase.
  2. Sorts them by their `priority` value (a random number assigned when they joined — lowest wins).
  3. If this client's player has the lowest priority, it tries to claim `hostId` in Firebase using a **transaction**.
  4. A transaction is atomic — if two clients try at the same moment, only one will succeed. The other's transaction sees the value is already set and aborts.
  5. If the claim succeeds, sets an `onDisconnect` to clear `hostId` when this player disconnects (so the next player can claim it).

#### `claimSlot(slotId)` / `releaseSlot(slotId)` / `restoreSavedSlot(slotId)`
- **Called by:** `renderSlots()` when a player clicks a slot (empty, or their own).
- **`claimSlot`:** If the slot is empty, claims it via `occupySlot()` (transaction on `slots/{id}`). If the player **already owns** that slot, calls **`releaseSlot()`** instead — toggles reservation off without leaving the room.
- **`releaseSlot`:** Sets the slot to `null` and clears `players/{id}/slot`.
- **`restoreSavedSlot`:** Used on reconnect to reclaim a saved slot without accidentally toggling it off.
- **`occupySlot`:** Transaction claim; frees the player's previous slot if they move teams.

#### `clearDisconnectedAt()` / `pruneExpiredDisconnects()` / `attachDisconnectGraceWatcher()` / `isPlayerDisconnected(id)`
- **Grace window:** `DISCONNECT_GRACE_MS = 15 * 60 * 1000` (15 minutes).
- **`attachDisconnectGraceWatcher`:** Subscribes to `players/` and runs `pruneExpiredDisconnects` on each update (registered from lobby `listenToPlayers` and word-game boot).
- **`isPlayerDisconnected`:** True when `disconnectedAt` is set — lobby UI dims the slot and shows a `⏸` badge.

#### `enterLobbyDB(savedSlot)`
- **Called by:** `enterLobby()` in `app.js`.
- **What it does:** Writes a new player record to Firebase under `players/{playerId}`.
  - Fields: `name`, `slot: ""`, `isHost: false`, `joinedAt`, `priority`, `disconnectedAt: null`.
  - Calls `attachPresenceDisconnectHooks()` so unexpected disconnect sets `disconnectedAt` instead of deleting the row.
  - Calls `tryClaimHost()` to see if this player should be the host.
  - If a `savedSlot` is provided, calls `restoreSavedSlot(savedSlot)`.

#### `leaveRoom()`
- **Called by:** "الخروج من الجلسة" button in the lobby.
- **What it does:** Manually cleans up the player's entire presence in Firebase before leaving:
  1. Frees their slot (sets to `null`).
  2. If they were the host, clears `game/hostId`.
  3. Cancels the room-level `onDisconnect` that `attachEmptyPlayersAutoReset` may have registered (prevents deleting the room server-side after a clean manual exit).
  4. Deletes their player record.
  - Also cancels all the `onDisconnect` hooks since we're cleaning up intentionally.

#### `startGame()`
- **Called by:** Host's "بدء اللعبة" button in the lobby.
- **What it does:** Sets `game/status` to `"playing"` in Firebase. All clients have a listener on this field — they all immediately navigate to `screen-playing`.

#### `attachPersistentResetWatcher()`
- **Called by:** `app.js` right after a player joins a room (whether creating or joining).
- **What it does:** Listens to `game/lastReset`. Skips the first event (initial data load). If the value ever changes after that, it means the host pressed reset — calls `safeReload()` to reload the page for this client. This is how the reset propagates to everyone.

#### `attachEmptyPlayersAutoReset()`
- **Called by:** `app.js` right after joining a room.
- **What it does:** Listens to `players/`. Skips the first event (initial load). On every subsequent change:
  - If the players object becomes **empty/null** (last player manually left), immediately deletes the entire room from Firebase.
  - If **only one player remains and it is the current client**, registers an `onDisconnect` handler on the room itself — so if that player's browser closes or connection drops, Firebase will automatically delete the whole room server-side.
  - If **more than one player is present**, cancels any pending room-level `onDisconnect` so a player leaving does not accidentally delete a room that still has other people in it.
- **Why this matters:** Without the `onDisconnect` on the room, rooms would accumulate in Firebase as "ghost rooms" whenever the last player disconnected abruptly (browser closed, network dropped) — because no client would be running to detect the empty state and clean up.

#### `listenToSlots(onUpdate)`
- **Called by:** `lobbyScreen.mount()`.
- **What it does:** Opens a real-time subscription to `slots/`. Every time any slot changes, it updates `state.cachedSlots` and calls `onUpdate()` (which calls `renderSlots()` to redraw the slot grid).

#### `listenToPlayers(onUpdate)`
- **Called by:** `lobbyScreen.mount()`.
- **What it does:** Opens a real-time subscription to `players/`. On every change:
  - Updates `state.cachedPlayers`.
  - If the current player's record exists, syncs `state.mySlot` and saves to `localStorage`.
  - If the current host is no longer in the players list, triggers `tryClaimHost()` to elect a new host.
  - Calls `onUpdate()` (→ `renderSlots()`).

#### `listenToHostId(onUpdate)`
- **Called by:** `lobbyScreen.mount()`.
- **What it does:** Listens to `game/hostId`. On every change:
  - Updates `state.currentHostId`.
  - If `hostId` is null, calls `tryClaimHost()`.
  - Calls `onUpdate(hostId)` — the lobby uses this to show/hide the "بدء اللعبة" button (only the host sees it).

#### `listenToGameStatus(onPlaying)`
- **Called by:** `lobbyScreen.mount()` — registered **synchronously at the start** of `mount()` so a very fast `status → playing` transition is not missed while other async lobby setup runs.
- **What it does:** Listens to `game/status`. When the value becomes `"playing"`:
  1. Calls **every** function in `state.unsubscribers` (stops all lobby listeners).
  2. Calls `onPlaying()` which navigates to `screen-playing` (which then loads the word game page).

#### `listenToMaxPlayers(onUpdate)`
- **Called by:** `lobbyScreen.mount()`.
- **What it does:** Listens to `game/maxPlayers`. On each event it **re-reads `slots/`** and, if the number of slot keys disagrees with `maxPlayers`, **writes the slot count back** to `game/maxPlayers` (fixes races where the first snapshot still shows `6` right after `syncRoomPlayerCapFromFirebase` repaired the room). Then updates `state.maxPlayers` and calls `onUpdate(n)` so the lobby rebuilds the slot grid.

#### `getGameStatus()` / `getHostId()` / `getPlayers()` / `getPlayer(id)` / `getRoomStatus(code)`
- **One-time reads** (not real-time). Use Firebase `get()` which returns a promise with a snapshot.
- Used in `restoreSession()` to check the current state of the room once on page load.

#### `isRoomFull(code)`
- **Called by:** `handleJoinGame()` in `app.js` before allowing a guest to join.
- **What it does:** Reads `slots/` and `game/maxPlayers`. If `maxPlayers` is missing or invalid, it falls back to the **number of slot keys** so join logic still matches the physical grid.

#### `isNameTaken(name)`
- **Called by:** `submit()` in `name.js`.
- **What it does:** Reads all current players from `players/` and checks if any of them already has the same name (case-insensitive). Returns `true` if the name is taken.

#### `reconnectPlayer(savedSlot)`
- **Called by:** `restoreSession()` when a player refreshes the page while the game is in `"playing"` state.
- **What it does:** Re-creates the player's Firebase record (they were disconnected so it was auto-deleted) and re-attaches all the `onDisconnect` hooks.

---

### `js/app.js`

**Purpose:** The entry point and orchestrator. It ties all the other modules together. Code that needs to coordinate between multiple screens or multiple modules lives here.

**Startup (the `bootstrap()` IIFE):**

An IIFE (Immediately Invoked Function Expression) means the function runs the moment the script loads. The bootstrap does 5 things in order:
1. **Injects templates:** Loops through `SCREENS` array and inserts each screen's HTML into `#app`.
2. **Registers screens:** Tells the router about each screen's ID and module.
3. **Inits screens:** Calls every screen's `init()` to attach button click listeners.
4. **Wires cross-screen handlers:** Some buttons (like "التالي" on the count screen) need to trigger logic in `app.js` — these are wired here.
5. **Restores session:** Calls `restoreSession()`.

**Functions:**

#### `wireCreateGame()`
- Attaches `handleCreateGame` as the click handler for the `count-next` button (the "التالي" button on the count screen).
- This button is in `count.js` but its handler lives in `app.js` because creating a game requires both the selected count (from count.js) and Firebase operations (from firebase-db.js).

#### `wireJoinGame()`
- Attaches `handleJoinGame` to the "التالي" button on the join screen and also to the Enter key on the code input field.

#### `handleCreateGame()`
- **Triggered by:** Host clicking "التالي" on the count screen.
- **Steps:**
  1. Disables the button to prevent double-clicks.
  2. Tries up to 10 times to find an unused room code by calling `generateRoomCode()` and checking with `getRoomStatus()`. If all 10 attempts fail (extremely unlikely), shows an inline error.
  3. Saves `playerId`, `roomCode`, and `isHost=true` to `state` and `localStorage`.
  4. Attaches the reset watcher and empty-players watcher (persistent for the whole session).
  5. Calls `initRoomStructure()` to write the room to Firebase.
  6. Navigates to `screen-share-code`.

#### `handleJoinGame()`
- **Triggered by:** Guest clicking "التالي" on the join-code screen (or pressing Enter).
- **Steps:**
  1. Reads the code input, shakes the field if empty.
  2. Disables the button.
  3. Performs 3 Firebase checks in sequence and shows an inline error for each:
     - Room doesn't exist → error.
     - Room status is not `"lobby"` (game already started) → error.
     - Room is full → error.
  4. If all checks pass: saves `playerId` and `roomCode` to `state`/`localStorage`, attaches watchers, navigates to `screen-story`.

#### `showJoinError(msg)`
- Sets the text of `#join-code-error` (the error paragraph below the code input) and shakes the input field. Used by `handleJoinGame()` to display which of the 3 checks failed.

#### `enterLobby(savedSlot)`
- **Called by:** `name.js` (after the player submits their name) and by `restoreSession()` (for returning players).
- **Steps:**
  1. Calls `enterLobbyDB()` to write the player to Firebase.
  2. Navigates to `screen-lobby`.

#### `restoreSession()`
- **Called at startup** by `bootstrap()`.
- **Purpose:** Figures out where a returning player left off.
- **Decision tree:**
  - No `roomCode` in localStorage → show `screen-choose` (fresh start).
  - Has a room code → attach watchers, then read Firebase to check current state.
  - Room has no data → enter lobby fresh (room was reset while they were away).
  - Room is `"playing"` and no players exist → stale ghost room, call `performReset()` to clean it up.
  - Room is `"playing"` and player has an identity → reconnect and show `screen-playing` (then redirect to `games/ubar-word/`).
  - Room is `"playing"` but no identity → clear localStorage, show `screen-choose` with an error message.
  - Room is `"lobby"` **or `"ended"`** (word round finished, room still open) and player has name → re-attach disconnect hooks, `tryClaimHost()`, navigate to `screen-lobby`.
  - Room is `"lobby"` but name is missing → go back to `screen-story` to re-enter name.
  - Anything else → show `screen-choose`.

---

### `js/screens/_shared.js`

**Purpose:** Holds HTML/SVG snippets that are reused across multiple screen templates. Instead of copy-pasting the same SVG into 8 files, it lives here once.

**Exports:**

#### `EYES_SVG`
A string containing the eyes mascot markup: `<div class="eyes-mascot"><img src="images/eyes.png" …></div>`. Used on the lobby header and most menu screens (not on the story screen).

#### `NAV_BACK_NEXT(backId, nextId)`
A function that returns the HTML for a navigation row with two buttons: a "تراجع" (back) button and a "التالي" (next) button. Takes the element IDs to assign to each button as parameters so the screen can attach listeners to them.

#### `NAV_NEXT_ONLY(nextId)`
Same as above but only the "التالي" button — for screens where there's no going back.

---

### `js/screens/choose.js`

**Purpose:** The home screen — the first screen a new visitor sees.

**Template:** Shows the eyes mascot, two big menu buttons ("إنشاء جلسة" and "الانضمام للجلسة"), and an error paragraph (`#choose-error`) that stays empty unless a session-restore error happened.

**`init()`:**
- "إنشاء جلسة" button → navigates to `screen-count`.
- "الانضمام للجلسة" button → navigates to `screen-join-code`.

> **`choose-error`:** This paragraph is filled by `restoreSession()` in `app.js` when the player's saved session was for a game that already ended. It shows the message in red text under the buttons.

---

### `js/screens/count.js`

**Purpose:** Lets the host pick how many players the room will support.

**Template:** Four buttons with player counts (٢, ٤, ٦, ٨). The 6-player button starts selected (highlighted). There's a back/next nav row and an error paragraph (`#count-error`).

**`init()`:**
- "تراجع" button → navigates back to `screen-choose`.
- Each count button → removes `selected` class from all buttons, adds it to the clicked one.
- The "التالي" button's handler is wired in `app.js` (not here), because clicking it needs to trigger `handleCreateGame()`.

**`getSelectedCount()`:**
- Reads the `data-count` attribute from whichever `.btn-count` has the `selected` class and returns it as a number.
- Called by `handleCreateGame()` in `app.js`.

---

### `js/screens/join-code.js`

**Purpose:** Lets a guest type in the 5-letter room code.

**Template:** A text input (`#input-code`) with `maxlength="5"` and `autocapitalize="characters"` (on mobile, opens the keyboard in caps mode). Back/next nav row and an error paragraph (`#join-code-error`).

**`init()`:**
- "تراجع" button → clears any error text, navigates back to `screen-choose`.
- The "التالي" button's handler is wired in `app.js` (needs `handleJoinGame()`).
- The Enter key listener is also wired in `app.js`.

---

### `js/screens/share-code.js`

**Purpose:** Shows the host the room code so they can share it with friends.

**Template:** A "copy box" — a clickable div that displays the room code in large text with a copy icon.

**`init()`:**
- "التالي" button → navigates to `screen-story`.
- Click on the copy box → calls `copyRoomCode()`.
- Keyboard Enter/Space on the copy box → also calls `copyRoomCode()` (accessibility).

**`mount()`:**
- Reads `state.roomCode` and puts it into `#room-code-display`. Called every time this screen becomes visible.

**`copyRoomCode()` (private function):**
- Writes `state.roomCode` to the clipboard using the browser's `navigator.clipboard.writeText()` API.
- Shows "تم النسخ ✓" in the hint text for 2 seconds, then clears it.
- If the clipboard API is unavailable (some old browsers), silently does nothing.

---

### `js/screens/story.js`

**Purpose:** Shows the intro story before name entry. Purely cosmetic — no Firebase calls, no state changes.

**Template:** Full-viewport `#screen-story` with:
- **`story1.jpeg`** as the screen background (via CSS on `#screen-story`, not on the inner frame).
- A dark overlay (`rgba(0,0,0,0.45)`) for readability.
- Floating Arabic intro copy (no card/panel — no border or background on the text block).
- Text block on the **right side** of the artwork (`text-align: center` within the block; body `#B4AC98`, highlighted names `<strong>` in `#DBA12E`).
- **التالي** nav button centered at the bottom.

**Removed from this screen (by design):** eyes mascot, غبران guardian illustration, and the old bordered story panel.

**`init()`:**
- "التالي" button → navigates to `screen-name`.

**Styling:** See `#screen-story`, `.story-layout`, `.story-text` in `css/style.css`.

---

### `js/screens/name.js`

**Purpose:** Player enters their display name. Checks Firebase to make sure the name isn't already taken by another player in the room.

**The `_onSubmit` pattern:**
The name screen doesn't know what should happen after the name is submitted — that depends on context (are you creating? joining?). So `app.js` calls `setNameSubmitHandler(enterLobby)` during startup to give the screen a callback to call after success.

**Exports:**
- `nameScreen` — the screen module.
- `setNameSubmitHandler(fn)` — lets `app.js` inject the "what to do after name entry" callback.

**`init()`:**
- "التالي" button → calls `submit()`.
- Enter key on the input → calls `submit()`.

**`submit()` (private):**
1. Reads the input value; shakes it and returns early if empty.
2. If a `roomCode` exists (i.e., the player has already joined a room), calls `isNameTaken(name)` from Firebase — disables the button during the async check.
3. If the name is taken: shakes the input, shows an inline error via `showNameError()`.
4. If the name is available: saves it to `state.playerName` and `localStorage`, then calls `_onSubmit()` (which is `enterLobby()`).

**`showNameError(msg)` (private):**
Dynamically creates a `<p id="name-error">` element and inserts it after the name input if it doesn't exist yet. Sets its text content to the error message.

**`clearNameError()` (private):**
Removes the `#name-error` element if it exists. Called before successfully submitting.

---

### `js/screens/lobby-screen.js`

**Purpose:** The main lobby screen. Real-time two-team slot grid, game/settings tabs, and host controls. The most complex screen.

**Layout (top → bottom, inside `.lobby-shell`):**

| Region | Content |
|--------|---------|
| **Header** | Eyes mascot (`images/eyes.png`), decorative room-code block (`#lobby-room-code`) |
| **Teams** | Two panels — **فريق اللهيب** / **فريق الكثبان** with team JPEG icons; horizontal `slots-grid` rows |
| **Tabs** | **اختيار اللعبة** — word-game card + locked placeholder card; **اعدادات اللعبة** — host-only timer + difficulty |
| **Footer** | Host **بدء اللعبة** (hidden for guests), **الخروج من الجلسة** with exit icon |

**Lobby images:** Paths in `LOBBY_IMG` (see file tree). Empty slots use `unused player place.jpeg`; occupied slots light the avatar.

**Host settings tab (`#lobby-difficulty`):**
- **وقت كل سؤال:** 5 / 8 / 10 / 12 / 15 / 20 / 30 ث → `setGameField("timerDuration", ms)`.
- **مستوى الصعوبة:** سهل · متوسط · صعب · **مختلط** → `setGameField("difficulty", …)`.
- Guests see: `الإعدادات يتحكم بها المضيف فقط`.

**`init()` — static listeners:**
- Tab bar toggles `data-tab` / `data-pane` (games vs settings).
- Difficulty and timer chips → `setGameField`.
- **الخروج من الجلسة** → `leaveRoom()`, clear state, unsubscribe, `location.reload()`.
- **بدء اللعبة** — two-click confirm if slots are empty (5 s window), then `startGame()`.

**`mount()`:**
1. Room code in header.
2. **`listenToGameStatus` first** (sync) so fast `playing` transitions are not missed.
3. Async: `syncRoomPlayerCapFromFirebase` → `buildSlotGrid` → `renderSlots` → `applyHostLobbyChrome` → `readLobbyGameForSettings` + `syncLobbyGameSettings` → `listenToMaxPlayers`, `listenToSlots`, `listenToPlayers`, `listenToHostId`, `listenToGameLobbySettings`.

**`renderSlots()`:**
- **Empty:** `slot-available`, avatar + "انضم", click → `claimSlot`.
- **Mine:** `slot-mine`, click same slot → `releaseSlot` (unreserve).
- **Other player / host:** `slot-taken` or `slot-host`, disabled.
- **`slot-disconnected`:** dimmed + `⏸` when `isPlayerDisconnected(id)` (15 min grace).
- Names escaped with `escapeHtml()`.

**CSS:** Full-viewport `#screen-lobby` (no page scroll); only tab panels scroll. See `.lobby-shell`, `.lobby-tabs-section`, `.lobby-games-row`, `.slot-btn` in `css/style.css`.

---

### `js/screens/playing.js`

**Purpose:** Shown when `game/status` becomes `"playing"`. Brief “game starting” UI, then **full navigation** to the separate word-game document.

**Template:** A game controller emoji, a heading "سوف تبدأ اللعبة الآن!", loading text, and a hidden "العودة إلى اللوبي" button (only shown to the host).

**`init()` — inline reset confirmation:**

Clicking "العودة إلى اللوبي":
1. Checks if a `#reset-confirm-row` already exists in the DOM — if yes, returns early (prevents double-clicking).
2. Hides the reset button.
3. Creates a new `<div id="reset-confirm-row">` and inserts it after the button. This div contains:
   - A warning text: "سيتم إزالة جميع اللاعبين. هل أنت متأكد؟"
   - A red "تأكيد" button and a blue "إلغاء" button.
4. "إلغاء" button: removes the confirm row and shows the original button again.
5. "تأكيد" button: removes the confirm row and calls `performReset()`.

**`mount()` — runs every time this screen becomes visible:**
- If `state.currentHostId === state.playerId`, shows the destructive reset button.
- If `roomCode` and `playerId` exist: **`await cancelAllDisconnectHooks()`** then sets `window.location.href` to `games/ubar-word/index.html?room=…&player=…` so navigation does not fire `onDisconnect` slot wipes for all players.

---

### `games/ubar-word/game.js`

**Purpose:** Client controller for **كلمة العرب**. URL: `games/ubar-word/index.html?room=CODE&player=UUID`. All players subscribe to Firebase; only the host tab runs `game-engine.js`.

#### Boot sequence (`DOMContentLoaded`)

1. `_bindDom()` / `_bindStaticHandlers()` — wire buttons, resize → `_positionAxe`.
2. Validate `room` + `player` query params; set `state.roomCode` / `state.playerId`.
3. `clearDisconnectedAt()` + `attachPresenceDisconnectHooks()`.
4. `readGameState` once — resolve team from `slots/`, detect host via `game/hostId`.
5. **Host only:** if `phase !== "playing"`, dynamic-import `game-engine.js` and `await startGame()` (writes full round state). If already playing, import engine only for `stopEngine` on leave/end.
6. `listenGameState(room, _onStateChange)` — all UI updates flow from here.

#### UI phases (`_showPhase`)

| Phase | Element | When |
|-------|---------|------|
| `loading` | `#phase-loading` | Default until Firebase reports `phase: "playing"`. |
| `playing` | `#phase-playing` | Active round: bridge, word card, timers, input. |
| `over` | `#phase-over` | `phase: "ended"` — winner art, scores, player leaderboard, return to lobby. |

#### State handler (`_onStateChange`)

- Shallow-merges partial Firebase payloads when `incoming.phase` is missing (keeps previous `phase`).
- **Enter playing:** match timer (`setInterval`), clear history, `_startNewQuestion()` (question progress bar from 0%).
- **Correct answer:** `lastCorrect.seq` change → `_freezeQuestionTimer()`, 2s reveal overlay, then `_startNewQuestion()` inside reveal timeout (not on the same tick as `seq` change).
- **Timeout (no answer):** `currentWord.seq` changes without `lastCorrect` → `_startNewQuestion()` only.
- **Enter ended:** optional bridge collapse animation if axe at ±5, then `_showGameOver()`.

#### Bridge & axe (client)

- Positions use **`bridge-pos.js`**: Firebase stores **−5 … 0 … +5** (0 = centre).
- **`_positionAxe`:** `display: none` at 0; otherwise centres axe on cell `(pos + 5)` in the 11-cell LTR row.
- **`_updateAxeSprite`:** `pos` increased → `axe-right.png`; decreased → `axe-left.png`.
- **`_renderAxe`:** highlights cell via `data-axe`; `axe-thud` animation when position changes with new question.

#### Timers (two independent systems)

| Timer | Driver | UI | Authority |
|-------|--------|-----|-----------|
| **Match** | `setInterval` 1s in `game.js` | `#game-clock` (e.g. 3:00) | `gameStartTime` + `gameDuration` (180s); host engine ends match on time-up. |
| **Question** | `requestAnimationFrame` in `game.js` | `#timer-fill` + `#timer-label` | **Local only** — `_startNewQuestion()` resets bar; frozen on correct answer; **not** restarted from Firebase `timerStart` on clients (host writes `timerStart` after 2s reveal for bookkeeping). |

#### Input & answers

- Both teams see full word + hint; spectators get no input (`myTeam === null`).
- `submitAnswerDB` writes `answers/{playerId}`; host engine validates.
- Wrong guess: red flash on card if `seq` unchanged after 900ms.

#### Host / leave / results

- **إنهاء اللعبة:** two-click confirm → `writeGameOver` with `_timeWinner` + `endReason: "host_ended_early"`.
- **الخروج من الجلسة:** two-click confirm; host in-play ends with `draw` + `host_left`.
- **الانتقال لنهاية القصة:** full-screen overlay (`#story-end-overlay`) with `theEndOfTheStory.jpeg`; ✕ or click outside the image closes back to results.
- **العودة للجلسة:** any player may click → `writeReturnToLobby` + redirect to `../../index.html`; other clients follow via Firebase (`status: lobby`, `phase: waiting`).
- **Results:** team icons (`laheeb.jpeg` / `kuthban.jpeg`), score bar, `playerStats` leaderboard, optional “host ended early” footer.

---

### `games/ubar-word/game-db.js`

**Purpose:** All Realtime Database paths for the word game. Imports `normalizeAxePosition` from `bridge-pos.js` and applies it in **`readGameState`** and **`listenGameState`** so legacy values (6–11 index) and stale lobby values are interpreted correctly on every client.

| Function | What it does |
|---|---|
| `readGameState(room)` | One-shot `get` of `game/` with normalized `axePosition`. |
| `listenGameState(room, cb)` | `onValue` on `game/`; builds a new object when normalizing axe (never reassigns a `const` snapshot). |
| `listenAnswers(room, cb)` | `onValue` on `answers/` — host engine only. |
| `writeGameStart(...)` | `phase/status: "playing"`, **`axePosition: 0`**, scores 0, `wordsSeen` 1/1, first `currentWord`, `timerStart`, clears history/stats. |
| `writeCorrectAnswer(...)` | New axe pos, score, `currentTurn`, `lastCorrect`, append `correctHistory/{seq}`, `playerStats`, next word, clears `answers`. Does **not** set `timerStart` (reveal handled client-side; host calls `writeQuestionTimerStart` after 2s). |
| `writeQuestionTimerStart(room)` | `timerStart: serverTimestamp()` after reveal ends. |
| `writeTurnExpired(...)` | Next question on host timeout; increments `wordsSeen`; clears `answers`; sets `timerStart`. |
| `writeGameOver(room, winner, finalAxePos, endReason?)` | `phase/status: "ended"`, `winner`, `timerStart: null`. |
| `writeReturnToLobby(room)` | Lobby/waiting, clears round fields, **`axePosition: 0`**. |
| `submitAnswerDB` | Player write to `answers/{playerId}`. |
| `cancelWordGamePlayerDisconnects` | Cancels `onDisconnect` before intentional navigation. |
| `removePlayerPresenceFromRoom` | Removes player + slot (+ `hostId` if needed). |

---

### `games/ubar-word/game-engine.js`

**Purpose:** **Host browser tab only.** Authoritative game logic: answer validation, axe movement, match timer expiry, Firebase writes.

#### Competitive answering

- Listens to all `answers/{playerId}` updates.
- Ignores wrong answers, stale `seq`, spectators, concurrent writes (`_processing` guard).
- **First correct answer wins** the question — no `currentTurn` gate.

#### Bridge movement (see `bridge-pos.js`)

Layout on screen (bridge `dir="ltr"`):

```
[ 5 4 3 2 1 | 0 | 1 2 3 4 5 ]   ← cell labels (data-label)
[−5 −4 −3 −2 −1 | 0 | +1 +2 +3 +4 +5 ]   ← Firebase axePosition (data-axe)
     الكثبان          centre        اللهيب
     (teamB)                        (teamA)
```

| Event | Axe delta | Win when |
|-------|-----------|----------|
| **teamA** (اللهيب) scores | `−1` (toward الكثبان / left) | `axePosition <= −5` → **teamA** wins |
| **teamB** (الكثبان) scores | `+1` (toward اللهيب / right) | `axePosition >= +5` → **teamB** wins |

Five correct answers by one side without the other scoring moves the axe from **0** to that side’s opponent end.

#### Host timers

- `_armTimer`: `setTimeout` for `timerDuration + 600ms` grace per question `seq`.
- On correct answer: clear timer → write state → `_scheduleTimerAfterReveal` (2s) → `writeQuestionTimerStart` + re-arm.
- On expiry: if match time up → `writeGameOver` with `_timeWinner`; else `writeTurnExpired` (both teams’ `wordsSeen++`, no axe move).

#### `_timeWinner(axePos, scores)` (match time-up)

1. Axe at **−5** → teamA; at **+5** → teamB.
2. Else axe on negative side → teamA; positive → teamB.
3. Else higher `scores`; else `"draw"`.

### `games/ubar-word/bridge-pos.js`

| Export | Role |
|--------|------|
| `AXE_POS_MIN` / `MAX` / `CENTER` | −5, +5, 0 |
| `normalizeAxePosition(pos)` | Legacy **6–11** → `pos - 6`; else clamp to −5…+5 |
| `axePositionToCellIndex(pos)` | `normalize(pos) + 5` → 0-based cell index for CSS positioning |
| `clampAxePosition(pos)` | Engine writes after each score |

### `games/ubar-word/normalize.js`

Strips Arabic diacritics, normalizes alef variants, removes tatweel and whitespace, lowercases — used to compare player input to accepted answers from Firebase `/questions`.

---

### `games/ubar-word/questions-service.js`

**Purpose:** Host-only module. Fetches all questions from Firebase `/questions` once on import, exposes `getRandomQuestion(usedIds, difficulty)` and `getQuestionAnswers(questionId)`.

**Question pool:** 554 questions — 272 easy · 167 mid · 115 hard. Source: `data/questions_seed.json`. Regenerate and upload:
```bash
node games/ubar-word/scripts/seed-questions.mjs
firebase database:set /questions games/ubar-word/scripts/questions-db.json --project ubar-8bea5 --force
```



## 6. Module Dependency Map

This shows which file imports from which:

```
index.html
    └── app.js (entry point)
            ├── state.js
            ├── router.js
            ├── utils.js
            ├── firebase-db.js
            │       ├── firebase-config.js
            │       ├── state.js
            │       └── utils.js
            └── screens/
                    ├── _shared.js       (no imports — pure strings)
                    ├── choose.js        → router.js
                    ├── count.js         → _shared.js, router.js
                    ├── join-code.js     → _shared.js, router.js
                    ├── share-code.js    → _shared.js, router.js, state.js
                    ├── story.js         → _shared.js (nav only), router.js
                    ├── name.js          → _shared.js, utils.js, state.js, firebase-db.js
                    ├── lobby-screen.js  → _shared.js, state.js, utils.js, firebase-db.js, router.js
                    └── playing.js       → state.js, firebase-db.js

games/ubar-word/index.html
    └── game.js
            ├── game-db.js      → firebase-config.js, bridge-pos.js
            ├── bridge-pos.js
            └── utils.js        (clearLocalPlayerData / session)
        (dynamic import) game-engine.js
            ├── game-db.js
            ├── bridge-pos.js
            ├── questions-service.js
            └── normalize.js
```

**Key design rule:** Lobby screen modules only import "downward" (they import from `state`, `utils`, `router`, `firebase-db`). They never import from `app.js` or from each other. The word game page is a separate document with its own import graph (`game.js` → `game-db.js`, dynamic `game-engine.js`).

---

## 7. Visual design & image assets

**CSS design tokens** (`css/style.css` `:root`):

| Token | Value | Use |
|-------|-------|-----|
| `--color-gold` | `#DBA12E` | Borders, accents, story highlights |
| `--color-muted` | `#B4AC98` | Secondary text |
| `--color-panel` | `#05090C` | Panels, buttons |
| `--btn-primary-*` | orange fill | Primary actions (e.g. بدء اللعبة) |

**Backgrounds:**
- **Menu / lobby shell:** `body` uses `bg_landscape.png` / `bg_portrait.png` (`cover`, `center`, orientation media query).
- **Story screen:** `#screen-story` uses `story1.jpeg` full-screen + `::before` overlay `rgba(0,0,0,0.45)`.
- **Word game:** `game-background.jpg` / `game-background-phone.jpg` on `games/ubar-word/game.css` body; bridge uses `axe-left.png` / `axe-right.png`.

Legacy CSS variables (`--gold`, `--blue-panel`, etc.) are aliased to the new tokens for backward compatibility.

---

## 8. Addendum: changelog summary

High-level list of behaviours documented in this README (2026):

| Area | Behaviour |
|------|-----------|
| **Lobby** | `.lobby-shell` layout; games/settings tabs; slot grid with disconnect grace (15 min); host **بدء اللعبة** → `status: "playing"` only (word round init happens on game page). |
| **Story** | Full-screen `story1.jpeg`; floating Arabic copy; no mascot panel. |
| **Presence** | `disconnectedAt` grace; `cancelAllDisconnectHooks` before word-game navigation. |
| **Word game bridge** | Symmetric axe **−5…0…+5**; labels **5 4 3 2 1 \| 0 \| 1 2 3 4 5**; axe hidden at 0. |
| **Scoring** | First correct answer moves axe toward **opponent** end; 5-point swing wins. |
| **Timers** | 3 min match clock + local rAF question bar; 2s correct-answer reveal. |
| **Results** | Winner screen + per-player `playerStats`; story overlay; any player **العودة للجلسة**. |
| **Questions** | Pool in `/questions`; seed via `scripts/seed-questions.mjs`. |

See [§9](#9-word-game-كلمة-العرب--complete-reference) for full word-game detail.

---

## 9. Word game (كلمة العرب) — complete reference

### 9.1 How the word game is reached

1. Lobby host clicks **بدء اللعبة** → `firebase-db.startGame()` sets `game/status: "playing"` (phase may still be `"waiting"`).
2. All clients: `listenToGameStatus` → `screen-playing` → `playing.js` `mount()`.
3. `cancelAllDisconnectHooks()` then redirect to  
   `games/ubar-word/index.html?room={code}&player={id}`.
4. **Host** on game page: if `phase !== "playing"`, `game-engine.startGame()` runs `writeGameStart` (sets `phase: "playing"`, `axePosition: 0`, first question).
5. **Guests** only listen; UI updates when Firebase pushes `phase: "playing"`.

If the game page stays on **جارٍ تحميل اللعبة…**, check the browser console: a thrown error in `listenGameState` (e.g. bad snapshot handling) blocks `_onStateChange`. The listener must pass a **new** object when normalizing `axePosition`.

### 9.2 Teams and slots

| Code | Arabic | Bridge side (LTR) | Slot IDs |
|------|--------|-------------------|----------|
| `teamA` | اللهيب 🔥 | Right (+1…+5) | `teamA_1` … `teamA_{n/2}` |
| `teamB` | الكثبان 🏜️ | Left (−5…−1) | `teamB_1` … `teamB_{n/2}` |

Engine maps slot → team with `slotId.startsWith("teamA")`.

### 9.3 Bridge geometry (authoritative)

```
Screen left                                                          Screen right
    │                                                                      │
    ▼                                                                      ▼
┌───┬───┬───┬───┬───┬───┬───┬───┬───┬───┬───┐
│ 5 │ 4 │ 3 │ 2 │ 1 │ 0 │ 1 │ 2 │ 3 │ 4 │ 5 │  ← labels on cells (data-label)
│−5 │−4 │−3 │−2 │−1 │ 0 │+1 │+2 │+3 │+4 │+5 │  ← Firebase axePosition (data-axe)
└───┴───┴───┴───┴───┴───┴───┴───┴───┴───┴───┘
 الكثبان (teamB)              centre              اللهيب (teamA)
```

- **Start:** `axePosition: 0` — axe image **hidden** (`display: none`).
- **After first score:** axe visible; sprite faces movement direction.
- **Win:** axe reaches opponent’s **label 5** cell (−5 or +5).

**Legacy migration:** Old rooms stored centre as `5` or `6` on a 1–11 index. `normalizeAxePosition` maps **6–11 → pos − 6**; lobby migration in `initRoomStructure` rewrites stale **5/6** to **0** when still in waiting/lobby.

### 9.4 Per-question lifecycle

```
Question N active
    │
    ├─ Player submits → answers/{id} (host listens)
    │
    ├─ Correct (first wins)
    │     ├─ Engine: axe ±1, score++, writeCorrectAnswer, clear answers
    │     ├─ Clients: freeze question bar, 2s reveal (answer + player name)
    │     ├─ Host: after 2s → writeQuestionTimerStart + arm timeout
    │     └─ Clients: reveal end → _startNewQuestion() (bar from 0%)
    │
    └─ Timer expires (host)
          ├─ Match time up → writeGameOver(_timeWinner)
          └─ Else → writeTurnExpired (next word, both wordsSeen++, no axe move)
                └─ Clients: seq change without lastCorrect → _startNewQuestion()
```

### 9.5 Firebase writes (quick reference)

| When | Who | Key paths |
|------|-----|-----------|
| Round start | Host | `phase`, `axePosition: 0`, `scores`, `currentWord`, `usedQuestions` |
| Correct | Host | `axePosition`, `scores/{team}`, `lastCorrect`, `correctHistory/{seq}`, `playerStats`, `currentWord`, `answers: null` |
| After reveal | Host | `timerStart` |
| Timeout | Host | `currentWord`, `wordsSeen`, `timerStart`, `answers: null` |
| End | Host | `phase: ended`, `winner`, `timerStart: null` |
| Return lobby | Host | `phase: waiting`, `status: lobby`, `axePosition: 0`, clear round fields |

### 9.6 Client-only UI details

- **Word card:** RTL columns — الكلمة | divider | التلميح; horizontal answer history (RTL scroll, newest on right).
- **Correct reveal:** overlay inside `#word-card` with ✓, answer, scorer name.
- **Collapse:** when game ends at ±5, `#bridge-road` gets `collapse-left` or `collapse-right` before results.
- **Early end footer:** shown if host ended before match timer and axe not at ±5 (`endReason` / elapsed time heuristics).
- **Story overlay:** `position: fixed; inset: 0; z-index: 9999; background: #000`; image `object-fit: contain`; close control `#DBA12E` 2rem top-right.
- **Return to lobby:** not host-gated; `_onStateChange` watches `ended` → `waiting` and redirects all tabs to the main app lobby.

### 9.7 Question data pipeline

1. Edit `games/ubar-word/data/questions_seed.json` (easy / mid / hard).
2. Run `node games/ubar-word/scripts/seed-questions.mjs` → `scripts/questions-db.json`.
3. Upload: `firebase database:set /questions games/ubar-word/scripts/questions-db.json --project …`
4. Host `questions-service.js` loads `/questions` once; `getRandomQuestion(usedIds, difficulty)` respects lobby difficulty (**مختلط** = any).

### 9.8 Security & deployment notes

- Client Firebase config is public; enforce rules in `database.rules.json`.
- No bundler: ES modules + CDN Firebase SDK 12.10.0.
- Serve via Firebase Hosting (`firebase.json`); word game is a second HTML entry under `games/ubar-word/`.

### 9.9 Troubleshooting

| Symptom | Likely cause |
|---------|----------------|
| Stuck on loading | `listenGameState` throws (check console); host `startGame` failed (questions DB empty); no `phase: "playing"` in Firebase. |
| Axe starts at wrong end | Stale `axePosition: 5` in Firebase; re-host room or run lobby migration; confirm `writeGameStart` sets `0`. |
| Axe moves toward scoring team | Engine delta inverted — teamA should be `−1`, teamB `+1`. |
| Question bar jumps on correct | Client must not restart bar from `timerStart` on every snapshot — only `_startNewQuestion` entry points. |
| Slots cleared on game open | Missing `cancelAllDisconnectHooks()` before navigation. |
