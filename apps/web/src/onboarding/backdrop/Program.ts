/** A vertex and a fragment shader, and the numbers they are told. */
export class Program {
  readonly #gl: WebGLRenderingContext;
  readonly #program: WebGLProgram;
  readonly #places = new Map<string, WebGLUniformLocation | null>();

  constructor(gl: WebGLRenderingContext, vertex: string, fragment: string) {
    this.#gl = gl;
    this.#program = gl.createProgram();
    gl.attachShader(this.#program, compile(gl, gl.VERTEX_SHADER, vertex));
    gl.attachShader(this.#program, compile(gl, gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(this.#program);
    if (!gl.getProgramParameter(this.#program, gl.LINK_STATUS)) {
      throw new Error(`The backdrop did not link: ${gl.getProgramInfoLog(this.#program)}`);
    }
  }

  use(): void {
    this.#gl.useProgram(this.#program);
  }

  /** One number for a float, two for a vec2. The program has to be in use. */
  set(name: string, x: number, y?: number): void {
    if (y === undefined) this.#gl.uniform1f(this.#place(name), x);
    else this.#gl.uniform2f(this.#place(name), x, y);
  }

  setPicture(name: string, unit: number): void {
    this.#gl.uniform1i(this.#place(name), unit);
  }

  /** Reads an attribute of `parts` floats a point from a buffer that holds nothing else. */
  read(name: string, buffer: WebGLBuffer, parts: number): void {
    const gl = this.#gl;
    const at = gl.getAttribLocation(this.#program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, parts, gl.FLOAT, false, 0, 0);
  }

  #place(name: string): WebGLUniformLocation | null {
    if (!this.#places.has(name)) this.#places.set(name, this.#gl.getUniformLocation(this.#program, name));
    return this.#places.get(name) ?? null;
  }
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL could not make a shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`The backdrop did not compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

export function bufferOf(gl: WebGLRenderingContext, numbers: Float32Array): WebGLBuffer {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);
  return buffer;
}
