# onnxruntime-web (WASM only, vendored)

Runs SwiftF0 (`vendor/swift-f0/model.onnx`) in Belt's pitch worker (`js/pitch-worker.js`) and in the coach eval (`eval/harness.mjs`).

- **Version:** 1.31.1, exactly. Upgrade all three files together, never one alone.
- **Source:** the npm package `onnxruntime-web@1.31.1`, https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz (`dist/`), built from https://github.com/microsoft/onnxruntime
- **License:** MIT, Copyright (c) Microsoft Corporation (text below).

Only the plain WASM backend (SIMD, run on one thread: letsbelt.com isn't cross-origin isolated), not the full package:

| File | Bytes | sha256 |
|---|---|---|
| `ort.wasm.min.mjs` | 53,725 | `c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234` |
| `ort-wasm-simd-threaded.mjs` | 24,738 | `30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3` |
| `ort-wasm-simd-threaded.wasm` | 14,848,852 | `4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d` |

`ort-wasm-simd-threaded.mjs` is the WASM file's loader: `ort.wasm.min.mjs` imports it from the same folder, so without it SwiftF0 doesn't start and the worker falls back to YIN.

`js/capture.js` points the worker here: `const ORT = { js: '/vendor/onnxruntime-web/ort.wasm.min.mjs', dir: '/vendor/onnxruntime-web/' }`.

## License

MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
