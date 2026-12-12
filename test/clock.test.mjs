import assert from "node:assert/strict";
import test from "node:test";
import { renderClockFrame, VIDEO_HEIGHT, VIDEO_WIDTH } from "../clock-video.mjs";
import { countdownParts, liveEdgeGapSeconds, parseTaiwanSaleTime, taiwanClock } from "../public/clock.js";

test("台灣時間在 UTC 16:00 跨日，與裝置時區無關", () => {
  assert.deepEqual(taiwanClock(Date.parse("2026-12-31T15:59:59Z")), {
    time: "23:59:59",
    date: "2026/12/31",
    weekday: "星期四",
  });
  assert.deepEqual(taiwanClock(Date.parse("2026-12-31T16:00:00Z")), {
    time: "00:00:00",
    date: "2027/01/01",
    weekday: "星期五",
  });
});

test("開賣時間固定解讀為台灣時間，拒絕無效日期", () => {
  assert.equal(parseTaiwanSaleTime("2027-01-01T00:00"), Date.parse("2026-12-31T16:00:00Z"));
  assert.throws(() => parseTaiwanSaleTime("2027-02-30T12:00"), RangeError);
  assert.throws(() => parseTaiwanSaleTime(""), RangeError);
});

test("倒數在目標時間之前不會提前顯示零，之後停在零", () => {
  assert.deepEqual(countdownParts(1000, 999), {
    days: 0, hours: 0, minutes: 0, seconds: 1, done: false,
  });
  assert.deepEqual(countdownParts(1000, 1000), {
    days: 0, hours: 0, minutes: 0, seconds: 0, done: true,
  });
  assert.deepEqual(countdownParts(1000, 2000), {
    days: 0, hours: 0, minutes: 0, seconds: 0, done: true,
  });
});

test("播放器直播尾端差在範圍不可用或時間無效時不顯示", () => {
  const seekable = { length: 2, end: (index) => [70, 120][index] };
  assert.equal(liveEdgeGapSeconds(seekable, 117.5), 2.5);
  assert.equal(liveEdgeGapSeconds({ length: 0 }, 117.5), null);
  assert.equal(liveEdgeGapSeconds(seekable, NaN), null);
  assert.equal(liveEdgeGapSeconds(seekable, 125), null);
  assert.equal(liveEdgeGapSeconds({ length: 1, end: () => Infinity }, 117.5), null);
});

test("影片畫面逐秒改變，不是靜態時鐘", () => {
  const before = renderClockFrame(Date.parse("2026-12-31T15:59:59Z"));
  const after = renderClockFrame(Date.parse("2026-12-31T16:00:00Z"));
  assert.equal(before.length, VIDEO_WIDTH * VIDEO_HEIGHT * 3);
  assert.notDeepEqual(before, after);
});
