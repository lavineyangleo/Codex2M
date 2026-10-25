import fs from 'node:fs';
import net from 'node:net';
import { randomUUID } from 'node:crypto';

const MAX_FRAME = 8 * 1024 * 1024;
const allowedTools = new Set(['list_projects', 'read_thread', 'list_threads', 'set_thread_title']);

/** Connect to the running desktop's app-tools service, never its SQLite cache. */
function desktopPipe() {
  const configured = process.env.CODEX_APP_TOOLS_PIPE_PATH?.trim();
  if (configured) return configured;
  if (process.platform === 'win32') {
    const pipes = fs.readdirSync('\\\\.\\pipe\\').filter(name => /^codex-app-tools-[a-f0-9-]{36}$/i.test(name));
    if (pipes.length === 1) return `\\\\.\\pipe\\${pipes[0]}`;
  }
  throw new Error('未连接 Codex 原生桌面，请打开电脑上的 Codex 后重试');
}

function request(method: string, params: object, timeoutMs = 20000): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = randomUUID();
    const socket = net.createConnection(desktopPipe());
    let buffer = Buffer.alloc(0), settled = false, dispatched = false;
    const finish = (error?: Error, result?: unknown) => {
      if (settled) return;
      settled = true; clearTimeout(timer); socket.destroy();
      if (error) reject(error); else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error(dispatched
      ? '原生桌面响应超时，操作可能已生效，请核对电脑后再重试'
      : '无法连接 Codex 原生桌面，本次操作未发送')), timeoutMs);
    socket.on('connect', () => {
      const payload = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
      if (payload.length > MAX_FRAME) return finish(new Error('桌面请求过大'));
      const header = Buffer.alloc(4); header.writeUInt32LE(payload.length);
      dispatched = true; socket.write(Buffer.concat([header, payload]));
    });
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
      while (buffer.length >= 4) {
        const length = buffer.readUInt32LE(0);
        if (!length || length > MAX_FRAME) return finish(new Error('原生桌面返回了无效的数据帧'));
        if (buffer.length < length + 4) return;
        try {
          const response = JSON.parse(buffer.subarray(4, length + 4).toString('utf8'));
          buffer = buffer.subarray(length + 4);
          if (response.id !== id) continue;
          if (response.error) return finish(new Error('原生桌面未接受操作：' + response.error.message));
          return finish(undefined, response.result);
        } catch { return finish(new Error('无法解析原生桌面的响应')); }
      }
    });
    socket.on('error', () => finish(new Error(dispatched
      ? '原生桌面连接中断，请核对操作结果后再重试'
      : '无法连接 Codex 原生桌面，本次操作未发送')));
    socket.on('close', () => { if (!settled) finish(new Error('原生桌面连接已关闭，请核对操作结果')); });
  });
}

export async function listNativeDesktopCapabilities() {
  const result = await request('tools/list', { threadStartKind: 'all' }, 5000);
  return (result.tools ?? []).filter((item: any) => item.namespace === 'codex_app').map((item: any) => item.name) as string[];
}

export async function callNativeDesktop(tool: string, args: object): Promise<any> {
  if (!allowedTools.has(tool)) throw new Error('不支持的原生桌面管理操作');
  // The service inherits its genuine launching task context. Mobile requests
  // cannot select the caller, pipe, namespace, tool name, or turn metadata.
  const threadId = process.env.CODEX_THREAD_ID?.trim();
  if (!threadId || !/^[a-f0-9-]{36}$/i.test(threadId)) throw new Error('电脑服务缺少 Codex 启动会话上下文，请从 Codex 中启动电脑服务');
  const result = await request('tools/call', {
    callerSource: 'codex', threadId, turnId: `mcp-turn-codex2m-${randomUUID()}`,
    callId: `mcp-call-${randomUUID()}`, namespace: 'codex_app', tool, arguments: args,
  });
  const text = (result?.contentItems ?? []).filter((item: any) => item.type === 'inputText').map((item: any) => item.text).join('\n');
  if (!result?.success) throw new Error(text || '原生桌面未完成操作');
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error('原生桌面未返回可验证的操作结果'); }
  if (data.error || data.status === 'error' || data.status === 'failed') throw new Error(typeof data.error === 'string' ? data.error : '原生桌面未完成操作');
  return data;
}
