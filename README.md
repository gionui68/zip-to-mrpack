# ZIP to mrpack

Convert a CurseForge modpack ZIP into a Modrinth `.mrpack` that Prism Launcher, the Modrinth App and other launchers can import.

**Convert in your browser, no API key needed:** [mctoolbox.net/zip-to-mrpack](https://mctoolbox.net/zip-to-mrpack)

This repository is a command line tool and Node.js library that does the same conversion on your own machine.

## How it works

1. Reads `manifest.json` from the CurseForge export: pack name, Minecraft version, mod loader and the list of project and file IDs.
2. Looks up each file on the CurseForge API to get its name and SHA-1 hash.
3. Searches Modrinth for the same hash. When the exact file is on Modrinth, the `.mrpack` links to it, so the pack stays small and launchers download it from Modrinth.
4. Files that only exist on CurseForge are bundled into `overrides/mods`.
5. Copies the pack's `overrides` folder (configs, scripts, resource packs) and writes `modrinth.index.json` with the right `forge`, `neoforge`, `fabric-loader` or `quilt-loader` dependency.

Anything that cannot be matched or downloaded is listed in `FAILED_CURSEFORGE_FILES.txt` inside the result.

## Usage

Requires Node.js 18 or newer and a CurseForge API key. Get a free key at [console.curseforge.com](https://console.curseforge.com).

```bash
git clone https://github.com/gionui68/zip-to-mrpack.git
cd zip-to-mrpack
npm install
```

```bash
export CURSEFORGE_API_KEY=your-key          # PowerShell: $env:CURSEFORGE_API_KEY="your-key"
node bin/cli.js "All the Mods 9-0.3.2.zip"
node bin/cli.js pack.zip -o pack.mrpack
node bin/cli.js pack.zip --no-bundle        # link Modrinth files only, list the rest
```

No API key? The [online converter](https://mctoolbox.net/zip-to-mrpack) runs the same steps without one.

## As a library

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { zipToMrpack } from 'zip-to-mrpack';

const result = await zipToMrpack(readFileSync('pack.zip'), { apiKey: process.env.CURSEFORGE_API_KEY });
writeFileSync(result.fileName, result.mrpack);
console.log(result.stats); // { matched, bundled, failed }
```

## Licences of bundled mods

Bundling copies CurseForge-only JAR files into the `.mrpack`. Keep such packs for personal use, or check each mod's licence before you share the file. Use `--no-bundle` to link Modrinth files only.

## The other direction

Need a `.mrpack` turned into a plain ZIP with all mods downloaded? Use [mrpack-to-zip](https://github.com/gionui68/mrpack-to-zip) or the [online mrpack to ZIP converter](https://mctoolbox.net/mrpack-to-zip).

## Tests

```bash
npm test
```

## More Minecraft tools

Part of [MC Toolbox](https://mctoolbox.net): free Minecraft tools such as a [crash report analyzer](https://mctoolbox.net/crash-report-analyzer), command generators, schematics and pixel art patterns.

## License

MIT
