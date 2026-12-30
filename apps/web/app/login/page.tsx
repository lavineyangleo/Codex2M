import { OwnerSetup } from '@/components/owner-首次设置-v94';
import { needsOwnerSetup } from '@/lib/server/owner-account-首次账号-v94';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { BrandLogo } from '@/components/brand-品牌标识-v2';
import { getWebAuthConfig, isAuthenticatedCookie } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

function resolveErrorMessage(error: string | undefined) {
  if (error === 'rate') return '登录尝试较多，请 1 分钟后再试。';
  if (error === 'invalid') {
    return '账号或密码错误。';
  }
  if (error === 'config') {
    return '服务端还没有配置 Web 登录账号密码。';
  }
  return null;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const setup = needsOwnerSetup();
  const params = await searchParams;
  const next = typeof params.next === 'string' && (params.next.startsWith('/knowledge-base/read?') || /^\/k\/[a-f0-9]{20}$/.test(params.next)) ? params.next : '/sessions';
  const config = getWebAuthConfig();
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(config.cookieName)?.value;
  const authenticated = await isAuthenticatedCookie(sessionCookie);

  if (authenticated) {
    redirect(next);
  }

  const errorValue = params.error;
  const error = Array.isArray(errorValue) ? errorValue[0] : errorValue;
  const errorMessage = resolveErrorMessage(error);

  return (
    <section className="auth-shell">
      <article className="auth-card">
        <div className="auth-copy">
          <BrandLogo size={88} />
          <h1>{setup ? '设置 Codex2M 账号' : '登录 Codex2M'}</h1>
          <p>{setup ? '首次使用，请设置你的用户名和密码。' : '登录后，继续这台电脑上的 Codex 对话。'}</p>
        </div>

        {!setup && !config.enabled ? (
          <div className="auth-alert auth-alert-danger">
            <strong>未完成配置</strong>
            <p>请先在服务端设置 `CODEXBRIDGE_WEB_USERNAME` 和 `CODEXBRIDGE_WEB_PASSWORD`。</p>
          </div>
        ) : null}

        {!setup && errorMessage ? (
          <div className="auth-alert auth-alert-danger">
            <strong>登录失败</strong>
            <p>{errorMessage}</p>
          </div>
        ) : null}

        {setup ? <OwnerSetup /> : <LoginForm disabled={!config.enabled} next={next} />}

        <div className="auth-hint">
          <p>手机也可以使用电脑提供的二维码或连接码配对。</p>
          <a href="/pair">使用连接码连接</a>
        </div>
      </article>
    </section>
  );
}
