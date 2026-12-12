import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderClockFrame, VIDEO_HEIGHT, VIDEO_WIDTH } from "./clock-video.mjs";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new RangeError("PORT 必須介於 1 到 65535。");
}

const liveDir = await mkdtemp(join(tmpdir(), "floating-clock-"));
const manifestPath = join(liveDir, "clock.m3u8");
const publicDir = fileURLToPath(new URL("./public/", import.meta.url));
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/clock.js", ["clock.js", "text/javascript; charset=utf-8"]],
]);

let encoder;
let encoderError;
let nextFrame;
let shuttingDown = false;

async function streamStatus() {
  if (encoderError) {
    return { state: "error", message: encoderError };
  }

  try {
    const playlist = await readFile(manifestPath, "utf8");
    if ((playlist.match(/^#EXTINF:/gm) ?? []).length >= 3) {
      return { state: "ready" };
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }

  return { state: "starting" };
}

function jsonResponse(request, response, data) {
  const body = JSON.stringify(data);
  response.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(request.method === "HEAD" ? undefined : body);
}

async function fileResponse(request, response, filename, contentType, live = false) {
  let info;
  try {
    info = await stat(filename);
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
    response.writeHead(live ? 503 : 404, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      ...(live ? { "Retry-After": "2" } : {}),
    });
    response.end(live ? "即時影片尚未就緒。" : "找不到檔案。");
    return;
  }

  const range = request.headers.range;
  let start = 0;
  let end = info.size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      if (match[1]) {
        start = Number(match[1]);
        end = match[2] ? Number(match[2]) : end;
      } else {
        const suffix = Number(match[2]);
        start = Math.max(0, info.size - suffix);
      }
    } else {
      start = info.size;
    }
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end < start ||
      start >= info.size
    ) {
      response.writeHead(416, { "Content-Range": `bytes */${info.size}` });
      response.end();
      return;
    }
    end = Math.min(end, info.size - 1);
  }

  response.writeHead(range ? 206 : 200, {
    "Content-Type": contentType,
    "Content-Length": end - start + 1,
    "Cache-Control": live ? "no-store" : "no-cache",
    "Accept-Ranges": "bytes",
    ...(range ? { "Content-Range": `bytes ${start}-${end}/${info.size}` } : {}),
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }

  createReadStream(filename, { start, end })
    .on("error", (error) => {
      console.error("讀取檔案失敗：", error);
      response.destroy(error);
    })
    .pipe(response);
}

async function handleRequest(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }

  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  if (pathname === "/api/time") {
    jsonResponse(request, response, {
      serverTimeMs: Date.now(),
      source: "server-system-clock",
      timeZone: "Asia/Taipei",
    });
    return;
  }
  if (pathname === "/api/stream") {
    jsonResponse(request, response, await streamStatus());
    return;
  }

  const staticFile = files.get(pathname);
  if (staticFile) {
    await fileResponse(request, response, join(publicDir, staticFile[0]), staticFile[1]);
    return;
  }

  const liveFile = /^\/live\/(clock\.m3u8|segment-\d{5,}\.ts)$/.exec(pathname);
  if (liveFile) {
    const status = await streamStatus();
    if (status.state !== "ready") {
      response.writeHead(503, { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "2" });
      response.end(status.message ?? "即時影片尚未就緒。");
      return;
    }
    await fileResponse(
      request,
      response,
      join(liveDir, liveFile[1]),
      liveFile[1].endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t",
      true,
    );
    return;
  }

  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("找不到頁面。");
}

const server = createServer((request, response) => {
  void handleRequest(request, response).catch((error) => {
    console.error("處理要求失敗：", error);
    if (response.headersSent) {
      response.destroy(error);
    } else {
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("伺服器發生錯誤。");
    }
  });
});

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "0.0.0.0", () => {
      server.off("error", reject);
      resolve();
    });
  });
} catch (error) {
  await rm(liveDir, { recursive: true, force: true });
  throw error;
}

console.log(`時鐘網頁已啟動：http://localhost:${port}`);

const args = [
  "-hide_banner", "-loglevel", "error", "-y",
  "-f", "rawvideo", "-pixel_format", "rgb24", "-video_size", `${VIDEO_WIDTH}x${VIDEO_HEIGHT}`,
  "-framerate", "2", "-i", "pipe:0",
  "-re", "-f", "lavfi", "-i", "anullsrc=channel_layout=mono:sample_rate=48000",
  "-map", "0:v:0", "-map", "1:a:0",
  "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
  "-profile:v", "baseline", "-pix_fmt", "yuv420p", "-b:v", "500k",
  "-g", "2", "-keyint_min", "2", "-sc_threshold", "0",
  "-c:a", "aac", "-b:a", "32k",
  "-shortest",
  "-f", "hls", "-hls_time", "1", "-hls_list_size", "8",
  "-hls_delete_threshold", "14",
  "-hls_flags", "delete_segments+temp_file",
  "-hls_segment_filename", join(liveDir, "segment-%05d.ts"),
  manifestPath,
];

encoder = spawn(process.env.FFMPEG_PATH || "ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
const encoderStopped = new Promise((resolve) => encoder.once("close", resolve));

function writeFrame() {
  if (shuttingDown || encoderError || encoder.stdin.destroyed) {
    return;
  }
  try {
    if (encoder.stdin.write(renderClockFrame(Date.now()))) {
      nextFrame = setTimeout(writeFrame, 500);
    } else {
      encoder.stdin.once("drain", () => {
        nextFrame = setTimeout(writeFrame, 0);
      });
    }
  } catch (error) {
    encoderError = "影片畫面輸入失敗，請檢查伺服器記錄。";
    console.error(encoderError, error);
    encoder.kill();
  }
}

encoder.once("spawn", writeFrame);
encoder.on("error", (error) => {
  encoderError = `FFmpeg 無法啟動（${error.code ?? "未知錯誤"}），請檢查安裝與 FFMPEG_PATH。`;
  console.error(encoderError, error);
});
encoder.stdin.on("error", (error) => {
  if (!shuttingDown && !encoderError) {
    encoderError = "影片畫面傳輸中斷，請檢查伺服器記錄。";
    console.error(encoderError, error);
  }
});
encoder.stderr.on("data", (chunk) => {
  console.error(`[ffmpeg] ${chunk.toString().trim()}`);
});
encoder.on("close", (code, signal) => {
  clearTimeout(nextFrame);
  if (!shuttingDown && !encoderError) {
    encoderError = `FFmpeg 已停止（${signal ?? `結束碼 ${code}`}），請檢查伺服器記錄。`;
    console.error(encoderError);
  }
});

async function shutdown() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  clearTimeout(nextFrame);
  encoder.stdin.destroy();
  if (encoder.exitCode === null && encoder.signalCode === null) {
    encoder.kill("SIGTERM");
  }
  await Promise.all([
    encoderStopped,
    new Promise((resolve) => server.close(resolve)),
  ]);
  try {
    await rm(liveDir, { recursive: true, force: true });
  } catch (error) {
    console.error("清除暫存影片失敗：", error);
    process.exitCode = 1;
  }
}

process.on("SIGINT", () => { void shutdown(); });
process.on("SIGTERM", () => { void shutdown(); });
