import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { writeSequencedDebugLog } from '../../../../core/sequenced_stderr.js';
import { getUploadUrl, type WeixinOfficialApiOptions, type WeixinOfficialFetch } from '../api.js';
import { UploadMediaType } from '../types.js';
import { aesEcbPaddedSize } from './aes_ecb.js';
import { uploadBufferToCdn } from './cdn_upload.js';
import { getExtensionFromContentTypeOrUrl } from '../media/mime.js';

export type UploadedFileInfo = {
  filekey: string;
  downloadEncryptedQueryParam: string;
  // Keep the generated AES-128 key as a 32-char hex string. When sending a
  // media message downstream, Weixin expects the hex string itself to be
  // base64-encoded on the wire (matching openclaw-weixin), not the raw 16-byte
  // key buffer base64.
  aeskey: string;
  fileSize: number;
  fileSizeCiphertext: number;
  fileMd5: string;
};

export async function downloadRemoteImageToTemp(
  url: string,
  destDir: string,
  fetchImpl?: WeixinOfficialFetch,
): Promise<string> {
  debugWeixinUpload('remote_media_download_start', { url });
  const effectiveFetch = fetchImpl ?? (globalThis.fetch as WeixinOfficialFetch | undefined);
  if (typeof effectiveFetch !== 'function') {
    throw new Error(`remote media download missing fetch implementation: ${url}`);
  }
  const res = await effectiveFetch(url);
  if (!res.ok) {
    const statusText = typeof res.statusText === 'string' ? res.statusText : '';
    throw new Error(`remote media download failed: ${res.status} ${statusText} url=${url}`.trim());
  }
  if (typeof res.arrayBuffer !== 'function') {
    throw new Error(`remote media download missing arrayBuffer() response support: ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(destDir, { recursive: true });
  const contentType = typeof res.headers?.get === 'function' ? res.headers.get('content-type') : null;
  const ext = getExtensionFromContentTypeOrUrl(contentType, url);
  const name = `weixin-remote-${crypto.randomUUID()}${ext}`;
  const filePath = path.join(destDir, name);
  await fs.writeFile(filePath, buf);
  debugWeixinUpload('remote_media_download_done', {
    url,
    filePath,
    contentType,
    sizeBytes: buf.length,
  });
  return filePath;
}

async function uploadMediaToCdn(params: {
  filePath: string;
  toUserId: string;
  opts: WeixinOfficialApiOptions;
  cdnBaseUrl: string;
  mediaType: (typeof UploadMediaType)[keyof typeof UploadMediaType];
  label: string;
}): Promise<UploadedFileInfo> {
  const plaintext = await fs.readFile(params.filePath);
  const rawsize = plaintext.length;
  const rawfilemd5 = crypto.createHash('md5').update(plaintext).digest('hex');
  const filesize = aesEcbPaddedSize(rawsize);
  const filekey = crypto.randomBytes(16).toString('hex');
  const aeskey = crypto.randomBytes(16);
  debugWeixinUpload('upload_media_prepare', {
    label: params.label,
    filePath: params.filePath,
    toUserId: params.toUserId,
    mediaType: params.mediaType,
    rawsize,
    filesize,
    rawfilemd5,
  });

  debugWeixinUpload('get_upload_url_request', {
    label: params.label,
    filePath: params.filePath,
    toUserId: params.toUserId,
    mediaType: params.mediaType,
    rawsize,
    filesize,
  });
  const uploadUrlResp = await getUploadUrl({
    baseUrl: params.opts.baseUrl,
    token: params.opts.token,
    timeoutMs: params.opts.timeoutMs,
    fetchImpl: params.opts.fetchImpl,
    locale: params.opts.locale,
    filekey,
    media_type: params.mediaType,
    to_user_id: params.toUserId,
    rawsize,
    rawfilemd5,
    filesize,
    no_need_thumb: true,
    aeskey: aeskey.toString('hex'),
  });
  debugWeixinUpload('get_upload_url_response', {
    label: params.label,
    filePath: params.filePath,
    uploadFullUrlPresent: Boolean(uploadUrlResp.upload_full_url),
    uploadParamPresent: Boolean(uploadUrlResp.upload_param),
  });

  const { downloadParam } = await uploadBufferToCdn({
    buf: plaintext,
    uploadFullUrl: uploadUrlResp.upload_full_url || undefined,
    uploadParam: uploadUrlResp.upload_param ?? undefined,
    filekey,
    cdnBaseUrl: params.cdnBaseUrl,
    aeskey,
    label: `${params.label}[orig filekey=${filekey}]`,
    fetchImpl: params.opts.fetchImpl as typeof globalThis.fetch | undefined,
  });

  const result = {
    filekey,
    downloadEncryptedQueryParam: downloadParam,
    aeskey: aeskey.toString('hex'),
    fileSize: rawsize,
    fileSizeCiphertext: filesize,
    fileMd5: rawfilemd5,
  };
  debugWeixinUpload('upload_media_complete', {
    label: params.label,
    filePath: params.filePath,
    filekey: result.filekey,
    downloadParamPresent: Boolean(result.downloadEncryptedQueryParam),
    fileSize: result.fileSize,
    fileSizeCiphertext: result.fileSizeCiphertext,
  });
  return result;
}

export async function uploadFileToWeixin(params: {
  filePath: string;
  toUserId: string;
  opts: WeixinOfficialApiOptions;
  cdnBaseUrl: string;
}): Promise<UploadedFileInfo> {
  return uploadMediaToCdn({
    ...params,
    mediaType: UploadMediaType.IMAGE,
    label: 'uploadFileToWeixin',
  });
}

export async function uploadVideoToWeixin(params: {
  filePath: string;
  toUserId: string;
  opts: WeixinOfficialApiOptions;
  cdnBaseUrl: string;
}): Promise<UploadedFileInfo> {
  return uploadMediaToCdn({
    ...params,
    mediaType: UploadMediaType.VIDEO,
    label: 'uploadVideoToWeixin',
  });
}

export async function uploadFileAttachmentToWeixin(params: {
  filePath: string;
  fileName: string;
  toUserId: string;
  opts: WeixinOfficialApiOptions;
  cdnBaseUrl: string;
}): Promise<UploadedFileInfo> {
  return uploadMediaToCdn({
    ...params,
    mediaType: UploadMediaType.FILE,
    label: 'uploadFileAttachmentToWeixin',
  });
}

function debugWeixinUpload(event: string, payload: unknown) {
  writeSequencedDebugLog('weixin-debug', event, payload);
}
