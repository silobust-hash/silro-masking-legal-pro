const path = require('path');

const corePkg = require(path.join(__dirname, '../packages/core/package.json'));
const sitePkg = require('./package.json');

const isDev = process.env.NODE_ENV !== 'production';

/**
 * 브라우저 보안 정책.
 * 화면이 이 프로그램(자기 자신) 말고는 어디에도 연결하지 못하게 한다 — 스크립트·그림·글꼴·전송 모두.
 * 가린 글이든 원문이든 화면에서 바깥으로 나갈 길이 없다는 것을 브라우저가 지켜 준다.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // 사용자 컴퓨터에서 설치할 때 글 다듬기 검사(lint) 때문에 만들기가 멈추지 않게 한다 (검사는 개발할 때 npm run lint로 한다)
  eslint: { ignoreDuringBuilds: true },
  env: {
    NEXT_PUBLIC_OPENREDACTION_VERSION: corePkg.version,
    NEXT_PUBLIC_SILRO_VERSION: sitePkg.version
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' }
        ]
      },
      {
        // 작업 내용이 브라우저·중간 저장소에 남지 않게 한다
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }]
      }
    ];
  },
  // Transpile the openredaction package to handle ESM chunks
  transpilePackages: ['openredaction'],
  webpack: (config, { isServer }) => {
    // Ignore Node.js modules that aren't available in the browser
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        'fs/promises': false,
        worker_threads: false,
        path: false,
        crypto: false
      };
    }

    return config;
  }
};

module.exports = nextConfig;
