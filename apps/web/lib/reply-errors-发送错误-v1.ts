export function formatWebReplyError(value: string) {
  if (/desktop_shared_not_owner/.test(value)) return '电脑端尚未切换到共享会话服务，请在电脑上完成连接修复后重试；本次消息未发送。';
  if (/desktop_shared_unavailable|desktop_shared_config_invalid/.test(value)) return '电脑端共享会话服务未连接，请重新打开电脑上的 Codex2M；手机无需重新配对。';
  if (/desktop_protocol_mismatch/.test(value)) return 'Codex 桌面的会话协议已更新，请更新电脑端 Codex2M；手机网络连接无需重新配置。';
  if (/desktop_permission_denied/.test(value)) return 'Windows 拒绝连接 Codex 桌面。请以管理员身份启动电脑上的 Codex2M 服务，或将 Codex 改为普通权限运行；手机无需重新配对。';
  if (/already has an active writer/i.test(value)) return '此聊天由电脑端 Codex 占用，但当前桌面转发通道不兼容。请在电脑上完成连接修复；本次消息未发送，无需重新配对手机。';
  if (/desktop_thread_busy/.test(value)) return '电脑正在处理此会话，请等待当前回复结束后再发送。';
  if (/desktop_outcome_unknown|desktop_connection_lost/.test(value)) return '电脑连接中断，操作结果待确认。请先查看聊天最新记录，避免重复发送。';
  if (/desktop_unavailable|desktop_read_timeout|no-client-found/.test(value)) return '暂时无法连接该聊天的 Codex 桌面，请在电脑端打开此聊天后重试。';
  if (/desktop_settings_not_applied/.test(value)) return '电脑未应用此次权限设置，请刷新后重试。';
  const message = value.split(/\r?\n/).filter(line => !/^\(node:\d+\).*Warning:|^\(Use .+--trace-warnings/.test(line.trim())).join('\n').trim();
  if (/thread not loaded/i.test(message)) return '会话尚未加载，请刷新后重试。';
  if (/no rollout|thread.*not found|unknown.*thread/i.test(message)) return '本机会话尚未保存或已不存在，请重新打开聊天后重试。';
  if (/provider_profile_not_found/i.test(message)) return '本机 Codex 配置尚未就绪，请重新连接。';
  if (/ENOENT|spawn.*failed/i.test(message)) return '无法启动本机 Codex，请检查安装路径。';
  if (/timeout|timed out/i.test(message)) return '连接本机 Codex 超时，请稍后重试。';
  return /[\u4e00-\u9fff]/u.test(message) ? message : '发送失败，请稍后重试。';
}
