import { fail } from '../../shared/errors';
import type { WireResponse } from '../wire/core';

// Bearer endpoints omit credentials unless that exact operation also uses a WeCom nonce.
export async function request(path: string, init: RequestInit): Promise<WireResponse> {
  const url = new URL(path, location.origin);
  if (
    !isSecureContext ||
    url.protocol !== 'https:' ||
    url.origin !== location.origin ||
    !path.startsWith('/api/') ||
    url.pathname !== path.split('?')[0]
  )
    throw fail('not-configured', '队员端需要同源 HTTPS');
  const cookiePost =
    init.method === 'POST' &&
    /^\/api\/auth\/v1\/(h5\/(login|refresh|logout|login-wecom)|login-wecom\/authorize|wecom-bind\/authorize)$/.test(
      url.pathname,
    );
  const cookiePut = init.method === 'PUT' && url.pathname === '/api/app/v1/me/wecom';
  const cookieAction = cookiePost || cookiePut;
  const passwordProof = init.method === 'POST' && url.pathname === '/api/auth/v1/step-up/password';
  const passwordRecovery =
    init.method === 'POST' &&
    (path === '/api/auth/v1/password-reset' || path === '/api/auth/v1/password-reset/send-code');
  if (
    !cookieAction &&
    !passwordProof &&
    !passwordRecovery &&
    !url.pathname.startsWith('/api/app/v1/')
  )
    throw fail('not-configured', '接口未接通');
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      credentials: cookieAction ? 'same-origin' : 'omit',
    });
  } catch {
    throw fail(
      init.method === 'GET' ? 'network' : 'result-unknown',
      '未收到服务回执，请重新核对状态',
    );
  }
  const contentType = response.headers.get('Content-Type') ?? '';
  const accept = new Headers(init.headers).get('Accept')?.toLowerCase() ?? '';
  if (accept.startsWith('image/svg+xml')) {
    if (!contentType.toLowerCase().startsWith('image/svg+xml'))
      throw fail(
        init.method === 'GET' ? 'contract-mismatch' : 'result-unknown',
        '二维码图像响应无效',
      );
    return { status: response.status, contentType, body: await response.text() };
  }
  if (!contentType.toLowerCase().startsWith('application/json'))
    throw fail('contract-mismatch', '队员接口未返回 JSON');
  try {
    return { status: response.status, contentType, body: await response.json() };
  } catch {
    throw fail(
      init.method === 'GET' ? 'contract-mismatch' : 'result-unknown',
      '响应正文不完整，请查回原操作',
    );
  }
}
