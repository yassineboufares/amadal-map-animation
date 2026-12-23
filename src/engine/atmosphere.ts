/* Space, stars, the blue limb and distance haze, drawn as one pass over the finished map. */
import type { CustomLayerInterface } from 'maplibre-gl';
import { DEG, RE, camDist, radiusPx } from './camera';
import type { Cam } from './types';

const VS = `#version 300 es
in vec2 p; out vec2 v; void main(){ v=p; gl_Position=vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform vec2 half_; uniform float dist; uniform vec3 cdir; uniform float ch; uniform float scale; uniform mat3 toWorld;
uniform float amount, stars, sun, low; uniform int pass_; uniform float R_D; uniform vec3 skyLow, skyHigh; uniform float space;
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
void main(){
  vec3 d=normalize(vec3(v*half_,-dist));
  float ct=dot(d,cdir), disc=ct*ct-ch*ch; bool hit=ct>0.&&disc>0.;
  vec3 sunDir=normalize(vec3(-.62,.55,.56));
  if(pass_==0){
    float a=acos(clamp(ct,-1.,1.))-acos(ch);
    vec3 rim=normalize(d-cdir*ct); float side=mix(1.,smoothstep(-.9,.9,dot(rim,normalize(vec3(sunDir.xy,.15))))*1.25+.12,sun*space);
    float g=exp(-max(a,0.)/scale)*amount*side, g2=exp(-max(a,0.)/(scale*.22))*amount*side;
    vec3 night=vec3(.012,.022,.042);
    vec3 col=mix(mix(skyHigh,skyLow,g),night+vec3(.10,.34,.72)*g*.95+vec3(.55,.80,1.)*g2*.85,space);
    if(stars>0.){
      vec3 w=toWorld*d*150.; vec3 c=floor(w); float r=h31(c); vec3 q=c+.5+(vec3(h31(c+7.),h31(c+13.),h31(c+19.))-.5)*.7;
      float px=150./dist, s=smoothstep(px*(1.+r*0.),0.,length(cross(q,normalize(toWorld*d)))/ (1.+1.6*h31(c+3.)));
      col+=vec3(.85,.92,1.)*s*step(.972,r)*pow(h31(c+29.),3.)*1.5*stars*space*(1.-clamp(g*1.6,0.,1.));
    }
    o=vec4(hit?vec3(0.):col,1.);
    if(hit) o=vec4(mix(skyLow*.6,vec3(.03,.06,.10),space),1.);
  } else {
    if(!hit){ float a=acos(clamp(ct,-1.,1.))-acos(ch), e=exp(-max(a,0.)/.012)*(1.-space)*amount*.95; o=vec4(skyLow*e,e); return; }  // far peaks fade into the sky
    float r=ch/(ct+sqrt(disc));
    float hz=(pow(r,mix(3.4,7.,space))*.74+pow(r,40.)*.26)*amount;
    vec3 hc=mix(skyLow,vec3(.30,.60,.98),space);
    float t=ct-sqrt(disc); vec3 n=normalize(t*d-cdir);
    float lit=smoothstep(-.28,.62,dot(n,sunDir)), dark=(1.-lit)*.86*sun*space;
    hz*=mix(1.,.16+lit*1.05,sun*space); hz=clamp(hz,0.,.97);
    // darkness first, then haze over it
    o=vec4(hc*hz+vec3(.008,.016,.034)*dark*(1.-hz),hz+dark*(1.-hz));
  }
}`;
export interface AirState { cam: Cam; ground: number; w: number; h: number; amount: number; stars: boolean; sun: boolean; day: boolean; off?: boolean }
export class Air implements CustomLayerInterface {
  id = 'air'; type = 'custom' as const; renderingMode = '2d' as const;
  state: AirState | null = null;
  private prog!: WebGLProgram; private buf!: WebGLBuffer; private u: Record<string, WebGLUniformLocation | null> = {};
  onAdd(_: unknown, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x; };
    const p = this.prog = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    for (const n of ['half_', 'dist', 'cdir', 'ch', 'scale', 'toWorld', 'amount', 'stars', 'sun', 'pass_', 'skyLow', 'skyHigh', 'space']) this.u[n] = gl.getUniformLocation(p, n);
    this.buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  }
  render(g: WebGLRenderingContext | WebGL2RenderingContext) {
    const s = this.state; if (!s || s.off) return; const gl = g as WebGL2RenderingContext, u = this.u, c = s.cam;
    const R = radiusPx(c.zoom), R0 = R * (1 + s.ground / RE), d = camDist(c.fov), st = Math.sin(c.pitch * DEG), ct = Math.cos(c.pitch * DEG), sr = Math.sin(c.roll * DEG), cr = Math.cos(c.roll * DEG);
    // globe centre in camera space (x right, y up, looking down -z), before roll
    const y = -R0 * st, z = -R0 * ct - d, D = Math.hypot(y, z), T = Math.sqrt(Math.max(1, D * D - R * R));
    const cx = -y * sr, cy = y * cr, sl = Math.sin(c.lng * DEG), cl = Math.cos(c.lng * DEG), sp = Math.sin(c.lat * DEG), cp = Math.cos(c.lat * DEG), sb = Math.sin(c.bearing * DEG), cb = Math.cos(c.bearing * DEG);
    const E = [-sl, cl, 0], N = [-sp * cl, -sp * sl, cp], U = [cp * cl, cp * sl, sp];
    const X = E.map((e, i) => e * cb - N[i] * sb), Y0 = E.map((e, i) => e * sb + N[i] * cb), Y = Y0.map((e, i) => e * ct + U[i] * st), Z = Y0.map((e, i) => -e * st + U[i] * ct);
    const Xr = X.map((e, i) => e * cr - Y[i] * sr), Yr = X.map((e, i) => e * sr + Y[i] * cr);
    gl.useProgram(this.prog); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); const a = gl.getAttribLocation(this.prog, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u.half_, 540 * s.w / s.h, 540); gl.uniform1f(u.dist, d); gl.uniform3f(u.cdir, cx / D, cy / D, z / D); gl.uniform1f(u.ch, T / D);
    const space = 1 - Math.min(1, Math.max(0, (c.zoom - 4.5) / 4));
    gl.uniform1f(u.scale, Math.min(.16, Math.max(.022, .026 * R / T))); gl.uniformMatrix3fv(u.toWorld, false, [...Xr, ...Yr, ...Z]);
    gl.uniform1f(u.amount, s.amount); gl.uniform1f(u.stars, s.stars ? 1 : 0); gl.uniform1f(u.sun, s.sun ? 1 : 0); gl.uniform1f(u.space, space);
    if (s.day) { gl.uniform3f(u.skyLow, .72, .82, .90); gl.uniform3f(u.skyHigh, .22, .42, .66); } else { gl.uniform3f(u.skyLow, .13, .22, .34); gl.uniform3f(u.skyHigh, .03, .06, .11); }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND);
    gl.uniform1i(u.pass_, 0); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.uniform1i(u.pass_, 1); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
