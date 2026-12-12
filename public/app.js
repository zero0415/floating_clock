import { countdownParts, liveEdgeGapSeconds, parseTaiwanSaleTime, taiwanClock } from "./clock.js";

const clockTime = document.querySelector("#clock-time");
const clockDate = document.querySelector("#clock-date");
const timeSource = document.querySelector("#time-source");
const toggle = document.querySelector("#countdown-toggle");
const fields = document.querySelector("#countdown-fields");
const empty = document.querySelector("#countdown-empty");
const saleInput = document.querySelector("#sale-time");
const countdownValue = document.querySelector("#countdown-value");
const countdownMessage = document.querySelector("#countdown-message");
const video = document.querySelector("#clock-video");
const loadVideo = document.querySelector("#load-video");
const openPip = document.querySelector("#open-pip");
const videoStatus = document.querySelector("#video-status");
const playbackDiagnostic = document.querySelector("#playback-diagnostic");

let timebase = { unixMs: Date.now(), perfMs: performance.now() };
let saleTimestamp = null;
let syncing = false;

function nowMs() {
  return timebase.unixMs + performance.now() - timebase.perfMs;
}

function padded(value) {
  return String(value).padStart(2, "0");
}

function renderClock() {
  const current = nowMs();
  const taiwan = taiwanClock(current);
  clockTime.textContent = taiwan.time;
  clockTime.dateTime = new Date(current).toISOString();
  clockDate.textContent = `${taiwan.date} ${taiwan.weekday}`;

  if (toggle.checked && saleTimestamp !== null) {
    const remaining = countdownParts(saleTimestamp, current);
    countdownValue.textContent =
      `${remaining.days} 天 ${padded(remaining.hours)}:${padded(remaining.minutes)}:${padded(remaining.seconds)}`;
    countdownMessage.textContent = remaining.done ? "開賣時間已到。" : "";
  }
}

function renderPlaybackDiagnostic() {
  if (video.paused || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    playbackDiagnostic.textContent = "播放後顯示播放器直播尾端差；實際延遲請比較影片畫面與上方大時鐘。";
    return;
  }

  const gap = liveEdgeGapSeconds(video.seekable, video.currentTime);
  playbackDiagnostic.textContent = gap === null
    ? "瀏覽器未提供可定位的直播尾端；請比較影片畫面與上方大時鐘。"
    : `播放器距可定位直播尾端約 ${gap.toFixed(1)} 秒；這不是影片畫面的實際延遲。`;
}

function updateSaleTime() {
  if (!toggle.checked) {
    saleTimestamp = null;
    fields.hidden = true;
    empty.hidden = false;
    return;
  }

  fields.hidden = false;
  empty.hidden = true;
  try {
    saleTimestamp = parseTaiwanSaleTime(saleInput.value);
    countdownMessage.textContent = "";
    renderClock();
  } catch (error) {
    if (!(error instanceof RangeError)) {
      throw error;
    }
    saleTimestamp = null;
    countdownValue.textContent = "-- 天 --:--:--";
    countdownMessage.textContent = error.message;
  }
}

async function syncClock() {
  if (syncing) {
    return;
  }
  syncing = true;
  const samples = [];
  let lastError;

  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const sent = performance.now();
      try {
        const response = await fetch("/api/time", { cache: "no-store", signal: controller.signal });
        if (!response.ok) {
          throw new Error(`校時要求失敗（HTTP ${response.status}）。`);
        }
        const { serverTimeMs } = await response.json();
        const received = performance.now();
        if (!Number.isSafeInteger(serverTimeMs)) {
          throw new Error("伺服器回傳了無效的時間。");
        }
        samples.push({
          rtt: received - sent,
          unixMs: serverTimeMs + (received - sent) / 2,
          perfMs: received,
        });
      } catch (error) {
        lastError = error;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (samples.length === 0) {
      timebase = { unixMs: Date.now(), perfMs: performance.now() };
      timeSource.textContent = `裝置系統時間 · 校時失敗（${lastError?.message ?? "未知錯誤"}）`;
      return;
    }

    const best = samples.sort((left, right) => left.rtt - right.rtt)[0];
    timebase = { unixMs: best.unixMs, perfMs: best.perfMs };
    timeSource.textContent =
      `伺服器系統時間 · 網路往返 ${Math.round(best.rtt)} ms · 未驗證 NTP`;
  } finally {
    syncing = false;
    renderClock();
  }
}

async function waitForStream() {
  const deadline = performance.now() + 15000;
  do {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch("/api/stream", { cache: "no-store", signal: controller.signal });
      if (!response.ok) {
        throw new Error(`串流狀態查詢失敗（HTTP ${response.status}）。`);
      }
      const { state, message } = await response.json();
      if (state === "ready") {
        return;
      }
      if (state === "error") {
        throw new Error(typeof message === "string" ? message : "即時影片編碼失敗。");
      }
      if (state !== "starting") {
        throw new Error("伺服器回傳了無效的串流狀態。");
      }
    } finally {
      clearTimeout(timeout);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  } while (performance.now() < deadline);
  throw new Error("影片編碼尚未完成，請檢查伺服器記錄後重試。");
}

loadVideo.addEventListener("click", async () => {
  loadVideo.disabled = true;
  videoStatus.textContent =
    video.canPlayType("application/vnd.apple.mpegurl") || video.canPlayType("application/x-mpegURL")
      ? "正在等待即時影片…"
      : "此瀏覽器可能不支援原生 HLS；仍會嘗試載入，請以 iPhone Safari 測試。";
  try {
    await waitForStream();
    video.src = "/live/clock.m3u8";
    video.load();
    videoStatus.textContent = "影片已載入，請點影片上的播放鍵，再點「開啟子母畫面」。";
  } catch (error) {
    videoStatus.textContent = `無法載入即時影片：${error.message}`;
  } finally {
    loadVideo.disabled = false;
  }
});

openPip.addEventListener("click", async () => {
  if (video.paused || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    videoStatus.textContent = "請先在影片上點播放，再開啟子母畫面。";
    return;
  }

  try {
    if (
      typeof video.webkitSupportsPresentationMode === "function" &&
      video.webkitSupportsPresentationMode("picture-in-picture") &&
      typeof video.webkitSetPresentationMode === "function"
    ) {
      video.webkitSetPresentationMode("picture-in-picture");
    } else if (typeof video.requestPictureInPicture === "function") {
      await video.requestPictureInPicture();
    } else {
      videoStatus.textContent = "此瀏覽器沒有可用的子母畫面按鈕 API；請試影片原生控制列或全螢幕模式中的子母畫面按鈕。";
    }
  } catch (error) {
    videoStatus.textContent = `無法開啟子母畫面：${error.message}；也可試影片原生控制列。`;
  }
});

video.addEventListener("playing", () => {
  videoStatus.textContent = "影片正在播放；請比較影片畫面與上方大時鐘，延遲可能明顯。";
  renderPlaybackDiagnostic();
});
video.addEventListener("waiting", () => {
  videoStatus.textContent = "影片正在等待新資料；若頻繁緩衝，請記錄網路狀態與伺服器訊息。";
});
video.addEventListener("error", () => {
  videoStatus.textContent = video.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
    ? "此瀏覽器無法解析即時 HLS 影片；請在 iPhone Safari 測試，若仍失敗請檢查伺服器記錄。"
    : "即時影片播放失敗；請確認伺服器仍在執行，並查看伺服器記錄。";
});
video.addEventListener("timeupdate", renderPlaybackDiagnostic);
video.addEventListener("progress", renderPlaybackDiagnostic);
video.addEventListener("pause", renderPlaybackDiagnostic);
video.addEventListener("enterpictureinpicture", () => {
  videoStatus.textContent = "子母畫面已開啟；切到其他 App，觀察秒數與時間落差是否持續變化。";
});
video.addEventListener("webkitpresentationmodechanged", () => {
  if (video.webkitPresentationMode === "picture-in-picture") {
    videoStatus.textContent = "子母畫面已開啟；切到其他 App，觀察秒數與時間落差是否持續變化。";
  }
});

saleInput.value = `${new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)}T12:00`;
toggle.addEventListener("change", updateSaleTime);
saleInput.addEventListener("input", updateSaleTime);
updateSaleTime();
renderClock();
void syncClock();
setInterval(renderClock, 200);
setInterval(() => { void syncClock(); }, 60000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    void syncClock();
    renderPlaybackDiagnostic();
  }
});
