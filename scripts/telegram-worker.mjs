const secret=process.env.TELEGRAM_WORKER_SECRET?.trim();
if(!secret)throw Error("TELEGRAM_WORKER_SECRET is required");
const base=process.env.TELEGRAM_WORKER_URL?.trim()||"http://127.0.0.1:3000";
const response=await fetch(new URL("/api/telegram/worker",base),{
  method:"POST",headers:{authorization:"Bearer "+secret},signal:AbortSignal.timeout(125000),
});
if(!response.ok)throw Error("Telegram worker failed with HTTP "+response.status);
console.log(await response.text());
