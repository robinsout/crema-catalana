import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// deploy/prune-node.sh deletes folders shared by several services: checked on a copy of the server's layout
describe('deploy/prune-node.sh', () => {
  let root: string;
  const opt = (v: string) => join(root, 'opt', v);
  const nvm = (v: string) => join(root, 'nvm/versions/node', v);

  function addNode(dir: string) {
    mkdirSync(join(dir, 'bin'), { recursive: true });
    writeFileSync(join(dir, 'bin/node'), '');
    chmodSync(join(dir, 'bin/node'), 0o755);
  }

  function addProcess(pid: number, exe: string) {
    mkdirSync(join(root, 'proc', String(pid)), { recursive: true });
    symlinkSync(exe, join(root, 'proc', String(pid), 'exe'));
  }

  function prune(...args: string[]) {
    return spawnSync('bash', ['deploy/prune-node.sh', ...args], {
      encoding: 'utf8',
      env: { ...process.env, NODE_ROOT: join(root, 'opt'), NVM_DIR: join(root, 'nvm'), PROC_ROOT: join(root, 'proc') },
    });
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'prune-node-'));
    mkdirSync(join(root, 'proc'), { recursive: true });
    mkdirSync(join(root, 'nvm/alias'), { recursive: true });
    writeFileSync(join(root, 'nvm/alias/default'), '22\n');
    for (const v of ['v22.23.3', 'v24.2.0', 'v24.22.1', 'v24.23.0', 'v24.24.0']) {
      addNode(opt(v));
      addNode(nvm(v));
    }
    symlinkSync(opt('v24.22.1'), opt('current'));
    symlinkSync(opt('v24.24.0'), opt('sync-current'));
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('deletes unused patches and keeps linked ones and other majors', () => {
    const { status } = prune('24');
    expect(status).toBe(0);
    for (const at of [opt, nvm]) {
      expect(existsSync(at('v24.2.0'))).toBe(false);
      expect(existsSync(at('v24.23.0'))).toBe(false);
      for (const v of ['v22.23.3', 'v24.22.1', 'v24.24.0']) expect(existsSync(at(v)), v).toBe(true);
    }
    expect(existsSync(opt('current/bin/node'))).toBe(true);
    expect(existsSync(opt('sync-current/bin/node'))).toBe(true);
  });

  it('keeps a version while a process runs on it', () => {
    addProcess(42, opt('v24.23.0/bin/node'));
    expect(prune('24').status).toBe(0);
    expect(existsSync(opt('v24.23.0'))).toBe(true);
    expect(existsSync(opt('v24.2.0'))).toBe(false);
  });

  it('keeps the exact version set as the nvm default', () => {
    writeFileSync(join(root, 'nvm/alias/default'), 'v24.23.0\n');
    expect(prune('24').status).toBe(0);
    expect(existsSync(nvm('v24.23.0'))).toBe(true);
  });

  it('--dry-run only lists', () => {
    const { status, stdout } = prune('24', '--dry-run');
    expect(status).toBe(0);
    expect(stdout.match(/would delete/g)).toHaveLength(4);
    expect(existsSync(opt('v24.2.0'))).toBe(true);
  });

  it('deletes nothing when sync-current is broken or the arguments are wrong', () => {
    expect(prune().status).toBe(2);
    expect(prune('24', '--dryrun').status).toBe(2);
    rmSync(opt('v24.24.0'), { recursive: true });
    expect(prune('24').status).toBe(1);
    expect(existsSync(opt('v24.2.0'))).toBe(true);
  });
});
