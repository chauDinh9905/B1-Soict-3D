# Font Lato

| File | Gốc | Ghi chú |
|---|---|---|
| `Lato-Regular.woff2` (400), `Lato-Bold.woff2` (700), `Lato-Black.woff2` (900) | Lato 2.015 (2015-08-06), latofonts.com | Rút gọn còn Latin + tiếng Việt (đủ 134 chữ có dấu), giữ `kern`, `liga`, `tnum`, `lnum`, `pnum` |

Copyright (c) 2011-2015 by tyPoland Lukasz Dziedzic (http://www.typoland.com/) with Reserved Font Name "Lato".
Licensed under the SIL Open Font License, Version 1.1 (https://openfontlicense.org).

Dựng lại từ file TTF gốc (cần `pip install fonttools brotli`), chạy từ thư mục gốc repo:

```bash
python -m fontTools.subset Lato-Regular.ttf --flavor=woff2 \
  --unicodes="U+0000-00FF,U+0102-0103,U+0110-0111,U+0128-0129,U+0131,U+0152-0153,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0300-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+2000-206F,U+20AB,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD" \
  --layout-features='kern,liga,clig,calt,ccmp,locl,mark,mkmk,tnum,lnum,pnum' \
  --output-file=web/src/assets/fonts/Lato-Regular.woff2
```
