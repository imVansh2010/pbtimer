# pbtimer

A speedcubing timer for 2×2, 3×3 and 4×4, with WCA scrambles, inspection, averages and sessions. It runs in your browser and saves your solves there, so you don't need an account.

[Try it here](https://pbtimer.vercel.app)

![pbtimer running a 3×3 session](docs/screenshot.png)

## Features

- WCA scrambles for 2×2, 3×3 and 4×4
- Hold to start, so a stray tap doesn't set off the timer
- 15-second WCA inspection, with an automatic +2 after 15 seconds and a DNF at 17
- Current, best and worst ao5, ao12, ao50 and ao100, using WCA trimming rules
- Separate sessions for each event, with trend and spread charts
- A 2D view of the scrambled cube for 2×2 and 3×3
- Solve history with scrambles, penalties, bulk delete and undo
- A type-in mode for times from another timer (desktop only)
- Camera review for 3×3: record a solve, mark cross, F2L, OLL, PLL and your pauses on the video, and see where you lost time
- Text and JSON export, and an import that skips solves you already have

Solves are stored in your browser and never uploaded. pbtimer keeps the newest 5,000. Videos never leave your device either, and only the latest one is kept, until you close the page.

## Tech stack

React 19, TypeScript, Vite 6, Tailwind CSS v4, cubing.js for scrambles and lucide-react for icons. Tests run on Vitest.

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
npm test        # unit tests
```

## License

MIT
