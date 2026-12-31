# pbtimer

A speedcubing timer that watches your 3×3 solves through the webcam and shows where the time went. It finds when your cross, F2L, OLL and PLL ended, where you paused and which OLL and PLL you got. Two small models I trained for this read the cube, and everything runs in your browser. No account, and your video never leaves your device.

[Try it here](https://pbtimer.vercel.app)

No cube or camera? Click "See a sample solve" in the side panel.

![A reviewed solve: the cube playing back above a timeline of cross, F2L, OLL and PLL, colored by how each compares with the usual](docs/review.png)

## Solve analysis

- Times for cross, F2L, OLL and PLL, and every pause of 0.6 seconds or more
- Each solve compared with your usual, phase by phase: red where you lost time, green where you gained it, yellow where it was about the same. It needs three earlier solves on camera
- Pause time, turn count and turns per second for each phase
- The three things that cost you the most
- The name of your OLL and PLL case, with its diagram, a common algorithm and how long it usually takes you
- Your median time for each case, slowest first
- A check that the cube matches the scramble before you start, down to the one move you got wrong
- A warning when the cube is missing, partly out of view or too dark to see
- The video of your last solve on a timeline, at normal, half or quarter speed

If the camera can't read a solve, the time still counts and you can mark the phases yourself.

### How it works

```mermaid
flowchart LR
  A[Webcam frame] --> B[Corner model<br/>finds the cube]
  B --> C[Color model<br/>reads 18 stickers]
  C --> D[Search<br/>finds the turns that fit]
  D --> E[Splits, pauses<br/>and case names]
```

Each frame only shows the top and front of the cube, usually with fingers in the way. The solve is pinned at both ends, though: it starts at the scramble and finishes solved. So the app mostly searches backward from solved for the turns that best explain every frame. If they lead to the scramble, they are almost certainly right.

The models are 3.1 MB and 1.0 MB. They were trained in PyTorch on drawn cubes and on frames from my own recordings, and they run with ONNX Runtime Web on the graphics chip, or on the processor if there isn't a usable one. [`ml/`](ml/README.md) has the training code.

### How well it works

- **Stickers:** 886 of 893 right (99%) on a recording neither model had trained on. The models alone got 862, and fixing stray corners, comparing colors and combining neighboring frames added the rest. The first models, trained on drawn cubes alone, got 50.
- **Turns:** on 13 recorded solves with a known scramble, the turns led back to that scramble or to one move off it every time.
- **Splits:** compared with times I marked by hand on 8 solves, the last turn was within 0.3 seconds on all 8 and the end of OLL on 7. The cross matched on 2 and F2L on 1. Some of my own marks look wrong there, so I need to recheck them before I trust either side.
- **Turn counts:** not checked against a count by hand. Two readings of the same solve came out at 70 and 72.

All of this is one person, one cube, one webcam and one room. It hasn't been tested on a phone, in Safari or in Firefox. It expects CFOP. Other methods only get their pauses.

## Timer

![pbtimer running a 3×3 session](docs/screenshot.png)

- WCA scrambles for 2×2, 3×3 and 4×4
- Hold to start, so a stray tap doesn't set off the timer
- 15-second WCA inspection, with an automatic +2 after 15 seconds and a DNF at 17
- Current, best and worst ao5, ao12, ao50 and ao100, using WCA trimming rules
- Separate sessions for each event, with trend and spread charts
- A 2D view of the scrambled cube for 2×2 and 3×3
- Solve history with scrambles, penalties, bulk delete and undo
- A type-in mode for times from another timer (desktop only)
- Text and JSON export, and an import that skips solves you already have

Solves are stored in your browser and never uploaded. pbtimer keeps the newest 5,000. Videos never leave your device either, and only the latest one is kept, until you close the page.

## Tech stack

React 19, TypeScript, Vite 6, Tailwind CSS v4, ONNX Runtime Web for the models, cubing.js for scrambles and lucide-react for icons. Training uses PyTorch. Tests run on Vitest.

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

GitHub runs both, and a build, on every push.

The OLL and PLL names, numbers and algorithms follow the [CubeSkills](https://www.cubeskills.com) lists by Feliks Zemdegs and Andy Klise.

## License

MIT
