jest.mock("../../src/services/telegramLogger.service", () => ({
  logExceptionToTelegram: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../../src/config/database", () => ({ __esModule: true, default: {} }));

import express, { NextFunction, Request, Response } from "express";
import request from "supertest";

import { AppError } from "../../src/middleware/error.middleware";
import { preferenceImageUpload } from "../../src/middleware/preferenceImageUpload.middleware";

const app = express();
app.put("/logo", preferenceImageUpload, (req: Request, res: Response) => {
  res.json({ field: req.file?.fieldname, size: req.file?.size });
});
app.use((error: AppError, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode).json({ code: error.code });
});

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);

describe("preferenceImageUpload", () => {
  it("reads the file from the image field", async () => {
    const res = await request(app).put("/logo").attach("image", png, "logo.png");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ field: "image", size: png.length });
  });

  it("rejects a file over 1 MB with 413", async () => {
    const big = Buffer.concat([png, Buffer.alloc(1024 * 1024)]);
    const res = await request(app).put("/logo").attach("image", big, "logo.png");

    expect(res.status).toBe(413);
    expect(res.body.code).toBe("IMAGE_TOO_LARGE");
  });

  it("rejects a file in another field", async () => {
    const res = await request(app).put("/logo").attach("logo", png, "logo.png");

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_UPLOAD");
  });

  it("rejects extra form fields", async () => {
    const res = await request(app).put("/logo").field("businessId", "99").attach("image", png, "logo.png");

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_UPLOAD");
  });
});
