import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { getBucket, uploadBufferToGridFS } from "./gridfs";

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))("GridFS driver compatibility",()=>{
  it("preserves media type metadata and streams uploaded bytes",async()=>{
    const url=new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    url.pathname="/gridfs_test_"+randomUUID().replaceAll("-","");
    await mongoose.connect(url.toString());
    const db=mongoose.connection.db!;
    try {
      const bytes=Buffer.from("gridfs migration test");
      const id=await uploadBufferToGridFS(bytes,"sample.jpg","image/jpeg",{scope:"test"});
      const file=await db.collection("fs.files").findOne({_id:id});
      expect(file?.metadata).toMatchObject({scope:"test",contentType:"image/jpeg"});
      const chunks:Buffer[]=[];
      for await(const chunk of getBucket().openDownloadStream(id))chunks.push(Buffer.from(chunk));
      expect(Buffer.concat(chunks)).toEqual(bytes);
    } finally {await db.dropDatabase();await mongoose.disconnect();}
  });
});
