'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  applyQuantityConstraints,
  STOREFRONT_SHIPPING_PAYMENT_METHOD,
  type CartAddress,
  type CartAttribution,
  type CartLine,
  type CartState,
  type Unit,
  isMongoObjectId,
  isStaleCartLine,
} from '@/features/cart/cart-domain';
import { reconcileCartAvailabilityAction } from '@/app/(public)/cart/actions';
import { toast } from 'sonner';
import { cartReducer, defaultCartState as defaultState, normalizeOfferCode } from '@/features/cart/cart-reducer';
export { cartReducer, moveLineToSaved, moveSavedLineToCart } from '@/features/cart/cart-reducer';
import { providerCartReducer, useAccountCartSync } from './useAccountCartSync';

export type {
  CartAddress,
  CartAttribution,
  CartLine,
  CartState,
  ShippingPaymentMethod,
  Unit,
} from '@/features/cart/cart-domain';

export const CART_STORAGE_KEY = 'app:cart:v1';
export const CART_UPDATED_AT_STORAGE_KEY = 'app:cart:updated-at:v1';
export const CART_RECOVERY_DISMISSED_UNTIL_STORAGE_KEY = 'app:cart:recovery-dismissed-until:v1';

function normalizeAttribution(value: unknown): CartAttribution | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const campaign = typeof record.campaign === 'string' ? record.campaign.trim().slice(0, 120) : undefined;
  const source = typeof record.source === 'string' ? record.source.trim().slice(0, 120) : undefined;
  const medium = typeof record.medium === 'string' ? record.medium.trim().slice(0, 120) : undefined;
  if (!campaign && !source && !medium) return undefined;
  return { campaign, source, medium };
}

type StoredCartState = {
  state: CartState;
  removedLegacyLines: number;
};

function readStoredState(requirePersistentIds: boolean): StoredCartState {
  if (typeof window === 'undefined') return { state: defaultState, removedLegacyLines: 0 };
  try {
    const stored = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!stored) return { state: defaultState, removedLegacyLines: 0 };
    const parsed = JSON.parse(stored) as CartState;
    const parsedLines = Array.isArray(parsed.lines)
      ? parsed.lines
          .map((line) => {
            try {
              return applyQuantityConstraints(line as CartLine);
            } catch {
              return null;
            }
          })
          .filter((line): line is CartLine => Boolean(line))
      : [];
    const parsedSavedLines = Array.isArray(parsed.savedLines)
      ? parsed.savedLines
          .map((line) => {
            try {
              return applyQuantityConstraints(line as CartLine);
            } catch {
              return null;
            }
          })
          .filter((line): line is CartLine => Boolean(line))
      : [];
    const lines = parsedLines.filter((line) => !isStaleCartLine(line, requirePersistentIds));
    const savedLines = parsedSavedLines.filter((line) => !isStaleCartLine(line, requirePersistentIds));

    const state: CartState = {
      lines,
      savedLines,
      offerCode: normalizeOfferCode(parsed.offerCode),
      transportId: parsed.transportId ?? null,
      address: null,
      shippingPaymentMethod: STOREFRONT_SHIPPING_PAYMENT_METHOD,
      attribution: normalizeAttribution(parsed.attribution),
    };
    return {
      state,
      removedLegacyLines: parsedLines.length - lines.length + parsedSavedLines.length - savedLines.length,
    };
  } catch (error) {
    console.warn('Failed to parse stored cart state', error);
    return { state: defaultState, removedLegacyLines: 0 };
  }
}

type CartContextValue = {
  state: CartState;
  lines: CartLine[];
  savedLines: CartLine[];
  totalLines: number;
  itemsCount: number;
  hasPerUnit: boolean;
  addLine: (line: CartLine) => void;
  updateQty: (variantId: string, qty: number) => void;
  updateRequestedQty: (variantId: string, requestedQty: number) => void;
  removeLine: (variantId: string) => void;
  saveForLater: (variantId: string) => void;
  moveSavedToCart: (variantId: string) => void;
  removeSavedLine: (variantId: string) => void;
  clear: () => void;
  flush: () => Promise<boolean>;
  setOfferCode: (code: string | null) => void;
  setTransportId: (transportId: string | null) => void;
  setAddress: (address: CartAddress | null) => void;
  setAttribution: (attribution: CartAttribution | undefined) => void;
  setCampaignSelection: (selection: CartState['campaignSelection']) => void;
  syncLineConstraints: (
    variantId: string,
    constraints: { minimumOrderQuantity?: number; maximumOrderQuantity?: number },
  ) => void;
};

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({
  children,
  requirePersistentIds = false,
}: {
  children: ReactNode;
  requirePersistentIds?: boolean;
}) {
  const [hydrated, setHydrated] = useState(false);
  const [restoredCart] = useState(() => readStoredState(requirePersistentIds));
  const [storedState, dispatch] = useReducer(providerCartReducer, restoredCart.state);
  const { dispatchCart, hidePrevious, flush } = useAccountCartSync(
    storedState, dispatch, hydrated, requirePersistentIds, CART_STORAGE_KEY, CART_UPDATED_AT_STORAGE_KEY,
  );
  // Match server markup on the first render without discarding early cart actions.
  const state = hydrated && !hidePrevious ? storedState : defaultState;
  const staleNoticeShown = useRef(false);

  useEffect(() => {
    setHydrated(true);
    if (!staleNoticeShown.current && restoredCart.removedLegacyLines > 0) {
      staleNoticeShown.current = true;
      toast.info('سبد خرید شما به‌روزرسانی شد و کالاهای قدیمی حذف شدند.');
    }
  }, [restoredCart.removedLegacyLines]);

  useEffect(() => {
    if (!hydrated || state.lines.length === 0) return;
    let cancelled = false;
    const reconcile = async () => {
      const variantIds = state.lines
        .map((line) => line.variantId)
        .filter((variantId) => isMongoObjectId(variantId));
      if (variantIds.length === 0) return;
      const result = await reconcileCartAvailabilityAction(variantIds);
      if (!cancelled && result.ok && result.unavailableVariantIds.length > 0) {
        dispatchCart({ type: 'REMOVE_UNAVAILABLE_LINES', variantIds: result.unavailableVariantIds });
        toast.info('برخی کالاهایی که دیگر در فروشگاه وجود نداشتند از سبد خرید حذف شدند.');
      }
    };
    void reconcile().catch(() => undefined);
    const onFocus = () => void reconcile().catch(() => undefined);
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(onFocus, 60_000);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [hydrated, state.lines, dispatchCart]);

  const addLine = useCallback((line: CartLine) => dispatchCart({ type: 'ADD_LINE', payload: line }), [dispatchCart]);
  const updateQty = useCallback((variantId: string, qty: number) => dispatchCart({ type: 'UPDATE_QTY', variantId, qty }), [dispatchCart]);
  const updateRequestedQty = useCallback(
    (variantId: string, requestedQty: number) => dispatchCart({ type: 'UPDATE_REQUESTED_QTY', variantId, requestedQty }),
    [dispatchCart],
  );
  const removeLine = useCallback((variantId: string) => dispatchCart({ type: 'REMOVE_LINE', variantId }), [dispatchCart]);
  const saveForLater = useCallback((variantId: string) => dispatchCart({ type: 'SAVE_FOR_LATER', variantId }), [dispatchCart]);
  const moveSavedToCart = useCallback((variantId: string) => dispatchCart({ type: 'MOVE_TO_CART', variantId }), [dispatchCart]);
  const removeSavedLine = useCallback((variantId: string) => dispatchCart({ type: 'REMOVE_SAVED_LINE', variantId }), [dispatchCart]);
  const clear = useCallback(() => dispatchCart({ type: 'CLEAR' }), [dispatchCart]);
  const setOfferCode = useCallback((code: string | null) => dispatchCart({ type: 'SET_OFFER_CODE', code }), [dispatchCart]);
  const setTransportId = useCallback((transportId: string | null) => dispatchCart({ type: 'SET_TRANSPORT_ID', transportId }), [dispatchCart]);
  const setAddress = useCallback((address: CartAddress | null) => dispatchCart({ type: 'SET_ADDRESS', address }), [dispatchCart]);
  const setCampaignSelection = useCallback((selection: CartState['campaignSelection']) =>
    dispatchCart({ type: 'SET_CAMPAIGN_SELECTION', selection }), [dispatchCart]);
  const setAttribution = useCallback(
    (attribution: CartAttribution | undefined) => dispatchCart({ type: 'SET_ATTRIBUTION', attribution: normalizeAttribution(attribution) }),
    [dispatchCart],
  );
  const syncLineConstraints = useCallback(
    (variantId: string, constraints: { minimumOrderQuantity?: number; maximumOrderQuantity?: number }) =>
      dispatchCart({
        type: 'SYNC_LINE_CONSTRAINTS',
        variantId,
        minimumOrderQuantity: constraints.minimumOrderQuantity,
        maximumOrderQuantity: constraints.maximumOrderQuantity,
      }),
    [dispatchCart],
  );

  const derived = useMemo(() => {
    const totalLines = state.lines.length;
    const itemsRaw = state.lines.reduce((sum, line) => {
      if (line.priceModel === 'per_unit') {
        return sum + (line.requestedQty ?? 0);
      }
      return sum + (line.qty ?? 0);
    }, 0);
    const itemsCount = Math.max(0, Math.round(itemsRaw));
    const hasPerUnit = state.lines.some((line) => line.priceModel === 'per_unit');
    return { totalLines, itemsCount, hasPerUnit };
  }, [state.lines]);

  const value = useMemo<CartContextValue>(
    () => ({
      state,
      lines: state.lines,
      savedLines: state.savedLines,
      totalLines: derived.totalLines,
      itemsCount: derived.itemsCount,
      hasPerUnit: derived.hasPerUnit,
      addLine,
      updateQty,
      updateRequestedQty,
      removeLine,
      saveForLater,
      moveSavedToCart,
      removeSavedLine,
      clear,
      flush,
      setOfferCode,
      setTransportId,
      setAddress,
      setAttribution,
      setCampaignSelection,
      syncLineConstraints,
    }),
    [
      state,
      derived,
      addLine,
      updateQty,
      updateRequestedQty,
      removeLine,
      saveForLater,
      moveSavedToCart,
      removeSavedLine,
      clear,
      flush,
      setOfferCode,
      setTransportId,
      setAddress,
      setAttribution,
      setCampaignSelection,
      syncLineConstraints,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCartContext() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}

export default CartProvider;
