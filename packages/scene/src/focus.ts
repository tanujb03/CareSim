/**
 * The High level: what lies behind him is a little out of focus, and light spills over its edges. The room is drawn
 * first, softened as a picture, and he is drawn sharp on top. So nothing is drawn twice.
 */
import { FramebufferTexture, GLSL3, RawShaderMaterial, Vector2, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// How far each point is out of focus stands in the picture's alpha: clay.ts, roomMaterial.
const SOFTEN = /* glsl */ `
precision highp float;
uniform sampler2D seen;
uniform vec2 dot_;
uniform float reach;
in vec2 at;
out vec4 colour;
void main() {
  vec4 here = texture(seen, at);
  float soft = 1.0 - here.a;
  vec3 sum = here.rgb;
  float weight = 1.0;
  vec3 glow = vec3(0.0);
  for (int i = 1; i < 26; i++) {
    float r = sqrt(float(i) / 25.0);
    vec2 way = vec2(cos(float(i) * 2.39996), sin(float(i) * 2.39996)) * r * dot_;
    vec4 there = texture(seen, at + way * reach * soft);
    // A sharp point does not spill into its soft neighbour.
    float w = 0.05 + 1.0 - there.a;
    sum += there.rgb * w;
    weight += w;
    glow += max(texture(seen, at + way * reach * 5.0).rgb - 0.8, 0.0);
  }
  colour = vec4(sum / weight + glow * 0.035, 1.0);
}`;
const PLACE = /* glsl */ `
in vec3 position;
in vec2 uv;
out vec2 at;
void main() {
  at = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export class Focus {
  private readonly seen: { value: FramebufferTexture } = { value: new FramebufferTexture(1, 1) };
  private readonly dot = { value: new Vector2() };
  private readonly reach = { value: 0 };
  private readonly material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: PLACE,
    fragmentShader: SOFTEN,
    uniforms: { seen: this.seen, dot_: this.dot, reach: this.reach },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly quad = new FullScreenQuad(this.material);
  private readonly size = new Vector2();

  /** Softens what has been drawn so far. "reach" is how far, as a part of the picture's height. */
  soften(gl: WebGLRenderer, reach: number) {
    gl.getDrawingBufferSize(this.size);
    const { x, y } = this.size;
    if (this.seen.value.image.width !== x || this.seen.value.image.height !== y) {
      this.seen.value.dispose();
      this.seen.value = new FramebufferTexture(x, y);
    }
    gl.copyFramebufferToTexture(this.seen.value);
    this.dot.value.set(1 / x, 1 / y);
    this.reach.value = reach * y;
    this.quad.render(gl);
  }
  dispose() {
    this.seen.value.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
