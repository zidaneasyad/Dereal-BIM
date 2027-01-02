/** The soft light at the bottom edge while an AI works, calculated on the graphics card. It draws nothing once it has faded. */
const DOT = `precision highp float;uniform vec2 R;uniform float T,L,D;uniform vec3 A,B,C;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec2 u=gl_FragCoord.xy/R;float x=gl_FragCoord.x/R.y,y=u.y;
float a=n(vec2(x*.34-T*.07,T*.06)),b=n(vec2(x*.52+T*.05,7.+T*.08)),top=L*(.34+.34*a+.12*b);
float e=pow(clamp(1.-y/max(top,.001),0.,1.),1.7)*smoothstep(0.,.15,L);
vec3 c=mix(mix(A,B,smoothstep(.2,.8,b)),C,smoothstep(.55,1.,a)*.45*(1.-y));
float k=e*mix(.5,.62,D),g=(h(gl_FragCoord.xy+fract(T))-.5)/110.*step(.002,e);
gl_FragColor=vec4(clamp(c*k+g*k,0.,1.),clamp(k+g,0.,1.));}`;

/** aim: how strong, 0 to 1. */
export function makeGlow(canvas: HTMLCanvasElement, dark: () => boolean): { aim(to: number): void; end(): void } {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  if (!gl) return { aim() {}, end() {} };
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'], [gl.FRAGMENT_SHADER, DOT]] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p'), at = (n: string) => gl.getUniformLocation(program, n);
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  // Each style has its own light.
  const colours = () => { const css = getComputedStyle(document.documentElement); ['A', 'B', 'C'].forEach((n, i) => gl.uniform3fv(at(n), css.getPropertyValue(`--w${i + 1}`).trim().split(/\s+/).map((v) => Number(v) / 255))); };
  let to = 0, level = 0, time = 0, last = 0, id = 0;
  function paint(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000), w = innerWidth, h = 210;
    last = now;
    time += dt;
    level += (to - level) * Math.min(1, dt * 2.5);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl!.viewport(0, 0, w, h);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    id = 0;
    if (!to && level < 0.01) { level = 0; return; }
    gl!.uniform2f(at('R'), w, h);
    gl!.uniform1f(at('T'), time);
    gl!.uniform1f(at('L'), level);
    gl!.uniform1f(at('D'), dark() ? 1 : 0);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    id = requestAnimationFrame(paint);
  }
  return {
    aim(next) { if (next) colours(); to = next; if (!id && (to || level)) { last = performance.now(); id = requestAnimationFrame(paint); } },
    end() { cancelAnimationFrame(id); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
