import {describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({find:vi.fn(),download:vi.fn()}));
vi.mock("@/media/models/Media",()=>({default:{findById:mocks.find}}));
vi.mock("@/lib/gridfs",()=>({getBucket:()=>({openDownloadStream:mocks.download})}));
import {telegramPhotoBuffer} from "./photo";

describe("Telegram order photos",()=>{
  it("accepts images attached to a product variant",async()=>{
    mocks.find.mockReturnValue({lean:async()=>({kind:"image",scope:"attachment",originalId:"file"})});
    mocks.download.mockImplementation(async function*(){yield Buffer.from("invalid image");});
    // An attachment reaches the image decoder instead of being silently rejected.
    await expect(telegramPhotoBuffer("id",85)).rejects.toThrow();
    expect(mocks.download).toHaveBeenCalledWith("file");
  });
  it("does not read avatar files",async()=>{
    mocks.download.mockClear();
    mocks.find.mockReturnValue({lean:async()=>({kind:"image",scope:"avatar",originalId:"private"})});
    await expect(telegramPhotoBuffer("id",85)).resolves.toBeNull();
    expect(mocks.download).not.toHaveBeenCalled();
  });
});
