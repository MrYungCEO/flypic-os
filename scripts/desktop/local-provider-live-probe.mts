/**
 * Read-only live probe: the REAL worker + REAL comfyRuntime against the ComfyUI at
 * COMFYUI_URL, talking to a MOCK cloud (no real cloud, no generation). Prints the
 * worker state + what register/heartbeat carry for ~6 s.
 *   COMFYUI_URL=http://127.0.0.1:8188 npx tsx scripts/desktop/local-provider-live-probe.mts
 */
import { startMockCloud, TOKEN } from '../../src/lib/local-provider/__tests__/mock-servers';
import { CloudClient } from '../../src/lib/local-provider/cloud-client';
import { comfyRuntime } from '../../src/lib/local-provider/runtime';
import { LocalProviderWorker } from '../../src/lib/local-provider/worker';
(async () => {
  const cloud = await startMockCloud();
  const w = new LocalProviderWorker({ cloud: new CloudClient({ baseUrl: cloud.url, token: TOKEN }), runtime: comfyRuntime(), machineId: 'm', machineName: 'n', appVersion: '0', log: (l, m, d) => console.log(l, m, JSON.stringify(d)), timing: { heartbeatMs: 500 } });
  w.start();
  for (let i = 0; i < 12; i++) { await new Promise(r => setTimeout(r, 500)); console.log(i, JSON.stringify(w.snapshot()), 'hb', cloud.heartbeats.length, JSON.stringify(cloud.heartbeats.at(-1)?.comfy), 'comfyuiUp', cloud.heartbeats.at(-1)?.comfyuiUp, 'row', JSON.stringify(cloud.rows.get('w1'))); }
  await w.stop(); await cloud.close(); process.exit(0);
})();
