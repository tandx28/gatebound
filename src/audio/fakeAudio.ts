/**
 * A stand-in for Web Audio, for tests in Node: it builds no sound, but
 * records every node made and every value set, so a test can check a
 * recipe's levels (no NaN, nothing absurdly loud), that each source it
 * starts also stops, and that a bed lets its nodes go. Used only by tests.
 */

export class FakeParam {
  value: number;
  /** Every value written, by any method, in order. */
  written: number[] = [];
  constructor(v = 0) {
    this.value = v;
  }
  private put(v: number): this {
    this.written.push(v);
    return this;
  }
  setValueAtTime(v: number): this {
    return this.put(v);
  }
  linearRampToValueAtTime(v: number): this {
    return this.put(v);
  }
  exponentialRampToValueAtTime(v: number): this {
    return this.put(v);
  }
  setTargetAtTime(v: number): this {
    return this.put(v);
  }
  cancelScheduledValues(): this {
    return this;
  }
  /** The largest value this parameter was scheduled to reach; its plain value if nothing was scheduled. */
  peak(): number {
    return this.written.length ? Math.max(...this.written) : this.value;
  }
}

export class FakeNode {
  kind: string;
  outs: FakeNode[] = [];
  disconnected = false;
  constructor(kind: string) {
    this.kind = kind;
  }
  connect<T extends FakeNode>(n: T): T {
    this.outs.push(n);
    return n;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

export class FakeGain extends FakeNode {
  gain: FakeParam;
  constructor() {
    super("gain");
    this.gain = new FakeParam(1);
  }
}

export class FakeFilter extends FakeNode {
  type = "lowpass";
  frequency = new FakeParam(350);
  Q = new FakeParam(1);
  constructor() {
    super("filter");
  }
}

export class FakeSource extends FakeNode {
  type = "sine";
  frequency = new FakeParam(440);
  detune = new FakeParam(0);
  buffer: unknown = null;
  loop = false;
  started: number | null = null;
  stopped: number | null = null;
  constructor(kind: string) {
    super(kind);
  }
  start(t = 0): void {
    this.started = t;
  }
  stop(t = Infinity): void {
    this.stopped = t;
  }
}

export class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = "running";
  nodes: FakeNode[] = [];
  private add<T extends FakeNode>(n: T): T {
    this.nodes.push(n);
    return n;
  }
  createGain(): FakeGain {
    return this.add(new FakeGain());
  }
  createBiquadFilter(): FakeFilter {
    return this.add(new FakeFilter());
  }
  createOscillator(): FakeSource {
    return this.add(new FakeSource("osc"));
  }
  createBufferSource(): FakeSource {
    return this.add(new FakeSource("buffer"));
  }
  createBuffer(_channels: number, length: number, rate: number): { duration: number; getChannelData: () => Float32Array } {
    const data = new Float32Array(length);
    return { duration: length / rate, getChannelData: () => data };
  }
  sources(): FakeSource[] {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource);
  }
  gains(): FakeGain[] {
    return this.nodes.filter((n): n is FakeGain => n instanceof FakeGain);
  }
  /** Every value written to any parameter, to check for NaN and infinities. */
  allValues(): number[] {
    const out: number[] = [];
    for (const n of this.nodes) {
      for (const p of Object.values(n)) if (p instanceof FakeParam) out.push(p.value, ...p.written);
    }
    return out;
  }
}
