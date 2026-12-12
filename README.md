# 台灣時間 · iPhone Safari 子母畫面實驗

一個獨立實作的台灣時間大時鐘：手機版網頁、可選的開賣倒數，以及透過真正持續更新的影片嘗試在 iPhone Safari 切換 App 後顯示時鐘。**使用者已回報在現有 Codespace 與 iPhone Safari 成功跨 App 播放，但延遲偏大、尚未量化**；這仍是供測試的原型，不是原生 iOS App。

## 在電腦啟動

需要 Node.js 20+ 與安裝在 `PATH` 的 FFmpeg（含 `libx264`、AAC 編碼器與 HLS 封裝器）。沒有 FFmpeg 時，網頁時鐘與倒數仍可使用，但即時影片會顯示錯誤；也可以用 `FFMPEG_PATH` 指定執行檔。

```powershell
node --version
ffmpeg -version
npm start
```

瀏覽 `http://localhost:3000`。`npm test` 使用 Node.js 內建測試工具，不需要安裝 npm 套件。伺服器預設使用 3000 埠，可設定 `PORT`。

## 更新現有 Codespace

在原本執行時鐘的 Codespace 中，先在伺服器終端按 `Ctrl+C` 停止舊的 `npm start`（若無法找到舊程序，不要在同一埠再啟動一份）。確認 `git status --short` 沒有待保存的修改，再於該 repo 的終端執行：

```bash
git fetch origin yijuc-ios-floating-clock
git switch yijuc-ios-floating-clock
git pull --ff-only origin yijuc-ios-floating-clock
ffmpeg -version
npm start
```

若 Codespace 還沒有本機分支，將 `git switch yijuc-ios-floating-clock` 換成 `git switch --track origin/yijuc-ios-floating-clock`；若有未提交修改，先自行保存，**不要強制切換或重設**。用**既有的** 3000 埠轉送 HTTPS 網址在 iPhone Safari 重新整理，重新載入、播放影片並開啟 PiP；只有 `git pull` 不會更新已在執行的 Node/FFmpeg 程序。

## 在 iPhone 測試跨 App

1. 電腦與 iPhone 連到同一個可信任的 Wi-Fi；確保 Windows 防火牆允許此伺服器的連入連線。在 iPhone Safari 開啟 `http://<電腦區網 IP>:3000`（把占位符換成電腦實際的區網 IP）。若要從外網連線，請用 HTTPS 反向代理公開一個持續運行的 Node/FFmpeg 主機；單純的 GitHub Pages 等靜態託管無法產生即時影片。
2. 等待網頁顯示校時狀態，按「載入即時影片」，再**在影片的原生控制列按播放**。如果 FFmpeg 尚未產出串流，載入按鈕會等待片段就緒；播放失敗時請查看網頁訊息與伺服器記錄。
3. 影片播放後按「開啟子母畫面」。若 Safari 不提供程式化按鈕，試影片原生控制列或進入全螢幕後的子母畫面按鈕。先在同一時刻比較**影片畫面內的秒數**和上方網頁時鐘，相差幾秒；再切到其他 App 觀察 30–60 秒，返回 Safari 再比較一次。記錄起播等待、時差是否增長或畫面凍結／反覆緩衝，以及 iOS 版本、網路和伺服器訊息。子母畫面的位置由 iOS 管理，網頁無法任意移動它。

Safari 的程式化子母畫面 API 可能要求 HTTPS 與使用者手勢；區網 HTTP 是方便的初步測試方式，若無法開啟請改用 HTTPS。某些桌面瀏覽器能播放完整 HLS 檔案，卻無法解析**即時** HLS 清單；桌面預覽的成敗不能代替 iPhone Safari 真機測試，網頁時鐘仍可獨立使用。

頁面新增「播放器距可定位直播尾端」數值（若 Safari 有提供），可協助判斷播放器目前播放位置相對於可定位範圍末端的距離；它**不包含伺服器編碼、網路和畫面呈現延遲，也不等於子母畫面時差或已緩衝的影片長度**。iOS 切到其他 App 後網頁腳本可能暫停，因此回到 Safari 再讀取此值。真正的秒數落差仍以畫面內時鐘對照網頁時鐘，無法在這裡自動精確校正。

## 運作方式與限制

- 伺服器每 0.5 秒以自己的**系統時鐘**計算 `Asia/Taipei` 時間，繪製不同的影片畫面，交由 FFmpeg 編成 H.264/AAC 的即時 HLS；AAC 是靜音音軌。Safari 播放的是普通 `<video>`，不依賴切換 App 後可能停止的網頁 JavaScript，也沒有使用 iOS 不支援的 Document Picture-in-Picture 或 `canvas.captureStream()`。
- 將 HLS 目標片段由 **2 秒縮至 1 秒**，關鍵影格間隔同步從 4 幀改為 2 幀；保留三段完整片段才允許載入播放清單（伺服器等待由約 6 秒縮至約 3 秒，Safari 仍可能額外緩衝），8 段直播清單與 14 段額外磁碟保留量讓稍慢的下載仍有機會完成。`temp_file` 使片段完整寫入後才改名公開，避免下載到半成品。這是**一般 HLS 的保守調整，不是 Low-Latency HLS**；[Apple 的 LL-HLS 文件](https://developer.apple.com/documentation/http-live-streaming/enabling-low-latency-http-live-streaming-hls)指出真正 LL-HLS 還需 partial segments、blocking reload 等功能。
- 本機使用現成 WSL FFmpeg 4.2，將本專案繪製的 2 fps RGB 時鐘影格透過 WSL 原生管線以實時速度輸入，搭配 AAC，單輪量測第三段完整片段發布：舊設定約 **6.22 秒**、新設定約 **3.19 秒**。跨 Windows→WSL 標準輸入的另一個實驗則為 7.80 秒，顯示跨系統傳輸本身也可能增加等待；比較採用相同的 WSL 原生管線。這些僅量到編碼器的**片段發布／初始可讀時間**，不是 Codespace／iPhone 實際首畫面或跨 App PiP 延遲；後者仍需重新真機測試。`-hls_time` 在關鍵影格切片，片段時長可能隨編碼／主機表現變動，不能由設定值推算端到端延遲。
- HLS 可能落後實際時間數秒或更久，延遲會隨裝置與網路變化。PiP **只顯示台灣時間，不顯示開賣倒數**；不要用 PiP 秒數判斷精確開賣時刻，更無法保證小數秒精度。沒有加入固定秒數前推假裝消除不確定的播放延遲。
- 網頁時鐘透過 `/api/time` 的三次往返取最短延遲樣本估算伺服器時間；頁尾顯示來源及實測往返時間。失去連線時明確退回裝置系統時間。這不是外部授時服務或 NTP 驗證，準確度取決於**伺服器系統時鐘是否已校時**及網路延遲；倒數輸入固定以台灣 UTC+8 解讀。
- 主機需持續運行 Node 與 FFmpeg，維持外部可連線的 HTTPS 網址及足夠的影片頻寬；無法只部署靜態檔案。伺服器會在作業系統暫存資料夾建立專用串流目錄，正常關閉時清理。若編碼器缺失／意外停止，影片狀態會報錯，但一般網頁時鐘不會隨之停止。
