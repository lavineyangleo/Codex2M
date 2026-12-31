import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createWeixinOfficialTransport } from '../../../../src/platforms/weixin/official/transport.js';

const jpegPath = path.resolve('docs/media/codex2m-视频封面-v1.jpg');
const pngPath = path.resolve('apps/web/public/pwa/icon-192-v2.png');

interface FetchMockStep {
  body?: unknown;
  status?: number;
  error?: Error;
}

function createFetchMock(sequence: FetchMockStep[]) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = async (url: string, init: RequestInit = {}): Promise<Response> => {
    calls.push({ url, init });
    const next = sequence.shift();
    if (!next) {
      throw new Error(`Unexpected fetch call: ${url}`);
    }
    if (next.error) {
      throw next.error;
    }
    return new Response(JSON.stringify(next.body ?? {}), {
      status: next.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fetchImpl, calls };
}

test('WeixinOfficialTransport.getUpdates posts iLink payload with authorization', async () => {
  const { fetchImpl, calls } = createFetchMock([{
    body: {
      ret: 0,
      msgs: [],
      get_updates_buf: 'next-cursor',
    },
  }]);
  const transport = createWeixinOfficialTransport({
    baseUrl: 'https://ilink.example.com',
    token: 'bot-token',
    fetchImpl,
  });

  const response = await transport.getUpdates({ syncCursor: 'cursor-1', timeoutMs: 1234 });

  assert.equal(response.get_updates_buf, 'next-cursor');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://ilink.example.com/ilink/bot/getupdates');
  assert.equal(calls[0].init.method, 'POST');
  const headers = calls[0].init.headers as Record<string, string>;
  assert.match(headers.Authorization, /^Bearer bot-token$/);
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.get_updates_buf, 'cursor-1');
  assert.equal(body.base_info.channel_version, '2.2.0');
});

test('WeixinOfficialTransport.sendMessage and getConfig use Hermes-compatible payload fields', async () => {
  const { fetchImpl, calls } = createFetchMock([
    { body: { ret: 0 } },
    { body: { typing_ticket: 'typing-1' } },
  ]);
  const transport = createWeixinOfficialTransport({
    baseUrl: 'https://ilink.example.com',
    token: 'bot-token',
    fetchImpl,
  });

  await transport.sendMessage({
    toUserId: 'wxid_sender',
    text: 'hello',
    contextToken: 'ctx-1',
    clientId: 'client-1',
  });
  const config = await transport.getConfig({
    userId: 'wxid_sender',
    contextToken: 'ctx-1',
  });

  assert.equal((config as { typing_ticket?: string }).typing_ticket, 'typing-1');
  const sendBody = JSON.parse(String(calls[0].init.body));
  assert.equal(sendBody.msg.to_user_id, 'wxid_sender');
  assert.equal(sendBody.msg.context_token, 'ctx-1');
  assert.equal(sendBody.msg.item_list[0].text_item.text, 'hello');

  const configBody = JSON.parse(String(calls[1].init.body));
  assert.equal(configBody.ilink_user_id, 'wxid_sender');
  assert.equal(configBody.context_token, 'ctx-1');
});

test('WeixinOfficialTransport.sendMessage forwards explicit timeoutMs to the request layer', async () => {
  const { fetchImpl } = createFetchMock([{ body: { ret: 0 } }]);
  const observedTimeouts: number[] = [];
  const originalSetTimeout = globalThis.setTimeout;
  (globalThis as any).setTimeout = (handler: any, timeout?: any, ...args: any[]) => {
    observedTimeouts.push(Number(timeout));
    return originalSetTimeout(handler, timeout, ...args);
  };

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilink.example.com',
      token: 'bot-token',
      fetchImpl,
    });

    await transport.sendMessage({
      toUserId: 'wxid_sender',
      text: 'hello',
      contextToken: 'ctx-1',
      clientId: 'client-1',
      timeoutMs: 30_000,
    });
  } finally {
    globalThis.setTimeout = originalSetTimeout;
  }

  assert.ok(observedTimeouts.includes(30_000));
});

test('WeixinOfficialTransport.sendMediaFile uploads the original JPEG bytes', async () => {
  const imagePath = jpegPath;
  const expectedUploadSize = fs.statSync(imagePath).size;
  const expectedUploadMd5 = crypto.createHash('md5').update(fs.readFileSync(imagePath)).digest('hex');

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'download-param' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      return new Response(JSON.stringify({ ret: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilinkai.weixin.qq.com',
      token: 'token',
    });

    const result = await transport.sendMediaFile({
      filePath: imagePath,
      toUserId: 'wxid_sender',
      text: '',
      contextToken: 'ctx-1',
      cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
    });

    assert.ok(result.messageId);

    const uploadCall = requests.find((entry) => entry.url.includes('/ilink/bot/getuploadurl'));
    assert.ok(uploadCall);
    const uploadPayload = JSON.parse(String(uploadCall?.body ?? '{}'));
    assert.equal(uploadPayload.no_need_thumb, true);
    assert.equal(uploadPayload.thumb_rawsize, undefined);
    assert.equal(uploadPayload.thumb_rawfilemd5, undefined);
    assert.equal(uploadPayload.thumb_filesize, undefined);
    assert.equal(Number(uploadPayload.rawsize), expectedUploadSize);
    assert.equal(String(uploadPayload.rawfilemd5), expectedUploadMd5);

    const cdnUploads = requests.filter((entry) => entry.url.includes('/upload?'));
    assert.equal(cdnUploads.length, 1);

    const sendCall = requests.find((entry) => entry.url.includes('/ilink/bot/sendmessage'));
    assert.ok(sendCall);

    const payload = JSON.parse(String(sendCall?.body ?? '{}'));
    assert.equal(payload.msg.to_user_id, 'wxid_sender');
    assert.equal(payload.msg.context_token, 'ctx-1');
    assert.equal(payload.msg.item_list?.[0]?.type, 2);
    assert.equal(payload.msg.item_list?.[0]?.image_item?.media?.encrypt_query_param, 'download-param');
    assert.equal(
      payload.msg.item_list?.[0]?.image_item?.media?.aes_key,
      Buffer.from(String(uploadPayload.aeskey ?? '')).toString('base64'),
    );
    assert.equal(payload.msg.item_list?.[0]?.image_item?.thumb_media, undefined);
    assert.equal(payload.msg.item_list?.[0]?.image_item?.thumb_size, undefined);
    assert.equal(payload.msg.item_list?.[0]?.image_item?.hd_size, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WeixinOfficialTransport.sendMediaFile uploads a small PNG without conversion', async () => {
  const imagePath = pngPath;
  const expectedUploadSize = fs.statSync(imagePath).size;
  const expectedUploadMd5 = crypto.createHash('md5').update(fs.readFileSync(imagePath)).digest('hex');

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param-1',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'download-param-1' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      return new Response(JSON.stringify({ ret: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilinkai.weixin.qq.com',
      token: 'token',
    });

    const result = await transport.sendMediaFile({
      filePath: imagePath,
      toUserId: 'wxid_sender',
      text: '',
      contextToken: 'ctx-1',
      cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
    });

    assert.ok(result.messageId);
    const uploadCalls = requests
      .filter((entry) => entry.url.includes('/ilink/bot/getuploadurl'))
      .map((entry) => JSON.parse(String(entry.body ?? '{}')));
    assert.equal(uploadCalls.length, 1);
    assert.equal(Number(uploadCalls[0]?.rawsize), expectedUploadSize);
    assert.equal(String(uploadCalls[0]?.rawfilemd5), expectedUploadMd5);
    const send = requests.find(entry => entry.url.includes('/ilink/bot/sendmessage'));
    assert.equal(JSON.parse(String(send?.body)).msg.item_list[0].type, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WeixinOfficialTransport.sendMediaFile keeps oversized images intact as attachments', async () => {
  const imagePath = path.resolve('apps/web/public/generated/icon-reference-sheet.png');
  assert.ok(fs.statSync(imagePath).size > 200 * 1024);

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];
  const originalMd5 = crypto.createHash('md5').update(fs.readFileSync(imagePath)).digest('hex');

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param-1',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'download-param-1' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      return new Response(JSON.stringify({ ret: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilinkai.weixin.qq.com',
      token: 'token',
    });

    const result = await transport.sendMediaFile({
      filePath: imagePath,
      toUserId: 'wxid_sender',
      text: 'PNG attachment',
      contextToken: 'ctx-1',
      cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
    });

    assert.ok(result.messageId);

    const cdnUploads = requests.filter((entry) => entry.url.includes('/upload?'));
    assert.equal(cdnUploads.length, 1);
    const uploadCalls = requests
      .filter((entry) => entry.url.includes('/ilink/bot/getuploadurl'))
      .map((entry) => JSON.parse(String(entry.body ?? '{}')));
    assert.equal(uploadCalls.length, 1);
    assert.equal(String(uploadCalls[0]?.rawfilemd5), originalMd5);
    assert.equal(Number(uploadCalls[0]?.rawsize), fs.statSync(imagePath).size);

    const sendCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/sendmessage'));
    assert.equal(sendCalls.length, 2);
    const sendPayloads = sendCalls.map((entry) => JSON.parse(String(entry.body ?? '{}')));
    assert.equal(sendPayloads.filter((payload) => payload.msg.item_list?.[0]?.type === 1).length, 1);
    assert.equal(sendPayloads[0]?.msg?.item_list?.[0]?.type, 4);
    assert.equal(sendPayloads[0]?.msg?.item_list?.[0]?.file_item?.file_name, path.basename(imagePath));
    assert.equal(sendPayloads[1]?.msg?.item_list?.[0]?.text_item?.text, 'PNG attachment');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WeixinOfficialTransport.sendMediaFile keeps media success when caption delivery fails after image send', async () => {
  const imagePath = jpegPath;

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param-1',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'download-param-1' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      const payload = JSON.parse(String(init?.body ?? '{}'));
      const itemType = Number(payload?.msg?.item_list?.[0]?.type ?? 0);
      if (itemType === 1) {
        return new Response(JSON.stringify({ ret: 1, errcode: 5002 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (itemType === 2) {
        return new Response(JSON.stringify({ ret: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`unexpected send item type after caption failure: ${itemType}`);
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilinkai.weixin.qq.com',
      token: 'token',
    });

    const result = await transport.sendMediaFile({
      filePath: imagePath,
      toUserId: 'wxid_sender',
      text: 'caption after image',
      contextToken: 'ctx-1',
      cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
    });

    assert.ok(result.messageId);
    assert.equal(result.captionMessageId, null);
    assert.match(String(result.captionError ?? ''), /sendMessageWeixin: 5002/);
    assert.equal(result.captionErrorCode, 5002);
    const uploadCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/getuploadurl'));
    const cdnUploads = requests.filter((entry) => entry.url.includes('/upload?'));
    const sendCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/sendmessage'));
    assert.equal(uploadCalls.length, 1);
    assert.equal(cdnUploads.length, 1);
    assert.equal(sendCalls.length, 2);
    const sendPayloads = sendCalls.map((entry) => JSON.parse(String(entry.body ?? '{}')));
    assert.equal(sendPayloads[0]?.msg?.item_list?.[0]?.type, 2);
    assert.equal(sendPayloads[1]?.msg?.item_list?.[0]?.type, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WeixinOfficialTransport.sendMediaFile does not retry JPEG image sends on negative send codes', async () => {
  const imagePath = jpegPath;

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param-1',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'download-param-1' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      return new Response(JSON.stringify({ ret: -14, errcode: -14 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilinkai.weixin.qq.com',
      token: 'token',
    });

    await assert.rejects(async () => transport.sendMediaFile({
      filePath: imagePath,
      toUserId: 'wxid_sender',
      text: '',
      contextToken: 'ctx-1',
      cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
    }), /sendMediaItems: -14/);

    const uploadCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/getuploadurl'));
    const cdnUploads = requests.filter((entry) => entry.url.includes('/upload?'));
    const sendCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/sendmessage'));
    assert.equal(uploadCalls.length, 1);
    assert.equal(cdnUploads.length, 1);
    assert.equal(sendCalls.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WeixinOfficialTransport.sendMediaFile accepts remote JPEG image URLs by downloading them first', async () => {
  const remoteImagePath = jpegPath;
  const remoteImageBytes = fs.readFileSync(remoteImagePath);
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];

  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url === 'https://cdn.example.com/image.jpg') {
      return new Response(remoteImageBytes, {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'download-param' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      return new Response(JSON.stringify({ ret: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  const transport = createWeixinOfficialTransport({
    baseUrl: 'https://ilinkai.weixin.qq.com',
    token: 'token',
    fetchImpl,
  });

  const result = await transport.sendMediaFile({
    filePath: 'https://cdn.example.com/image.jpg',
    toUserId: 'wxid_sender',
    text: '远程图片',
    contextToken: 'ctx-1',
    cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
  });

  assert.ok(result.messageId);
  assert.ok(requests.some((entry) => entry.url === 'https://cdn.example.com/image.jpg'));
  const sendCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/sendmessage'));
  assert.equal(sendCalls.length, 2);
  const mediaPayload = JSON.parse(String(sendCalls[0]?.body ?? '{}'));
  const textPayload = JSON.parse(String(sendCalls[1]?.body ?? '{}'));
  assert.equal(mediaPayload.msg.item_list?.[0]?.type, 2);
  assert.equal(textPayload.msg.item_list?.[0]?.type, 1);
  assert.equal(textPayload.msg.item_list?.[0]?.text_item?.text, '远程图片');
});

test('WeixinOfficialTransport.sendMediaFile sends file attachments before caption text', async () => {
  const filePath = path.resolve('README.md');

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param-file',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'download-param-file' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      return new Response(JSON.stringify({ ret: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilinkai.weixin.qq.com',
      token: 'token',
    });

    const result = await transport.sendMediaFile({
      filePath,
      toUserId: 'wxid_sender',
      text: 'Markdown 附件',
      contextToken: 'ctx-1',
      cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
    });

    assert.ok(result.messageId);
    assert.equal(result.captionErrorCode, null);
    const sendCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/sendmessage'));
    assert.equal(sendCalls.length, 2);
    const filePayload = JSON.parse(String(sendCalls[0]?.body ?? '{}'));
    const textPayload = JSON.parse(String(sendCalls[1]?.body ?? '{}'));
    assert.equal(filePayload.msg.item_list?.[0]?.type, 4);
    assert.equal(filePayload.msg.item_list?.[0]?.file_item?.file_name, 'README.md');
    assert.equal(textPayload.msg.item_list?.[0]?.type, 1);
    assert.equal(textPayload.msg.item_list?.[0]?.text_item?.text, 'Markdown 附件');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WeixinOfficialTransport.sendMediaFile uploads the original video once', async () => {
  const videoPath = path.resolve('docs/media/codex2m-项目效果-v1.mp4');

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: string | Uint8Array | null }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? init.body
          : null,
    });

    if (url.includes('/ilink/bot/getuploadurl')) {
      return new Response(JSON.stringify({
        upload_param: 'upload-param',
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/upload?')) {
      return new Response('', {
        status: 200,
        headers: { 'x-encrypted-param': 'video-download-param' },
      });
    }

    if (url.includes('/ilink/bot/sendmessage')) {
      return new Response(JSON.stringify({ ret: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`unexpected fetch url: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    const transport = createWeixinOfficialTransport({
      baseUrl: 'https://ilinkai.weixin.qq.com',
      token: 'token',
    });

    const result = await transport.sendMediaFile({
      filePath: videoPath,
      toUserId: 'wxid_sender',
      text: '视频说明',
      contextToken: 'ctx-1',
      cdnBaseUrl: 'https://novac2c.cdn.weixin.qq.com/c2c',
    });

    assert.ok(result.messageId);

    const uploadCall = requests.find((entry) => entry.url.includes('/ilink/bot/getuploadurl'));
    assert.ok(uploadCall);
    const uploadPayload = JSON.parse(String(uploadCall?.body ?? '{}'));
    assert.equal(uploadPayload.no_need_thumb, true);
    assert.equal(uploadPayload.rawsize, fs.statSync(videoPath).size);
    assert.equal(requests.filter(entry => entry.url.includes('/upload?')).length, 1);

    const sendCalls = requests.filter((entry) => entry.url.includes('/ilink/bot/sendmessage'));
    assert.equal(sendCalls.length, 2);
    const mediaPayload = JSON.parse(String(sendCalls[0]?.body ?? '{}'));
    const captionPayload = JSON.parse(String(sendCalls[1]?.body ?? '{}'));
    assert.equal(mediaPayload.msg.item_list?.[0]?.type, 5);
    assert.equal(mediaPayload.msg.item_list?.[0]?.video_item?.media?.encrypt_query_param, 'video-download-param');
    assert.equal(
      mediaPayload.msg.item_list?.[0]?.video_item?.media?.aes_key,
      Buffer.from(String(uploadPayload.aeskey ?? '')).toString('base64'),
    );
    assert.equal(mediaPayload.msg.item_list[0].video_item.thumb_media, undefined);
    assert.equal(mediaPayload.msg.item_list[0].video_item.play_length, undefined);
    assert.ok(typeof mediaPayload.msg.item_list?.[0]?.video_item?.video_md5 === 'string');
    assert.equal(captionPayload.msg.item_list?.[0]?.type, 1);
    assert.equal(captionPayload.msg.item_list?.[0]?.text_item?.text, '视频说明');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
