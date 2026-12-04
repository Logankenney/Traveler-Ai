# Readers kept beside the site

Used only by `scan.js` (boarding passes from screenshots and camera shots), and loaded only when a picture is read.
They run in the browser: no picture or text leaves the device, and nothing is fetched from anywhere else.
Downloaded from the npm registry on 2026-12-04 with Logan's approval (08:07Z, "yes").

| Path | Package | Version | License |
|---|---|---|---|
| zxing/reader.js, zxing/zxing_reader.wasm | zxing-wasm (dist/iife/reader, dist/reader) | 3.1.8 | MIT (zxing/LICENSE); ZXing-C++ Apache-2.0 |
| tesseract/tesseract.min.js, tesseract/worker.min.js | tesseract.js (dist) | 7.0.0 | Apache-2.0 (tesseract/LICENSE) |
| tesseract/core/tesseract-core-simd-lstm.wasm.js | tesseract.js-core | 7.0.0 | Apache-2.0 (tesseract/core/LICENSE) |
| tesseract/lang/eng.traineddata.gz | @tesseract.js-data/eng (4.0.0_best_int) | 1.0.0 | package MIT; Tesseract tessdata Apache-2.0 |

SHA-256:

```
c6596eb7be8581c18be736c846fb9173b69eccf6ef94c5135893ec56bd92ba08 *tesseract/core/LICENSE
c58b46a4c796c0b8afccf77591d5b875b6896b45d402bbce8caa6f5362447b38 *tesseract/core/tesseract-core-simd-lstm.wasm.js
45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91 *tesseract/lang/eng.traineddata.gz
b40930bbcf80744c86c46a12bc9da056641d722716c378f5659b9e555ef833e1 *tesseract/LICENSE
000c27d9cd0def655f77b36c72a389c0ab13793aa31cb4d7aab56d09c0afbc7e *tesseract/tesseract.min.js
576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d *tesseract/worker.min.js
fb506e4ade12d7a9efa67c9d76a9a28c8e15d347ca49a69e48e29b40b34ad2ab *zxing/LICENSE
7eae17ea3809796ea13b63d175a404dcea1e2f737697e90656fb374b16583758 *zxing/reader.js
8451d7fe72f3d8e9ced56c7b6805e8bab88a0c218bfcd25c47c0a999e8188f3d *zxing/zxing_reader.wasm
```
