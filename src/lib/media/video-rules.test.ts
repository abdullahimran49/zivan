import { describe, expect, it } from "vitest";
import { isVideoKeyFor, videoFileProblem, VIDEO_RULES } from "./video-rules";
import { checkUploadToken, uploadToken } from "./video-token";

describe("videoFileProblem", () => {
  it("takes MP4 and iPhone MOV up to the size and length limits", () => {
    expect(videoFileProblem("video/mp4", 5_000_000, 20)).toBeNull();
    expect(videoFileProblem("video/quicktime", 5_000_000)).toBeNull();
    expect(videoFileProblem("video/webm", 5_000_000)).toMatch(/MP4/);
    expect(videoFileProblem("video/mp4", 0)).toMatch(/empty/);
    expect(videoFileProblem("video/mp4", VIDEO_RULES.maxBytes + 1)).toMatch(/too large/);
    expect(videoFileProblem("video/mp4", 1000, VIDEO_RULES.maxSeconds + 1)).toMatch(/seconds/);
  });
});

describe("isVideoKeyFor", () => {
  it("accepts only keys we make for that product", () => {
    expect(isVideoKeyFor("products/cmabc123/video-abcdef123456", "cmabc123")).toBe(true);
    expect(isVideoKeyFor("products/other/video-abcdef123456", "cmabc123")).toBe(false);
    expect(isVideoKeyFor("products/cmabc123/video-abcdef123456/../x", "cmabc123")).toBe(false);
    expect(isVideoKeyFor("products/cmabc123/photo", "cmabc123")).toBe(false);
  });
});

describe("upload tokens", () => {
  const secret = "s".repeat(32);
  it("hold for the same key, size and unexpired time only", () => {
    const expires = Date.now() + 60_000;
    const token = uploadToken("products/a/video-abcdef123456", 100, expires, secret);
    expect(checkUploadToken("products/a/video-abcdef123456", 100, expires, token, secret)).toBe(true);
    expect(checkUploadToken("products/a/video-abcdef123456", 101, expires, token, secret)).toBe(false);
    expect(checkUploadToken("products/b/video-abcdef123456", 100, expires, token, secret)).toBe(false);
    expect(checkUploadToken("products/a/video-abcdef123456", 100, expires, token, secret, expires + 1)).toBe(false);
    expect(checkUploadToken("products/a/video-abcdef123456", 100, expires, token, "")).toBe(false);
  });
});
