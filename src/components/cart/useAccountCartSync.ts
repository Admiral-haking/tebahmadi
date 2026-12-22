'use client';

import { useCallback, useEffect, useRef, useState, type Dispatch } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/auth/auth-context';
import { cartReducer, defaultCartState, type CartAction } from '@/features/cart/cart-reducer';
import { withoutCartAddress, type AccountCart, type AccountCartAction } from '@/features/cart/account-cart';
import type { CartState } from '@/features/cart/cart-domain';

export type ProviderCartAction = CartAction | { type: 'REPLACE_STATE'; state: CartState };
export function providerCartReducer(state: CartState, action: ProviderCartAction): CartState {
  return action.type === 'REPLACE_STATE' ? action.state : cartReducer(state, action);
}

type Reply = { owner: string; cart: AccountCart; revision: number };
type Pending = { id: string; action: AccountCartAction; revision?: number; uncertain?: boolean };
type Session = {
  owner: string; revision: number | null; queue: Pending[]; running: boolean;
  guestId?: string; timer?: ReturnType<typeof setTimeout>;
};
const GUEST_ID_KEY = 'app:cart:guest-id:v1';
let temporaryGuestId: string | undefined;

function operationId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function guestId() {
  try {
    const old = localStorage.getItem(GUEST_ID_KEY);
    if (old && /^[a-f\d-]{36}$/i.test(old)) return old;
    const id = operationId();
    localStorage.setItem(GUEST_ID_KEY, id);
    return id;
  } catch { return temporaryGuestId ??= operationId(); }
}

async function request(owner: string, pending?: Pending): Promise<{ status: number; data: Reply }> {
  const response = await fetch('/api/account/cart', {
    method: pending ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin',
    headers: { 'x-cart-owner': owner, ...(pending ? { 'content-type': 'application/json' } : {}) },
    ...(pending ? { body: JSON.stringify({ id: pending.id, revision: pending.revision, action: pending.action }) } : {}),
  });
  const data = await response.json();
  if ((response.ok || response.status === 409 || response.status === 422) && data.owner !== owner)
    throw Error('account_mismatch');
  return { status: response.status, data };
}

export function useAccountCartSync(
  state: CartState, dispatch: Dispatch<ProviderCartAction>, hydrated: boolean,
  persistent: boolean, storageKey: string, updatedKey: string,
) {
  const { user, status, refresh } = useAuth();
  const owner = user?.id ?? user?._id ?? null;
  const authRef = useRef({ owner, status });
  authRef.current = { owner, status };
  const current = useRef<Session | null>(null);
  const early = useRef<{ owner: string; base: CartState; actions: Pending[] } | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [guestWritable, setGuestWritable] = useState(true);

  const showServerCart = useCallback((session: Session, cart: AccountCart) => {
    if (current.current !== session) return;
    let next: CartState = { ...cart, address: stateRef.current.address ?? null };
    for (const item of session.queue) {
      if (item.action.type === 'MERGE_GUEST') continue;
      next = cartReducer(next, item.action);
    }
    if (JSON.stringify(next) !== JSON.stringify(stateRef.current)) {
      stateRef.current = next;
      dispatch({ type: 'REPLACE_STATE', state: next });
    }
  }, [dispatch]);

  const drain = useCallback(async function run(session: Session) {
    if (current.current !== session || session.running) return;
    session.running = true;
    try {
      if (session.revision === null) {
        const result = await request(session.owner);
        if (current.current !== session) return;
        if (result.status !== 200) { if (result.status === 401) void refresh(); throw Error('load_failed'); }
        session.revision = result.data.revision;
        if (!session.queue.some(item => item.action.type === 'MERGE_GUEST')) showServerCart(session, result.data.cart);
      }
      while (current.current === session && session.queue.length) {
        const item = session.queue[0];
        item.revision ??= session.revision;
        let result: Awaited<ReturnType<typeof request>>;
        try { result = await request(session.owner, item); }
        catch (error) { item.uncertain = true; throw error; }
        if (current.current !== session) return;
        if (result.status === 401) { void refresh(); throw Error('unauthorized'); }
        if (result.status === 409) {
          session.revision = result.data.revision;
          if (item.uncertain && item.action.type !== 'MERGE_GUEST') {
            // An old receipt may have been evicted. Never replay an ambiguous addition.
            session.queue.shift();
            toast.error('وضعیت یک تغییر سبد نامشخص است. سبد را بررسی و دوباره تلاش کنید.');
            showServerCart(session, result.data.cart);
            continue;
          }
          item.revision = result.data.revision;
          continue;
        }
        if (result.status === 422 || result.status === 400) {
          session.queue.shift();
          toast.error('تغییر سبد ذخیره نشد. تعداد کالاها را بررسی کنید.');
          if (result.status === 422) {
            session.revision = result.data.revision;
            showServerCart(session, result.data.cart);
          } else session.revision = null;
          if (session.revision === null) throw Error('reload_required');
          continue;
        }
        if (result.status !== 200) { item.uncertain = true; throw Error('save_failed'); }
        session.revision = result.data.revision;
        session.queue.shift();
        if (item.action.type === 'MERGE_GUEST') {
          try {
            if (localStorage.getItem(GUEST_ID_KEY) === session.guestId) {
              localStorage.removeItem(storageKey);
              localStorage.removeItem(GUEST_ID_KEY);
              localStorage.removeItem(updatedKey);
            }
          } catch { /* Storage may be unavailable. */ }
        }
        showServerCart(session, result.data.cart);
      }
    } catch {
      if (current.current === session && !session.timer) {
        session.timer = setTimeout(() => { session.timer = undefined; void run(session); }, 5000);
      }
    } finally { session.running = false; }
  }, [refresh, showServerCart, storageKey, updatedKey]);

  useEffect(() => {
    if (!hydrated || !persistent || status === 'idle' || status === 'loading') return;
    const previous = current.current;
    if (previous?.owner === owner) return;
    if (previous?.timer) clearTimeout(previous.timer);
    current.current = null;
    if (!owner) {
      early.current = null;
      if (previous) {
        localStorage.removeItem(storageKey);
        localStorage.removeItem(GUEST_ID_KEY);
        localStorage.removeItem(updatedKey);
        dispatch({ type: 'REPLACE_STATE', state: { ...defaultCartState } });
        setGuestWritable(true);
      }
      return;
    }
    setGuestWritable(false);
    const session: Session = { owner, revision: null, queue: [], running: false };
    current.current = session;
    if (previous) {
      dispatch({ type: 'REPLACE_STATE', state: { ...defaultCartState } });
    } else {
      const guest = withoutCartAddress(early.current?.owner === owner ? early.current.base : stateRef.current);
      if (guest.lines.length || guest.savedLines.length || guest.offerCode) {
        session.guestId = guestId();
        session.queue.push({ id: operationId(), action: { type: 'MERGE_GUEST', guestId: session.guestId, cart: guest } });
      }
    }
    if (early.current?.owner === owner) session.queue.push(...early.current.actions);
    early.current = null;
    void drain(session);
  }, [hydrated, persistent, status, owner, dispatch, drain, storageKey, updatedKey]);

  useEffect(() => {
    if (!hydrated) return;
    // Remove addresses left by the older browser-only cart, including for signed-in users.
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && 'address' in parsed) {
        delete parsed.address;
        localStorage.setItem(storageKey, JSON.stringify(parsed));
      }
    } catch { /* Storage may be unavailable. */ }
  }, [hydrated, storageKey]);

  useEffect(() => {
    if (!hydrated || !guestWritable || status !== 'unauthenticated' || current.current) return;
    try {
      const { campaignSelection: _selection, ...guest } = withoutCartAddress(state);
      void _selection;
      const serialized = JSON.stringify(guest);
      if (localStorage.getItem(storageKey) !== serialized) {
        localStorage.setItem(storageKey, serialized);
        localStorage.setItem(updatedKey, String(Date.now()));
        // A new guest cart receives a fresh import identity after a previous import.
        if (!localStorage.getItem(GUEST_ID_KEY) && (state.lines.length || state.savedLines.length || state.offerCode)) guestId();
      }
    } catch { /* Storage may be disabled. Checkout still works in memory. */ }
  }, [state, hydrated, guestWritable, status, storageKey, updatedKey]);

  useEffect(() => {
    const resume = () => {
      const session = current.current;
      if (!session || session.running) return;
      if (session.timer) { clearTimeout(session.timer); session.timer = undefined; }
      if (!session.queue.length) session.revision = null;
      void drain(session);
    };
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    return () => { window.removeEventListener('online', resume); window.removeEventListener('focus', resume); };
  }, [drain]);

  useEffect(() => () => {
    if (current.current?.timer) clearTimeout(current.current.timer);
    current.current = null;
  }, []);

  const dispatchCart = useCallback((action: CartAction) => {
    const before = stateRef.current;
    const next = cartReducer(before, action);
    if (JSON.stringify(next) === JSON.stringify(stateRef.current)) return;
    stateRef.current = next;
    dispatch(action);
    const session = current.current;
    if (action.type === 'SET_ADDRESS' || !owner) return;
    if (!session || session.owner !== owner) {
      if (early.current?.owner !== owner) early.current = { owner, base: before, actions: [] };
      early.current.actions.push({ id: operationId(), action });
      return;
    }
    session.queue.push({ id: operationId(), action });
    void drain(session);
  }, [dispatch, owner, drain]);

  const flush = useCallback(async () => {
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      const auth = authRef.current;
      if (auth.status === 'unauthenticated') return true;
      const session = current.current;
      if (auth.status === 'authenticated' && session?.owner === auth.owner) {
        if (session.revision !== null && !session.running && !session.queue.length) return true;
        if (!session.running && !session.timer) void drain(session);
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return false;
  }, [drain]);

  // Avoid displaying a previous account's cart during an identity transition.
  const hidePrevious = !!current.current && status !== 'loading' && current.current.owner !== owner;
  return { dispatchCart, hidePrevious, flush };
}
