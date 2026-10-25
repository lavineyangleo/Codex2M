import { webApkUpdateResponse } from '@/lib/server/web-apk-updates-网页更新-v1';
export const runtime = 'nodejs';
export function GET(request: Request) { return webApkUpdateResponse(request, 'manifest'); }
