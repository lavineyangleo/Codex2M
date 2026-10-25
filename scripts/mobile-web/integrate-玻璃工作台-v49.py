"""One-time integration of the reviewed composer into the existing React workbench."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
pane = ROOT / 'apps/web/components/codex-sessions-shell.tsx'
text = pane.read_text(encoding='utf-8')
if 'useChatAttachments' in text:
    raise SystemExit('v49 is already integrated; edit the component in place.')
text = text.replace("'use client';", """'use client';
import { useChatAttachments } from './attachments-聊天附件-v49';
import { ChatSkills } from './skills-聊天检索-v49';
import { DesktopStatus } from './desktop-state-设备与权限-v49';""", 1)
home, thread = text.split('export function CodexThreadPane(', 1)
home = home.replace('  const launchReasoningEffort = draftThread?.reasoningEffort ?? preferredLaunchReasoningEffort;', '  const launchReasoningEffort = draftThread?.reasoningEffort ?? preferredLaunchReasoningEffort;\n  const attachments = useChatAttachments({ cwd: launchCwd });')
home = home.replace('    if (!text) {\n      composerInputRef.current?.focus();', '    if (!text && !attachments.hasFiles) {\n      composerInputRef.current?.focus();')
home = home.replace('    try {\n      const result = await createThread({', '    try {\n      const preparedText = await attachments.prepare(text);\n      const result = await createThread({')
home = home.replace('permissionsMode: launchPermissionsMode,', "permissionsMode: 'custom',")
home = home.replace('rememberPendingThreadDraft(result.threadId, text);', 'rememberPendingThreadDraft(result.threadId, preparedText);\n      attachments.clear();')
home = home.replace('disabled={launching || composerText.trim().length === 0}', 'disabled={launching || attachments.uploading || (!composerText.trim() && !attachments.hasFiles)}')
home = home.replace('      <textarea', '      {attachments.chips}\n      <textarea', 1)
home = home.replace('      <div className="workspace-composer-controls">', '      <ChatSkills input={composerInputRef} value={composerText} onChange={setComposerText} cwd={launchCwd} />\n      <div className="workspace-composer-controls">', 1)
home, count = re.subn(r'        <div className="workspace-composer-mode" ref=\{permissionsMenuRef\}>.*?\n        <ModelPicker', '        {attachments.button}\n        <DesktopStatus permissionsOnly />\n        <ModelPicker', home, count=1, flags=re.S)
assert count == 1
thread = thread.replace('  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);', '  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);\n  const attachments = useChatAttachments({ threadId });', 1)
thread = thread.replace('    const text = rawText.trim();\n    if (!text) {\n      return;\n    }', '''    let text = rawText.trim();
    if (!text && !attachments.hasFiles) return;
    setSendingReply(true);
    try { text = await attachments.prepare(text); }
    catch (error) { setReplyError(error instanceof Error ? error.message : '附件上传失败'); setSendingReply(false); return; }
    attachments.clear();''', 1)
thread = thread.replace('disabled={sendingReply || !composerText.trim()}', 'disabled={sendingReply || attachments.uploading || (!composerText.trim() && !attachments.hasFiles)}')
thread = thread.replace('<ThreadConnectionState state={threadSync} onDetails={openDetails} />', '<DesktopStatus threadId={threadId} />')
thread = thread.replace('            <textarea', '            {attachments.chips}\n            <textarea', 1)
thread = thread.replace('            <div className="workspace-composer-controls">', '            <ChatSkills input={composerInputRef} value={composerText} onChange={setComposerText} threadId={threadId} />\n            <div className="workspace-composer-controls">', 1)
thread, count = re.subn(r'              <div className="workspace-composer-mode" ref=\{permissionsMenuRef\}>.*?\n              <ModelPicker', '              {attachments.button}\n              <DesktopStatus threadId={threadId} permissionsOnly />\n              <ModelPicker', thread, count=1, flags=re.S)
assert count == 1
text = home + 'export function CodexThreadPane(' + thread
text = text.replace('placeholder="描述任务，或提出一个问题…"', 'placeholder="描述你的想法，输入 @ 搜索 Skills…"').replace('placeholder="继续这个对话…"', 'placeholder="描述你的想法，输入 @ 搜索 Skills…"')
pane.write_text(text, encoding='utf-8')

sidebar = ROOT / 'apps/web/components/session-sidebar.tsx'
text = sidebar.read_text(encoding='utf-8')
text = text.replace("import { AppInstallButton } from '@/components/app-install-安装应用-v1';", "import { WorkbenchNavigation, WorkbenchFooter } from './sidebar-extras-侧栏模块-v49';")
text = text.replace('          {searchOpen ? (', '          <WorkbenchNavigation />\n          {searchOpen ? (', 1)
start = text.index('      <div className="workspace-sidebar-footer">')
end = text.index('      </div>', start) + len('      </div>')
text = text[:start] + '      <div className="workspace-sidebar-footer"><WorkbenchFooter /></div>' + text[end:]
sidebar.write_text(text, encoding='utf-8')
print('Integrated real composer and sidebar modules.')
