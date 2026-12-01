#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipToMrpack } from '../src/index.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
const input = args.find((arg, i) => !arg.startsWith('-') && !['-o', '--out', '--api-key'].includes(args[i - 1]));
const apiKey = option('--api-key') || process.env.CURSEFORGE_API_KEY || process.env.CF_API_KEY;

if (flag('-h') || flag('--help') || !input) {
  console.log(`Usage:
  zip-to-mrpack <curseforge-pack.zip> [-o output.mrpack] [--no-bundle]

Converts a CurseForge modpack ZIP into a Modrinth .mrpack for Prism,
the Modrinth App and other launchers. Mods found on Modrinth are linked,
the rest are bundled into overrides/mods.

Needs a CurseForge API key in CURSEFORGE_API_KEY or --api-key.
Get one at https://console.curseforge.com

No key, or prefer the browser? https://mctoolbox.net/zip-to-mrpack`);
  process.exit(input || flag('-h') || flag('--help') ? 0 : 1);
}

if (!apiKey) {
  console.error(`Set CURSEFORGE_API_KEY (from https://console.curseforge.com) or pass --api-key.
No key? Convert in the browser instead: https://mctoolbox.net/zip-to-mrpack`);
  process.exit(1);
}

try {
  const result = await zipToMrpack(readFileSync(input), { apiKey, bundle: !flag('--no-bundle'), onLog: (line) => console.log(`  ${line}`) });
  const output = option('-o') || option('--out') || join(process.cwd(), result.fileName);
  writeFileSync(output, result.mrpack);
  const { matched, bundled, failed } = result.stats;
  console.log(`Saved ${output}`);
  console.log(`${matched} linked from Modrinth, ${bundled} bundled, ${failed} failed.`);
  if (failed) console.log('See FAILED_CURSEFORGE_FILES.txt inside the .mrpack.');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
