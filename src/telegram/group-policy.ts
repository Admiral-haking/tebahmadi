type Destination = { showCustomerDetails?: boolean; allowOperations?: boolean };

// Existing destinations retain their previous permissions until explicitly edited.
export function groupAllowsOperations(destination?: Destination) {
  return destination?.allowOperations ?? destination?.showCustomerDetails === true;
}

const mutations = new Set([
  'prepare', 'packing', 'pack', 'packed', 'tracking', 'track', 'confirm_order',
  'confirm', 'shipment_next', 'shipment_confirm', 'note', 'assign', 'issue',
  'cancel_request', 'return_request', 'check', 'shipment_refresh',
]);
export function isGroupMutation(action: string) {
  return mutations.has(action.replace(/^\//, ''));
}
