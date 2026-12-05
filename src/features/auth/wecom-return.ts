const intentKey = 'srvf:wecom:intent';
const callbackOrigin = 'https://open.weixin.qq.com';
const callbackPage = '/connect/oauth2/authorize';
type Purpose = 'login' | 'bind';
type Callback = { purpose: Purpose; code: string; state: string };
let pending: Callback | undefined;

export function openWecom(url: string, purpose: Purpose): void {
  const target = new URL(url);
  const state = target.searchParams.get('state');
  if (
    target.origin !== callbackOrigin ||
    target.pathname !== callbackPage ||
    target.username ||
    target.password ||
    !state ||
    !/^[a-f0-9]{64}$/.test(state)
  )
    throw new Error('授权链接无效');
  sessionStorage.setItem(intentKey, JSON.stringify({ purpose, state }));
  location.assign(target.href);
}

// The exact edge callback redirects to the H5 entry with this marker.
// Erase code and state before bootstrapping the app, then hold them in memory only.
export function captureWecomReturn(): void {
  if (!__H5__) return;
  const url = new URL(location.href);
  const prefix = '#/wecom-return?';
  if (!url.hash.startsWith(prefix)) return;
  const params = new URLSearchParams(url.hash.slice(prefix.length));
  const allCodes = params.getAll('code');
  const allStates = params.getAll('state');
  history.replaceState(history.state, '', url.pathname + '#/wecom-return');
  try {
    const raw = sessionStorage.getItem(intentKey);
    sessionStorage.removeItem(intentKey);
    if (!raw || allCodes.length !== 1 || allStates.length !== 1) return;
    const intent = JSON.parse(raw) as { purpose?: unknown; state?: unknown };
    const [code] = allCodes;
    const [state] = allStates;
    if (
      (intent.purpose !== 'login' && intent.purpose !== 'bind') ||
      !code ||
      code.length > 512 ||
      intent.state !== state ||
      !/^[a-f0-9]{64}$/.test(state)
    )
      return;
    pending = { purpose: intent.purpose, code, state };
  } catch {
    // An unavailable tab or blocked storage requires a fresh authorization.
  }
}

export function takeWecomReturn(): Callback | undefined {
  const result = pending;
  pending = undefined;
  return result;
}
