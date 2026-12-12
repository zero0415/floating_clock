const taiwanFormatter = new Intl.DateTimeFormat("zh-TW-u-ca-gregory", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function taiwanClock(nowMs) {
  const parts = Object.fromEntries(
    taiwanFormatter.formatToParts(new Date(nowMs))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );

  return {
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
    date: `${parts.year}/${parts.month}/${parts.day}`,
    weekday: parts.weekday,
  };
}

export function parseTaiwanSaleTime(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new RangeError("請選擇有效的台灣開賣日期與時間。");
  }

  const timestamp = Date.parse(`${value}:00+08:00`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 16) !== value
  ) {
    throw new RangeError("開賣日期或時間無效，請重新選擇。");
  }

  return timestamp;
}

export function countdownParts(targetMs, nowMs) {
  if (!Number.isFinite(targetMs) || !Number.isFinite(nowMs)) {
    throw new RangeError("倒數時間必須是有效的時間戳記。");
  }

  const remainingMs = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.ceil(remainingMs / 1000);

  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    done: remainingMs === 0,
  };
}

export function liveEdgeGapSeconds(seekable, currentTime) {
  if (seekable.length === 0 || !Number.isFinite(currentTime)) {
    return null;
  }

  const edge = seekable.end(seekable.length - 1);
  return Number.isFinite(edge) && edge >= currentTime ? edge - currentTime : null;
}
