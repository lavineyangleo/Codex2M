'use client';

import { clearLibraryIndex } from '@/lib/knowledge-index-目录缓存-v266';

export function LogoutForm() {
  return (
    <form action="/api/auth/logout" method="post" onSubmit={clearLibraryIndex}>
      <button className="logout-button" type="submit">退出登录</button>
    </form>
  );
}
