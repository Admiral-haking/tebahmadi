export function createConcurrencyLimit(maximum:number) {
  if(!Number.isSafeInteger(maximum)||maximum<1)throw Error('Invalid concurrency limit');
  let active=0;
  const waiting:Array<()=>void>=[];
  const acquire=()=>new Promise<void>(resolve=>{
    if(active<maximum){active++;resolve();}
    else waiting.push(resolve);
  });
  const release=()=>{
    const next=waiting.shift();
    if(next)next();
    else active--;
  };
  return async function limited<T>(work:()=>Promise<T>):Promise<T> {
    await acquire();
    try {return await work();}
    finally {release();}
  };
}
