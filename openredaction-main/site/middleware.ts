import { NextRequest, NextResponse } from 'next/server';

/**
 * 이 컴퓨터 밖에서 오는 요청을 막는 문지기.
 *
 *  1) 주소(Host)가 localhost·127.0.0.1·[::1]이 아니면 거절한다.
 *     - 다른 기기가 사무실 네트워크로 들어오는 것을 막는다. (실행 스크립트도 127.0.0.1에만 서버를 연다)
 *     - 바깥 사이트가 주소를 속여 이 프로그램을 부르는 수법(DNS 리바인딩)을 막는다.
 *  2) 다른 사이트의 화면에서 이 프로그램의 기능(API)을 몰래 부르는 요청을 거절한다.
 *  3) 작업 화면(/legal-pro)과 그 기능(/api/legal-pro) 말고는 아무 주소도 열지 않는다.
 */
const LOOPBACK_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

function deny(status: number, message: string): NextResponse {
  return new NextResponse(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }
  });
}

export function middleware(request: NextRequest) {
  const host = request.headers.get('host') ?? '';
  if (!LOOPBACK_HOST.test(host)) {
    return deny(403, '실로마스킹은 이 컴퓨터 안에서만 열립니다.');
  }

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith('/api/');

  // 다른 출처에서 온 요청: 화면을 여는 것(링크로 들어오기)은 두고, 기능 호출은 막는다
  const origin = request.headers.get('origin');
  if (origin) {
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).host.toLowerCase() === host.toLowerCase();
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin && (isApi || request.method !== 'GET')) {
      return deny(403, '다른 사이트에서 온 요청은 받지 않습니다.');
    }
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  if (isApi && fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return deny(403, '다른 사이트에서 온 요청은 받지 않습니다.');
  }

  if (pathname === '/') {
    return NextResponse.redirect(new URL('/legal-pro', request.url));
  }
  if (
    pathname === '/legal-pro' ||
    pathname.startsWith('/legal-pro/') ||
    pathname.startsWith('/api/legal-pro/') ||
    pathname.startsWith('/_next/') ||
    pathname === '/icon.png' ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }
  return deny(404, '없는 주소입니다.');
}

export const config = {
  matcher: '/:path*'
};
