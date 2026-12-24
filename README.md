# Blood Experiments

Six visual toys written to learn [Blood](https://blood-lang.org), a young programming language from [anomalyco](https://github.com/anomalyco/blood).

In every project, **Blood does the thinking** (simulation, rules, sound synthesis, shader compiling) and is compiled to WebAssembly. The GPU draws the result with WebGL 2 or WebGPU, and a little JavaScript connects the two. Each one builds to a single HTML file that opens without a server.

| | |
|---|---|
| [![Living garden](demos/garden.webp)](demos/garden.mp4)<br>**[garden](garden)** · A falling-sand garden with soil, water, seeds, fire and five discoveries. [▶ video](demos/garden.mp4) | [![Fluid](demos/fluid.webp)](demos/fluid.mp4)<br>**[fluid](fluid)** · Ink, fire, oil, ice, water and toys in a fluid that reacts. [▶ video](demos/fluid.mp4) |
| [![Aquarium](demos/aquarium.webp)](demos/aquarium.mp4)<br>**[aquarium](aquarium)** · A 3D reef with 453 fish that school, hunt, hide and get scared. [▶ video](demos/aquarium.mp4) | [![Piano](demos/piano.webp)](demos/piano.mp4)<br>**[piano](piano)** · Beethoven, synthesized string by string. Listen, play along or learn. [▶ video](demos/piano.mp4) |
| [![Shaders](demos/shaders.webp)](demos/shaders.mp4)<br>**[shaders](shaders)** · 18 GPU scenes with a live code editor. [▶ video](demos/shaders.mp4) | [![Crash](demos/crash.webp)](demos/crash.mp4)<br>**[crash](crash)** · A 3D crash test with cars that really bend. [▶ video](demos/crash.mp4) |

The piano, fluid and crash videos have sound.

## Run

You need [Blood](https://blood-lang.org) 0.0.20, [Bun](https://bun.sh), `wasm-ld` (`brew install lld`, or a Rust toolchain on Apple Silicon) and an up-to-date Chrome. `shaders` needs WebGPU.

```sh
./run fluid      # or garden, piano, aquarium, shaders, crash
```

This builds and opens `bin/<project>.html`. It was made and tested on macOS (Apple Silicon); on other systems, use `./run <project> --build-only` and open the file yourself.

## What Blood does in each one

| Project | In Blood | Outside Blood |
|---|---|---|
| `garden` | Every rule of the materials, the plants, the weather, the light | Drawing |
| `fluid` | The fluid solver, the reactions, the drops and the toys | Drawing, the beat |
| `aquarium` | The schooling, the hunting, the fright and the scenery layout | 3D models and drawing |
| `piano` | The sound of each string, the expression, the sparks and the smoke | Drawing |
| `shaders` | Reads, checks and packs the WGSL, with errors on the right line | The GPU runs the shaders |
| `crash` | The cars of nodes and beams, the dents, the explosions and the cargo | Drawing, the sound effects |

All packages declare `caps: []`: the Blood code cannot touch files, network or clock.

## Learn Blood with them

From easiest to hardest:

1. **[`garden/materials.blood`](garden/materials.blood)**: `rule` is a `match` with one line per material. Each rule is short.
2. **[`fluid/reactions.blood`](fluid/reactions.blood)**: 60 lines that say what happens when fire meets ice, water or oil.
3. **[`aquarium/world.blood`](aquarium/world.blood)** and **[`aquarium/aquarium.blood`](aquarium/aquarium.blood)**: the profile of each species and the rules of the school.
4. **[`piano/synth.blood`](piano/synth.blood)**: the sound of a piano string made of sine waves.
5. **[`crash/physics.blood`](crash/physics.blood)**: cars made of nodes and beams that bend.

### First changes to try

| File | Change | What happens |
|---|---|---|
| `garden/materials.blood`, in `fire` | `48` to `220` and `24` to `160` | Fire spreads much faster |
| `aquarium/world.blood`, in `ANTHIAS` | `how_many: 140` to `320` | The pink school more than doubles (it may run slower) |
| `fluid/reactions.blood`, end of the loop | `* 0.045` to `* -0.045` | Water rises |
| `piano/synth.blood`, in `inharmonicity` | `0.000075` to `0.002` | The piano sounds more like a bell |

### Useful commands

```sh
export PATH="$HOME/.blood/bin:$PATH"
cd garden
blood check     # checks types and permissions
blood test      # runs the tests
blood lint      # points out doubtful code
```

## Folders

- `<project>/*.blood`: the simulation and its tests. `<project>/web/`: the page and the shaders.
- `<project>/checks/`: scripts that use the page like a person would, in real Chrome: `bun tools/capture.mjs garden garden/checks/discoveries.mjs`.
- `<project>/demo.mjs`: the script of each video: `bun tools/record.mjs garden` (needs `ffmpeg` and `img2webp`).
- `tools/`: the build, the screenshots and the video recorder.

Blood 0.0.20 is an early version. The language still changes, and a newer version may break this code.

## Credits

- Sheet music: [Mutopia Project](https://www.mutopiaproject.org). The two *Moonlight* movements are CC BY-SA 2.5; the others are public domain. Details in [`piano/CREDITS.md`](piano/CREDITS.md).
- 11 of the 18 scenes in `shaders` come from Blood's official `shader` package.
- `crash` draws with [three.js](https://threejs.org).
- Built with [Claude Code](https://claude.com/claude-code).

## License

[MIT](LICENSE), except the two *Moonlight* movements (their files in `piano/midi/` and their data in `piano/web/pieces.js`), which stay under [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/).
