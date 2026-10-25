import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { DesktopFollower } from './native-follower-桌面会话-v54';

export async function ensureDesktopOwner(client: DesktopFollower, threadId: string) {
  if (!/^[a-f0-9-]{36}$/i.test(threadId)) throw new Error('invalid_thread_id');
  if (await client.follow(threadId)) return true;
  if (process.platform !== 'win32') return false;
  // A validated app deep link loads the existing thread; it never submits a message.
  await new Promise<void>((resolve, reject) => {
    const child = spawn('explorer.exe', [`codex://threads/${threadId}`], { windowsHide: true, stdio: 'ignore' });
    child.once('error', reject); child.once('spawn', () => { child.unref(); resolve(); });
  });
  for (let attempt = 0; attempt < 8; attempt++) {
    await delay(500);
    if (await client.follow(threadId)) return true;
  }
  throw new Error('桌面尚未加载此聊天，请稍后重试；本次消息未发送。');
}
