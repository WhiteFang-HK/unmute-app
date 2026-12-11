// Test helper: lets Claude drive the Android emulator through adb.
// Reads device-builds/bridge/cmd.json and runs ONLY phone actions on the
// emulator (tap, swipe, type, key, open a link, screenshot, screen layout).
// Writes results next to it. Stops by itself after 60 minutes.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const ADB = join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe');
const dir = join('device-builds', 'bridge');
mkdirSync(dir, { recursive: true });
let last = existsSync(join(dir, 'last-id.txt')) ? readFileSync(join(dir, 'last-id.txt'), 'utf8') : '';

const adb = (args, opts = {}) => execFileSync(ADB, ['-e', ...args], { timeout: 60000, ...opts });
const num = (v) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error('bad number'); return String(Math.round(n)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(cmd) {
  const log = [];
  for (const [i, s] of (cmd.steps || []).entries()) {
    try {
      if (s.tap) adb(['shell', 'input', 'tap', num(s.tap[0]), num(s.tap[1])]);
      else if (s.swipe) adb(['shell', 'input', 'swipe', ...s.swipe.slice(0, 5).map(num)]);
      else if (s.text !== undefined) {
        const t = String(s.text).replace(/[^A-Za-z0-9@._+\- ]/g, '').replace(/ /g, '%s');
        adb(['shell', 'input', 'text', t]);
      } else if (s.key) {
        if (!/^KEYCODE_[A-Z0-9_]+$/.test(s.key)) throw new Error('bad key');
        adb(['shell', 'input', 'keyevent', s.key]);
      } else if (s.open) {
        if (!/^(exp|https?|tel|unmuteapp):\/\/[\w.:\-/?=&%]+$/.test(s.open)) throw new Error('bad link');
        adb(['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', s.open]);
      } else if (s.wait) await sleep(Math.min(Number(s.wait) || 0, 20000));
      else if (s.shot) writeFileSync(join(dir, `screen-${cmd.id}.png`), adb(['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 }));
      else if (s.dump) {
        adb(['shell', 'uiautomator', 'dump', '/sdcard/ui.xml']);
        writeFileSync(join(dir, `ui-${cmd.id}.xml`), adb(['exec-out', 'cat', '/sdcard/ui.xml'], { maxBuffer: 64e6 }));
      } else if (s.state) log.push('devices: ' + execFileSync(ADB, ['devices'], { encoding: 'utf8' }).replace(/\s+/g, ' ')
          + ' | boot: ' + adb(['shell', 'getprop', 'sys.boot_completed'], { encoding: 'utf8' }).trim()
          + ' | expo go: ' + adb(['shell', 'pm', 'list', 'packages', 'host.exp.exponent'], { encoding: 'utf8' }).trim());
      else throw new Error('unknown step');
      log.push(`${i}: ok`);
    } catch (e) {
      log.push(`${i}: FAILED ${String(e.message).slice(0, 300)}`);
      break;
    }
  }
  writeFileSync(join(dir, `result-${cmd.id}.json`), JSON.stringify({ id: cmd.id, log, at: new Date().toISOString() }, null, 1));
}

console.log('UNMUTE Android test helper running. Leave this window open; it stops by itself in 60 minutes.');
const end = Date.now() + 60 * 60 * 1000;
while (Date.now() < end) {
  const f = join(dir, 'cmd.json');
  if (existsSync(f)) {
    try {
      const cmd = JSON.parse(readFileSync(f, 'utf8'));
      if (cmd.id && cmd.id !== last) {
        last = cmd.id;
        writeFileSync(join(dir, 'last-id.txt'), last);
        console.log('Running', cmd.id);
        await run(cmd);
      }
    } catch { /* half-written file: try again next tick */ }
  }
  await sleep(700);
}
