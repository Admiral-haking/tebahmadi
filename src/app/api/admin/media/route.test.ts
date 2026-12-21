import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Types } from "mongoose";

const mocks = vi.hoisted(() => ({ permission: vi.fn(), all: vi.fn(), list: vi.fn(), connect: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.permission, hasPermission: mocks.all,
  HttpError: class HttpError extends Error { constructor(public status: number) { super(); } },
}));
vi.mock("@/lib/mongoose", () => ({ connectMongoose: mocks.connect }));
vi.mock("@/media/services/mediaService", () => ({ listMediaAdmin: mocks.list }));
import { HttpError } from "@/lib/auth";
import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.list.mockResolvedValue({ items: [], page: 1, pages: 0, total: 0 });
});
it("rejects unauthorized media listing before querying", async () => {
  mocks.permission.mockRejectedValue(new HttpError(401, "Unauthorized"));
  expect((await GET(new NextRequest("https://store.test/api/admin/media"))).status).toBe(401);
  expect(mocks.list).not.toHaveBeenCalled();
});
it("limits non-global readers to their own media regardless of the requested owner", async () => {
  const owner = new Types.ObjectId(), other = new Types.ObjectId();
  mocks.permission.mockResolvedValue({ _id: owner });
  mocks.all.mockReturnValue(false);
  await GET(new NextRequest(`https://store.test/api/admin/media?scope=gallery&owner=${other}`));
  expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ scope: "gallery", ownerUserId: owner }));
});
it("allows authorized global readers to browse the gallery", async () => {
  mocks.permission.mockResolvedValue({ _id: new Types.ObjectId() });
  mocks.all.mockReturnValue(true);
  const response = await GET(new NextRequest("https://store.test/api/admin/media?scope=gallery"));
  expect(response.status).toBe(200);
  expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ scope: "gallery", ownerUserId: undefined }));
});
