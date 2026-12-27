import { describe, expect, it } from 'vitest';
import { packingEvidenceInput, packingLineReady } from './packing-evidence';
describe('packing evidence',()=>{
  const evidence={quantity:2,variantConfirmed:true,unitWeightGrams:60,issue:'none' as const,note:''};
  it('requires matching quantity, variant and weight without an unresolved issue',()=>{
    expect(packingLineReady({title:'روغن',qty:2},evidence)).toBe(true);
    expect(packingLineReady({title:'روغن',qty:3},evidence)).toBe(false);
    expect(packingLineReady({title:'روغن',qty:2},{...evidence,issue:'damaged'})).toBe(false);
    expect(packingEvidenceInput.safeParse({...evidence,unitWeightGrams:-1}).success).toBe(false);
  });
});
