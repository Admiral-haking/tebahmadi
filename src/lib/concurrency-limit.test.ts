import { describe, expect, it } from 'vitest';
import { createConcurrencyLimit } from './concurrency-limit';

describe('concurrency limit',()=>{
  it('queues work in order and releases a slot after failure',async()=>{
    const limit=createConcurrencyLimit(1),order:number[]=[];
    let release!:()=>void;
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const first=limit(async()=>{order.push(1);await gate;throw Error('failed');});
    const second=limit(async()=>{order.push(2);return 2;});
    const third=limit(async()=>{order.push(3);return 3;});
    await Promise.resolve();expect(order).toEqual([1]);
    release();await expect(first).rejects.toThrow('failed');
    expect(await Promise.all([second,third])).toEqual([2,3]);expect(order).toEqual([1,2,3]);
  });
  it('rejects invalid limits',()=>{expect(()=>createConcurrencyLimit(0)).toThrow();});
});
