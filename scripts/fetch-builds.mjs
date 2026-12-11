// Downloads the newest finished "device-test" builds into device-builds/.
// Used by BUILD-TEST-APPS.bat; writes device-builds/status.txt for the record.
import { execSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

mkdirSync('device-builds', { recursive: true });
const status = 'device-builds/status.txt';
writeFileSync(status, `Checked ${new Date().toISOString()}\n`);

for (const [platform, file] of [['ios', 'unmute-ios-simulator.tar.gz']]) {
  try {
    const out = execSync(
      `npx --yes eas-cli@latest build:list --platform ${platform} --build-profile device-test --status finished --limit 1 --json --non-interactive`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    );
    const build = JSON.parse(out.slice(out.indexOf('[')))[0];
    const url = build?.artifacts?.applicationArchiveUrl || build?.artifacts?.buildUrl;
    if (!url) throw new Error('no finished build yet');
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed (${res.status})`);
    writeFileSync(`device-builds/${file}`, Buffer.from(await res.arrayBuffer()));
    appendFileSync(status, `${platform}: OK ${file} (build ${build.id})\n`);
    console.log(`${platform}: saved device-builds\\${file}`);
  } catch (e) {
    appendFileSync(status, `${platform}: FAILED ${e.message}\n`);
    console.log(`${platform}: ${e.message}`);
  }
}
