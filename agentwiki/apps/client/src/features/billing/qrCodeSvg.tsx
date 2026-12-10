import React, { useMemo } from 'react';

// ISO/IEC 18004 QR Code Byte-Mode Encoder (ECC Level L, Versions 1..10, up to 271 UTF-8 bytes).
// Zero external dependencies; renders a pure inline <svg> compatible with strict CSP.

const VERSION_SPECS: Array<{ totalCodewords: number; ecCodewordsPerBlock: number; numBlocks1: number; dataPerBlock1: number; numBlocks2: number; dataPerBlock2: number; alignment: number[] }> = [
  { totalCodewords: 0, ecCodewordsPerBlock: 0, numBlocks1: 0, dataPerBlock1: 0, numBlocks2: 0, dataPerBlock2: 0, alignment: [] },
  { totalCodewords: 26, ecCodewordsPerBlock: 7, numBlocks1: 1, dataPerBlock1: 19, numBlocks2: 0, dataPerBlock2: 0, alignment: [] },
  { totalCodewords: 44, ecCodewordsPerBlock: 10, numBlocks1: 1, dataPerBlock1: 34, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 18] },
  { totalCodewords: 70, ecCodewordsPerBlock: 15, numBlocks1: 1, dataPerBlock1: 55, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 22] },
  { totalCodewords: 100, ecCodewordsPerBlock: 20, numBlocks1: 1, dataPerBlock1: 80, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 26] },
  { totalCodewords: 134, ecCodewordsPerBlock: 26, numBlocks1: 1, dataPerBlock1: 108, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 30] },
  { totalCodewords: 172, ecCodewordsPerBlock: 18, numBlocks1: 2, dataPerBlock1: 68, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 34] },
  { totalCodewords: 196, ecCodewordsPerBlock: 20, numBlocks1: 2, dataPerBlock1: 78, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 22, 38] },
  { totalCodewords: 242, ecCodewordsPerBlock: 24, numBlocks1: 2, dataPerBlock1: 97, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 24, 42] },
  { totalCodewords: 292, ecCodewordsPerBlock: 30, numBlocks1: 2, dataPerBlock1: 116, numBlocks2: 0, dataPerBlock2: 0, alignment: [6, 26, 46] },
  { totalCodewords: 346, ecCodewordsPerBlock: 18, numBlocks1: 2, dataPerBlock1: 68, numBlocks2: 2, dataPerBlock2: 69, alignment: [6, 28, 50] },
];

function gfMul(x: number, y: number): number {
  let r = 0;
  for (let i = 7; i >= 0; i -= 1) {
    r = (r << 1) ^ ((r >> 7) * 0x11d);
    r ^= ((y >> i) & 1) * x;
  }
  return r;
}

function rsDivisor(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data: Uint8Array, divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.copyWithin(0, 1);
    result[divisor.length - 1] = 0;
    for (let i = 0; i < divisor.length; i += 1) {
      result[i] ^= gfMul(divisor[i], factor);
    }
  }
  return result;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const payload = new TextEncoder().encode(text);
  let version = 1;
  for (; version <= 10; version += 1) {
    const spec = VERSION_SPECS[version];
    const dataCap = spec.numBlocks1 * spec.dataPerBlock1 + spec.numBlocks2 * spec.dataPerBlock2;
    const countBits = version < 10 ? 8 : 16;
    const neededBits = 4 + countBits + payload.length * 8;
    if (neededBits <= dataCap * 8) break;
  }
  if (version > 10) {
    throw new Error('QR payload exceeds supported length');
  }

  const spec = VERSION_SPECS[version];
  const dataCapBytes = spec.numBlocks1 * spec.dataPerBlock1 + spec.numBlocks2 * spec.dataPerBlock2;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };

  // Byte mode indicator (0100) + character count
  pushBits(0b0100, 4);
  pushBits(payload.length, version < 10 ? 8 : 16);
  for (const b of payload) pushBits(b, 8);

  const maxBits = dataCapBytes * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(dataCapBytes);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let v = 0;
    for (let j = 0; j < 8; j += 1) v = (v << 1) | bits[i * 8 + j];
    dataBytes[i] = v;
  }
  for (let i = bits.length / 8, padIdx = 0; i < dataCapBytes; i += 1, padIdx += 1) {
    dataBytes[i] = padIdx % 2 === 0 ? 0xec : 0x11;
  }

  // Split into blocks & compute Reed-Solomon ECC
  const divisor = rsDivisor(spec.ecCodewordsPerBlock);
  const blocks: Array<{ data: Uint8Array; ecc: Uint8Array }> = [];
  let offset = 0;
  for (let b = 0; b < spec.numBlocks1; b += 1) {
    const slice = dataBytes.subarray(offset, offset + spec.dataPerBlock1);
    offset += spec.dataPerBlock1;
    blocks.push({ data: slice, ecc: rsRemainder(slice, divisor) });
  }
  for (let b = 0; b < spec.numBlocks2; b += 1) {
    const slice = dataBytes.subarray(offset, offset + spec.dataPerBlock2);
    offset += spec.dataPerBlock2;
    blocks.push({ data: slice, ecc: rsRemainder(slice, divisor) });
  }

  const interleaved: number[] = [];
  const maxDataLen = Math.max(spec.dataPerBlock1, spec.dataPerBlock2);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of blocks) {
      if (i < blk.data.length) interleaved.push(blk.data[i]);
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (const blk of blocks) interleaved.push(blk.ecc[i]);
  }

  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunc = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark;
    isFunc[y][x] = true;
  };

  // Finder patterns + separators
  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Timing patterns
  for (let i = 0; i < size; i += 1) {
    if (!isFunc[6][i]) setFunc(i, 6, i % 2 === 0);
    if (!isFunc[i][6]) setFunc(6, i, i % 2 === 0);
  }

  // Alignment patterns
  const align = spec.alignment;
  for (let i = 0; i < align.length; i += 1) {
    for (let j = 0; j < align.length; j += 1) {
      if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) {
        continue;
      }
      const cx = align[j];
      const cy = align[i];
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFunc(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Reserve format bits + dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      if (!isFunc[8][i]) setFunc(i, 8, false);
      if (!isFunc[i][8]) setFunc(8, i, false);
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(size - 1 - i, 8, false);
    if (i < 7) setFunc(8, size - 1 - i, false);
  }
  setFunc(8, size - 8, true);

  // Version info for version >= 7
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const vBits = (version << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vBits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Zigzag data placement
  let bitIdx = 0;
  const totalBits = interleaved.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunc[y][x] && bitIdx < totalBits) {
          const dark = ((interleaved[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
          modules[y][x] = dark;
          bitIdx += 1;
        }
      }
    }
  }

  // Apply mask 0: (x + y) % 2 === 0 and write ECC Level L (01) + mask 0 (000) format bits
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!isFunc[y][x] && (x + y) % 2 === 0) {
        modules[y][x] = !modules[y][x];
      }
    }
  }

  const formatData = (0b01 << 3) | 0;
  let fRem = formatData;
  for (let i = 0; i < 10; i += 1) fRem = (fRem << 1) ^ ((fRem >> 9) * 0x537);
  const formatBits = ((formatData << 10) | fRem) ^ 0x5412;
  const fBit = (i: number) => ((formatBits >>> i) & 1) !== 0;

  for (let i = 0; i <= 5; i += 1) modules[8][i] = fBit(i);
  modules[8][7] = fBit(6);
  modules[8][8] = fBit(7);
  modules[7][8] = fBit(8);
  for (let i = 9; i < 15; i += 1) modules[14 - i][8] = fBit(i);

  for (let i = 0; i < 8; i += 1) modules[8][size - 1 - i] = fBit(i);
  for (let i = 8; i < 15; i += 1) modules[size - 15 + i][8] = fBit(i);
  modules[size - 8][8] = true;

  return modules;
}

export const QrCodeSvg: React.FC<{ value: string; size?: number; label?: string }> = ({
  value,
  size = 184,
  label = 'Payment QR Code',
}) => {
  const { pathD, viewSize } = useMemo(() => {
    const matrix = encodeQrMatrix(value);
    const quiet = 2;
    const n = matrix.length;
    const segments: string[] = [];
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        if (matrix[y][x]) {
          segments.push(`M${x + quiet},${y + quiet}h1v1h-1z`);
        }
      }
    }
    return { pathD: segments.join(''), viewSize: n + quiet * 2 };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      className="mx-auto rounded-lg bg-white"
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      <path d={pathD} fill="#111827" />
    </svg>
  );
};
