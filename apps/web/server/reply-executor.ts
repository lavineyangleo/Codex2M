import { createWebRuntime, resolveWebNativeProfileId } from './runtime-运行初始化-v1';
import {
  clearWebQueryCaches,
  getWebCodexThreadRecentMessages,
  type WebCodexThreadMessage,
} from '../lib/server/queries';
import { clearRuntimeJsonCache } from '../lib/server/runtime';
import { resolveWebThreadId } from '../lib/server/thread-lifecycle-会话生命周期-v1';
import { updateNativeThreadTitle } from './thread-title-原生命名-v1';
import { observeNativeActivity } from './reply-activity-工具进度-v1';
import type { ThreadActivity } from '../lib/thread-activity-处理状态-v1';
import { replyThroughDesktop } from './desktop/reply-owner-桌面续聊-v54';

type CoordinatorResponseLike = {
  messages?: Array<{ text?: string | null }> | null;
  meta?: {
    codexTurn?: {
      outputState?: string | null;
      errorMessage?: string | null;
    } | null;
  } | null;
  session?: {
    codexThreadId?: string | null;
  } | null;
};

export type WebReplyExecutionResult = {
  bridgeSessionId: string;
  outputText: string;
  threadId: string;
  items: WebCodexThreadMessage[];
  hasMore: boolean;
};

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function sanitizeCommentaryText(value: unknown): string {
  const normalized = normalizeText(value);
  if (!normalized) {
    return '';
  }
  return normalized
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) {
        return false;
      }
      if (/^<.*>$/u.test(line)) {
        return false;
      }
      if (/^(the user\b|user\b|i should\b|i need to\b|need to\b|let me\b|we need to\b|we should\b|thinking\b|analysis\b)/iu.test(line)) {
        return false;
      }
      return true;
    })
    .join('\n')
    .trim();
}


function extractResponseText(response: {
  messages?: Array<{ text?: string | null }> | null;
} | null | undefined): string {
  if (!Array.isArray(response?.messages)) {
    return '';
  }
  return response.messages
    .map((message) => normalizeText(message?.text))
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

export async function executeWebThreadReply({
  onActivity = null,
  onApprovalRequest = null,
  onAssistantText = null,
  onCommentaryText = null,
  onTurnStarted = null,
  repoRoot,
  stateDir,
  text,
  threadId,
}: {
  onActivity?: ((activity: ThreadActivity) => void) | null;
  onApprovalRequest?: ((request: { requestId?: string | null }) => Promise<void> | void) | null;
  onAssistantText?: ((text: string) => Promise<void> | void) | null;
  onCommentaryText?: ((text: string) => Promise<void> | void) | null;
  onTurnStarted?: ((meta: {
    bridgeSessionId: string;
    providerProfileId: string;
    threadId: string | null;
    turnId: string | null;
  }) => Promise<void> | void) | null;
  repoRoot: string;
  stateDir: string;
  text: string;
  threadId: string;
}): Promise<WebReplyExecutionResult> {
  threadId = resolveWebThreadId(threadId);
  const desktopReply = await replyThroughDesktop({ threadId, text, repoRoot, stateDir, onActivity, onApprovalRequest, onAssistantText, onCommentaryText, onTurnStarted });
  if (desktopReply) return desktopReply;
  const runtime = createWebRuntime({ repoRoot, stateDir });
  let activityObserver: ReturnType<typeof observeNativeActivity> | undefined;

  try {
    const providerProfileId = resolveWebNativeProfileId(runtime, threadId);
    const profile = runtime.repositories.providerProfiles.getById(providerProfileId)!;
    const provider = runtime.registry.getProvider(profile.providerKind) as {
      resumeThread?: (args: { providerProfile: typeof profile; threadId: string }) => Promise<unknown>;
      getClient?: (profileId: string) => Parameters<typeof observeNativeActivity>[0];
    };
    // Each web request owns a new app-server process. Reading stored metadata does
    // not load the thread for turn/start; explicitly resume it in this process.
    const resumed = await provider.resumeThread?.({ providerProfile: profile, threadId }) as {
      sandbox?: { type?: string }; approvalPolicy?: unknown; approvalsReviewer?: string;
    } | undefined;
    activityObserver = observeNativeActivity(provider.getClient?.(providerProfileId), threadId, activity => onActivity?.(activity));
    const scopeRef = {
      platform: 'web',
      externalScopeId: `codex-thread:${threadId}`,
    };
    const session = await runtime.services.bridgeSessions.bindScopeToProviderThread(
      scopeRef,
      { providerProfileId, codexThreadId: threadId },
    );

    // The resumed native thread is authoritative, including saved selections for
    // unopened chats. Custom mode suppresses bridge policy overrides, retaining
    // the exact native sandbox roots/profile instead of replacing it with a preset.
    runtime.services.bridgeSessions.upsertSessionSettings(session.id, {
      permissionsMode: 'custom', accessPreset: null,
      approvalPolicy: typeof resumed?.approvalPolicy === 'string' ? resumed.approvalPolicy : null,
      sandboxMode: ({ readOnly: 'read-only', workspaceWrite: 'workspace-write', dangerFullAccess: 'danger-full-access' } as Record<string, string>)[resumed?.sandbox?.type ?? ''] ?? null,
      approvalsReviewer: resumed?.approvalsReviewer === 'auto_review' ? 'auto_review' : 'user',
    });

    let lastAssistantText = '';
    let lastCommentaryText = '';
    const response = await runtime.services.bridgeCoordinator.handleInboundEvent({
      platform: scopeRef.platform,
      externalScopeId: scopeRef.externalScopeId,
      text,
      cwd: session.cwd ?? null,
      locale: 'zh-CN',
      metadata: {
        codexbridge: {
          overrideBridgeSessionId: session.id,
        },
      },
    }, {
      onApprovalRequest: async (request: { requestId?: string | null }) => {
        activityObserver?.approval();
        if (typeof onApprovalRequest === 'function') {
          await onApprovalRequest(request);
        }
      },
      onProgress: async (progress) => {
        if (progress?.outputKind === 'commentary') {
          const commentaryText = sanitizeCommentaryText(progress.text);
          if (!commentaryText || commentaryText === lastCommentaryText) {
            return;
          }
          lastCommentaryText = commentaryText;
          if (typeof onCommentaryText === 'function') {
            await onCommentaryText(commentaryText);
          }
          return;
        }
        if (progress?.outputKind !== 'final_answer') {
          return;
        }
        const nextText = normalizeText(progress.text);
        if (!nextText || nextText === lastAssistantText) {
          return;
        }
        lastAssistantText = nextText;
        if (typeof onAssistantText === 'function') {
          await onAssistantText(nextText);
        }
      },
      onTurnStarted: async (meta: {
        bridgeSessionId: string;
        providerProfileId: string;
        threadId: string | null;
        turnId: string | null;
      }) => {
        activityObserver?.start(meta.turnId);
        if (typeof onTurnStarted === 'function') {
          await onTurnStarted(meta);
        }
      },
    });

    const typedResponse = response as CoordinatorResponseLike;
    const outputState = normalizeText(typedResponse.meta?.codexTurn?.outputState);
    const codexErrorMessage = normalizeText(typedResponse.meta?.codexTurn?.errorMessage);
    const responseText = extractResponseText(typedResponse) || lastAssistantText;
    if (
      outputState === 'stale_session'
      || outputState === 'provider_error'
      || (!responseText && codexErrorMessage)
    ) {
      throw new Error(codexErrorMessage || 'reply_failed');
    }

    const reboundThreadId =
      normalizeText(typedResponse.session?.codexThreadId)
      || threadId;

    try {
      await updateNativeThreadTitle({ runtime, stateDir, threadId: reboundThreadId, mode: 'ensure' });
    } catch (error) {
      // A title update must never convert a successful chat reply into a failed send.
      console.warn('Automatic thread title update failed:', error instanceof Error ? error.message : String(error));
    }

    clearWebQueryCaches();
    clearRuntimeJsonCache();
    const recent = await getWebCodexThreadRecentMessages(reboundThreadId, 8);

    return {
      bridgeSessionId: session.id,
      outputText: responseText,
      threadId: reboundThreadId,
      items: recent.items,
      hasMore: recent.hasMore,
    };
  } finally {
    activityObserver?.close();
    await Promise.allSettled(
      runtime.registry.listProviders<any>().map((plugin) => plugin?.stop?.()),
    );
  }
}
