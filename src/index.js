import JSZip from 'jszip';

export const USER_AGENT = 'zip-to-mrpack (github.com/gionui68/zip-to-mrpack)';

const LOADERS = { forge: 'forge', fabric: 'fabric-loader', quilt: 'quilt-loader', neoforge: 'neoforge' };

/** "fabric-0.16.5" -> { key: "fabric-loader", version: "0.16.5" } */
export function loaderDependency(id) {
  const at = String(id || '').indexOf('-');
  if (at === -1) return null;
  const key = LOADERS[id.slice(0, at).toLowerCase()];
  const version = id.slice(at + 1);
  return key && version ? { key, version } : null;
}

export function safeName(name) {
  return String(name || 'converted-pack').replace(/[^a-zA-Z0-9_\-. ]/g, '_').trim() || 'converted-pack';
}

/**
 * Converts a CurseForge modpack ZIP (with manifest.json) into a Modrinth .mrpack.
 * Mods that also exist on Modrinth are linked by hash; the rest are bundled
 * into overrides/mods. A CurseForge API key is needed to read file metadata.
 */
export async function zipToMrpack(buffer, { apiKey, fetch: get = globalThis.fetch, onLog = () => {}, bundle = true } = {}) {
  if (!apiKey) throw new Error('A CurseForge API key is required (https://console.curseforge.com).');
  const zip = await JSZip.loadAsync(buffer);
  if (zip.file('modrinth.index.json')) throw new Error('This is already a Modrinth .mrpack. Use mrpack-to-zip for the other direction.');
  const manifestPath = Object.keys(zip.files).find((path) => path === 'manifest.json' || path.endsWith('/manifest.json'));
  if (!manifestPath) throw new Error('manifest.json was not found. Export the pack from the CurseForge app first.');
  const manifest = JSON.parse(await zip.file(manifestPath).async('string'));
  if (!Array.isArray(manifest.files) || !manifest.files.length) throw new Error('manifest.json has no files list.');

  const index = {
    formatVersion: 1,
    game: 'minecraft',
    versionId: manifest.version || '1.0.0',
    name: manifest.name || 'Converted Pack',
    summary: manifest.author ? `Converted from a CurseForge pack by ${manifest.author}` : 'Converted from a CurseForge pack',
    dependencies: { minecraft: manifest.minecraft?.version || '' },
    files: [],
  };
  for (const loader of manifest.minecraft?.modLoaders || []) {
    const dependency = loaderDependency(loader.id);
    if (dependency) index.dependencies[dependency.key] = dependency.version;
  }

  const out = new JSZip();
  const base = manifestPath.slice(0, manifestPath.length - 'manifest.json'.length);
  const overrides = `${base}${manifest.overrides || 'overrides'}/`;
  let copied = 0;
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir || !path.startsWith(overrides)) continue;
    out.file(`overrides/${path.slice(overrides.length)}`, await entry.async('uint8array'));
    copied++;
  }
  onLog(`Copied ${copied} override file(s)`);

  const headers = { 'User-Agent': USER_AGENT };
  const stats = { matched: 0, bundled: 0, failed: 0 };
  const failures = [];
  for (const mod of manifest.files) {
    try {
      const meta = await get(`https://api.curseforge.com/v1/mods/${mod.projectID}/files/${mod.fileID}`, { headers: { ...headers, Accept: 'application/json', 'x-api-key': apiKey } });
      if (!meta.ok) throw new Error(`CurseForge API returned ${meta.status}`);
      const info = (await meta.json())?.data;
      if (!info?.fileName) throw new Error('CurseForge file metadata was empty.');

      const sha1 = info.hashes?.find((hash) => hash.algo === 1)?.value;
      if (sha1) {
        const found = await get(`https://api.modrinth.com/v2/version_file/${sha1}?algorithm=sha1`, { headers });
        const version = found.ok ? await found.json() : null;
        const file = version?.files?.find((item) => item.hashes?.sha1 === sha1) || version?.files?.[0];
        if (file?.url && file.hashes?.sha512) {
          index.files.push({
            path: `mods/${info.fileName}`,
            hashes: { sha1: file.hashes.sha1 || sha1, sha512: file.hashes.sha512 },
            env: { client: 'required', server: 'required' },
            downloads: [file.url],
            fileSize: file.size,
          });
          stats.matched++;
          onLog(`[Modrinth] ${info.fileName}`);
          continue;
        }
      }
      if (!bundle) throw new Error('Not on Modrinth and bundling is off.');
      const id = String(mod.fileID);
      const url = info.downloadUrl || `https://edge.forgecdn.net/files/${id.slice(0, 4)}/${id.slice(4)}/${encodeURIComponent(info.fileName)}`;
      const jar = await get(url, { headers });
      if (!jar.ok) throw new Error(`Could not download the CurseForge file (${jar.status}).`);
      out.file(`overrides/mods/${info.fileName}`, new Uint8Array(await jar.arrayBuffer()));
      stats.bundled++;
      onLog(`[Bundled] ${info.fileName}`);
    } catch (error) {
      stats.failed++;
      failures.push(`projectID=${mod.projectID} fileID=${mod.fileID} required=${mod.required} error=${error.message}`);
      onLog(`[Failed] project ${mod.projectID}, file ${mod.fileID}: ${error.message}`);
    }
  }

  if (failures.length) {
    out.file('FAILED_CURSEFORGE_FILES.txt', ['These CurseForge files could not be matched or bundled.', 'Add them to the pack by hand.', '', ...failures].join('\n'));
  }
  out.file('modrinth.index.json', JSON.stringify(index, null, 2));
  const mrpack = await out.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return { mrpack, fileName: `${safeName(index.name)}.mrpack`, index, stats, failures };
}
