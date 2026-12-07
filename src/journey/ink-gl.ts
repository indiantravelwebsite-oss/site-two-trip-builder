/**
 * Ink reveal renderer (Study B, chosen). One full-viewport canvas, composited over the paper with
 * mix-blend-mode: multiply, so the paper grain below shows through the "ink".
 *
 * The shader computes an arrival-time field: distance from the destination name, distorted by two
 * octaves of value-noise fbm (large absorbing blots + small tendrils). The wash covers every pixel whose
 * arrival time is earlier than the moving front, with a soft, noise-modulated edge, a slightly darker
 * rim where pigment pools at the wet edge, and density variation inside. It settles as an irregular
 * blot (not the full viewport) and then stops rendering: frames are drawn only when progress changes
 * or the canvas is resized. All content and controls stay in the DOM above it.
 *
 * Two layers: the previous place keeps its settled shape and fades while the next one spreads, so a
 * change of destination never shows blank paper.
 */

export type InkImage = { src: string; width: number; height: number; focal: [number, number] } | null;

type Layer = { tex: WebGLTexture | null; size: [number, number]; focal: [number, number]; has: number; seed: number };

const VERT = `attribute vec2 p; varying vec2 v; void main(){ v = p*0.5+0.5; gl_Position = vec4(p,0.,1.); }`;

const FRAG = `
precision highp float;
varying vec2 v;
uniform vec2 uRes; uniform vec2 uOrigin; uniform float uScale; uniform float uReach;
// text-safe zones (canvas px, y down: x, y, w, h). The wash thins to a trace inside each, with a soft edge,
// so the photograph never sits darkly under type or controls. uSafeN zones are used.
uniform vec4 uSafe[8]; uniform float uSafeN; uniform float uSafeFloor; uniform float uFeather;
uniform sampler2D uA; uniform vec2 uASize; uniform vec2 uAFocal; uniform float uAHas; uniform float uASeed; uniform float uAProg; uniform float uAStr;
uniform sampler2D uB; uniform vec2 uBSize; uniform vec2 uBFocal; uniform float uBHas; uniform float uBSeed; uniform float uBProg; uniform float uBStr;

// Value noise from a 256x256 random texture (REPEAT, LINEAR), quintic-smoothed (I. Quilez). Arithmetic
// hashes were tried first and produced straight seams on Intel/Metal: fast-math rounding made the same
// lattice corner hash differently from neighbouring cells. Texture lookups are exact, so they are seamless.
uniform sampler2D uNoise;
float n(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return texture2D(uNoise, (i + f + .5) / 256.).r; }
// edges are pushed about by the same noise as the wash, so a clear zone reads as paper the ink did not
// reach, not as a rectangle cut out of it
float safe(vec2 frag, float wob){
  float m = 1.;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= uSafeN) break;
    vec4 r = uSafe[i];
    vec2 c = r.xy + r.zw*.5;
    vec2 q = abs(frag - c) - r.zw*.5 + uFeather*.35;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uFeather*.35;
    d += (wob - .5) * uFeather * 1.4;
    m = min(m, smoothstep(-uFeather*.4, uFeather*1.2, d));
  }
  return mix(uSafeFloor, 1., m);
}
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+17.1; a*=.5; } return s; }

vec3 tone(sampler2D t, vec2 size, vec2 focal, vec2 frag){
  float ca = uRes.x/uRes.y, ia = size.x/size.y;
  vec2 win = ca > ia ? vec2(1., ia/ca) : vec2(ca/ia, 1.);
  vec2 c = clamp(focal, win*.5, 1.-win*.5);
  vec2 uv = c + (frag/uRes - .5) * win / uScale;
  vec3 img = texture2D(t, vec2(uv.x, uv.y)).rgb;
  float l = dot(img, vec3(.299,.587,.114));
  // duotone with a compressed tonal range: the darkest pixel of any photograph is a mid-tone sepia, never
  // black, so a dark city or forest reads as a drawing and cannot pool into a heavy blot
  vec3 duo = mix(vec3(.47,.41,.355), vec3(.985,.955,.9), smoothstep(.0,.92,l));
  return mix(duo, img, .16);
}

// returns vec4(colour, alpha) for one ink layer
vec4 layer(vec2 frag, float prog, float seed, float str, float has, sampler2D tx, vec2 size, vec2 focal){
  float m = min(uRes.x, uRes.y);
  vec2 q = (frag - uOrigin) / m / uScale;
  // the wash starts under the name and drifts toward the photograph's subject as it spreads
  if (has > .5) {
    float ca = uRes.x/uRes.y, ia = size.x/size.y;
    vec2 win = ca > ia ? vec2(1., ia/ca) : vec2(ca/ia, 1.);
    vec2 c = clamp(focal, win*.5, 1.-win*.5);
    vec2 fs = ((focal - c) / win * uScale + .5) * uRes;
    q -= (fs - uOrigin) / m * .38 * prog;
  }
  float aspect = uRes.x / uRes.y;
  float d = length(q * vec2(aspect > 1. ? .78 : 1.05, aspect > 1. ? 1.18 : .82));
  float big = fbm(q*1.9 + seed);
  float fine = fbm(q*6.5 + seed*1.3 + 31.7);
  float at = d + (big-.5)*.62 + (fine-.5)*.15;
  // the front starts as a small blot under the name and slows as the paper absorbs it (easing is in GSAP)
  float front = mix(.02, uReach, prog);
  float soft = .035 + .05*fine;
  float wet = (1. - smoothstep(front - soft, front + .008, at)) * smoothstep(0., .03, prog);
  // pigment pools in a narrow band just inside the wet edge
  float rim = smoothstep(front - soft*3., front - soft*.3, at) * wet;
  float density = .76 + .36*fbm(q*3.1 + seed*2.7 + 11.3);
  // grain of absorbed pigment, kept low so the wash never reads as smoke
  density *= .95 + .1*n(frag*.35 + seed*7.);
  // the wash blooms under the name first, then thins under type as it settles
  float sf = mix(1., safe(frag, big*.6 + fine*.4), smoothstep(.3, .85, prog));
  float a = wet * str * density * (1. + rim*.55) * sf;
  vec3 col = has > .5 ? tone(tx, size, focal, frag) : vec3(.55,.47,.39);
  return vec4(col, clamp(a, 0., 1.));
}

void main(){
  vec2 frag = vec2(v.x, 1.-v.y) * uRes;
  vec3 c = vec3(1.);
  if (uAStr > 0.001) { vec4 L = layer(frag, uAProg, uASeed, uAStr, uAHas, uA, uASize, uAFocal); c *= mix(vec3(1.), L.rgb, L.a); }
  if (uBStr > 0.001) { vec4 L = layer(frag, uBProg, uBSeed, uBStr, uBHas, uB, uBSize, uBFocal); c *= mix(vec3(1.), L.rgb, L.a); }
  gl_FragColor = vec4(c, 1.);
}`;

export class InkRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private layers: [Layer, Layer] = [this.emptyLayer(), this.emptyLayer()];
  /** index of the layer currently spreading / settled; the other one is the fading previous place */
  private cur = 0;
  state = { prog: [0, 0], str: [0, 0], scale: 1.06, origin: [0.5, 0.5] as [number, number], reach: 0.54 };
  /** text-safe rectangles in CSS px relative to the canvas: [x, y, w, h] */
  safe: [number, number, number, number][] = [];
  safeFloor = 0.16;
  private cssScale = 1;
  private dpr = 1;
  private frame = 0;
  lost = false;
  onLost?: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.gl = null; this.onLost?.(); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); this.draw(); });
  }

  static supported(): boolean {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl', { failIfMajorPerformanceCaveat: true }));
    } catch { return false; }
  }

  private emptyLayer(): Layer { return { tex: null, size: [1, 1], focal: [0.5, 0.5], has: 0, seed: Math.random() * 9 }; }

  init(): boolean {
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    if (!gl) return false;
    this.gl = gl;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return false;
    this.prog = p; gl.useProgram(p);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const k of ['uRes', 'uOrigin', 'uScale', 'uReach', 'uA', 'uASize', 'uAFocal', 'uAHas', 'uASeed', 'uAProg', 'uAStr', 'uB', 'uBSize', 'uBFocal', 'uBHas', 'uBSeed', 'uBProg', 'uBStr', 'uNoise', 'uSafe', 'uSafeN', 'uSafeFloor', 'uFeather']) this.loc[k] = gl.getUniformLocation(p, k);
    gl.uniform1i(this.loc.uA, 0); gl.uniform1i(this.loc.uB, 1); gl.uniform1i(this.loc.uNoise, 2);
    this.makeNoise();
    // textures are re-created after a context loss; images are re-uploaded from their sources
    this.layers.forEach((l, i) => { if (l.has && (l as any).img) this.upload(i, (l as any).img); });
    this.resize();
    return true;
  }

  /** Deterministic random texture (seeded LCG) so every visit draws the same paper. */
  private makeNoise() {
    const gl = this.gl!; const N = 256; const data = new Uint8Array(N * N);
    let x = 1234567;
    for (let i = 0; i < data.length; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; data[i] = x >>> 24; }
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, N, N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  resize() {
    if (!this.gl) return;
    // the wash is soft: render below device resolution and let the compositor scale it
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5) * (window.innerWidth < 700 ? 0.85 : 0.75);
    const cw = this.canvas.clientWidth;
    const w = Math.max(1, Math.round(cw * this.dpr)), h = Math.max(1, Math.round(this.canvas.clientHeight * this.dpr));
    this.cssScale = w / Math.max(1, cw);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.gl.viewport(0, 0, w, h);
  }

  private upload(i: number, img: TexImageSource) {
    const gl = this.gl; if (!gl) return;
    const l = this.layers[i];
    if (l.tex) gl.deleteTexture(l.tex);
    const tex = gl.createTexture();
    gl.activeTexture(i === 0 ? gl.TEXTURE0 : gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    l.tex = tex;
  }

  /**
   * Starts a new layer for the next place. The decoded image (or null for the paper-only state) is
   * uploaded now; returns the layer index whose progress the caller animates.
   */
  setPlace(img: HTMLImageElement | ImageBitmap | null, meta: InkImage): number {
    const next = this.state.str[this.cur] > 0.001 ? 1 - this.cur : this.cur;
    const l = this.layers[next];
    l.seed = Math.random() * 9;
    l.has = img && meta ? 1 : 0;
    if (img && meta) { l.size = [meta.width, meta.height]; l.focal = meta.focal; (l as any).img = img; this.upload(next, img); }
    else { (l as any).img = null; }
    this.state.prog[next] = 0;
    this.cur = next;
    return next;
  }

  get current() { return this.cur; }
  get previous() { return 1 - this.cur; }

  /** Draws one frame from this.state. Coalesced to one draw per animation frame. */
  draw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.drawNow(); });
  }

  drawNow() {
    const gl = this.gl; if (!gl || this.lost) return;
    const { width: w, height: h } = this.canvas;
    gl.uniform2f(this.loc.uRes, w, h);
    gl.uniform2f(this.loc.uOrigin, this.state.origin[0] * w, this.state.origin[1] * h);
    gl.uniform1f(this.loc.uScale, this.state.scale);
    gl.uniform1f(this.loc.uReach, this.state.reach);
    // CSS px -> canvas px, measured in resize(): reading clientWidth here would force a layout every frame
    const k = this.cssScale;
    const rects = new Float32Array(32);
    const n = Math.min(8, this.safe.length);
    for (let i = 0; i < n; i++) { const [x, y, rw, rh] = this.safe[i]; rects.set([x * k, y * k, rw * k, rh * k], i * 4); }
    gl.uniform4fv(this.loc.uSafe, rects);
    gl.uniform1f(this.loc.uSafeN, n);
    gl.uniform1f(this.loc.uSafeFloor, this.safeFloor);
    gl.uniform1f(this.loc.uFeather, 70 * k);
    (['A', 'B'] as const).forEach((K, i) => {
      const l = this.layers[i];
      gl.activeTexture(i === 0 ? gl.TEXTURE0 : gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, l.tex);
      gl.uniform2f(this.loc[`u${K}Size`], l.size[0], l.size[1]);
      gl.uniform2f(this.loc[`u${K}Focal`], l.focal[0], l.focal[1]);
      gl.uniform1f(this.loc[`u${K}Has`], l.has && l.tex ? 1 : 0);
      gl.uniform1f(this.loc[`u${K}Seed`], l.seed);
      gl.uniform1f(this.loc[`u${K}Prog`], this.state.prog[i]);
      gl.uniform1f(this.loc[`u${K}Str`], this.state.str[i]);
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    const gl = this.gl; if (!gl) return;
    this.layers.forEach((l) => l.tex && gl.deleteTexture(l.tex));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }
}
