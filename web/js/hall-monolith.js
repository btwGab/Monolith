/* The hall of the Monolith theme: black slabs standing on a mirrored floor, lit only by the chosen
   one. Raw WebGL2, no libraries, no DOM besides its canvas. A slab has the same shape as the app
   icon: a prism whose front edge is cut into a narrow face that gives off light.
   What stands where is decided in theme-monolith.js. */
const CHAMFER = 0.05;
const lerp = (a, b, k) => a + (b - a) * k;
const canvasOf = (width, height) => Object.assign(document.createElement("canvas"), { width, height });
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k));

// ---------- geometry: attributes are coefficients of half width, chamfer and depth ----------
// corner = [half width, chamfer in x, depth, chamfer in z]
const P = { a: [-1, 0, 0, 1], b: [-1, 1, 0, 0], c: [1, 0, 0, 0], d: [1, 0, 1, 0], e: [-1, 0, 1, 0] };
const verts = [];
const wall = (p, q, face) => {
  const v = (c, y, u) => verts.push(...P[c], y, face, u);
  v(p, 0, 0), v(q, 0, 1), v(q, 1, 1), v(p, 0, 0), v(q, 1, 1), v(p, 1, 0);
};
wall("b", "c", 0); // front, with the cover
wall("a", "b", 1); // the face of light
wall("e", "a", 2);
wall("c", "d", 3);
for (const [p, q, r] of [["a", "b", "c"], ["a", "c", "d"], ["a", "d", "e"]]) for (const c of [p, q, r]) verts.push(...P[c], 1, 4, 0);

const SLAB_VS = `#version 300 es
layout(location=0) in vec4 a; layout(location=1) in vec3 b;
uniform vec4 cam, lens; uniform vec3 size, pos; uniform float rot, flip; uniform float cham;
out vec2 uv; out float face, height, dist, along; out vec3 world;
void main(){
  vec3 p = vec3(a.x*size.x*.5 + a.y*cham, b.x*size.y, -a.z*size.z - a.w*cham);
  p.z += size.z*.5;
  float c = cos(rot), s = sin(rot);
  p = vec3(p.x*c + p.z*s, p.y, -p.x*s + p.z*c);
  p += pos;
  height = p.y; p.y *= flip; world = p;
  vec3 q = p - cam.xyz; float w = -q.z;
  gl_Position = vec4(lens.x*q.x/lens.w + lens.y*w, lens.x*q.y + lens.z*w, 1.0202*w - .808, w);
  uv = vec2(b.z, b.x); face = b.y; dist = w; along = -a.z;
}`;
const SLAB_FS = `#version 300 es
precision highp float;
in vec2 uv; in float face, height, dist, along; in vec3 world; out vec4 o;
uniform sampler2D cover, veil, halo; uniform float open; uniform vec4 fit; uniform vec3 seamColor, edgeColor, base, size, lightPos, lightColor;
uniform float lit, seam, draw, mirror, onlyLight, pillar, hasCover, trim, sheen, fogAt;
// the outline of a finished game: light that climbs both sides and meets at the top
float traced(float e, float wide){
  float side = abs(uv.x - .5)*size.x, at = min(uv.y, 1. - uv.y)*size.y < (.5*size.x - side)
    ? (uv.y < .5 ? side : size.x + size.y - side) : .5*size.x + uv.y*size.y;
  return smoothstep(wide, wide*.4, e)*smoothstep(0., .12, trim*(size.x + size.y + .12) - at);
}
void main(){
  if (height < 0.) discard;                         // the part still under the floor
  int f = int(face + .5);
  float y = uv.y;
  vec3 c = vec3(0.);
  vec3 glow = seamColor * seam * mix(.4, 1.25, pow(y, .8)) * smoothstep(1. - draw - .04, 1. - draw + .02, y);
  if (pillar > .5) {
    vec3 g = seamColor * seam * mix(.22, 1.2, pow(y, 1.4)) * (f == 0 ? .8 : f == 1 ? 1.3 : .35);
    o = vec4(g, 1.);
    if (mirror > .5) { float k = exp(-height*.9); o = vec4(g*k, k); }
    return;
  }
  if (onlyLight > .5) {
    vec3 g = f == 1 ? glow : vec3(0.);
    if (f == 0) { float e = min(min(uv.x*size.x, (1.-uv.x)*size.x), min(y, 1.-y)*size.y); g += edgeColor*traced(e, .022)*.8; }
    o = vec4(g, 1.); return;
  }
  vec3 rock = mix(base*.32, base*1.55, y*y);
  vec3 toLight = lightPos - world; float reach = 1./(1. + dot(toLight, toLight)*.32);
  if (f == 0) {
    vec2 t = (uv - fit.xy) / fit.zw;
    vec2 over = abs(t - clamp(t, 0., 1.))*fit.zw*size.xy;
    float away = max(over.x, over.y);                 // how far outside the cover, in the hall's units
    float inside = (1. - step(.0001, away))*hasCover;
    vec2 seen = 1. - abs(1. - abs(t));                // outside, the cover continues mirrored
    vec3 art = textureLod(cover, vec2(seen.x, 1. - seen.y), away > 0. ? 1.6 + away*9. : 0.).rgb;
    if (away <= 0.) art = texture(cover, vec2(t.x, 1. - t.y)).rgb;
    float power = mix(.32, 1.06, lit);
    vec3 side = lightColor * reach * .12 * (1. - lit);
    // polished black glass around the cover: its reflection fades into its own colors
    vec3 mist = texture(halo, vec2(uv.x, 1. - y)).rgb;
    vec3 glass = rock*.55 + (art*.46*exp(-away*4.6) + mist*mist*.5*exp(-away*.9))*power*hasCover;
    glass *= mix(1., smoothstep(.004, .016, away), hasCover);     // the dark joint where the cover is set
    glass += edgeColor*.5*lit*exp(-pow((away - .02)*160., 2.))*hasCover;
    c = mix(glass, art*power + art*lightColor*reach*.3*(1. - lit), inside);
    c += side*(1. - inside*.6);
    // a game still to be finished keeps its cover behind frosted glass, which clears from the floor up
    float hidden = smoothstep(open*1.25 - .25, open*1.25, y + .001);
    vec3 frost = texture(veil, vec2(uv.x, 1. - y)).rgb;
    c = mix(c, frost*mix(.5, 1.15, lit) + side, hidden);
    c += edgeColor*hidden*(1. - hidden)*2.4*step(.001, open);
    // polished glass: a soft band of light that slides when the slab turns
    float band = exp(-pow((uv.x*.8 + y*.35 - sheen)*4.2, 2.));
    c += vec3(1.)*band*mix(.012, .07, lit);
    c += seamColor*seam*.34*exp(-uv.x*size.x*9.)*mix(.4, 1., y);
    float e = min(min(uv.x*size.x, (1.-uv.x)*size.x), min(y, 1.-y)*size.y);
    c = mix(c, edgeColor*1.15, traced(e, .02));
  } else if (f == 1) c = rock*1.4 + glow;
  else if (f == 2) c = rock*1.25 + seamColor*seam*.42*exp(-along*size.z*0. - (1. + along)*size.z*7.)*mix(.4, 1., y) + lightColor*reach*.05;
  else if (f == 3) c = rock*.6 + lightColor*reach*.2;
  else c = base*2.6 + seamColor*seam*.16;
  c *= mix(1., .82 + .18*smoothstep(0., .25, y), float(f != 1));
  c *= exp(-max(0., dist - fogAt)*.17);
  o = vec4(c, 1.);
  if (mirror > .5) { float k = exp(-height*.8); o = vec4(c*k, k); }
}`;
const FULL_VS = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = p*.5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const ROOM_FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D mirrorTex; uniform vec4 cam, lens; uniform vec3 ground, haze; uniform float time, wet;
uniform vec4 lightAt[4]; uniform vec3 lightTint[4];
uniform sampler2D wall; uniform vec4 wallAt;       // floor line, strength, part of the picture in x and y
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
void main(){
  vec2 ndc = uv*2. - 1.;
  float up = ndc.y - lens.z;                      // distance to the horizon
  vec3 c = ground;
  // the air: every lit slab tints it
  for (int i = 0; i < 4; i++) {
    vec3 q = lightAt[i].xyz - cam.xyz; float w = -q.z;
    vec2 s = vec2(lens.x*q.x/lens.w/w + lens.y, lens.x*q.y/w + lens.z);
    vec2 d = (ndc - s)*vec2(lens.w, 1.); float r = lens.x/w;
    float a = exp(-dot(d, d)/(r*r*2.4)) + .34*exp(-dot(d, d)/(r*r*13.));
    c += lightTint[i]*lightAt[i].w*a*.3*(up > 0. ? 1. : exp(up*2.4));
  }
  c += haze*exp(-abs(up)*3.4)*.6;
  float past = (ndc.y - wallAt.x)/(1. - wallAt.x);  // the far wall: above 0 it is seen, below it is mirrored
  vec3 pic = vec3(0.);
  if (wallAt.y > .002) {
    vec2 t = vec2((uv.x - .5)*wallAt.z + .5, 1. - ((min(abs(past), 1.) - .5)*wallAt.w + .5));
    pic = textureLod(wall, t, past > 0. ? 0. : 3.2 - past*4.).rgb*wallAt.y;
    if (past > 0.) c = mix(c, pic*mix(.22, .62, smoothstep(.1, .75, uv.x)), wallAt.y*smoothstep(0., .03, past));
  }
  if (up < 0.) {
    float w = -cam.y*lens.x/up;                   // depth of this point of the floor
    vec3 p = vec3((ndc.x - lens.y)*w*lens.w/lens.x + cam.x, 0., cam.z - w);
    vec3 pool = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec2 d = p.xz - lightAt[i].xz; d.y -= .35;
      pool += lightTint[i]*lightAt[i].w*(.5*exp(-dot(d, d)*1.1) + .2*exp(-dot(d, d)*.22));
    }
    if (past > 0.) pool *= .3;                      // the strip between the horizon and the wall's foot
    else c = mix(c, ground*.8, .62*smoothstep(0., .55, -up)) + pic*.2*exp(past*2.6);
    c += pool*.6*smoothstep(0., .22, -up);
    // glossy reflection: sharp where it touches the slab, blurred further away
    float grain = hash(gl_FragCoord.xy)*6.283;
    float near = textureLod(mirrorTex, uv, 2.).a;
    float blur = mix(.034, .0012, smoothstep(.1, 1., near))*wet;
    vec4 m = vec4(0.);
    for (int i = 0; i < 14; i++) {
      float a = float(i)*2.39996 + grain, r = sqrt((float(i) + .5)/14.);
      m += textureLod(mirrorTex, uv + vec2(cos(a)*.5/lens.w, sin(a)*1.7)*r*blur, mix(3.4, .4, near));
    }
    m /= 14.;
    float view = .3 + .7*exp(up*1.1);
    c = c*(1. - m.a*.55) + m.rgb*.85*view;
  }
  o = vec4(c, 1.);
}`;
const BLOOM_FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o; uniform sampler2D light; uniform float seed;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
void main(){
  vec3 c = vec3(0.); float g = hash(gl_FragCoord.xy + seed)*6.283;
  vec2 px = 1./vec2(textureSize(light, 0));
  for (int l = 1; l < 7; l++) for (int i = 0; i < 4; i++) {
    float a = g + float(i)*1.5708; float s = exp2(float(l))*.75;
    c += textureLod(light, uv + vec2(cos(a), sin(a))*px*s, float(l)).rgb*.25*(l < 3 ? .26 : .36);
  }
  o = vec4(c + (hash(gl_FragCoord.xy + seed + 7.) - .5)/200., 0.);
}`;
const DUST_VS = `#version 300 es
layout(location=0) in vec4 a; uniform vec4 cam, lens, lamp; uniform float time, px; out float k;
void main(){
  vec3 p = a.xyz*vec3(7., 2.6, 5.) + vec3(-3.5, 0., -3.);
  p.y = mod(p.y + time*.035*(.4 + a.w), 2.6); p.x += sin(time*.12 + a.w*40.)*.25; p += vec3(lamp.x, 0., lamp.z);
  vec3 q = p - cam.xyz; float w = -q.z;
  gl_Position = vec4(lens.x*q.x/lens.w + lens.y*w, lens.x*q.y + lens.z*w, 0., w);
  vec3 d = p - lamp.xyz; k = lamp.w*exp(-dot(d, d)*.42)*(.35 + .65*sin(time*.5 + a.w*50.)*.5 + .3)*smoothstep(.5, 1.6, w);
  gl_PointSize = px*(1.2 + a.w*1.8)*3.2/max(w, .6);
}`;
const DUST_FS = `#version 300 es
precision highp float; in float k; out vec4 o; uniform vec3 tint;
void main(){ float r = length(gl_PointCoord - .5)*2.; o = vec4(mix(vec3(1.), tint, .5)*k*.5*smoothstep(1., 0., r), 0.); }`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name;
    u[name.replace("[0]", "")] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

export class SlabHall {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "low-power" }));
    if (!gl) throw new Error("WebGL2 indisponível");
    this.half = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    this.aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    this.slabProg = program(gl, SLAB_VS, SLAB_FS);
    this.roomProg = program(gl, FULL_VS, ROOM_FS);
    this.bloomProg = program(gl, FULL_VS, BLOOM_FS);
    this.dustProg = program(gl, DUST_VS, DUST_FS);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0), gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1), gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    this.dust = gl.createVertexArray();
    gl.bindVertexArray(this.dust);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: 110 * 4 }, Math.random), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0), gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);
    this.blank = this.texture(null);
    this.wall = { src: "", loaded: "", tex: null, ratio: 1, power: 0 };
    this.covers = new Map();
    this.slabs = new Map(); // key -> state of each slab, eased towards its target
    this.cam = { x: 0, y: 1, z: 5, f: 2, ox: 0, oy: 0 };
    this.goal = { ...this.cam };
    this.sway = { x: 0, y: 0, tx: 0, ty: 0 };
    this.look = { ground: [0.02, 0.02, 0.024], haze: [0.02, 0.02, 0.03], base: [0.1, 0.1, 0.115] };
    this.time = 0;
    this.targets = {};
  }

  texture(img) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (img) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** The picture of a slab, loaded on demand. Without one, the slab gets the label drawn by slab.label(). */
  coverOf(slab) {
    const key = slab.coverKey || slab.key;
    let entry = this.covers.get(key);
    if (entry) {
      this.covers.delete(key); // the map stays ordered by last use
      this.covers.set(key, entry);
      return entry;
    }
    entry = { tex: null };
    this.covers.set(key, entry);
    if (this.covers.size > 40) {
      const [oldest, old] = this.covers.entries().next().value;
      this.covers.delete(oldest);
      for (const t of [old.tex, old.halo, old.veil]) if (t) this.gl.deleteTexture(t);
      old.dropped = true;
    }
    const ready = (img, w, h) => {
      if (entry.dropped) return;
      const k = Math.min(1, 720 / Math.max(w, h));
      const small = canvasOf(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
      small.getContext("2d").drawImage(img, 0, 0, small.width, small.height);
      const soft = canvasOf(64, 90);
      const c = soft.getContext("2d");
      c.filter = "blur(9px) saturate(1.3)";
      c.drawImage(small, -14, -14, 92, 118);
      Object.assign(entry, { img: small, tex: this.texture(small), halo: this.texture(soft), ratio: w / h });
      this.onCover?.(key, small);
    };
    const label = () => {
      const drawn = slab.label?.();
      if (drawn) ready(drawn, drawn.width, drawn.height);
    };
    if (!slab.src) label();
    else {
      const img = new Image();
      img.onload = () => ready(img, img.naturalWidth, img.naturalHeight);
      img.onerror = label;
      img.src = slab.src;
    }
    return entry;
  }

  /** A picture for the far wall of the hall, or "" for none. */
  setWall(src) {
    if (src === this.wall.src) return;
    this.wall.src = src;
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      if (this.wall.src !== src) return;
      if (this.wall.tex) this.gl.deleteTexture(this.wall.tex);
      Object.assign(this.wall, { tex: this.texture(img), ratio: img.naturalWidth / img.naturalHeight, power: 0, loaded: src });
      this.onCover?.();
    };
    img.src = src;
  }

  /** The cover behind frosted glass, with a question mark: just enough color to make you curious. */
  veilOf(entry) {
    if (entry.veil || !entry.img) return entry.veil;
    const tiny = canvasOf(7, 10);
    tiny.getContext("2d").drawImage(entry.img, 0, 0, 7, 10);
    const full = canvasOf(384, 560);
    const c = full.getContext("2d");
    c.fillStyle = "#08080a";
    c.fillRect(0, 0, 384, 560);
    c.filter = "blur(30px) saturate(1.5) brightness(.72)";
    c.drawImage(tiny, -30, -30, 444, 620);
    c.filter = "none";
    const shade = c.createLinearGradient(0, 0, 0, 560);
    shade.addColorStop(0, "rgba(8,8,10,.1)");
    shade.addColorStop(1, "rgba(8,8,10,.72)");
    c.fillStyle = shade;
    c.fillRect(0, 0, 384, 560);
    c.font = '300 250px "Segoe UI Variable Display", "Segoe UI", sans-serif';
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.shadowColor = "rgba(255,255,255,.55)";
    c.shadowBlur = 30;
    c.fillStyle = "#f4f4f8";
    c.fillText("?", 192, 285);
    return (entry.veil = this.texture(full));
  }

  fit() {
    const { canvas, gl } = this;
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width === w && canvas.height === h && this.targets.mirror) return;
    canvas.width = w;
    canvas.height = h;
    const target = (tw, th) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(tw, th))) + 1, this.half ? gl.RGBA16F : gl.RGBA8, tw, th);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, tw, th);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      return { tex, depth, fbo, w: tw, h: th };
    };
    for (const t of Object.values(this.targets)) gl.deleteTexture(t.tex), gl.deleteRenderbuffer(t.depth), gl.deleteFramebuffer(t.fbo);
    this.targets = { mirror: target(Math.ceil(w * 0.6), Math.ceil(h * 0.6)), light: target(w >> 1, h >> 1) };
  }

  /** Empties the hall at once, for a page with another scene: what is placed next rises one after another. */
  clear() {
    this.slabs.clear();
    Object.assign(this.cam, this.goal);
    this.bare = true;
  }

  /** list: [{key, x, z, rot, lit, seam, color, rise, ...}]. Slabs that leave the list sink into the floor. */
  place(list) {
    const seen = new Set();
    const wave = (g) => (g.pillar ? (g.x - list[0].x) * 0.05 : Math.abs(g.x) * 0.055);
    for (const goal of list) {
      seen.add(goal.key);
      let s = this.slabs.get(goal.key);
      if (!s) {
        s = { ...goal, via: null, rise: 0, lit: 0, seam: 0, trim: goal.trim || 0, open: goal.open ?? 1, draw: 1, delay: this.bare ? wave(goal) : 0.16 }; // room for the ones leaving
        this.slabs.set(goal.key, s);
      }
      const { via, ...rest } = goal;
      if (s.rise < 0.05 && !s.pending && !(s.delay > 0)) {
        // out of sight: it goes under its new place instead of crossing the others
        if (goal.rise && Math.hypot(s.x - goal.x, s.z - goal.z) > 0.5) s.delay = goal.rate ? 0 : 0.16;
        Object.assign(s, { x: goal.x, z: goal.z, rot: goal.rot });
      }
      if (via && s.rise > 0.05) {
        s.pending = rest;
        s.goal = { ...s.goal, ...via, rise: 0, lit: 0, seam: 0, rate: goal.rate, riseRate: goal.riseRate || 9 };
      } else if (s.pending) s.pending = rest;
      else if (goal.rise === 0) s.goal = { ...rest, x: s.x, z: s.z, rot: s.rot, riseRate: 9 }; // sinks right where it is
      else s.goal = rest;
    }
    for (const [key, s] of this.slabs) if (!seen.has(key)) (s.pending = null), (s.goal = { ...s.goal, rise: 0, lit: 0, seam: 0, riseRate: 9, gone: true });
    this.bare = false;
  }

  step(dt, instant) {
    this.time += dt;
    const ease = (rate) => (instant ? 1 : 1 - Math.exp(-rate * dt));
    for (const k in this.goal) this.cam[k] = lerp(this.cam[k], this.goal[k], ease(4.2));
    this.sway.x = lerp(this.sway.x, this.sway.tx, ease(3));
    this.sway.y = lerp(this.sway.y, this.sway.ty, ease(3));
    this.wall.power = lerp(this.wall.power, this.wall.src && this.wall.src === this.wall.loaded ? 1 : 0, ease(4));
    for (const [key, s] of this.slabs) {
      const g = s.goal;
      const k = ease(g.rate || 6.5);
      for (const p of ["x", "z", "rot"]) s[p] = lerp(s[p], g[p], k);
      if (s.delay > 0 && !instant && !g.gone) {
        s.delay -= dt;
        continue;
      }
      s.rise = lerp(s.rise, g.rise ?? 1, ease(g.riseRate || 5));
      s.lit = lerp(s.lit, g.lit, ease(g.lit > s.lit ? 4.5 : 7));
      s.seam = lerp(s.seam, g.seam, ease(6));
      s.trim = instant ? g.trim || 0 : s.trim + clamp((g.trim || 0) - s.trim, -dt * 2, dt * 0.62);
      s.open = instant ? g.open ?? 1 : s.open + clamp((g.open ?? 1) - s.open, -dt * 2, dt * 0.75);
      s.tall = lerp(s.tall ?? g.h, g.h, ease(4));
      s.w = g.w;
      s.glow = lerp(s.glow || 0, g.glow || 0, ease(6));
      s.color = g.color;
      s.edge = g.edge;
      if (s.pending && s.rise < 0.05) {
        // it went down in one place and comes up in another
        s.goal = s.pending;
        s.pending = null;
        Object.assign(s, { x: s.goal.x, z: s.goal.z, rot: s.goal.rot });
      }
      if (g.gone && s.rise < 0.01) this.slabs.delete(key);
    }
  }

  camera() {
    const { cam, sway, canvas } = this;
    return { x: cam.x + sway.x * 0.16, y: cam.y + sway.y * 0.05, z: cam.z, f: cam.f, ox: cam.ox, oy: cam.oy, aspect: canvas.width / canvas.height };
  }
  /** Where a point of the hall is on the canvas, in CSS pixels. */
  project(x, y, z) {
    const c = this.camera();
    const w = c.z - z;
    const nx = (c.f * (x - c.x)) / c.aspect / w + c.ox;
    const ny = (c.f * (y - c.y)) / w + c.oy;
    return { x: ((nx + 1) / 2) * this.canvas.clientWidth, y: ((1 - ny) / 2) * this.canvas.clientHeight };
  }
  /** The slab under a point of the canvas, front ones first. */
  at(px, py) {
    const list = [...this.slabs].filter(([, s]) => s.rise > 0.6 && !s.pillar).sort((a, b) => b[1].z - a[1].z);
    for (const [key, s] of list) {
      const c = Math.cos(s.rot);
      const n = Math.sin(s.rot);
      const corner = (u, v) => this.project(s.x + u * s.w * 0.5 * c, v * s.tall, s.z - u * s.w * 0.5 * n);
      const [a, b, d, e] = [corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1)];
      const left = Math.min(a.x, e.x) - 4;
      if (px < left || px > Math.max(b.x, d.x)) continue;
      const k = clamp((px - a.x) / (b.x - a.x || 1));
      if (py > lerp(e.y, d.y, k) && py < lerp(a.y, b.y, k)) return key;
    }
    return null;
  }

  drawSlabs(cam, lamp, mode) {
    const { gl } = this;
    const { p, u } = this.slabProg;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.uniform4f(u.cam, cam.x, cam.y, cam.z, 0);
    gl.uniform4f(u.lens, cam.f, cam.ox, cam.oy, cam.aspect);
    gl.uniform1f(u.mirror, mode === "mirror" ? 1 : 0);
    gl.uniform1f(u.flip, mode === "mirror" ? -1 : 1);
    gl.uniform1f(u.onlyLight, mode === "light" ? 1 : 0);
    gl.uniform3fv(u.base, this.look.base);
    gl.uniform3f(u.lightPos, lamp.x, 1, lamp.z + 0.6);
    gl.uniform3fv(u.lightColor, lamp.color.map((v) => v * lamp.power));
    gl.uniform1f(u.fogAt, this.cam.z + 0.6);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.cover, 0);
    gl.uniform1i(u.veil, 1);
    gl.uniform1i(u.halo, 2);
    for (const s of this.slabs.values()) {
      if (s.rise < 0.012) continue;
      const h = s.tall * (s.pillar ? s.rise : 1);
      const cover = s.pillar ? null : this.coverOf(s.goal);
      const w = s.w;
      if (s.open < 1) {
        const veil = (cover && this.veilOf(cover)) || this.blank; // may create a texture: before binding
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, veil);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform1f(u.open, s.open);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, cover?.halo || this.blank);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cover?.tex || this.blank);
      // the cover keeps its own shape, in the middle of the slab
      const front = (w - CHAMFER) / h;
      const r = cover?.ratio || front;
      const fit = r >= front ? [0, (1 - front / r) / 2, 1, front / r] : [(1 - r / front) / 2, 0, r / front, 1];
      if (Math.abs(r / front - 1) < 0.07) fit.splice(0, 4, 0, 0, 1, 1);
      gl.uniform4fv(u.fit, fit);
      gl.uniform1f(u.hasCover, cover?.tex ? 1 : 0);
      gl.uniform3f(u.size, w, h, s.d || 0.3);
      gl.uniform1f(u.cham, s.pillar ? 0.012 : CHAMFER);
      gl.uniform3f(u.pos, s.x, s.pillar ? 0 : -(1 - smooth(s.rise)) * (h + 0.05), s.z);
      gl.uniform1f(u.rot, s.rot);
      gl.uniform3fv(u.seamColor, s.edge || s.color);
      gl.uniform3fv(u.edgeColor, s.edge || s.color);
      gl.uniform1f(u.lit, s.lit);
      gl.uniform1f(u.seam, s.seam);
      gl.uniform1f(u.draw, s.goal.draw ?? 1);
      gl.uniform1f(u.trim, s.trim);
      gl.uniform1f(u.pillar, s.pillar ? 1 : 0);
      gl.uniform1f(u.sheen, 0.55 + s.rot * 1.1 + this.sway.x * 0.35);
      gl.drawArrays(gl.TRIANGLES, 0, verts.length / 7);
    }
  }

  render() {
    this.fit();
    const { gl, canvas, targets } = this;
    const cam = this.camera();
    const lamps = [...this.slabs.values()]
      .map((s) => ({ x: s.x, z: s.z, color: s.color, power: (s.pillar ? s.glow || 0 : s.lit) * smooth(s.rise) }))
      .sort((a, b) => b.power - a.power)
      .slice(0, 4);
    while (lamps.length < 4) lamps.push({ x: 0, z: 0, color: [0, 0, 0], power: 0 });
    const pass = (target, mode, clear) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.w, target.h);
      gl.clearColor(0, 0, 0, clear);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.drawSlabs(cam, lamps[0], mode);
      gl.bindTexture(gl.TEXTURE_2D, target.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    pass(targets.mirror, "mirror", 0);
    pass(targets.light, "light", 1);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    let { p, u } = this.roomProg;
    gl.useProgram(p);
    gl.uniform4f(u.cam, cam.x, cam.y, cam.z, 0);
    gl.uniform4f(u.lens, cam.f, cam.ox, cam.oy, cam.aspect);
    gl.uniform3fv(u.ground, this.look.ground);
    gl.uniform3fv(u.haze, this.look.haze);
    gl.uniform1f(u.wet, 1);
    // the wall stands behind the last slab; its picture is cropped to fill it
    const foot = (-cam.f * cam.y) / (cam.z + 9) + cam.oy;
    const part = canvas.width / ((canvas.height * (1 - foot)) / 2) / this.wall.ratio;
    gl.uniform4f(u.wallAt, foot, this.wall.tex ? this.wall.power : 0, Math.min(1, part), Math.min(1, 1 / part));
    gl.uniform1i(u.wall, 3);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.wall.tex || this.blank);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4fv(u.lightAt, lamps.flatMap((l) => [l.x, 1, l.z, l.power]));
    gl.uniform3fv(u.lightTint, lamps.flatMap((l) => l.color));
    gl.bindTexture(gl.TEXTURE_2D, targets.mirror.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    this.drawSlabs(cam, lamps[0], "view");
    gl.disable(gl.DEPTH_TEST);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    ({ p, u } = this.bloomProg);
    gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, targets.light.tex);
    gl.uniform1f(u.seed, (this.time * 13) % 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (lamps[0].power > 0.05) {
      ({ p, u } = this.dustProg);
      gl.useProgram(p);
      gl.bindVertexArray(this.dust);
      gl.uniform4f(u.cam, cam.x, cam.y, cam.z, 0);
      gl.uniform4f(u.lens, cam.f, cam.ox, cam.oy, cam.aspect);
      gl.uniform4f(u.lamp, lamps[0].x, 1, lamps[0].z + 0.8, lamps[0].power);
      gl.uniform1f(u.time, this.time);
      gl.uniform1f(u.px, canvas.height / 560);
      gl.uniform3fv(u.tint, lamps[0].color);
      gl.drawArrays(gl.POINTS, 0, 110);
    }
    gl.bindVertexArray(null);
  }
}
