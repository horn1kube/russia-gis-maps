import { open, readFile, rename, writeFile } from 'node:fs/promises';

// Layout of Valhalla's live traffic extract (valhalla/baldr/traffictile.h, scripts/valhalla_build_extract):
// an uncompressed tar with one member per routing tile; each member is a 32-byte TrafficTileHeader
// (u64 tile_id, u64 last_update, u32 directed_edge_count, u32 version, u32 spare, u32 spare)
// followed by one 64-bit TrafficSpeed per directed edge, in the tile's edge order.
const TAR_BLOCK = 512;
const HEADER_SIZE = 32;
const SPEED_SIZE = 8;
const UNKNOWN_SPEED_RAW = 127;
const MAX_CONGESTION = 63;
export const MAX_SPEED_KMH = 252;

export const LIMITS = { segments: 200, pointsPerSegment: 500, edges: 20000 };
const TRACE_CONCURRENCY = 8;

export class TrafficError extends Error {
  constructor(status, code, detail = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

/** Packs a speed into a TrafficSpeed record covering the whole edge; 0 km/h marks the edge as closed. */
export function encodeSpeed(kmh) {
  const raw = kmh <= 0 ? 0 : Math.min(UNKNOWN_SPEED_RAW - 1, Math.max(1, Math.round(kmh / 2)));
  const fields = [
    [raw, 7], // overall speed, 2 km/h steps
    [raw, 7], // subsegment 1 speed
    [UNKNOWN_SPEED_RAW, 7], // subsegment 2 (unused, breakpoint1 = 255 covers the edge)
    [UNKNOWN_SPEED_RAW, 7], // subsegment 3
    [255, 8], // breakpoint1: end of edge
    [255, 8], // breakpoint2
    [raw === 0 ? MAX_CONGESTION : 0, 6], // congestion1: 63 = stopped
    [0, 6],
    [0, 6],
    [0, 1], // has_incidents
    [0, 1], // spare
  ];
  let value = 0n;
  let shift = 0n;
  for (const [v, bits] of fields) {
    value |= BigInt(v) << shift;
    shift += BigInt(bits);
  }
  const buf = Buffer.alloc(SPEED_SIZE);
  buf.writeBigUInt64LE(value);
  return buf;
}

/** Splits a Valhalla GraphId value into its tile (level | tile id << 3) and edge index within the tile. */
export function splitEdgeId(value) {
  const v = BigInt(value);
  const level = v & 7n;
  const tileId = (v >> 3n) & 0x3fffffn;
  return { tile: String(level | (tileId << 3n)), index: Number((v >> 25n) & 0x1fffffn) };
}

const tarString = (buf, start, length) => {
  const end = buf.indexOf(0, start);
  return buf.toString('utf8', start, end === -1 || end > start + length ? start + length : end);
};

/** Reads the tar member table and maps each traffic tile id to where its speed records start. */
export async function indexTrafficExtract(path) {
  const fh = await open(path, 'r');
  try {
    const tiles = new Map();
    const { size: fileSize } = await fh.stat();
    const header = Buffer.alloc(TAR_BLOCK);
    let pos = 0;
    let longName = null;
    while (pos + TAR_BLOCK <= fileSize) {
      await fh.read(header, 0, TAR_BLOCK, pos);
      if (header.every((b) => b === 0)) break;
      const size = parseInt(tarString(header, 124, 12).trim() || '0', 8);
      const type = String.fromCharCode(header[156] || 48);
      const prefix = tarString(header, 345, 155);
      const name = longName ?? (prefix ? `${prefix}/${tarString(header, 0, 100)}` : tarString(header, 0, 100));
      const data = pos + TAR_BLOCK;
      longName = null;
      if (type === 'x' || type === 'L') {
        const body = Buffer.alloc(size);
        await fh.read(body, 0, size, data);
        if (type === 'L') longName = tarString(body, 0, size);
        else longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1] ?? null;
      } else if ((type === '0' || type === '\0') && name.endsWith('.gph') && size >= HEADER_SIZE) {
        const th = Buffer.alloc(HEADER_SIZE);
        await fh.read(th, 0, HEADER_SIZE, data);
        const edgeCount = th.readUInt32LE(16);
        if (size >= HEADER_SIZE + edgeCount * SPEED_SIZE) {
          tiles.set(String(th.readBigUInt64LE(0)), { speeds: data + HEADER_SIZE, edgeCount, name });
        }
      }
      pos = data + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
    }
    return tiles;
  } finally {
    await fh.close();
  }
}

function validate(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.segments)) {
    throw new TrafficError(400, 'segments_required');
  }
  if (body.segments.length > LIMITS.segments) {
    throw new TrafficError(400, 'too_many_segments', { max: LIMITS.segments });
  }
  const ids = new Set();
  return body.segments.map((s, i) => {
    const bad = (reason) => new TrafficError(400, 'invalid_segment', { index: i, reason });
    if (!s || typeof s !== 'object') throw bad('segment must be an object');
    if (typeof s.id !== 'string' || !s.id) throw bad('id must be a non-empty string');
    if (ids.has(s.id)) throw bad('duplicate id');
    ids.add(s.id);
    if (!Array.isArray(s.shape) || s.shape.length < 2) throw bad('shape needs at least two [lat, lon] points');
    if (s.shape.length > LIMITS.pointsPerSegment) throw bad(`shape has more than ${LIMITS.pointsPerSegment} points`);
    for (const p of s.shape) {
      const ok = Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
        && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
      if (!ok) throw bad('shape points must be [lat, lon]');
    }
    if (!Number.isFinite(s.speedKmh) || s.speedKmh < 0 || s.speedKmh > MAX_SPEED_KMH) {
      throw bad(`speedKmh must be between 0 and ${MAX_SPEED_KMH}`);
    }
    if (s.bothDirections !== undefined && typeof s.bothDirections !== 'boolean') throw bad('bothDirections must be boolean');
    return { id: s.id, shape: s.shape.map(([lat, lon]) => [lat, lon]), speedKmh: s.speedKmh, bothDirections: s.bothDirections ?? true };
  });
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Live traffic on top of Valhalla: finds the edges under each segment with trace_attributes and writes
 * their speeds into the memory-mapped traffic extract that Valhalla reads on every request.
 */
export function createTraffic({ extractPath, valhallaUrl, fetchImpl = fetch, statePath = `${extractPath}.state.json` }) {
  let tiles = null;
  // edge key "tile:index" -> { offset, original (hex of the bytes before we touched it), speedKmh }
  let edges = new Map();
  let segments = [];
  let loaded = null;
  let queue = Promise.resolve();

  const serial = (fn) => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };

  async function load() {
    try {
      tiles = await indexTrafficExtract(extractPath);
    } catch (e) {
      if (e.code === 'ENOENT') throw new TrafficError(503, 'traffic_extract_missing', { path: extractPath });
      throw e;
    }
    try {
      const state = JSON.parse(await readFile(statePath, 'utf8'));
      segments = state.segments ?? [];
      edges = new Map((state.edges ?? []).map((e) => [e.key, e]));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }

  const ready = () => {
    loaded ??= load().catch((e) => { loaded = null; throw e; });
    return loaded;
  };

  async function trace(shape) {
    const res = await fetchImpl(`${valhallaUrl}/trace_attributes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        shape: shape.map(([lat, lon]) => ({ lat, lon })),
        costing: 'auto',
        shape_match: 'map_snap',
        // match against the bare geometry: our own closures and one-way rules must not hide edges
        costing_options: { auto: { ignore_closures: true, ignore_oneways: true, ignore_restrictions: true, ignore_access: true } },
        filters: { attributes: ['edge.id'], action: 'include' },
      }),
    });
    if (res.status === 400) return [];
    if (!res.ok) throw new TrafficError(502, 'routing_unavailable');
    const body = await res.json();
    return (body.edges ?? []).map((e) => e.id).filter((id) => id !== undefined);
  }

  async function edgesOf(segment) {
    const ids = await trace(segment.shape);
    if (segment.bothDirections) ids.push(...await trace([...segment.shape].reverse()));
    const found = new Map();
    for (const id of ids) {
      const { tile, index } = splitEdgeId(id);
      const t = tiles.get(tile);
      if (!t || index >= t.edgeCount) continue;
      found.set(`${tile}:${index}`, t.speeds + index * SPEED_SIZE);
    }
    return found;
  }

  async function apply(nextEdges, nextSegments) {
    const fh = await open(extractPath, 'r+');
    try {
      const result = new Map();
      for (const [key, { offset, speedKmh }] of nextEdges) {
        let original = edges.get(key)?.original;
        if (original === undefined) {
          const buf = Buffer.alloc(SPEED_SIZE);
          await fh.read(buf, 0, SPEED_SIZE, offset);
          original = buf.toString('hex');
        }
        await fh.write(encodeSpeed(speedKmh), 0, SPEED_SIZE, offset);
        result.set(key, { key, offset, original, speedKmh });
      }
      for (const [key, e] of edges) {
        if (!nextEdges.has(key)) await fh.write(Buffer.from(e.original, 'hex'), 0, SPEED_SIZE, e.offset);
      }
      await fh.datasync().catch(() => {});
      edges = result;
      segments = nextSegments;
    } finally {
      await fh.close();
    }
    const tmp = `${statePath}.tmp`;
    await writeFile(tmp, JSON.stringify({ segments, edges: [...edges.values()] }));
    await rename(tmp, statePath);
  }

  return {
    /** True while at least one segment is set, so routes should ask Valhalla for current-time speeds. */
    get active() {
      return segments.length > 0;
    },

    async init() {
      await ready().catch(() => {});
    },

    async get() {
      await ready();
      return { segments };
    },

    put(body) {
      const next = validate(body);
      return serial(async () => {
        await ready();
        const perSegment = await mapLimit(next, TRACE_CONCURRENCY, edgesOf);
        const nextEdges = new Map();
        perSegment.forEach((found, i) => {
          for (const [key, offset] of found) {
            const prev = nextEdges.get(key);
            // where segments overlap, the slower speed wins
            if (!prev || next[i].speedKmh < prev.speedKmh) nextEdges.set(key, { offset, speedKmh: next[i].speedKmh });
          }
        });
        if (nextEdges.size > LIMITS.edges) throw new TrafficError(400, 'too_many_edges', { max: LIMITS.edges, found: nextEdges.size });
        await apply(nextEdges, next);
        return { segments: next.map((s, i) => ({ id: s.id, edges: perSegment[i].size })) };
      });
    },

    clear() {
      return serial(async () => {
        await ready();
        await apply(new Map(), []);
        return { segments: [] };
      });
    },
  };
}
