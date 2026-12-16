// Online-demo build: the app calls the hosted ej2-ai-service (AI_API_BASE) with a fixed server provider.
import { spawnSync } from 'node:child_process';

const base = process.env.AI_API_BASE;
if (!base) throw new Error('Set AI_API_BASE to the ej2-ai-service origin, for example https://ai-service.example.com');
const build = spawnSync('npm', ['run', 'build'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, VITE_ONLINE_DEMO: 'true', VITE_AI_API_BASE: base.replace(/\/$/, '') }
});
if (build.status !== 0) process.exit(build.status ?? 1);
