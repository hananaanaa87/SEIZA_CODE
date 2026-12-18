/* SEIZAコード ライブラリ（ES モジュール版）
   規格案 v0.2 の符号＋追記タイルは v0.3 案（日付・会社番号・結果・ひも付け5ビット）。
   AI（Claude）が作ったライブラリ。README と発表でその旨を明記すること。
   よく使う関数：
     makeCodeImage(本文, オプション) … 本文から SEIZA コードの画像（PNG の data URL）を作る
     buildSymbol(オプション) / drawSymbol(canvas, sym, 点の間隔) … 細かく制御したいとき
     readImage(画像データ) … 写真から読み取る（本文は 結果.res.msg.text、追記は 結果.res.appends）
     toDay("2026-12-01") … 追記タイル用に日付を日数に変える
   アプリ（SEIZA Tracker）からはこの2つだけ使えばよい：
     makeCodeFromRecords(本文, 記録の配列) … 記録（DB の records）を入れたコード画像を作る
     readCodeFromFile(画像ファイル) … 画像ファイルを読んで、中身（本文と追記）を返す。読めなければ null */
/* eslint-disable */
/* ===== SEIZAコード 規格案 v0.2：符号の中身（描画と画像処理は含まない） =====
   規格案で決まっていること：タイル＝六角格子8×8点（目印4・番号8・データ40・BCH12）、ホワイトニング、
   消失訂正（どのk枚でも復元）、メッセージ＝モードと長さ1＋データ＋CRC-32、追記タイル224〜254、ミニ版255。
   規格案で決まっていない細部（目印の位置、乱数列、並べ方など）は、この試作で仮に決めた値。 */

/* --- GF(256) とリード・ソロモン（消失訂正・評価型） --- */
const GEXP = new Uint8Array(512),
  GLOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GEXP[i] = x;
    GLOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GEXP[i] = GEXP[i - 255];
}
const gmul = (a, b) => (a && b ? GEXP[GLOG[a] + GLOG[b]] : 0);
const gdiv = (a, b) => (a ? GEXP[GLOG[a] + 255 - GLOG[b]] : 0);
// 断片番号 i の値 ＝ k−1次以下の多項式の x=i での値。番号0〜k−1がメッセージそのもの（組織符号）
function lagrange(xs, t) {
  const w = new Array(xs.length);
  for (let i = 0; i < xs.length; i++) {
    let num = 1,
      den = 1;
    for (let m = 0; m < xs.length; m++) {
      if (m === i) continue;
      num = gmul(num, t ^ xs[m]);
      den = gmul(den, xs[i] ^ xs[m]);
    }
    w[i] = gdiv(num, den);
  }
  return w;
}
function rsValue(xs, frs, t) {
  const hit = xs.indexOf(t);
  if (hit >= 0) return frs[hit].slice();
  const w = lagrange(xs, t),
    o = [0, 0, 0, 0, 0];
  for (let i = 0; i < xs.length; i++)
    if (w[i]) for (let b = 0; b < 5; b++) o[b] ^= gmul(w[i], frs[i][b]);
  return o;
}

/* --- CRC-32 --- */
const CRCT = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRCT[n] = c >>> 0;
}
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++)
    c = CRCT[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* --- BCH(60,48)：BCH(63,51) を3ビット短縮。2点までの誤りを直す --- */
const BCH_G = 0x1539; // x^12+x^10+x^8+x^5+x^4+x^3+1
function bchRem(bits) {
  let r = 0;
  for (let i = 0; i < 60; i++) {
    r = (r << 1) | bits[i];
    if (r & 0x1000) r ^= BCH_G;
  }
  return r;
}
const BCH_TAB = new Map();
{
  const s = [];
  for (let e = 0; e < 60; e++) {
    const b = new Uint8Array(60);
    b[e] = 1;
    s.push(bchRem(b));
  }
  for (let a = 0; a < 60; a++) BCH_TAB.set(s[a], [a]);
  for (let a = 0; a < 60; a++)
    for (let b = a + 1; b < 60; b++) BCH_TAB.set(s[a] ^ s[b], [a, b]);
}
function bchEncode(info) {
  const cw = new Uint8Array(60);
  cw.set(info);
  const r = bchRem(cw);
  for (let i = 0; i < 12; i++) cw[48 + i] = (r >> (11 - i)) & 1;
  return cw;
}

/* --- タイル（64点） --- */
const MARK_ON = [6, 49],
  MARK_OFF = [17, 36]; // 向きの目印：行×8＋列。回転・裏返し・ずらしで自分に重ならない配置
const CELLTYPE = new Int8Array(64).fill(-1);
MARK_ON.forEach((c) => (CELLTYPE[c] = 1));
MARK_OFF.forEach((c) => (CELLTYPE[c] = 0));
const DATA_CELLS = [];
for (let c = 0; c < 64; c++) if (CELLTYPE[c] < 0) DATA_CELLS.push(c);
// ホワイトニング用の固定の擬似乱数列（60ビット）
const WH = (() => {
  let s = 0x1ff;
  const o = [];
  for (let i = 0; i < 92; i++) {
    const b = ((s >> 8) ^ (s >> 4)) & 1;
    s = ((s << 1) | b) & 0x1ff;
    if (i >= 32) o.push(b);
  }
  return o;
})();
function makeTile(num, data) {
  const info = new Uint8Array(48);
  for (let i = 0; i < 8; i++) info[i] = (num >> (7 - i)) & 1;
  for (let b = 0; b < 5; b++)
    for (let i = 0; i < 8; i++) info[8 + b * 8 + i] = (data[b] >> (7 - i)) & 1;
  const cw = bchEncode(info),
    cells = new Uint8Array(64);
  MARK_ON.forEach((c) => (cells[c] = 1));
  DATA_CELLS.forEach((c, i) => (cells[c] = cw[i] ^ WH[i]));
  return cells;
}
function readTile(cells) {
  let marks = 0;
  MARK_ON.forEach((c) => {
    if (cells[c] === 1) marks++;
  });
  MARK_OFF.forEach((c) => {
    if (cells[c] === 0) marks++;
  });
  const cw = new Uint8Array(60);
  DATA_CELLS.forEach((c, i) => (cw[i] = cells[c] ^ WH[i]));
  const r = bchRem(cw);
  let fixed = 0;
  if (r) {
    const e = BCH_TAB.get(r);
    if (!e) return { ok: false, marks };
    e.forEach((p) => (cw[p] ^= 1));
    fixed = e.length;
  }
  let num = 0;
  for (let i = 0; i < 8; i++) num = num * 2 + cw[i];
  const data = [];
  for (let b = 0; b < 5; b++) {
    let v = 0;
    for (let i = 0; i < 8; i++) v = v * 2 + cw[8 + b * 8 + i];
    data.push(v);
  }
  return { ok: true, marks, fixed, num, data };
}

/* --- 文字の詰め方 --- */
const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const MODE_NAME = ["バイト", "英数字", "数字"];
function bitWriter() {
  const b = [];
  return {
    b,
    put(v, n) {
      for (let i = n - 1; i >= 0; i--) b.push(Math.floor(v / 2 ** i) % 2);
    },
    bytes() {
      const o = [];
      for (let i = 0; i < b.length; i += 8) {
        let v = 0;
        for (let j = 0; j < 8; j++) v = v * 2 + (b[i + j] || 0);
        o.push(v);
      }
      return o;
    },
  };
}
function bitReader(bytes) {
  let p = 0;
  const n = bytes.length * 8;
  return {
    left: () => n - p,
    get(k) {
      let v = 0;
      for (let i = 0; i < k; i++) {
        v = v * 2 + ((bytes[p >> 3] >> (7 - (p & 7))) & 1);
        p++;
      }
      return v;
    },
  };
}
function autoMode(t) {
  if (/^[0-9]+$/.test(t)) return 2;
  if (/^[0-9A-Z $%*+\-./:]+$/.test(t) && !t.endsWith(" ")) return 1;
  return 0;
}
function modeFits(t, m) {
  return (
    m === 0 ||
    (m === 2 && /^[0-9]+$/.test(t)) ||
    (m === 1 && /^[0-9A-Z $%*+\-./:]+$/.test(t) && !t.endsWith(" "))
  );
}
function encodePayload(t, m) {
  if (m === 0) return Array.from(new TextEncoder().encode(t));
  const w = bitWriter();
  if (m === 1) {
    const s = t.length % 2 ? t + " " : t;
    for (let i = 0; i < s.length; i += 2)
      w.put(ALNUM.indexOf(s[i]) * 45 + ALNUM.indexOf(s[i + 1]), 11);
  } // 奇数文字は末尾に空白を足す
  else {
    let i = 0;
    for (; i + 3 <= t.length; i += 3) w.put(+t.slice(i, i + 3), 10);
    const rem = t.length - i; // 余りは空き符号1000〜1019で表す
    if (rem === 1) w.put(1000 + +t[i], 10);
    else if (rem === 2) {
      w.put(1010 + +t[i], 10);
      w.put(+t[i + 1], 4);
    }
  }
  return w.bytes();
}
function decodePayload(m, bytes) {
  if (m === 0) return new TextDecoder().decode(new Uint8Array(bytes));
  const r = bitReader(bytes);
  let s = "";
  if (m === 1) {
    while (r.left() >= 11) {
      const v = r.get(11);
      if (v >= 2025) return null;
      s += ALNUM[Math.floor(v / 45)] + ALNUM[v % 45];
    }
    return s.replace(/ +$/, "");
  }
  while (r.left() >= 10) {
    const v = r.get(10);
    if (v < 1000) s += String(v).padStart(3, "0");
    else if (v < 1010) {
      s += v - 1000;
      break;
    } else if (v < 1020) {
      if (r.left() < 4) return null;
      const d = r.get(4);
      if (d > 9) return null;
      s += v - 1010 + "" + d;
      break;
    } else return null;
  }
  return s;
}

/* --- メッセージ：モードと長さ（1バイト、長い形式は2バイト）＋データ＋CRC-32 --- */
function buildMessage(text, modeSel) {
  const mode =
    modeSel == null || modeSel === "auto" || !modeFits(text, modeSel)
      ? autoMode(text)
      : modeSel;
  const payload = encodePayload(text, mode),
    L = payload.length;
  if (!L) throw new Error("文字を入れてください");
  if (L > 255) throw new Error("データが長すぎます（255バイトまで）");
  const head = L <= 63 ? [(mode << 6) | L] : [0xc0 | mode, L];
  const body = head.concat(payload),
    crc = crc32(body);
  const all = body.concat([
      crc >>> 24,
      (crc >>> 16) & 255,
      (crc >>> 8) & 255,
      crc & 255,
    ]),
    k = Math.ceil(all.length / 5);
  while (all.length < k * 5) all.push(0);
  return { mode, L, head: head.length, crc, k, bytes: all, text };
}
function headerInfo(b) {
  const m = b[0] >> 6;
  if (m === 3) {
    const inner = b[0] & 63,
      L = b[1];
    if (inner > 2 || L < 64) return null;
    return { mode: inner, L, head: 2 };
  }
  const L = b[0] & 63;
  if (!L) return null;
  return { mode: m, L, head: 1 };
}
function headerK(frag0) {
  const h = headerInfo(frag0);
  return h ? Math.ceil((h.head + h.L + 4) / 5) : null;
}
function parseMessage(bytes) {
  const h = headerInfo(bytes);
  if (!h) return null;
  const end = h.head + h.L;
  if (bytes.length < end + 4) return null;
  const crc =
    ((bytes[end] << 24) |
      (bytes[end + 1] << 16) |
      (bytes[end + 2] << 8) |
      bytes[end + 3]) >>>
    0;
  if (crc32(bytes.slice(0, end)) !== crc) return null;
  const text = decodePayload(h.mode, bytes.slice(h.head, end));
  if (text == null) return null;
  return {
    mode: h.mode,
    L: h.L,
    head: h.head,
    crc,
    k: Math.ceil((end + 4) / 5),
    text,
  };
}

/* --- 並べ方：位置pは行ごとに折り返す（つづら折り）。生データを全体に均等に散らし、残りを予備で埋める --- */
function layoutOrder(k, n) {
  const o = new Array(n).fill(-1);
  for (let d = 0; d < k; d++) o[Math.floor((d * n) / k)] = d;
  let p = k;
  for (let i = 0; i < n; i++) if (o[i] < 0) o[i] = p++;
  return o;
}
const snake = (p, W) => {
  const ty = Math.floor(p / W),
    x = p % W;
  return [ty % 2 ? W - 1 - x : x, ty];
};
function planGrid(n0, cols) {
  if (cols === "strip") return [n0, 1];
  if (typeof cols === "number" && cols > 0) return [cols, Math.ceil(n0 / cols)];
  let best = null;
  for (let W = 1; W <= n0; W++) {
    const H = Math.ceil(n0 / W);
    if (W < H || (W > 2 * H && H * W > 3)) continue;
    const a = W * H;
    if (!best || a < best[2] || (a === best[2] && W - H < best[0] - best[1]))
      best = [W, H, a];
  } // 横は縦の2倍までにして、四角に近い形にする
  return [best[0], best[1]];
}

/* --- 追記タイル（番号224＝工程1 … 254＝工程31）とミニ版（番号255） --- */
const DAY0 = Date.UTC(2020, 0, 1);
const toDay = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - DAY0) / 864e5);
};
const fromDay = (n) => {
  const t = new Date(DAY0 + n * 864e5);
  return (
    t.getUTCFullYear() + "/" + (t.getUTCMonth() + 1) + "/" + t.getUTCDate()
  );
};
// 追記タイル（v0.3案）の中身40ビット：日付16＋会社16＋結果3＋ひも付け5
//   会社＝工程を刻んだ会社の番号（1〜65535。番号と会社名の対応は共通の表で引く）
const link5 = (crc) => {
  let v = crc >>> 0,
    o = 0;
  for (let i = 0; i < 7; i++) {
    o ^= v & 31;
    v >>>= 5;
  }
  return o;
}; // ひも付け：メッセージのCRC-32を5ビットに畳む
const appendBytes = (day, company, result, link) => [
  (day >> 8) & 255,
  day & 255,
  (company >> 8) & 255,
  company & 255,
  ((result & 7) << 5) | (link & 31),
];
const parseAppend = (d) => ({
  day: (d[0] << 8) | d[1],
  company: (d[2] << 8) | d[3],
  result: d[4] >> 5,
  link: d[4] & 31,
});
const RESULT_NAME = ["記録のみ", "合格", "不合格", "保留", "手直し"];
const MINI_MAX = 2 ** 40 - 1;
const miniBytes = (v) => {
  const o = [];
  for (let i = 4; i >= 0; i--) o.push(Math.floor(v / 2 ** (8 * i)) % 256);
  return o;
};
const miniValue = (d) => d.reduce((a, b) => a * 256 + b, 0);

/* --- シンボルを作る --- */
function buildSymbol(o) {
  const tiles = [];
  let W,
    H,
    k = 0,
    n = 0,
    info;
  if (o.mini) {
    const data = miniBytes(o.miniValue),
      T = Math.max(3, o.miniCount || 3);
    [W, H] =
      typeof o.cols === "number" ? [o.cols, Math.ceil(T / o.cols)] : [T, 1];
    for (let p = 0; p < W * H; p++) {
      const [tx, ty] = snake(p, W);
      tiles.push({ tx, ty, num: 255, data, role: "mini" });
    }
    info = { type: "mini", value: o.miniValue, crc: crc32(data) };
  } else {
    const msg = buildMessage(o.text, o.mode);
    k = msg.k;
    const r = [2, 1.5, 2, 3][o.level || 2];
    const n0 = Math.max(Math.ceil(k * r), k + 1, 6);
    [W, H] = planGrid(n0, o.cols);
    n = W * H;
    if (n > 224)
      throw new Error(
        "タイルが多すぎます（224枚まで）。データを短くするか、冗長度を下げてください",
      );
    const xs = [],
      frs = [];
    for (let i = 0; i < k; i++) {
      xs.push(i);
      frs.push(msg.bytes.slice(i * 5, i * 5 + 5));
    }
    const order = layoutOrder(k, n);
    for (let p = 0; p < n; p++) {
      const num = order[p],
        [tx, ty] = snake(p, W);
      tiles.push({
        tx,
        ty,
        num,
        data: num < k ? frs[num] : rsValue(xs, frs, num),
        role: num < k ? "data" : "parity",
      });
    }
    info = Object.assign({ type: "full" }, msg);
  }
  const slots = o.slots || 0,
    aRows = Math.ceil(slots / W),
    link = link5(info.crc);
  (o.appends || []).forEach((a) => {
    const s = a.proc - 1;
    if (s < 0 || s >= slots) return;
    tiles.push({
      tx: s % W,
      ty: H + Math.floor(s / W),
      num: 223 + a.proc,
      data: appendBytes(a.day, a.company, a.result, link),
      role: "append",
      app: a,
    });
  });
  const rows = 8 * (H + aRows),
    cols = 8 * W,
    grid = new Uint8Array(rows * cols);
  for (const t of tiles) {
    t.cells = makeTile(t.num, t.data);
    for (let c = 0; c < 64; c++)
      grid[(t.ty * 8 + (c >> 3)) * cols + t.tx * 8 + (c & 7)] = t.cells[c];
  }
  return { W, H, aRows, k, n, tiles, grid, rows, cols, info, slots };
}

/* --- 読み取ったタイルから復元する ---
   tiles: [{tx,ty,st:'ok'|'bad'|'blank'|'out',num,data,fixed,marks}]（'ok'＝誤り訂正を通った） */
const sameData = (a, b) =>
  a[0] === b[0] &&
  a[1] === b[1] &&
  a[2] === b[2] &&
  a[3] === b[3] &&
  a[4] === b[4];
const trust = (t) => t.fixed + (4 - t.marks);
function decodeFull(list) {
  if (!list.length) return null;
  const byNum = new Map();
  for (const t of list) {
    const a = byNum.get(t.num) || [];
    if (!a.some((u) => sameData(u.data, t.data))) a.push(t);
    byNum.set(t.num, a);
  }
  for (const a of byNum.values()) a.sort((x, y) => trust(x) - trust(y));
  const nums = [...byNum.keys()],
    cand = [];
  for (const t of byNum.get(0) || []) {
    const k = headerK(t.data);
    if (k && !cand.includes(k)) cand.push(k);
  } // 番号0が読めればkが分かる
  const known = cand.length;
  for (let k = 1; k <= Math.min(nums.length, 52); k++)
    if (!cand.includes(k)) cand.push(k); // 読めなければ候補を順に試す（255バイトまでなのでkは最大52）
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let ci = 0; ci < cand.length; ci++) {
    const k = cand[ci];
    if (nums.length < k) continue;
    const pool = nums
      .map((n) => byNum.get(n)[0])
      .sort(
        (a, b) =>
          trust(a) - trust(b) ||
          (a.num < k ? 0 : 1) - (b.num < k ? 0 : 1) ||
          a.num - b.num,
      );
    const tries = pool.length > k ? (ci < known ? 24 : 6) : 1;
    for (let a = 0; a < tries; a++) {
      let sub = pool.slice(0, k);
      if (a > 0) {
        const idx = pool.map((_, i) => i);
        for (let i = idx.length - 1; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1));
          [idx[i], idx[j]] = [idx[j], idx[i]];
        }
        sub = idx.slice(0, k).map((i) => pool[i]);
      }
      const xs = sub.map((t) => t.num),
        frs = sub.map((t) => t.data),
        bytes = [];
      for (let i = 0; i < k; i++) bytes.push(...rsValue(xs, frs, i));
      const msg = parseMessage(bytes);
      if (!msg || msg.k !== k) continue;
      const dxs = [],
        dfr = [];
      for (let i = 0; i < k; i++) {
        dxs.push(i);
        dfr.push(bytes.slice(i * 5, i * 5 + 5));
      }
      return {
        k,
        msg,
        rebuilt: xs.some((x) => x >= k),
        predict: (num) => rsValue(dxs, dfr, num),
      };
    }
  }
  return null;
}
function fitLayout(pass, k, dotted) {
  if (pass.length < 2) return null;
  let best = [],
    bestC = 1;
  const maxNum = Math.max(...pass.map((t) => t.num));
  for (let W = 1; W <= 224; W++)
    for (let H = 1; W * H <= 224; H++) {
      const n = W * H;
      if (n <= k || n <= maxNum) continue;
      const order = layoutOrder(k, n),
        posOf = new Int16Array(n);
      order.forEach((num, p) => (posOf[num] = p));
      const votes = new Map();
      for (const t of pass) {
        const [px, py] = snake(posOf[t.num], W),
          key = t.tx - px + "," + (t.ty - py);
        votes.set(key, (votes.get(key) || 0) + 1);
      }
      for (const [key, c] of votes) {
        if (c < bestC) continue;
        if (c > bestC) {
          bestC = c;
          best = [];
        }
        const [ox, oy] = key.split(",").map(Number);
        best.push({ W, H, n, ox, oy, order });
      }
    }
  if (bestC < 2 || bestC < pass.length * 0.6 || !best.length) return null;
  // 同点のときは、点のあるタイルが枠からはみ出さず、枠がいちばん小さいものを選ぶ
  const outside = (c) =>
    dotted.filter(
      (t) =>
        t.tx < c.ox || t.tx >= c.ox + c.W || t.ty < c.oy || t.ty >= c.oy + c.H,
    ).length;
  best.sort((a, b) => outside(a) - outside(b) || a.n - b.n);
  const top = best[0];
  top.sure =
    best.filter((c) => outside(c) === outside(top) && c.n !== top.n).length ===
    0;
  top.agree = bestC;
  return top;
}
function assemble(tiles) {
  const ok = tiles.filter((t) => t.st === "ok");
  for (const t of tiles) t.view = t.st;
  const dataT = ok.filter((t) => t.num < 224),
    appT = ok.filter((t) => t.num >= 224 && t.num < 255),
    miniT = ok.filter((t) => t.num === 255);
  const res = { type: "none", tiles, appends: [], okCount: ok.length };
  let crc = null;
  const sureT = dataT.filter((t) => trust(t) <= 1),
    full =
      decodeFull(sureT) ||
      (sureT.length < dataT.length ? decodeFull(dataT) : null); // まず確かなタイルだけで、だめなら仮採用（2点訂正）も使う
  if (full) {
    res.type = "full";
    res.k = full.k;
    res.msg = full.msg;
    res.rebuilt = full.rebuilt;
    crc = full.msg.crc;
    const pass = [];
    for (const t of dataT) {
      if (sameData(full.predict(t.num), t.data)) {
        t.view = "pass";
        pass.push(t);
      } else t.view = "bad";
    } // 復元結果と合わないタイルは捨てる
    {
      const got = new Set(pass.map((t) => t.num));
      res.rebuilt = false;
      for (let d = 0; d < full.k; d++) if (!got.has(d)) res.rebuilt = true;
    } // データ断片が1枚でも読めなかったときだけ「予備から復元」と表示
    const dotted = tiles.filter((t) => t.st === "bad" || t.view === "pass");
    const lay = fitLayout(
      pass,
      full.k,
      dotted.filter((t) => !(t.st === "ok" && t.num >= 224)),
    );
    if (lay) {
      res.layout = lay;
      const at = new Map(tiles.map((t) => [t.tx + "," + t.ty, t]));
      res.map = [];
      let g = 0,
        out = 0;
      for (let p = 0; p < lay.n; p++) {
        const [px, py] = snake(p, lay.W),
          t = at.get(lay.ox + px + "," + (lay.oy + py));
        let st = "out";
        if (t) {
          if (t.view === "pass") {
            if (t.num === lay.order[p]) {
              st = "pass";
              g++;
            } else {
              st = "bad";
              t.view = "bad";
            }
          } else if (t.st === "out") st = "out";
          else {
            st = "bad";
            t.inLayout = true;
          }
        }
        if (st === "out") out++;
        res.map.push({
          p,
          px,
          py,
          num: lay.order[p],
          st,
          fixed: t && st === "pass" ? t.fixed : 0,
          role: lay.order[p] < full.k ? "data" : "parity",
        });
      }
      res.g = g;
      res.n = lay.n;
      res.whole = out === 0;
      res.score = Math.max(
        0,
        Math.round((100 * (g - full.k)) / (lay.n - full.k)),
      );
    } else {
      res.g = new Set(pass.map((t) => t.num)).size;
    }
  } else if (miniT.length >= 2) {
    const groups = [];
    for (const t of miniT) {
      const g = groups.find((g) => sameData(g.data, t.data));
      if (g) {
        g.n++;
        g.best = Math.min(g.best, trust(t));
      } else groups.push({ data: t.data, n: 1, best: trust(t) });
    }
    groups.sort((a, b) => b.n - a.n);
    if (groups[0].n >= 2 && groups[0].best <= 1) {
      /* 2枚以上が一致し、うち1枚は確かなタイル（訂正0〜1点）であること */ res.type =
        "mini";
      res.value = miniValue(groups[0].data);
      res.g = groups[0].n;
      crc = crc32(groups[0].data);
      for (const t of miniT)
        t.view = sameData(t.data, groups[0].data) ? "pass" : "bad";
    }
  }
  if (res.type === "none") {
    const z = dataT.find((t) => t.num === 0 && trust(t) <= 1);
    res.kHint = z ? headerK(z.data) : null;
    res.g = new Set(dataT.filter((t) => trust(t) <= 1).map((t) => t.num)).size;
    return res;
  }
  const want = link5(crc),
    seen = new Set(); // 追記タイル：ひも付けが合うものだけ、この部品の記録として採用
  for (const t of appT.sort((a, b) => trust(a) - trust(b))) {
    const a = parseAppend(t.data);
    // ひも付けは5ビットと短いので、中身がありえない値のタイルや、目印が欠けたうえに2点訂正したタイルは採らない
    const sane =
      a.result <= 4 &&
      a.company >= 1 &&
      a.day <= 36600 &&
      (t.marks === 4 || trust(t) <= 1);
    if (!sane) {
      t.view = "bad";
      continue;
    }
    if (a.link !== want) {
      t.view = trust(t) <= 1 ? "foreign" : "bad";
      continue;
    }
    if (seen.has(t.num)) continue;
    seen.add(t.num);
    t.view = "append";
    res.appends.push({
      proc: t.num - 223,
      day: a.day,
      company: a.company,
      result: a.result,
      fixed: t.fixed,
    });
  }
  res.appends.sort((a, b) => a.proc - b.proc);
  return res;
}

/* ===== SEIZAコード 規格案 v0.2：描画と読み取り（位置検出パターンなし） =====
   読み取りは規格案の手順どおり：①小さな窓のFFTで六角格子を決める ②格子の点だけ見に行って0/1にする
   ③全タイルの目印で向き12通り×ずれ64通りを決める ④タイルごとにBCHで検査 ⑤足りなければ窓を広げる ⑥k枚で復元 */
const SQ3 = Math.sqrt(3) / 2,
  NAVY = "#0f2a44";

/* --- 描画：六角格子のドットだけ。奇数行は半点ずらす --- */
function symbolSize(sym, p, m) {
  return [
    Math.ceil((2 * m + sym.cols - 0.5) * p),
    Math.ceil((2 * m + (sym.rows - 1) * SQ3) * p),
  ];
}
function drawSymbol(cv, sym, p, opt = {}) {
  const m = opt.margin == null ? 2 : opt.margin,
    [W, H] = symbolSize(sym, p, m);
  cv.width = W;
  cv.height = H;
  const x = cv.getContext("2d");
  x.fillStyle = "#fff";
  x.fillRect(0, 0, W, H);
  const X = (c, r) => (m + c + 0.5 * (r & 1)) * p,
    Y = (r) => (m + r * SQ3) * p;
  if (opt.guide) {
    const at = new Map(sym.tiles.map((t) => [t.tx + "," + t.ty, t]));
    x.font = "700 " + Math.round(p * 1.1) + "px sans-serif";
    x.textBaseline = "top";
    for (let ty = 0; ty < sym.rows / 8; ty++)
      for (let tx = 0; tx < sym.W; tx++) {
        const t = at.get(tx + "," + ty),
          x0 = (m + 8 * tx - 0.25) * p,
          y0 = (m + (8 * ty - 0.5) * SQ3) * p,
          w = 8 * p,
          h = 8 * SQ3 * p;
        x.fillStyle = !t
          ? "#f4f6f8"
          : t.role === "data"
            ? "#e6efff"
            : t.role === "parity"
              ? "#fff4cf"
              : t.role === "append"
                ? "#dff5e6"
                : "#f1e8ff";
        x.fillRect(x0, y0, w, h);
        x.strokeStyle = "#9aa5af";
        x.lineWidth = 1;
        x.setLineDash(t ? [] : [4, 4]);
        x.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
        x.setLineDash([]);
        x.fillStyle = "#56636f";
        x.fillText(
          t
            ? t.role === "append"
              ? "工程" + (t.num - 223)
              : t.role === "mini"
                ? "ミニ"
                : "番号" + t.num
            : "空き",
          x0 + 4,
          y0 + 3,
        );
      }
  }
  x.fillStyle = NAVY;
  for (let r = 0; r < sym.rows; r++)
    for (let c = 0; c < sym.cols; c++)
      if (sym.grid[r * sym.cols + c]) {
        x.beginPath();
        x.arc(X(c, r), Y(r), p * 0.32, 0, 7);
        x.fill();
      }
  if (opt.guide) {
    for (const t of sym.tiles) {
      x.lineWidth = Math.max(1.5, p * 0.14);
      MARK_ON.forEach((c) => {
        x.strokeStyle = "#f2c400";
        x.beginPath();
        x.arc(
          X(t.tx * 8 + (c & 7), t.ty * 8 + (c >> 3)),
          Y(t.ty * 8 + (c >> 3)),
          p * 0.46,
          0,
          7,
        );
        x.stroke();
      });
      MARK_OFF.forEach((c) => {
        x.strokeStyle = "#c62828";
        x.beginPath();
        x.arc(
          X(t.tx * 8 + (c & 7), t.ty * 8 + (c >> 3)),
          Y(t.ty * 8 + (c >> 3)),
          p * 0.3,
          0,
          7,
        );
        x.stroke();
      });
    }
  }
  return cv;
}

/* --- 前処理：その場所の「白」を基準にした暗さ（0〜1）。反射や影があっても比べられるようにする --- */
function grayOf(id) {
  const n = id.width * id.height,
    g = new Float32Array(n),
    d = id.data;
  for (let i = 0, j = 0; j < n; i += 4, j++)
    g[j] = d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722;
  return g;
}
function darkness(g, w, h, inv) {
  const b = Math.max(6, Math.round(Math.min(w, h) / 48)),
    bw = Math.ceil(w / b),
    bh = Math.ceil(h / b),
    hist = new Uint32Array(bw * bh * 64),
    cnt = new Uint32Array(bw * bh);
  // 区画ごとの「白」＝明るいほうから15%目の明るさ（いちばん明るい画素だとノイズに引っぱられるため）
  for (let y = 0; y < h; y++) {
    const by = (y / b) | 0;
    for (let x = 0; x < w; x++) {
      const v = inv ? 255 - g[y * w + x] : g[y * w + x],
        k = by * bw + ((x / b) | 0);
      hist[k * 64 + (v >> 2)]++;
      cnt[k]++;
    }
  }
  let mx = new Float32Array(bw * bh);
  for (let k = 0; k < bw * bh; k++) {
    let a = 0,
      i = 63;
    const need = cnt[k] * 0.15;
    for (; i > 0; i--) {
      a += hist[k * 64 + i];
      if (a >= need) break;
    }
    mx[k] = i * 4 + 2;
  }
  const pass = (src, f) => {
    const o = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        let a = f ? 0 : -1,
          n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx,
              yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue;
            const v = src[yy * bw + xx];
            if (f) {
              a += v;
              n++;
            } else if (v > a) a = v;
          }
        o[y * bw + x] = f ? a / n : a;
      }
    return o;
  };
  mx = pass(pass(mx, 0), 1);
  const D = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / b - 0.5)),
      y0 = fy | 0,
      y1 = Math.min(bh - 1, y0 + 1),
      ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / b - 0.5)),
        x0 = fx | 0,
        x1 = Math.min(bw - 1, x0 + 1),
        tx = fx - x0;
      const wh =
          (mx[y0 * bw + x0] * (1 - tx) + mx[y0 * bw + x1] * tx) * (1 - ty) +
          (mx[y1 * bw + x0] * (1 - tx) + mx[y1 * bw + x1] * tx) * ty,
        v = inv ? 255 - g[y * w + x] : g[y * w + x],
        d = (wh - v) / Math.max(wh, 24);
      D[y * w + x] = d < 0 ? 0 : d > 1 ? 1 : d;
    }
  }
  return D;
}
function shrink(D, w, h, f) {
  if (f === 1) return { d: D, w, h, f: 1 };
  if (f < 1) {
    const W = w * 2,
      H = h * 2,
      o = new Float32Array(W * H); // 2倍に拡大（なめらかに補間）
    for (let Y = 0; Y < H; Y++) {
      const fy = Math.min(h - 1, Math.max(0, (Y + 0.5) / 2 - 0.5)),
        y0 = fy | 0,
        y1 = Math.min(h - 1, y0 + 1),
        ty = fy - y0;
      for (let X = 0; X < W; X++) {
        const fx = Math.min(w - 1, Math.max(0, (X + 0.5) / 2 - 0.5)),
          x0 = fx | 0,
          x1 = Math.min(w - 1, x0 + 1),
          tx = fx - x0;
        o[Y * W + X] =
          (D[y0 * w + x0] * (1 - tx) + D[y0 * w + x1] * tx) * (1 - ty) +
          (D[y1 * w + x0] * (1 - tx) + D[y1 * w + x1] * tx) * ty;
      }
    }
    return { d: o, w: W, h: H, f: 0.5 };
  }
  const ws = Math.floor(w / f),
    hs = Math.floor(h / f),
    o = new Float32Array(ws * hs),
    k = 1 / (f * f); // f は整数。f×f画素の平均
  for (let y = 0; y < hs * f; y++) {
    const r = ((y / f) | 0) * ws,
      s = y * w;
    for (let x = 0; x < ws * f; x++) o[r + ((x / f) | 0)] += D[s + x];
  }
  for (let i = 0; i < o.length; i++) o[i] *= k;
  return { d: o, w: ws, h: hs, f };
}

/* --- 手順①：小さな窓をFFTにかけ、六角格子の向き・間隔・位置を求める --- */
function fft1(re, im, n) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len,
      wr = Math.cos(ang),
      wi = Math.sin(ang),
      hl = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < hl; k++) {
        const a = i + k,
          b = a + hl,
          xr = re[b] * cr - im[b] * ci,
          xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
function fft2(re, im, N) {
  const r = new Float64Array(N),
    m = new Float64Array(N);
  for (let y = 0; y < N; y++) {
    const o = y * N;
    for (let x = 0; x < N; x++) {
      r[x] = re[o + x];
      m[x] = im[o + x];
    }
    fft1(r, m, N);
    for (let x = 0; x < N; x++) {
      re[o + x] = r[x];
      im[o + x] = m[x];
    }
  }
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      r[y] = re[y * N + x];
      m[y] = im[y * N + x];
    }
    fft1(r, m, N);
    for (let y = 0; y < N; y++) {
      re[y * N + x] = r[y];
      im[y * N + x] = m[y];
    }
  }
}
const FN = 256,
  HANN = Float64Array.from(
    { length: FN },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / FN),
  );
function windowData(S, x0, y0) {
  const dat = new Float64Array(FN * FN);
  let sum = 0,
    n = 0,
    sq = 0;
  for (let y = 0; y < FN; y++) {
    const yy = y0 + y;
    if (yy < 0 || yy >= S.h) continue;
    for (let x = 0; x < FN; x++) {
      const xx = x0 + x;
      if (xx < 0 || xx >= S.w) continue;
      const v = S.d[yy * S.w + xx];
      sum += v;
      sq += v * v;
      n++;
    }
  }
  if (!n) return null;
  const mean = sum / n;
  if (sq / n - mean * mean < 4e-4) return null;
  for (let y = 0; y < FN; y++) {
    const yy = y0 + y;
    if (yy < 0 || yy >= S.h) continue;
    for (let x = 0; x < FN; x++) {
      const xx = x0 + x;
      if (xx < 0 || xx >= S.w) continue;
      dat[y * FN + x] = (S.d[yy * S.w + xx] - mean) * HANN[x] * HANN[y];
    }
  }
  return dat;
}
function dftAt(dat, gu, gv) {
  const N = FN,
    cx = new Float64Array(N),
    sx = new Float64Array(N),
    cy = new Float64Array(N),
    sy = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = (-2 * Math.PI * gu * (i - N / 2)) / N,
      b = (-2 * Math.PI * gv * (i - N / 2)) / N;
    cx[i] = Math.cos(a);
    sx[i] = Math.sin(a);
    cy[i] = Math.cos(b);
    sy[i] = Math.sin(b);
  }
  let R = 0,
    I = 0;
  for (let y = 0; y < N; y++) {
    let rr = 0,
      ri = 0;
    const o = y * N;
    for (let x = 0; x < N; x++) {
      const v = dat[o + x];
      rr += v * cx[x];
      ri += v * sx[x];
    }
    R += rr * cy[y] - ri * sy[y];
    I += rr * sy[y] + ri * cy[y];
  }
  return [R, I];
}
function refinePeak(dat, g) {
  let [u, v] = g,
    best = dftAt(dat, u, v),
    bm = best[0] * best[0] + best[1] * best[1];
  for (const st of [0.5, 0.25, 0.12, 0.06, 0.03]) {
    for (let k = 0; k < 4; k++) {
      let moved = false;
      for (const [du, dv] of [
        [st, 0],
        [-st, 0],
        [0, st],
        [0, -st],
      ]) {
        const f = dftAt(dat, u + du, v + dv),
          m = f[0] * f[0] + f[1] * f[1];
        if (m > bm) {
          bm = m;
          best = f;
          u += du;
          v += dv;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  return { u, v, phase: Math.atan2(best[1], best[0]), mag: Math.sqrt(bm) };
}
function windowPeaks(dat) {
  const N = FN,
    re = Float64Array.from(dat),
    im = new Float64Array(N * N);
  fft2(re, im, N);
  const mag = new Float32Array(N * N);
  let sum = 0,
    cnt = 0;
  const inBand = (fu, fv) => {
    const r = Math.hypot(fu, fv);
    return r >= 4.5 && r <= N * 0.36;
  };
  for (let v = 0; v < N; v++)
    for (let u = 0; u < N; u++) {
      const m = Math.hypot(re[v * N + u], im[v * N + u]);
      mag[v * N + u] = m;
      const fu = u < N / 2 ? u : u - N,
        fv = v < N / 2 ? v : v - N;
      if (inBand(fu, fv)) {
        sum += m;
        cnt++;
      }
    }
  const mean = sum / cnt,
    pk = [];
  for (let fv = 0; fv < N / 2; fv++)
    for (let fu = -N / 2 + 1; fu < N / 2; fu++) {
      if (fv === 0 && fu <= 0) continue;
      if (!inBand(fu, fv)) continue;
      const m = mag[fv * N + ((fu + N) % N)];
      if (m < 3.5 * mean) continue;
      let top = true;
      for (let dv = -2; dv <= 2 && top; dv++)
        for (let du = -2; du <= 2; du++) {
          if (!du && !dv) continue;
          if (mag[((fv + dv + N) % N) * N + ((fu + du + N) % N)] > m) {
            top = false;
            break;
          }
        }
      if (top) pk.push({ u: fu, v: fv, z: m / mean });
    }
  pk.sort((a, b) => b.z - a.z);
  return pk.slice(0, 12);
}
function windowLattices(pk) {
  const out = [];
  for (let a = 0; a < pk.length; a++)
    for (let b = a + 1; b < pk.length; b++) {
      const A = pk[a],
        B = pk[b],
        la = Math.hypot(A.u, A.v),
        lb = Math.hypot(B.u, B.v);
      if (Math.abs(A.u * B.u + A.v * B.v) / (la * lb) > 0.93) continue;
      const s = [A.u + B.u, A.v + B.v],
        d = [A.u - B.u, A.v - B.v],
        t = Math.hypot(s[0], s[1]) < Math.hypot(d[0], d[1]) ? s : d,
        lt = Math.hypot(t[0], t[1]);
      if (Math.max(la, lb, lt) / Math.min(la, lb, lt) > 2.1) continue;
      let zc = 0;
      for (let c = 0; c < pk.length; c++) {
        if (c === a || c === b) continue;
        const C = pk[c];
        if (
          Math.min(
            Math.hypot(C.u - t[0], C.v - t[1]),
            Math.hypot(C.u + t[0], C.v + t[1]),
          ) <= 1.8
        )
          zc = Math.max(zc, C.z);
      }
      const iso = Math.min(la, lb, lt) / Math.max(la, lb, lt); // 六角格子なら3本の長さがほぼそろう。そろっているものを優先
      out.push({
        ga: [A.u, A.v],
        gb: [B.u, B.v],
        score:
          (zc ? Math.min(A.z, B.z, zc) : 0.4 * Math.min(A.z, B.z)) * iso * iso,
        tri: [la, lb, lt].map(Math.round).sort().join(),
      });
    }
  out.sort((x, y) => y.score - x.score);
  const seen = new Set();
  return out
    .filter((o) => {
      if (seen.has(o.tri)) return false;
      seen.add(o.tri);
      return true;
    })
    .slice(0, 3);
}
function scaleFactors(w, h) {
  const M = Math.max(w, h),
    fs = [];
  for (const t of [512, 1024, 2048]) {
    const f = Math.max(1, Math.ceil(M / t));
    if (!fs.includes(f)) fs.push(f);
  }
  return fs;
}
function findLattices(S) {
  const list = [],
    pos = (n) => {
      if (n <= FN) return [Math.round((n - FN) / 2)];
      const k = Math.ceil((n - FN) / 128),
        o = [];
      for (let i = 0; i <= k; i++) o.push(Math.round((i * (n - FN)) / k));
      return o;
    };
  for (const y0 of pos(S.h))
    for (const x0 of pos(S.w)) {
      const dat = windowData(S, x0, y0);
      if (!dat) continue;
      for (const c of windowLattices(windowPeaks(dat)))
        list.push(Object.assign(c, { S, x0, y0, dat }));
    }
  list.sort((a, b) => b.score - a.score);
  const picked = []; // 同じ場所の同じ格子を何度も試さない
  for (const c of list) {
    if (c.score < 1.8) break;
    if (
      picked.some(
        (p) =>
          Math.abs(p.x0 - c.x0) <= 128 &&
          Math.abs(p.y0 - c.y0) <= 128 &&
          p.tri === c.tri,
      )
    )
      continue;
    picked.push(c);
    if (picked.length >= 10) break;
  }
  return picked;
}
function seedLattice(c) {
  const f = c.S.f,
    a = refinePeak(c.dat, c.ga),
    b = refinePeak(c.dat, c.gb);
  const g1 = [a.u / FN / f, a.v / FN / f],
    g2 = [b.u / FN / f, b.v / FN / f],
    det = g1[0] * g2[1] - g1[1] * g2[0];
  if (Math.abs(det) < 1e-9) return null;
  let a1 = [g2[1] / det, -g2[0] / det],
    a2 = [-g1[1] / det, g1[0] / det];
  const t1 = -a.phase / (2 * Math.PI),
    t2 = -b.phase / (2 * Math.PI);
  const full = (v) => (v + 0.5) * f - 0.5,
    cx = full(c.x0 + FN / 2),
    cy = full(c.y0 + FN / 2);
  let ox = cx + t1 * a1[0] + t2 * a2[0],
    oy = cy + t1 * a1[1] + t2 * a2[1];
  {
    // 出発点を、窓の中でいちばん点が集まっている場所に移す（余白やすき間から始めると、格子を数えちがえやすい）
    const G = 8,
      cs = FN / G,
      sum = new Float64Array(G * G),
      S = c.S;
    for (let y = 0; y < FN; y++) {
      const yy = c.y0 + y;
      if (yy < 0 || yy >= S.h) continue;
      for (let x = 0; x < FN; x++) {
        const xx = c.x0 + x;
        if (xx < 0 || xx >= S.w) continue;
        sum[((y / cs) | 0) * G + ((x / cs) | 0)] += S.d[yy * S.w + xx];
      }
    }
    let best = -1,
      bx = G / 2,
      by = G / 2;
    for (let gy = 0; gy < G; gy++)
      for (let gx = 0; gx < G; gx++) {
        let v = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = gx + dx,
              Y = gy + dy;
            if (X >= 0 && Y >= 0 && X < G && Y < G)
              v += sum[Y * G + X] * (dx || dy ? 0.5 : 1);
          }
        if (v > best) {
          best = v;
          bx = gx;
          by = gy;
        }
      }
    const px = full(c.x0 + (bx + 0.5) * cs) - ox,
      py = full(c.y0 + (by + 0.5) * cs) - oy,
      d = a1[0] * a2[1] - a1[1] * a2[0],
      i = Math.round((px * a2[1] - py * a2[0]) / d),
      j = Math.round((a1[0] * py - a1[1] * px) / d);
    ox += i * a1[0] + j * a2[0];
    oy += i * a1[1] + j * a2[1];
  }
  for (let k = 0; k < 8; k++) {
    if (a2[0] * a2[0] + a2[1] * a2[1] < a1[0] * a1[0] + a1[1] * a1[1]) {
      const t = a1;
      a1 = a2;
      a2 = t;
    } // いちばん短い2本にそろえる
    const m = Math.round(
      (a1[0] * a2[0] + a1[1] * a2[1]) / (a1[0] * a1[0] + a1[1] * a1[1]),
    );
    if (!m) break;
    a2 = [a2[0] - m * a1[0], a2[1] - m * a1[1]];
  }
  if (a1[0] * a2[0] + a1[1] * a2[1] < 0) a2 = [-a2[0], -a2[1]];
  return {
    a1,
    a2,
    ox,
    oy,
    pitch: Math.min(Math.hypot(a1[0], a1[1]), Math.hypot(a2[0], a2[1])),
  };
}

/* --- 手順②⑤：格子の点だけ見に行く。中心から外へ広げながら、見つかった点で格子のゆがみを直す --- */
function measure(D, w, h, px, py, pl) {
  let cx = px,
    cy = py,
    found = false;
  // 点の中心を探す：窓の中の暗さの重心へ少しずつ寄せる（点が窓に半分しか入っていなくても、ちゃんと中心にたどり着く）
  for (let it = 0; it < 4; it++) {
    const R = (it ? 0.42 : 0.5) * pl,
      R2 = R * R;
    let m = 0,
      sx = 0,
      sy = 0;
    const x0 = Math.max(0, Math.floor(cx - R)),
      x1 = Math.min(w - 1, Math.ceil(cx + R)),
      y0 = Math.max(0, Math.floor(cy - R)),
      y1 = Math.min(h - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx,
          dy = y - cy;
        if (dx * dx + dy * dy > R2) continue;
        const v = D[y * w + x];
        m += v;
        sx += v * x;
        sy += v * y;
      }
    if (m < 1e-6) break;
    const nx = sx / m,
      ny = sy / m,
      mv = Math.hypot(nx - cx, ny - cy);
    cx = nx;
    cy = ny;
    found = true;
    if (mv < 0.03 * pl) break;
  }
  const shift = Math.hypot(cx - px, cy - py) / pl;
  if (!found || shift > 0.3) {
    cx = px;
    cy = py;
  } // となりの点まで流れていったら、この格子点には点が無いとみなして元の場所を測る
  const r1 = Math.max(1, 0.3 * pl),
    r0 = Math.max(1, 0.16 * pl),
    ra = 0.47 * pl,
    rb = Math.max(ra + 1, 0.62 * pl);
  let si = 0,
    ni = 0,
    sr = 0,
    nr = 0,
    sc = 0,
    nc = 0;
  const u0 = Math.max(0, Math.floor(cx - rb)),
    u1 = Math.min(w - 1, Math.ceil(cx + rb)),
    v0 = Math.max(0, Math.floor(cy - rb)),
    v1 = Math.min(h - 1, Math.ceil(cy + rb));
  for (let y = v0; y <= v1; y++)
    for (let x = u0; x <= u1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r1) {
        si += D[y * w + x];
        ni++;
        if (d <= r0) {
          sc += D[y * w + x];
          nc++;
        }
      } else if (d >= ra && d <= rb) {
        sr += D[y * w + x];
        nr++;
      }
    }
  return {
    x: cx,
    y: cy,
    s: ni ? si / ni : 0,
    ring: nr ? sr / nr : 0,
    core: nc ? sc / nc : 0,
    shift,
  };
} // s=点の濃さ、ring=まわりの濃さ、core=中心の濃さ
function solve(M, V) {
  const n = V.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++)
      if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    [V[c], V[p]] = [V[p], V[c]];
    if (Math.abs(M[c][c]) < 1e-11) return null;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) M[r][k] -= f * M[c][k];
      V[r] -= f * V[c];
    }
  }
  return V.map((v, i) => v / M[i][i]);
}
function fitModel(obs, persp, cx, cy, S, K) {
  const n = persp ? 8 : 6,
    M = Array.from({ length: n }, () => new Array(n).fill(0)),
    V = new Array(n).fill(0);
  const add = (row, b) => {
    for (let a = 0; a < n; a++) {
      if (!row[a]) continue;
      V[a] += row[a] * b;
      for (let c = 0; c < n; c++) M[a][c] += row[a] * row[c];
    }
  };
  for (const o of obs) {
    const u = o[0] * K,
      v = o[1] * K,
      x = (o[2] - cx) / S,
      y = (o[3] - cy) / S;
    if (persp) {
      add([u, v, 1, 0, 0, 0, -u * x, -v * x], x);
      add([0, 0, 0, u, v, 1, -u * y, -v * y], y);
    } else {
      add([u, v, 1, 0, 0, 0], x);
      add([0, 0, 0, u, v, 1], y);
    }
  }
  const s = solve(M, V);
  if (!s) return null;
  const g = persp ? s[6] : 0,
    hh = persp ? s[7] : 0;
  return [
    (S * s[0] + cx * g) * K,
    (S * s[1] + cx * hh) * K,
    S * s[2] + cx,
    (S * s[3] + cy * g) * K,
    (S * s[4] + cy * hh) * K,
    S * s[5] + cy,
    g * K,
    hh * K,
  ];
}
const GOFF = 220,
  GW = 2 * GOFF + 1;
function growLattice(D, w, h, seed) {
  let H = [
    seed.a1[0],
    seed.a2[0],
    seed.ox,
    seed.a1[1],
    seed.a2[1],
    seed.oy,
    0,
    0,
  ];
  const st = new Uint8Array(GW * GW),
    px = new Float32Array(GW * GW),
    py = new Float32Array(GW * GW),
    fr = new Float32Array(GW * GW * 4),
    dots = []; // st: 1=点が見つかった格子点。fr: その点のまわりの格子の向きと間隔
  const base = (i, j) => {
    const z = H[6] * i + H[7] * j + 1;
    return [(H[0] * i + H[1] * j + H[2]) / z, (H[3] * i + H[4] * j + H[5]) / z];
  };
  const den = (i, j) => H[6] * i + H[7] * j + 1;
  const basePitch = (i, j) => {
    const p = base(i, j),
      a = base(i + 1, j),
      b = base(i, j + 1);
    return Math.min(
      Math.hypot(a[0] - p[0], a[1] - p[1]),
      Math.hypot(b[0] - p[0], b[1] - p[1]),
      Math.hypot(a[0] - b[0], a[1] - b[1]),
    );
  };
  const p0 = basePitch(0, 0);
  if (!(p0 >= 3.2) || p0 > Math.max(w, h) / 3) return null;
  {
    // FFTの位相だけでは半点ほどずれることがあるので、1マスの中で位置を探し直す
    let best = -1,
      bu = 0,
      bv = 0;
    for (let a = 0; a < 8; a++)
      for (let b = 0; b < 8; b++) {
        const du = a / 8,
          dv = b / 8;
        let s = 0;
        for (let j = -3; j <= 3; j++)
          for (let i = -3; i <= 3; i++) {
            if (Math.abs(i + j) > 3) continue;
            const p = base(i + du, j + dv),
              x = Math.round(p[0]),
              y = Math.round(p[1]);
            if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
            s +=
              D[y * w + x] * 2 +
              D[y * w + x - 1] +
              D[y * w + x + 1] +
              D[(y - 1) * w + x] +
              D[(y + 1) * w + x];
          }
        if (s > best) {
          best = s;
          bu = du;
          bv = dv;
        }
      }
    const o = base(bu, bv);
    H[2] = o[0];
    H[5] = o[1];
  }
  const cx = H[2],
    cy = H[5];
  // 位置の予測：近く（4マス以内）で見つかった点から、その場所だけの格子の傾きと間隔を求める。
  // 写真の遠近やレンズのゆがみがあっても、近所どうしなら格子はほぼまっすぐなので、これで外へたどっていける。
  // 近くの点が少ない・一列に並んでいるときは、となりの点が持っている傾きと間隔を手がかりに補う（LAMが効く最小二乗）
  const LAM = 0.5,
    predict = (i, j) => {
      let n = 0,
        Su = 0,
        Sv = 0,
        Suu = 0,
        Suv = 0,
        Svv = 0,
        Sx = 0,
        Sy = 0,
        Sux = 0,
        Svx = 0,
        Suy = 0,
        Svy = 0,
        sw = 0,
        ax = 0,
        ay = 0,
        bx = 0,
        by = 0;
      for (let dj = -4; dj <= 4; dj++) {
        const lo = Math.max(-4, -4 - dj),
          hi = Math.min(4, 4 - dj);
        for (let di = lo; di <= hi; di++) {
          const k = (i + di + GOFF) * GW + j + dj + GOFF;
          if (st[k] !== 1) continue;
          const x = px[k],
            y = py[k];
          n++;
          Su += di;
          Sv += dj;
          Suu += di * di;
          Suv += di * dj;
          Svv += dj * dj;
          Sx += x;
          Sy += y;
          Sux += di * x;
          Svx += dj * x;
          Suy += di * y;
          Svy += dj * y;
          const X = di + dj / 2,
            d2 = X * X + 0.75 * dj * dj,
            wt = 1 / (d2 * d2 + 0.2),
            f = k * 4;
          ax += wt * fr[f];
          ay += wt * fr[f + 1];
          bx += wt * fr[f + 2];
          by += wt * fr[f + 3];
          sw += wt;
        }
      }
      if (n) {
        ax /= sw;
        ay /= sw;
        bx /= sw;
        by /= sw;
        const A = Suu + LAM,
          B = Suv,
          C = Su,
          E = Svv + LAM,
          F = Sv,
          G = n,
          det = A * (E * G - F * F) - B * (B * G - F * C) + C * (B * F - E * C);
        if (det > 1e-9) {
          const sol = (r0, r1, r2) => [
            (r0 * (E * G - F * F) -
              B * (r1 * G - F * r2) +
              C * (r1 * F - E * r2)) /
              det,
            (A * (r1 * G - F * r2) -
              r0 * (B * G - F * C) +
              C * (B * r2 - r1 * C)) /
              det,
            (A * (E * r2 - r1 * F) -
              B * (B * r2 - r1 * C) +
              r0 * (B * F - E * C)) /
              det,
          ];
          const X = sol(Sux + LAM * ax, Svx + LAM * bx, Sx),
            Y = sol(Suy + LAM * ay, Svy + LAM * by, Sy),
            pl = Math.min(
              Math.hypot(X[0], Y[0]),
              Math.hypot(X[1], Y[1]),
              Math.hypot(X[0] - X[1], Y[0] - Y[1]),
            );
          if (pl > p0 * 0.3 && pl < p0 * 3.5)
            return [X[2], Y[2], pl, X[0], Y[0], X[1], Y[1]];
        }
      }
      const b = base(i, j),
        a1 = base(i + 1, j),
        a2 = base(i, j + 1);
      ax = a1[0] - b[0];
      ay = a1[1] - b[1];
      bx = a2[0] - b[0];
      by = a2[1] - b[1]; // まわりに点が無いとき：全体の形（射影変換）から
      return [
        b[0],
        b[1],
        Math.min(
          Math.hypot(ax, ay),
          Math.hypot(bx, by),
          Math.hypot(ax - bx, ay - by),
        ),
        ax,
        ay,
        bx,
        by,
      ];
    };
  let level = 0.2,
    maxD2 = 0,
    fitAt = 0;
  const inRange = (i, j) => Math.abs(i) < GOFF - 6 && Math.abs(j) < GOFF - 6;
  const tryPoint = (i, j) => {
    const k = (i + GOFF) * GW + j + GOFF;
    if (st[k] === 1 || !inRange(i, j) || den(i, j) < 0.25) return false;
    const p = predict(i, j);
    if (p[0] < 2 || p[1] < 2 || p[0] > w - 3 || p[1] > h - 3 || p[2] < 2.4)
      return false;
    const m = measure(D, w, h, p[0], p[1], p[2]);
    if (
      !(
        m.s >= Math.max(0.08, 0.45 * level) &&
        m.ring < 0.8 * m.s &&
        m.core >= 0.9 * m.s &&
        m.shift <= 0.3
      )
    )
      return false; // 丸い点が1つ、予測の近くにあるときだけ採用（2つの点のあいだ等は採らない）
    st[k] = 1;
    px[k] = m.x;
    py[k] = m.y;
    fr[k * 4] = p[3];
    fr[k * 4 + 1] = p[4];
    fr[k * 4 + 2] = p[5];
    fr[k * 4 + 3] = p[6];
    dots.push([i, j, m.x, m.y, m.s, p[2]]);
    const X = i + j / 2,
      d2 = X * X + 0.75 * j * j;
    if (d2 > maxD2) maxD2 = d2;
    return true;
  };
  let queued = new Uint8Array(GW * GW),
    queue = [],
    head = 0;
  const pushNear = (i, j, rad) => {
    for (let dj = -rad; dj <= rad; dj++)
      for (let di = -rad; di <= rad; di++) {
        if (Math.abs(di + dj) > rad) continue;
        const k = (i + di + GOFF) * GW + j + dj + GOFF;
        if (queued[k] || st[k] === 1 || !inRange(i + di, j + dj)) continue;
        queued[k] = 1;
        queue.push(i + di, j + dj);
      }
  };
  {
    const ring = [];
    for (let j = -3; j <= 3; j++)
      for (let i = -3; i <= 3; i++)
        if (Math.abs(i + j) <= 3)
          ring.push([i, j, (i + j / 2) ** 2 + 0.75 * j * j]);
    ring.sort((a, b) => a[2] - b[2]);
    for (const q of ring) tryPoint(q[0], q[1]);
  } // 出発点のまわり3マスを、近い順に。ここで点が足りなければ、この窓からは始めない
  if (dots.length < 5) return null;
  const refit = () => {
    fitAt = dots.length;
    const sv = dots.map((o) => o[4]).sort((a, b) => a - b);
    level = sv[sv.length >> 1];
    let Hn = fitModel(dots, dots.length >= 20, cx, cy, p0 * 16, 1 / 16);
    if (!Hn) return;
    const res = (o) => {
      const z = Hn[6] * o[0] + Hn[7] * o[1] + 1;
      return Math.hypot(
        (Hn[0] * o[0] + Hn[1] * o[1] + Hn[2]) / z - o[2],
        (Hn[3] * o[0] + Hn[4] * o[1] + Hn[5]) / z - o[3],
      );
    };
    const keep = dots.filter((o) => res(o) < 0.25 * o[5]);
    if (
      keep.length >= Math.max(6, dots.length * 0.5) &&
      keep.length < dots.length
    )
      Hn = fitModel(keep, keep.length >= 20, cx, cy, p0 * 16, 1 / 16) || Hn;
    const old = H;
    H = Hn;
    const pn = basePitch(0, 0);
    if (!(pn > p0 * 0.5 && pn < p0 * 2)) H = old;
  };
  refit();
  // 見つかった点のとなり（3マス以内）へ、外に向かってたどる。離れた場所へ飛び移ることはしない（格子の番号を1つずらして数えてしまうのを防ぐ）
  for (let round = 0; round < 6; round++) {
    const before = dots.length;
    queued = new Uint8Array(GW * GW);
    queue = [];
    head = 0;
    for (const o of dots.slice()) pushNear(o[0], o[1], 3);
    while (head < queue.length) {
      const i = queue[head++],
        j = queue[head++];
      if (tryPoint(i, j)) {
        pushNear(i, j, 3);
        if (dots.length >= fitAt * 1.5 + 10) refit();
      }
      if (dots.length > 60000) break;
    }
    refit();
    if (dots.length === before) break;
  }
  if (dots.length < 40) return null;
  refit(); /* 点が少なすぎる格子（タイル1枚ぶんほども無い）は、見まちがいとして捨てる */
  return {
    predict,
    base,
    den,
    R: Math.min(GOFF - 8, Math.sqrt(maxD2) + 12),
    level,
    p0: basePitch(0, 0),
    obs: dots.length,
    dots,
  };
}
function sampleLattice(D, w, h, lat) {
  const I = [],
    J = [],
    S = [],
    X = [],
    Y = [],
    idx = new Map(),
    R2 = lat.R * lat.R,
    lim = Math.ceil(lat.R * 1.2);
  for (let j = -lim; j <= lim; j++)
    for (let i = -lim; i <= lim; i++) {
      const Xi = i + j / 2,
        Yi = j * SQ3;
      if (
        Xi * Xi + Yi * Yi > R2 ||
        Math.abs(i) >= GOFF - 6 ||
        Math.abs(j) >= GOFF - 6
      )
        continue;
      if (lat.den(i, j) < 0.25) continue;
      const p = lat.predict(i, j);
      if (p[0] < 2 || p[1] < 2 || p[0] > w - 3 || p[1] > h - 3 || p[2] < 2.4)
        continue;
      const m = measure(D, w, h, p[0], p[1], p[2]);
      idx.set(i * 4096 + j, I.length);
      I.push(i);
      J.push(j);
      S.push(m.s);
      X.push(m.x);
      Y.push(m.y);
    }
  const n = I.length,
    B = new Uint8Array(n),
    nb = [];
  for (let t = 0; t < n; t++) {
    nb.length = 0;
    for (let dj = -4; dj <= 4; dj++)
      for (let di = -4; di <= 4; di++) {
        const k = idx.get((I[t] + di) * 4096 + J[t] + dj);
        if (k !== undefined) nb.push(S[k]);
      }
    nb.sort((a, b) => a - b);
    const q = nb[Math.floor(nb.length * 0.85)];
    B[t] = S[t] > Math.max(0.45 * q, 0.2 * lat.level) ? 1 : 0;
  } // その場所の点の濃さを基準に0/1を決める（反射対策）
  return { n, I, J, S, X, Y, B };
}

/* --- 手順③：向き12通り（回転6×裏返し）×ずれ64通り。全タイルの目印の一致で決める --- */
const SYMS = (() => {
  const mul = (A, B) => [
      A[0] * B[0] + A[1] * B[2],
      A[0] * B[1] + A[1] * B[3],
      A[2] * B[0] + A[3] * B[2],
      A[2] * B[1] + A[3] * B[3],
    ],
    R = [0, -1, 1, 1],
    M = [0, 1, 1, 0],
    o = [];
  let c = [1, 0, 0, 1];
  for (let k = 0; k < 6; k++) {
    o.push(c, mul(c, M));
    c = mul(c, R);
  }
  return o;
})();
function orientations(st) {
  const res = [],
    n = st.n,
    Q = new Int32Array(n),
    Rr = new Int32Array(n);
  for (let s = 0; s < 12; s++) {
    const [a, b, c, d] = SYMS[s];
    let q0 = 1e9,
      r0 = 1e9,
      q1 = -1e9,
      r1 = -1e9;
    for (let t = 0; t < n; t++) {
      const q = a * st.I[t] + b * st.J[t],
        r = c * st.I[t] + d * st.J[t];
      Q[t] = q;
      Rr[t] = r;
      if (q < q0) q0 = q;
      if (q > q1) q1 = q;
      if (r < r0) r0 = r;
      if (r > r1) r1 = r;
    }
    const ty0 = (r0 >> 3) - 1,
      TH = ((r1 + 8) >> 3) - ty0 + 2,
      tx0 = ((q0 + (r0 >> 1)) >> 3) - 1,
      TW = ((q1 + 8 + ((r1 + 8) >> 1)) >> 3) - tx0 + 2,
      dots = new Int16Array(TW * TH),
      ms = new Int16Array(TW * TH);
    for (let o = 0; o < 64; o++) {
      const dq = o & 7,
        dr = o >> 3;
      dots.fill(0);
      ms.fill(0);
      for (let t = 0; t < n; t++) {
        const r = Rr[t] + dr,
          cc = Q[t] + dq + (r >> 1),
          k = ((cc >> 3) - tx0) * TH + (r >> 3) - ty0,
          ty = CELLTYPE[(r & 7) * 8 + (cc & 7)],
          bit = st.B[t];
        dots[k] += bit;
        if (ty >= 0) ms[k] += ty === bit ? 1 : -1;
      }
      let score = 0;
      for (let k = 0; k < dots.length; k++) if (dots[k] >= 6) score += ms[k]; // 点のあるタイルだけ数える（余白は手がかりにしない）
      res.push({ s, dq, dr, score });
    }
  }
  return res.sort((x, y) => y.score - x.score);
}
/* --- 手順④：決めた向きと境目でタイルを切り出し、誤り訂正にかける --- */
function tilesFor(st, hy) {
  const [a, b, c, d] = SYMS[hy.s],
    map = new Map();
  for (let t = 0; t < st.n; t++) {
    const q = a * st.I[t] + b * st.J[t] + hy.dq,
      r = c * st.I[t] + d * st.J[t] + hy.dr,
      cc = q + (r >> 1),
      key = (cc >> 3) + "," + (r >> 3);
    let o = map.get(key);
    if (!o) {
      o = {
        tx: cc >> 3,
        ty: r >> 3,
        cells: new Int8Array(64).fill(-1),
        known: 0,
        dots: 0,
      };
      map.set(key, o);
    }
    o.cells[(r & 7) * 8 + (cc & 7)] = st.B[t];
    o.known++;
    o.dots += st.B[t];
  }
  const out = [];
  for (const o of map.values()) {
    if (o.known < 64) o.st = "out";
    else if (o.dots <= 5) o.st = "blank";
    else {
      Object.assign(o, readTile(o.cells));
      o.st = o.ok && o.marks >= 3 ? "ok" : "bad";
    }
    out.push(o);
  }
  return out;
}
function tileQuad(r, tx, ty) {
  const [a, b, c, d] = SYMS[r.hy.s],
    det = a * d - b * c,
    f = r.ws,
    out = [];
  for (const [X, rr0] of [
    [8 * tx - 0.25, 8 * ty - 0.5],
    [8 * tx + 7.75, 8 * ty - 0.5],
    [8 * tx + 7.75, 8 * ty + 7.5],
    [8 * tx - 0.25, 8 * ty + 7.5],
  ]) {
    const q = X - rr0 / 2 - r.hy.dq,
      rr = rr0 - r.hy.dr,
      i = (d * q - b * rr) / det,
      j = (-c * q + a * rr) / det;
    if (r.lat.den(i, j) < 0.25) return null;
    const p = r.lat.base(i, j);
    out.push([(p[0] + 0.5) * f - 0.5, (p[1] + 0.5) * f - 0.5]);
  }
  return out.some(
    (p) => !(Math.abs(p[0]) < 4 * r.w && Math.abs(p[1]) < 4 * r.h),
  )
    ? null
    : out;
}

/* --- 全体：写真（ImageData）を読む --- */
function readImage(id) {
  const t0 = performance.now(),
    w = id.width,
    h = id.height,
    g = grayOf(id);
  let best = null;
  const hist = new Uint32Array(256);
  let cnt = 0;
  for (let i = 0; i < g.length; i += 7) {
    hist[g[i] | 0]++;
    cnt++;
  }
  let med = 0;
  for (let a = 0; med < 256; med++) {
    a += hist[med];
    if (a >= cnt / 2) break;
  }
  for (const inv of med < 100 ? [true, false] : [false, true]) {
    // 地が暗い写真は、明るい点として先に試す
    const D = darkness(g, w, h, inv),
      small = new Map(),
      sh = (f) => {
        if (!small.has(f)) small.set(f, shrink(D, w, h, f));
        return small.get(f);
      },
      tried = [];
    for (const f of scaleFactors(w, h)) {
      // 粗い縮尺から。読めなければ細かい縮尺でやり直す
      if (performance.now() - t0 > (readImage.budget || 5000))
        break; /* 時間切れ：見つかった中でいちばん良い結果を返す */
      for (const c of findLattices(sh(f))) {
        if (performance.now() - t0 > (readImage.budget || 5000)) break;
        const seed = seedLattice(c);
        if (!seed) continue;
        if (
          tried.some(
            (t) =>
              Math.abs(t.pitch - seed.pitch) < 0.06 * seed.pitch &&
              Math.hypot(t.ox - seed.ox, t.oy - seed.oy) < 3 * seed.pitch,
          )
        )
          continue;
        tried.push(seed);
        const ws =
            seed.pitch < 9 ? 0.5 : Math.max(1, Math.floor(seed.pitch / 8)),
          W = sh(ws),
          sd =
            ws === 1
              ? seed
              : {
                  a1: seed.a1.map((v) => v / ws),
                  a2: seed.a2.map((v) => v / ws),
                  ox: (seed.ox + 0.5) / ws - 0.5,
                  oy: (seed.oy + 0.5) / ws - 0.5,
                }; // 点の間隔が8〜18画素になる縮尺で測る（細かすぎるときは2倍に拡大）
        const lat = growLattice(W.d, W.w, W.h, sd);
        if (!lat) continue;
        const st = sampleLattice(W.d, W.w, W.h, lat);
        if (st.n < 60) continue;
        const hys = orientations(st);
        let pick = null;
        // 目印の合い方が上位の向きを順に確かめる。誤り訂正・CRC-32まで通った向きが見つかれば、それを採用
        for (let i = 0; i < Math.min(96, hys.length); i++) {
          if (i >= 4 && hys[i].score < 0.6 * hys[0].score) break;
          const tiles = tilesFor(st, hys[i]);
          let q = 0;
          for (const t of tiles) if (t.st === "ok") q += trust(t) <= 1 ? 3 : 1;
          if (!q) continue;
          const res = assemble(tiles),
            r = {
              res,
              lat,
              st,
              hy: hys[i],
              inv,
              q,
              w,
              h,
              ws,
              pitch: lat.p0 * ws,
            };
          if (res.type !== "none") {
            r.ms = performance.now() - t0;
            return r;
          }
          if (!best || q > best.q) best = r;
        }
      }
    }
  } // 暗い点として読めなかったら、明るい点（地が暗い刻印）として読み直す
  if (best) best.ms = performance.now() - t0;
  return best;
}

/* --- かんたんに使うための関数（ライブラリ利用者向け） ---
   本文 text（例："S1/101/HANA-8787/000001"）から、SEIZA コードの PNG 画像を data URL で返す。
   opt.appends：追記タイル [{ proc: 工程番号1〜8, day: toDay("YYYY-MM-DD"), company: 会社番号, result: 0〜4 }]
   opt.slots：追記タイルの枠の数（工程の数。初期値 8）
   opt.pixel：点の間隔（画素）。省略すると大きさに合わせて自動 */
function makeCodeImage(text, opt = {}) {
  const slots = opt.slots == null ? 8 : opt.slots;
  const sym = buildSymbol({
    text,
    mode: "auto",
    level: opt.level || 2,
    slots,
    appends: (opt.appends || []).filter((a) => a.proc >= 1 && a.proc <= slots),
  });
  const p =
    opt.pixel || Math.max(8, Math.min(22, Math.floor(900 / (sym.cols + 4))));
  const cv = document.createElement("canvas");
  drawSymbol(cv, sym, p, { margin: 2 });
  return cv.toDataURL("image/png");
}
// console.log(makeCodeImage("A"));

/* --- SEIZA Tracker 用の関数（アプリから呼ぶのはこの2つ） --- */

// 記録の配列（DB の records：step_no・done_on・company_no・result）から、
// 追記タイル入りのコード画像を作る。工程が進むほどコードが大きくなる。
function makeCodeFromRecords(text, records = []) {
  const appends = records.map((r) => {
    const d = new Date(r.done_on); // DB の日付（世界時間）を、この端末の日付にする
    const ymd = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    return { proc: r.step_no, day: toDay(ymd), company: r.company_no, result: r.result };
  });
  let slots = 0; // 枠の数 ＝ いちばん大きい工程番号
  records.forEach((r) => {
    if (r.step_no > slots) slots = r.step_no;
  });
  return makeCodeImage(text, { appends, slots });
}

// 画像ファイル（<input type="file"> で選んだもの）を読んで、中身を返す。
// 返すもの：{ msg: { text: 本文 }, appends: [{ proc, day, company, result }] }。読めなければ null。
// 使い方：const data = await readCodeFromFile(file);
function readCodeFromFile(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement("canvas"); // 画素を取り出すための作業台
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const result = readImage(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (result && result.res.msg) resolve(result.res);
      else resolve(null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export {
  makeCodeFromRecords,
  readCodeFromFile,
  makeCodeImage,
  buildSymbol,
  drawSymbol,
  readImage,
  tileQuad,
  toDay,
  fromDay,
  RESULT_NAME,
  MODE_NAME,
  link5,
  appendBytes,
  parseAppend,
};
