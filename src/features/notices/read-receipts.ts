import { reactive } from 'vue';
import type { useAuth } from '../auth/store';

type Receipts = Map<string, 'pending' | 'confirmed'>;
// Keep a receipt across navigation and token refresh. A new login starts a new auth epoch.
const byAuth = new WeakMap<ReturnType<typeof useAuth>, { epoch: number; receipts: Receipts }>();

export function noticeReadReceipts(auth: ReturnType<typeof useAuth>) {
  const previous = byAuth.get(auth);
  if (previous?.epoch === auth.epoch) return previous.receipts;

  const receipts = reactive<Receipts>(new Map());
  byAuth.set(auth, { epoch: auth.epoch, receipts });
  return receipts;
}
