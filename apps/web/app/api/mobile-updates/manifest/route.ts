import { mobileUpdateResponse } from '@/lib/server/mobile-updates-安卓更新-v1';
export const runtime = 'nodejs';
export function GET(request: Request) { return mobileUpdateResponse(request, 'manifest'); }
