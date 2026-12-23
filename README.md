# pbtimer

A speedcubing timer with WCA scrambles, inspection, averages and sessions. It runs in your browser and saves your solves there, so you don't need an account.

[Try it here](https://pbtimer.vercel.app)

![pbtimer running a 3×3 session](docs/screenshot.png)

## Features

- Scrambles for 12 WCA events: 2×2 to 7×7, one-handed, blindfolded, Pyraminx, Skewb, Megaminx and Square-1
- Hold to start, so a stray tap doesn't set off the timer
- 15-second WCA inspection, with an automatic +2 after 15 seconds and a DNF at 17
- Current, best and worst ao5, ao12, ao50 and ao100, using WCA trimming rules
- Separate sessions for each event, with trend and spread charts
- A 2D view of the scrambled cube for 2×2 and 3×3
- Solve history with scrambles, penalties, bulk delete and undo
- A type-in mode for times from another timer (desktop only)
- Text and JSON export, and an import that skips solves you already have

Solves are stored in your browser and never uploaded. pbtimer keeps the newest 5,000.

## Tech stack

React 19, TypeScript, Vite 6, Tailwind CSS v4, cubing.js for scrambles and lucide-react for icons. There is also Supabase code for account sync, which is switched off for now.

## Getting started

### Prerequisites

- Node.js 20 or newer
- npm

### Installation

```bash
git clone https://github.com/imVansh2010/pbtimer.git
cd pbtimer
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Account sync (not currently enabled)

The app once had an optional sign-in that synced solves between devices. Its UI is removed until the Supabase setup is finished, but the code is still here: `src/hooks/useAuth.ts`, `src/hooks/useCloudSync.ts`, `src/lib/supabase.ts`, `AccountMenu.tsx` and `dialogs/AuthDialog.tsx` in `src/components/`, and the schema in [`supabase/migrations`](supabase/migrations).

To turn it back on:

1. Add the account menu and sign-in dialog back to `src/App.tsx`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `.env.example`).
3. Finish the provider setup in [`supabase/README.md`](supabase/README.md).

### Production build

```bash
npm run build
npm run preview
```

## Usage

Hold <kbd>space</kbd>, or press and hold the timer area, until the digits turn green. Release to start, then press any key or tap anywhere to stop.

With inspection on, the first press starts the countdown. Hold and release again to start the solve.

| Key     | Action                              |
| ------- | ----------------------------------- |
| `space` | Hold, then release to start         |
| any key | Stop a running solve                |
| `N`     | New scramble                        |
| `2`     | Add or remove +2 on the last solve  |
| `D`     | Add or remove DNF on the last solve |
| `Del`   | Delete the last solve               |
| `Esc`   | Cancel inspection or close a dialog |

## Development

```bash
npm run check   # typecheck, lint and formatting
```

## License

MIT
