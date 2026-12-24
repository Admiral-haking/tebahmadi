'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/auth/auth-context';
import { FAVORITE_LIMIT, isFavoriteId, isFavoriteIds, mergeFavoriteIds } from './favorites';

const KEY = 'app:guest:favorites:v1';
const TRANSFER_KEY = 'app:guest:favorites:transfer:v1';
type Context = { ids: string[]; ready: boolean; busy: boolean; error: boolean; pendingGuest: boolean;
  enable: () => void; toggle: (id: string) => void; retry: () => void; discardGuest: () => void };
const FavoritesContext = createContext<Context | null>(null);

function guestFavorites() {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return isFavoriteIds(parsed) ? parsed : [];
  } catch { return []; }
}
function saveGuest(ids: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* Storage may be unavailable. */ }
}
function discardGuestFavorites() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(TRANSFER_KEY); } catch { /* Storage may be unavailable. */ }
}
async function accountRequest(owner: string, mutation?: unknown) {
  const res = await fetch('/api/favorites', { method: mutation ? 'POST' : 'GET', cache: 'no-store',
    headers: { 'x-favorites-owner': owner, ...(mutation ? { 'Content-Type': 'application/json' } : {}) },
    ...(mutation ? { body: JSON.stringify(mutation) } : {}) });
  if (!res.ok) throw Error(res.status === 409 ? 'limit' : 'unavailable');
  const data = await res.json();
  if (data.owner !== owner || !isFavoriteIds(data.ids)) throw Error('unavailable');
  return data.ids as string[];
}

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const owner = user?.id ?? user?._id ?? null;
  const [enabled, setEnabled] = useState(false), [ids, setIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [pendingGuest, setPendingGuest] = useState(false);
  const [reload, setReload] = useState(0);
  const generation = useRef(0), pending = useRef(false);
  const enable = useCallback(() => setEnabled(true), []);
  const retry = useCallback(() => setReload(n => n + 1), []);

  useEffect(() => {
    if (!enabled || status === 'idle' || status === 'loading') return;
    const current = ++generation.current;
    pending.current = false; setBusy(false); setReady(false); setLoadedFor(null); setError(false); setPendingGuest(false); setIds([]);
    if (!owner || status !== 'authenticated') { setIds(guestFavorites()); setLoadedFor('guest'); setReady(true); return; }
    void (async () => {
      try {
        let values = await accountRequest(owner);
        if (generation.current !== current) return;
        const guest = guestFavorites();
        if (guest.length) {
          try {
            const transferOwner = localStorage.getItem(TRANSFER_KEY);
            if (transferOwner && transferOwner !== owner) throw Error('other_account');
            // Bind an uncertain transfer to its original account before sending it.
            localStorage.setItem(TRANSFER_KEY, owner);
            values = await accountRequest(owner, { type: 'merge', ids: guest });
            if (generation.current === current && JSON.stringify(guestFavorites()) === JSON.stringify(guest)) discardGuestFavorites();
          } catch (err) {
            if (generation.current === current) {
              setError(true); setPendingGuest(true);
              toast.error((err as Error).message === 'limit' ? 'ظرفیت علاقه‌مندی‌ها تکمیل است. پس از حذف چند مورد دوباره تلاش کنید.' : 'انتقال علاقه‌مندی‌ها انجام نشد.');
            }
          }
        }
        if (generation.current === current) { setIds(values); setLoadedFor(owner); setReady(true); }
      } catch { if (generation.current === current) { setError(true); setLoadedFor(owner); setReady(true); } }
    })();
    return () => { if (generation.current === current) generation.current++; };
  }, [enabled, owner, status, reload]);

  useEffect(() => {
    if (!enabled) return;
    const storage = (event: StorageEvent) => { if (!owner && event.key === KEY) setIds(guestFavorites()); };
    const focus = () => { if (owner && !pending.current) retry(); };
    window.addEventListener('storage', storage); window.addEventListener('focus', focus);
    return () => { window.removeEventListener('storage', storage); window.removeEventListener('focus', focus); };
  }, [enabled, owner, retry]);

  const toggle = useCallback((id: string) => {
    const scope = status === 'authenticated' && owner ? owner : 'guest';
    if (!isFavoriteId(id) || !ready || loadedFor !== scope || pending.current || status === 'loading' || status === 'idle') return;
    if (error && owner && !ids.length) { toast.error('دریافت علاقه‌مندی‌ها انجام نشد.'); retry(); return; }
    const on = !ids.includes(id);
    if (on && ids.length >= FAVORITE_LIMIT) { toast.error('ظرفیت علاقه‌مندی‌ها تکمیل است.'); return; }
    if (!owner || status !== 'authenticated') {
      const next = on ? mergeFavoriteIds(ids, [id]) : ids.filter(value => value !== id);
      saveGuest(next); setIds(next); return;
    }
    const current = generation.current;
    pending.current = true; setBusy(true);
    void accountRequest(owner, { type: 'set', id, enabled: on }).then(next => {
      if (generation.current === current) setIds(next);
    }).catch(() => {
      if (generation.current === current) { toast.error('تغییر علاقه‌مندی ذخیره نشد.'); retry(); }
    }).finally(() => {
      if (generation.current === current) { pending.current = false; setBusy(false); }
    });
  }, [ids, ready, loadedFor, error, owner, status, retry]);

  const checking = status === 'loading' || status === 'idle';
  const visible = !checking && ready && loadedFor === (status === 'authenticated' && owner ? owner : 'guest');
  const discardGuest = useCallback(() => {
    discardGuestFavorites(); setPendingGuest(false); setError(false);
  }, []);
  return <FavoritesContext.Provider value={{ ids: visible ? ids : [], ready: visible,
    busy, error, pendingGuest, enable, toggle, retry, discardGuest }}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  const value = useContext(FavoritesContext);
  useEffect(() => { value?.enable(); }, [value?.enable]);
  return value;
}
