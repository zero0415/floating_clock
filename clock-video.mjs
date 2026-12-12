import { taiwanClock } from "./public/clock.js";

export const VIDEO_WIDTH = 640;
export const VIDEO_HEIGHT = 360;

const background = [8, 17, 35];
const bright = [226, 249, 246];
const dim = [30, 52, 69];
const accent = [74, 226, 195];

const segments = [
  [10, 0, 44, 9],
  [55, 10, 9, 42],
  [55, 62, 9, 42],
  [10, 105, 44, 9],
  [0, 62, 9, 42],
  [0, 10, 9, 42],
  [10, 52, 44, 9],
];

const digits = [
  [0, 1, 2, 3, 4, 5],
  [1, 2],
  [0, 1, 6, 4, 3],
  [0, 1, 6, 2, 3],
  [5, 6, 1, 2],
  [0, 5, 6, 2, 3],
  [0, 5, 6, 4, 2, 3],
  [0, 1, 2],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 5, 6],
];

const letters = {
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function rectangle(frame, x, y, width, height, color) {
  for (let row = y; row < y + height; row += 1) {
    for (let column = x; column < x + width; column += 1) {
      const offset = (row * VIDEO_WIDTH + column) * 3;
      frame[offset] = color[0];
      frame[offset + 1] = color[1];
      frame[offset + 2] = color[2];
    }
  }
}

function drawDigit(frame, x, y, digit) {
  const lit = digits[Number(digit)];
  segments.forEach(([left, top, width, height], index) => {
    rectangle(frame, x + left, y + top, width, height, lit.includes(index) ? bright : dim);
  });
}

function drawLabel(frame) {
  const label = "TAIWAN UTC+8";
  const scale = 3;
  const startX = Math.floor((VIDEO_WIDTH - label.length * 6 * scale) / 2);

  for (let index = 0; index < label.length; index += 1) {
    letters[label[index]].forEach((row, y) => {
      for (let x = 0; x < row.length; x += 1) {
        if (row[x] === "1") {
          rectangle(frame, startX + index * 6 * scale + x * scale, 64 + y * scale, scale, scale, accent);
        }
      }
    });
  }
}

export function renderClockFrame(nowMs) {
  const frame = Buffer.alloc(VIDEO_WIDTH * VIDEO_HEIGHT * 3);
  for (let offset = 0; offset < frame.length; offset += 3) {
    frame[offset] = background[0];
    frame[offset + 1] = background[1];
    frame[offset + 2] = background[2];
  }

  rectangle(frame, 76, 36, 488, 2, dim);
  rectangle(frame, 270, 36, 100, 2, accent);
  drawLabel(frame);

  const time = taiwanClock(nowMs).time;
  let x = 78;
  for (const character of time) {
    if (character === ":") {
      rectangle(frame, x + 5, 153, 10, 10, accent);
      rectangle(frame, x + 5, 196, 10, 10, accent);
      x += 28;
    } else {
      drawDigit(frame, x, 125, character);
      x += 73;
    }
  }

  rectangle(frame, 76, 310, 488, 2, dim);
  return frame;
}
