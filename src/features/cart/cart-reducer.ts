import {
  applyQuantityConstraints, STOREFRONT_SHIPPING_PAYMENT_METHOD,
  type CartAddress, type CartAttribution, type CartLine, type CartState, type CampaignSelection,
} from './cart-domain';

export const normalizeOfferCode = (code: string | null | undefined): string | null => {
  const normalized = code?.trim().toUpperCase().slice(0, 40);
  return normalized || null;
};

export const defaultCartState: CartState = {
  lines: [],
  savedLines: [],
  offerCode: null,
  transportId: null,
  address: null,
  shippingPaymentMethod: STOREFRONT_SHIPPING_PAYMENT_METHOD,
};

export type CartAction =
  | { type: 'ADD_LINE'; payload: CartLine }
  | { type: 'UPDATE_QTY'; variantId: string; qty: number }
  | { type: 'UPDATE_REQUESTED_QTY'; variantId: string; requestedQty: number }
  | { type: 'REMOVE_LINE'; variantId: string }
  | { type: 'REMOVE_UNAVAILABLE_LINES'; variantIds: string[] }
  | { type: 'SAVE_FOR_LATER'; variantId: string }
  | { type: 'MOVE_TO_CART'; variantId: string }
  | { type: 'REMOVE_SAVED_LINE'; variantId: string }
  | {
      type: 'SYNC_LINE_CONSTRAINTS';
      variantId: string;
      minimumOrderQuantity?: number;
      maximumOrderQuantity?: number;
    }
  | { type: 'CLEAR' }
  | { type: 'SET_OFFER_CODE'; code: string | null }
  | { type: 'SET_TRANSPORT_ID'; transportId: string | null }
  | { type: 'SET_ADDRESS'; address: CartAddress | null }
  | { type: 'SET_CAMPAIGN_SELECTION'; selection?: CampaignSelection }
  | { type: 'SET_ATTRIBUTION'; attribution: CartAttribution | undefined };

const isPerUnit = (line: CartLine) => line.priceModel === 'per_unit';

function mergeLines(existing: CartLine, incoming: CartLine): CartLine {
  if (isPerUnit(existing)) {
    const merged: CartLine = {
      ...existing,
      requestedQty: (existing.requestedQty ?? 0) + (incoming.requestedQty ?? 0),
      requestedUnit: existing.requestedUnit ?? incoming.requestedUnit,
      minimumOrderQuantity: existing.minimumOrderQuantity ?? incoming.minimumOrderQuantity,
      maximumOrderQuantity: existing.maximumOrderQuantity ?? incoming.maximumOrderQuantity,
    };
    return applyQuantityConstraints(merged);
  }
  const merged: CartLine = {
    ...existing,
    qty: ((existing.qty ?? 0) + (incoming.qty ?? 0) || 1),
    minimumOrderQuantity: existing.minimumOrderQuantity ?? incoming.minimumOrderQuantity,
    maximumOrderQuantity: existing.maximumOrderQuantity ?? incoming.maximumOrderQuantity,
  };
  return applyQuantityConstraints(merged);
}

export function moveLineToSaved(state: CartState, variantId: string): CartState {
  const line = state.lines.find((item) => item.variantId === variantId);
  if (!line) return state;
  return {
    ...state,
    lines: state.lines.filter((item) => item.variantId !== variantId),
    savedLines: [line, ...state.savedLines.filter((item) => item.variantId !== variantId)],
  };
}

export function moveSavedLineToCart(state: CartState, variantId: string): CartState {
  const line = state.savedLines.find((item) => item.variantId === variantId);
  if (!line) return state;
  const nextState = {
    ...state,
    savedLines: state.savedLines.filter((item) => item.variantId !== variantId),
  };
  const existingIdx = nextState.lines.findIndex(
    (item) =>
      item.productId === line.productId &&
      item.variantId === line.variantId &&
      item.priceModel === line.priceModel &&
      (isPerUnit(item) ? item.requestedUnit === line.requestedUnit : true),
  );
  if (existingIdx < 0) {
    return { ...nextState, lines: [...nextState.lines, applyQuantityConstraints(line)] };
  }
  const nextLines = [...nextState.lines];
  nextLines[existingIdx] = mergeLines(nextLines[existingIdx], line);
  return { ...nextState, lines: nextLines };
}

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'ADD_LINE': {
      const incoming = applyQuantityConstraints(action.payload);
      const idx = state.lines.findIndex(
        (line) =>
          line.productId === incoming.productId &&
          line.variantId === incoming.variantId &&
          line.priceModel === incoming.priceModel &&
          (isPerUnit(line)
            ? line.requestedUnit === incoming.requestedUnit
            : true),
      );
      if (idx >= 0) {
        const nextLines = [...state.lines];
        nextLines[idx] = mergeLines(nextLines[idx], incoming);
        return { ...state, lines: nextLines };
      }
      return { ...state, lines: [...state.lines, incoming] };
    }
    case 'UPDATE_QTY': {
      const nextLines = state.lines
        .map((line) => {
          if (line.variantId !== action.variantId) return line;
          if (isPerUnit(line)) return line;
          if (action.qty <= 0) return null;
          const updated = applyQuantityConstraints({ ...line, qty: action.qty });
          return updated;
        })
        .filter(Boolean) as CartLine[];
      return { ...state, lines: nextLines };
    }
    case 'UPDATE_REQUESTED_QTY': {
      const nextLines = state.lines
        .map((line) => {
          if (line.variantId !== action.variantId) return line;
          if (!isPerUnit(line)) return line;
          if (action.requestedQty <= 0) return null;
          const updated = applyQuantityConstraints({ ...line, requestedQty: action.requestedQty });
          return updated;
        })
        .filter(Boolean) as CartLine[];
      return { ...state, lines: nextLines };
    }
    case 'REMOVE_LINE': {
      return { ...state, lines: state.lines.filter((line) => line.variantId !== action.variantId) };
    }
    case 'REMOVE_UNAVAILABLE_LINES': {
      const unavailable = new Set(action.variantIds);
      const lines = state.lines.filter((line) => !unavailable.has(line.variantId));
      return lines.length === state.lines.length ? state : { ...state, lines };
    }
    case 'SAVE_FOR_LATER': {
      return moveLineToSaved(state, action.variantId);
    }
    case 'MOVE_TO_CART': {
      return moveSavedLineToCart(state, action.variantId);
    }
    case 'REMOVE_SAVED_LINE': {
      return {
        ...state,
        savedLines: state.savedLines.filter((line) => line.variantId !== action.variantId),
      };
    }
    case 'SYNC_LINE_CONSTRAINTS': {
      const lineIdx = state.lines.findIndex((line) => line.variantId === action.variantId);
      const savedIdx = state.savedLines.findIndex((line) => line.variantId === action.variantId);
      if (lineIdx < 0 && savedIdx < 0) {
        return state;
      }
      const nextLines = [...state.lines];
      const nextSavedLines = [...state.savedLines];
      let changed = false;

      if (lineIdx >= 0) {
        const previous = nextLines[lineIdx];
        const merged = applyQuantityConstraints({
          ...previous,
          minimumOrderQuantity: action.minimumOrderQuantity ?? previous.minimumOrderQuantity,
          maximumOrderQuantity: action.maximumOrderQuantity ?? previous.maximumOrderQuantity,
        });
        if (JSON.stringify(merged) !== JSON.stringify(previous)) {
          nextLines[lineIdx] = merged;
          changed = true;
        }
      }

      if (savedIdx >= 0) {
        const previous = nextSavedLines[savedIdx];
        const merged = applyQuantityConstraints({
          ...previous,
          minimumOrderQuantity: action.minimumOrderQuantity ?? previous.minimumOrderQuantity,
          maximumOrderQuantity: action.maximumOrderQuantity ?? previous.maximumOrderQuantity,
        });
        if (JSON.stringify(merged) !== JSON.stringify(previous)) {
          nextSavedLines[savedIdx] = merged;
          changed = true;
        }
      }

      return changed ? { ...state, lines: nextLines, savedLines: nextSavedLines } : state;
    }
    case 'CLEAR': {
      return { ...defaultCartState };
    }
    case 'SET_OFFER_CODE': {
      return { ...state, offerCode: normalizeOfferCode(action.code) };
    }
    case 'SET_TRANSPORT_ID': {
      return { ...state, transportId: action.transportId };
    }
    case 'SET_ADDRESS': {
      if (JSON.stringify(state.address) === JSON.stringify(action.address)) return state;
      return { ...state, address: action.address };
    }
    case 'SET_CAMPAIGN_SELECTION': {
      if (!action.selection) {
        const { campaignSelection: _selection, ...next } = state;
        void _selection;
        return next;
      }
      return { ...state, campaignSelection: action.selection };
    }
    case 'SET_ATTRIBUTION': {
      return { ...state, attribution: action.attribution };
    }
    default:
      return state;
  }
}
