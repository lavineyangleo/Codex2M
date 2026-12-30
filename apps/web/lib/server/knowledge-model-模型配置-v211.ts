export function modelConfig() {
  const base = process.env.CODEX2M_AI_BASE_URL?.trim();
  const key = process.env.CODEX2M_AI_API_KEY;
  const model = process.env.CODEX2M_AI_MODEL?.trim();
  if (!base || !key || !model) throw new Error('请先在电脑上配置知识库模型地址、密钥和模型名称。');
  return { base: base.replace(/\/$/, ''), key, model, local: process.env.CODEX2M_AI_WIRE_API === 'responses' };
}
export function parseModelResponse(data: any, local: boolean) { return local ? (data.output_text ?? data.output?.flatMap((x: any) => x.content ?? []).filter((x: any) => x.type === 'output_text').map((x: any) => x.text).join('')) : data.choices?.[0]?.message?.content; }
