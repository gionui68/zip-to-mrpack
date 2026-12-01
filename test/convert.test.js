import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { loaderDependency, zipToMrpack } from '../src/index.js';

async function samplePack() {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({
    name: 'My Pack', version: '2.0', author: 'Steve',
    minecraft: { version: '1.20.1', modLoaders: [{ id: 'forge-47.3.0', primary: true }] },
    files: [
      { projectID: 1, fileID: 1001, required: true },
      { projectID: 2, fileID: 2002, required: true },
      { projectID: 3, fileID: 3003, required: false },
    ],
    overrides: 'overrides',
  }));
  zip.file('overrides/config/jei.toml', 'a=1');
  return zip.generateAsync({ type: 'uint8array' });
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
function fakeFetch(url, init) {
  if (url.startsWith('https://api.curseforge.com/')) {
    assert.equal(init.headers['x-api-key'], 'test-key');
    if (url.endsWith('/1/files/1001')) return json({ data: { fileName: 'jei.jar', hashes: [{ algo: 1, value: 'aaa' }] } });
    if (url.endsWith('/2/files/2002')) return json({ data: { fileName: 'cf-only.jar', downloadUrl: 'https://edge.example/cf-only.jar', hashes: [{ algo: 1, value: 'bbb' }] } });
    return json({ error: 'gone' }, 404);
  }
  if (url.includes('version_file/aaa')) return json({ files: [{ url: 'https://cdn.modrinth.com/jei.jar', size: 10, hashes: { sha1: 'aaa', sha512: 'xyz' } }] });
  if (url.includes('version_file/')) return json({}, 404);
  if (url === 'https://edge.example/cf-only.jar') return new Response(new Uint8Array([7, 7]));
  return json({}, 404);
}

test('links Modrinth mods, bundles the rest and lists failures', async () => {
  const result = await zipToMrpack(await samplePack(), { apiKey: 'test-key', fetch: async (url, init) => fakeFetch(url, init) });
  const out = await JSZip.loadAsync(result.mrpack);
  const index = JSON.parse(await out.file('modrinth.index.json').async('string'));
  assert.equal(result.fileName, 'My Pack.mrpack');
  assert.deepEqual(index.dependencies, { minecraft: '1.20.1', forge: '47.3.0' });
  assert.equal(index.files[0].downloads[0], 'https://cdn.modrinth.com/jei.jar');
  assert.ok(out.file('overrides/mods/cf-only.jar'));
  assert.ok(out.file('overrides/config/jei.toml'));
  assert.match(await out.file('FAILED_CURSEFORGE_FILES.txt').async('string'), /projectID=3/);
  assert.deepEqual(result.stats, { matched: 1, bundled: 1, failed: 1 });
});

test('rejects missing key, missing manifest and .mrpack input', async () => {
  await assert.rejects(zipToMrpack(await samplePack(), {}), /API key/);
  await assert.rejects(zipToMrpack(await new JSZip().generateAsync({ type: 'uint8array' }), { apiKey: 'k' }), /manifest\.json/);
  const mrpack = new JSZip(); mrpack.file('modrinth.index.json', '{}');
  await assert.rejects(zipToMrpack(await mrpack.generateAsync({ type: 'uint8array' }), { apiKey: 'k' }), /already a Modrinth/);
});

test('loader ids', () => {
  assert.deepEqual(loaderDependency('fabric-0.16.5'), { key: 'fabric-loader', version: '0.16.5' });
  assert.deepEqual(loaderDependency('neoforge-21.1.77'), { key: 'neoforge', version: '21.1.77' });
  assert.equal(loaderDependency('unknown-1'), null);
});
