import { afterEach, describe, expect, it, vi } from "vitest";

const mocks=vi.hoisted(()=>({fetch:vi.fn(),agent:vi.fn()}));
vi.mock("undici",()=>({
  ProxyAgent:class {constructor(url:string){mocks.agent(url);}},
  fetch:mocks.fetch,
}));

describe("Telegram API proxy",()=>{
  afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
  it("uses the configured CONNECT proxy for bot requests",async()=>{
    vi.stubEnv("TELEGRAM_PROXY_URL","http://127.0.0.1:8189");
    mocks.fetch.mockResolvedValue({ok:true,json:async()=>({ok:true,result:{id:123}})});
    const {telegram}=await import("./api");
    await expect(telegram("123:test","getMe",{})).resolves.toEqual({id:123});
    expect(mocks.agent).toHaveBeenCalledWith("http://127.0.0.1:8189");
    expect(mocks.fetch).toHaveBeenCalledWith("https://api.telegram.org/bot123:test/getMe",expect.objectContaining({dispatcher:expect.any(Object)}));
  });
});
