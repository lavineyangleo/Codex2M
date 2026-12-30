export function decodeText(bytes: ArrayBuffer) {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] === 255 && head[1] === 254) return new TextDecoder('utf-16le').decode(bytes);
  if (head[0] === 254 && head[1] === 255) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('gb18030').decode(bytes); }
}
