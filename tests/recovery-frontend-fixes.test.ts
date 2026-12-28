import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clampKScale,
  resolveKScale,
} from '../src/renderer/src/utils/live2d-scale.ts';
import { HeartbeatTimer } from '../src/renderer/src/utils/ws-heartbeat.ts';

function read(relativePath: string): string {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');
}

// --- R-32: kScale inflation -------------------------------------------------

test('resolveKScale applies the viewport factor exactly once', () => {
  // Fresh backend config: raw 0.5 on desktop -> applied 1.0.
  const first = resolveKScale({ kScale: 0.5 }, 1280);
  assert.deepEqual(first, { rawKScale: 0.5, kScale: 1 });
  // Callers feeding the inflated value back (scroll/pointer toggles)
  // must get the SAME applied scale, not another multiplication.
  let current = first;
  for (let i = 0; i < 10; i += 1) {
    current = resolveKScale(
      { kScale: current.kScale, rawKScale: current.rawKScale },
      1280,
    );
    assert.equal(current.kScale, 1, `toggle ${i} must not inflate kScale`);
  }
  // Mobile factor.
  assert.equal(resolveKScale({ kScale: 0.5 }, 390).kScale, 0.725);
  // Crossing the breakpoint re-derives from raw, never compounds.
  assert.equal(
    resolveKScale({ kScale: 1, rawKScale: 0.5 }, 390).kScale,
    0.725,
  );
});

test('resolveKScale clamps to the zoom range and defaults safely', () => {
  assert.equal(resolveKScale({ kScale: 10 }, 1280).kScale, 4.5);
  assert.equal(resolveKScale({ kScale: 0.1 }, 1280).kScale, 0.5);
  assert.equal(resolveKScale({ kScale: 0 }, 1280).rawKScale, 0.5);
  assert.equal(resolveKScale({}, 1280).kScale, 1);
  assert.equal(clampKScale(Number.NaN), 0.5);
});

test('animateEase stops at target instead of RAF-looping forever', () => {
  const src = read('src/renderer/src/hooks/canvas/use-live2d-resize.ts');
  const block = src.slice(
    src.indexOf('const animateEase'),
    src.indexOf('const handleWheel'),
  );
  assert.match(block, /Math\.abs\(diff\) < 0\.001/);
  assert.match(block, /isAnimatingRef\.current = false/);
});

// --- R-22: widget below mobile drawer --------------------------------------

test('life-state widget drops below the mobile sidebar drawer', () => {
  const widget = read('src/renderer/src/components/canvas/life-state-widget.tsx');
  assert.match(widget, /belowMobileDrawer \? 20 : 60/);
  const app = read('src/renderer/src/App.tsx');
  assert.match(
    app,
    /<LifeStateWidget belowMobileDrawer=\{isMobile && showSidebar\} \/>/,
  );
});

// --- R-16: heartbeat --------------------------------------------------------

test('HeartbeatTimer sends periodically, start is idempotent, stop clears', async () => {
  let sends = 0;
  const timer = new HeartbeatTimer(() => { sends += 1; }, 10);
  timer.start();
  timer.start();
  assert.equal(timer.running, true);
  // Poll instead of a fixed sleep: under parallel test load a 45ms
  // window can contain a single tick (observed flake, recovery pass).
  const deadline = Date.now() + 2000;
  while (sends < 2 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  timer.stop();
  assert.equal(timer.running, false);
  const afterStop = sends;
  assert.ok(afterStop >= 2, `expected a few sends, got ${afterStop}`);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(sends, afterStop, 'no sends after stop');
});

test('websocket service starts heartbeat on open and stops on close', () => {
  const service = read('src/renderer/src/services/websocket-service.tsx');
  assert.match(service, /this\.heartbeat\.start\(\)/);
  assert.ok(
    (service.match(/this\.heartbeat\.stop\(\)/g) ?? []).length >= 3,
    'heartbeat must stop on close, disconnect, and supersede',
  );
  assert.match(service, /type: 'heartbeat'/);
  const handler = read('src/renderer/src/services/websocket-handler.tsx');
  assert.match(handler, /case 'heartbeat-ack':/);
});
