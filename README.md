# Bocage / V 與 R800 出手測速

[R800 測速](https://euricotalavan.github.io/bocage-v-bench/r800.html) · 取 V 快速組相同的第 9、35、59 手，可單測一手。用完整 F 網路、單盤 800 次搜尋，leafBatch=8、tokenMultiple=32、rootExpandAll、search 對稱、seed 0，不加噪音。下載和一次 V 暖機另外計時。記錄實際搜尋數、首選票數與最終走法。不同裝置的浮點差別可能改變樹搜尋分支，故對照桌面 R800 的選手，不用 V 的估值差門檻重跑。只有網路暖機核對或執行失敗才切回 CPU。

## V

[在瀏覽器執行](https://euricotalavan.github.io/bocage-v-bench/) · 無需帳號或伺服器端計算。這是針對固定數值盤面的效能測試，不是遊戲、線上代打工具或官方產品。

1. 用 Safari 或 Chrome 開啟，選「自動」及「標準」。第一次約 42–56 MB。裝置沒有 WebGPU、初始化失敗或 GPU 驗算不符，會重新以單執行緒 WASM 開始，不混用不同後端的測速數字。
2. 先等暖機，保持頁面可見。比較「中位數」與每一手時間，重跑看快取後的結果。可改選「只用 CPU」比較。前端不傳送測量結果；只在手動按下複製時匯出文字。頁面不含後端服務或第三方追蹤。GitHub Pages 仍會收到一般的靜態檔案請求。
3. 「快速」測三種階段，「標準」在開、中、後段各取四手，「完整」再包含候選較少及觸發精算的樣本。後段數字可能被精算影響，可自選一手重測。單手從當前狀態開始、至建議選定為止，包含提案、子盤建立、神經網路重估與適用的精算，不含樣本還原、下載、初始化、一次暖機、畫面更新。WebGPU 是網路優先後端，部分運算可能轉 CPU；規則計算與精算皆用 WASM。

## 算法和驗證

- 核心在 [v.mjs](v.mjs)：完整 F 網路先將合法手穩定排序，最多取八手，逐個取得落子後、尚未揭下一張的盤面，批次計算對手視角的 value，再選反號最大的手。只裁掉遮罩範圍的 padding，保留全部有效 token；同批補齊至 16 的倍數。未使用搜尋老師、未讀未來牌序。
- 剩餘 3 張及以下先以相同設定求解：3 張 350,000 節點，其餘 2,600,000，exact 與 scoreDiff 均開啟。未證明時仍交給網路。這是 V!，並非 Expert 額外加時版。
- [fixtures.json](fixtures.json) 只有本次生成的合成測例、重建前綴所需數字及桌面版參考答案。每一手單獨重建，實際選手只接收已知狀態。驗證完整落子編碼、路徑與估值（絕對差上限 0.002）。不含私人棋譜、訓練集或使用者紀錄。此處只比較速度與一致性，不測勝率。
- 本機從本目錄以 HTTP 服務靜態檔案即可，例如 python -m http.server 8000 --bind 127.0.0.1，然後開啟 http://127.0.0.1:8000/ 。跨裝置使用 HTTPS。所有執行檔、權重及相依套件與本頁同源。

## 原始碼與授權

這份前端測速程式以 [GPL-3.0](LICENSE) 發布，無任何保證。上游相依檔案保留原授權與作者權利。非遊戲廠商或網站官方作品。

- [Sharakussonne 1.0 · kuboyoo](https://github.com/kuboyoo/sharakussonne/tree/46436fa6becfc8214cb0566144f7fcb706811904c9eacb9975cd1cb17072f61c)：[完整模型](net/sharakussonne.onnx)、[描述](net/sharakussonne.json) 及其 web/ccarcassonne 預建模組原樣使用，GPL-3.0。模型在載入時核對 SHA-256 及觀測規格。
- [ccarcassonne · kuboyoo](https://github.com/kuboyoo/ccarcassonne/tree/ef878e5c9e522a57be396140c0654fe4e960f1f1)：GPL-3.0，數值引擎的[對應原始碼與建置說明](engine/source.zip)；亦可[下載上游完整對應版本](https://github.com/kuboyoo/ccarcassonne/archive/ef878e5c9e522a57be396140c0654fe4e960f1f1.zip)。
- [ONNX Runtime Web 1.23.2](https://github.com/microsoft/onnxruntime/tree/v1.23.2/js/web) · Microsoft，使用原版發行模組。[MIT](ort/LICENSE) · [第三方聲明](ort/ThirdPartyNotices.txt)。
