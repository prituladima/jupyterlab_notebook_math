// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Draws space with the graphics card (WebGL 2): the same as raster3d.js does, from what compose() in plot3d.js returns.
import { colorInDark, hasColor, turnedAround } from "./dark.js";
import { CAMERA, compose, drawText } from "./plot3d.js";

const NEAR = 2;
const FAR = 14;
const TEXT_HEIGHT = 64;

const DEPTH = `float depthOf(float distance) { return (${FAR + NEAR}.0 - ${2 * FAR * NEAR}.0 / distance) / ${FAR - NEAR}.0; }`;

/** See dark.js. */
const TURNED = `vec3 turnedAround(vec3 c) {
    c = 1.0 - c;
    return clamp(vec3(dot(c, vec3(-0.574, 1.43, 0.144)), dot(c, vec3(0.426, 0.43, 0.144)), dot(c, vec3(0.426, 1.43, -0.856))), 0.0, 1.0);
  }`;

// invariant: a surface is drawn twice, and its depths have to be exactly the same, which Metal (macOS) promises only so.
const MESH_VERTEX = `#version 300 es
  invariant gl_Position;
  in vec3 position; in vec3 normal; in float inside;
  uniform vec4 turn; uniform vec3 zoom;  // sin and cos of both angles; zoom in x, zoom in y
  out vec3 place; out vec3 facing; out float within;
  ${DEPTH}
  vec3 rotate(vec3 p) {
    float away = p.x * turn.x + p.y * turn.y;
    return vec3(p.x * turn.y - p.y * turn.x, p.z * turn.w + away * turn.z, p.z * turn.z - away * turn.w);
  }
  void main() {
    vec3 seen = rotate(position);
    float distance = ${CAMERA}.0 - seen.z;
    place = position; facing = rotate(normal); within = inside;
    gl_Position = vec4(seen.xy * zoom.xy, depthOf(distance) * distance, distance);
  }`;
const MESH_FRAGMENT = `#version 300 es
  precision highp float;
  in vec3 place; in vec3 facing; in float within;
  uniform vec4 color; uniform bool anywhere; uniform bool isDark;
  out vec4 result;
  ${TURNED}
  void main() {
    if (!anywhere && (any(greaterThan(abs(place), vec3(1.0002))) || within < 0.0)) discard;
    vec3 n = normalize(facing);
    if (n.z < 0.0) n = -n;
    float light = clamp(dot(n, vec3(-0.35, 0.55, 0.76)), 0.0, 1.0);
    vec3 shaded = min(color.rgb * (0.62 + 0.36 * light + 0.07 * pow(light, 24.0)), 1.0);  // brightness() in raster3d.js
    result = vec4(isDark ? turnedAround(shaded) : shaded, color.a);
  }`;
const FLAT_VERTEX = `#version 300 es
  invariant gl_Position;
  in vec3 spot; in vec2 at; in vec3 tint;  // spot: x and y from -1 to 1, and 1 / distance
  uniform float front;
  out vec2 uv; out vec3 ink;
  ${DEPTH}
  void main() {
    float distance = 1.0 / spot.z;
    uv = at; ink = tint;
    gl_Position = vec4(spot.xy * distance, depthOf(distance / front) * distance, distance);
  }`;
const FLAT_FRAGMENT = `#version 300 es
  precision highp float;
  in vec2 uv; in vec3 ink;
  uniform int kind; uniform float least; uniform bool isDark; uniform sampler2D written;  // 0: line, 1: ball, 2: text
  out vec4 result;
  ${TURNED}
  void main() {
    float alpha = 1.0; vec3 color = ink;
    if (kind == 1) {
      float r = length(uv);
      alpha = clamp((1.0 - r) / fwidth(r) + 0.5, 0.0, 1.0);
      color = clamp(ink * (1.1 - 0.45 * dot(uv + 0.4, uv + 0.4)), 0.0, 1.0);
      if (isDark) color = turnedAround(color);
    }
    if (kind == 2) alpha = texture(written, uv).a;
    if (alpha < least) discard;
    result = vec4(color, alpha);
  }`;

let information = null;

/**
 * "ANGLE (Intel, Mesa Intel(R) Xe Graphics (TGL GT2), OpenGL ES 3.2)" is the second of the three, and
 * "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)" is an Apple M2.
 */
export function shortName(name) {
  const parts = /^ANGLE \((.*)\)$/.exec(name)?.[1].split(/, (?![^(]*\))/);
  return (parts?.[1] ?? name).replace(/^ANGLE Metal Renderer: /, "");
}

/**
 * Samples for a pixel, for smooth edges. The pixels of a Retina screen are small, so that 4 are enough there; with 8 a
 * graph would take twice the memory, which a Mac's graphics card shares with everything else.
 */
export const samplesFor = (ratio, most) => Math.min(ratio > 1.5 ? 4 : 8, most);

/** Whether there is WebGL here: {name of the graphics card, isSoftware: it is only imitated by the processor}, or null. */
export function graphicsCard() {
  if (information) return information.card;
  const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
  const extension = gl?.getExtension("WEBGL_debug_renderer_info");
  const name = gl ? String(gl.getParameter(extension ? extension.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "";
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  information = { card: gl ? { name: shortName(name), isSoftware: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) } : null };
  return information.card;
}

export class Gpu {
  /** Throws when the canvas gets no WebGL. */
  constructor(canvas, onLost) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("No WebGL 2");
    this.gl = gl;
    canvas.addEventListener("webglcontextlost", onLost, { once: true });
    this.meshProgram = this.program(MESH_VERTEX, MESH_FRAGMENT);
    this.flatProgram = this.program(FLAT_VERTEX, FLAT_FRAGMENT);
    this.buffers = new Map();  // mesh -> {vertices, count, ...}
    this.texts = new Map();
    this.flat = gl.createVertexArray();
    this.flatBuffer = gl.createBuffer();
    gl.bindVertexArray(this.flat);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flatBuffer);
    this.attributes(this.flatProgram, [["spot", 3], ["at", 2], ["tint", 3]]);
    gl.bindVertexArray(null);
    this.mostSamples = gl.getParameter(gl.MAX_SAMPLES);
    this.samples = 0;
    this.isChecked = false;
  }

  program(vertex, fragment) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }

  /** Numbers of a vertex one after the other in the bound buffer. */
  attributes({ program }, list) {
    const { gl } = this;
    const stride = 4 * list.reduce((sum, [, size]) => sum + size, 0);
    let offset = 0;
    for (const [name, size] of list) {
      const place = gl.getAttribLocation(program, name);
      if (place >= 0) {
        gl.enableVertexAttribArray(place);
        gl.vertexAttribPointer(place, size, gl.FLOAT, false, stride, offset);
      }
      offset += 4 * size;
    }
  }

  /** What is drawn into: with several samples for a pixel, for smooth edges; and a place to keep the depths. */
  resize(width, height, samples) {
    const { gl } = this;
    if (this.target && this.canvas.width === width && this.canvas.height === height && this.samples === samples) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.samples = samples;
    if (this.target) {
      for (const part of this.target.parts) gl.deleteRenderbuffer(part);
      gl.deleteFramebuffer(this.target.buffer);
    }
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    const parts = [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([format, where]) => {
      const part = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, part);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, part);
      return part;
    });
    this.target = { buffer, parts };
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("No memory for the picture");
  }

  upload(mesh) {
    const { gl } = this;
    let entry = this.buffers.get(mesh);
    if (entry) return entry;
    const { position, normal, inside, index } = mesh;
    const count = position.length / 3;
    const data = new Float32Array(7 * count);
    for (let k = 0; k < count; k++) {
      for (let c = 0; c < 3; c++) {
        data[7 * k + c] = position[3 * k + c] || 0;
        data[7 * k + 3 + c] = normal[3 * k + c] || 0;
      }
      data[7 * k + 6] = inside ? inside[k] : 1;
    }
    entry = { array: gl.createVertexArray(), vertices: gl.createBuffer(), indices: gl.createBuffer(), count: index.length };
    gl.bindVertexArray(entry.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.attributes(this.meshProgram, [["position", 3], ["normal", 3], ["inside", 1]]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, entry.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.buffers.set(mesh, entry);
    return entry;
  }

  /** Frees what belongs to meshes that are not shown any more. */
  forget(used) {
    const { gl } = this;
    for (const [mesh, { array, vertices, indices }] of this.buffers) {
      if (used.has(mesh)) continue;
      gl.deleteVertexArray(array);
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(indices);
      this.buffers.delete(mesh);
    }
  }

  textTexture(text, font) {
    const key = font + text;
    if (this.texts.has(key)) return this.texts.get(key);
    const { gl } = this;
    if (this.texts.size > 500) {
      for (const old of this.texts.values()) gl.deleteTexture(old);
      this.texts.clear();
    }
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawText(text, font, TEXT_HEIGHT).transferToImageBitmap());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.texts.set(key, texture);
    return texture;
  }

  /** Draws a scene of width × height units, each of them ratio pixels. Throws when the graphics card cannot do it. */
  draw(width, height, ratio, view, scene, options) {
    const { gl } = this;
    if (gl.isContextLost()) return;
    this.resize(Math.round(width * ratio), Math.round(height * ratio), samplesFor(ratio, this.mostSamples));
    const { width: w, height: h } = this.canvas;
    const frame = compose(width, height, view, scene, options);
    const { camera } = frame;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.buffer);
    gl.viewport(0, 0, w, h);
    gl.clearColor(1, 1, 1, 1);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);

    const { uniforms } = this.meshProgram;
    const useMeshes = () => {
      gl.useProgram(this.meshProgram.program);
      gl.uniform4f(uniforms.turn, camera.sinTurn, camera.cosTurn, camera.sinTilt, camera.cosTilt);
      gl.uniform3f(uniforms.zoom, 2 * camera.zoom / width, 2 * camera.zoom / height, 0);
      gl.uniform1i(uniforms.isDark, options.isDark ? 1 : 0);
    };
    const drawMesh = (mesh, alpha) => {
      const { array, count } = this.upload(mesh);
      gl.uniform4f(uniforms.color, ...(options.isDark ? colorInDark(mesh.color) : mesh.color).map((v) => v / 255), alpha);
      gl.uniform1i(uniforms.anywhere, mesh.anywhere ? 1 : 0);
      gl.bindVertexArray(array);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    };
    useMeshes();
    for (const mesh of frame.meshes) drawMesh(mesh, 1);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    const flat = this.drawFlat(frame, !!options.isDark);

    // Of each see-through item only what is the closest: first its depths, then its colours where the depth is the same.
    // It must not hide the next item, so the depths of what is solid are made again. WebGL cannot copy them from a buffer with samples.
    frame.layers.forEach(({ meshes, opacity }, i) => {
      gl.colorMask(false, false, false, false);
      if (i > 0) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        useMeshes();
        for (const mesh of frame.meshes) drawMesh(mesh, 1);
        flat.drawDepths();
      }
      useMeshes();
      for (const mesh of meshes) drawMesh(mesh, 1);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      for (const mesh of meshes) drawMesh(mesh, opacity);
      gl.depthMask(true);
    });
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.target.buffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    this.forget(new Set([...scene.meshes, ...frame.layers.flatMap(({ meshes }) => meshes), ...scene.tips ?? []]));
    if (this.isChecked) return;
    this.isChecked = true;  // once, as asking takes time
    const error = gl.getError();
    if (error && !gl.isContextLost()) throw new Error(`WebGL error ${error}`);
  }

  /** Lines, balls and texts: pieces of paper that were put in their places by compose(). Returns {drawDepths}, to draw only their depths again. */
  drawFlat({ width, height, lines, balls, texts }, isDark) {
    const { gl } = this;
    const { program, uniforms } = this.flatProgram;
    const data = [];
    const vertex = ([x, y, closeness], u, v, rgb) => data.push(2 * x / width - 1, 1 - 2 * y / height, closeness, u, v, rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    const quad = (corners, rgb, places) => { for (const k of [0, 1, 2, 0, 2, 3]) vertex(corners[k], ...places[k], rgb); };
    const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const { points, radius, rgb: plain } of lines) {
      const rgb = isDark && hasColor(plain) ? turnedAround(plain) : plain;
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(length > 1e-6)) continue;
        const [dx, dy] = [(b[0] - a[0]) / length * radius, (b[1] - a[1]) / length * radius];
        const joint = points.length > 2 ? 0.5 : 0;  // pieces of a curve overlap a little
        quad([[a[0] - dx * joint - dy, a[1] - dy * joint + dx, a[2]], [b[0] + dx * joint - dy, b[1] + dy * joint + dx, b[2]],
          [b[0] + dx * joint + dy, b[1] + dy * joint - dx, b[2]], [a[0] - dx * joint + dy, a[1] - dy * joint - dx, a[2]]], rgb, square);
      }
    }
    const lineCount = data.length / 8;
    for (const { p: [x, y, closeness], radius, rgb: plain } of balls) {
      const rgb = isDark ? colorInDark(plain) : plain;  // the shader turns it around, after it has shaded it
      const r = radius + 1;
      const s = r / radius;
      quad(square.map(([u, v]) => [x + u * r, y + v * r, closeness]), rgb, square.map(([u, v]) => [u * s, v * s]));
    }
    const ballCount = data.length / 8 - lineCount;
    for (const { corners, rgb } of texts) quad(corners, rgb, [[0, 0], [1, 0], [1, 1], [0, 1]]);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.flatBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    const drawColors = (kind, from, count) => {
      gl.uniform1f(uniforms.least, 0.004);
      gl.depthMask(kind === 0);
      gl.drawArrays(gl.TRIANGLES, from, count);
      gl.depthMask(true);
    };
    const drawDepths = (kind, from, count) => {
      gl.uniform1f(uniforms.least, kind === 0 ? 0.004 : 0.5);  // the soft edges hide nothing
      gl.colorMask(false, false, false, false);
      gl.drawArrays(gl.TRIANGLES, from, count);
    };
    const drawParts = (draw) => {
      const part = (kind, front, from, count) => {
        if (count === 0) return;
        gl.uniform1i(uniforms.kind, kind);
        gl.uniform1f(uniforms.front, front);
        draw(kind, from, count);
      };
      gl.useProgram(program);
      gl.uniform1i(uniforms.isDark, isDark ? 1 : 0);
      gl.bindVertexArray(this.flat);
      part(0, 1.004, 0, lineCount);
      part(1, 1.015, lineCount, ballCount);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uniforms.written, 0);
      texts.forEach(({ text, font }, i) => {
        gl.bindTexture(gl.TEXTURE_2D, this.textTexture(text, font));
        part(2, 1.003, lineCount + ballCount + 6 * i, 6);
      });
    };
    drawParts((kind, from, count) => {
      drawColors(kind, from, count);
      if (kind !== 0) drawDepths(kind, from, count);
      gl.colorMask(true, true, true, true);
    });
    return { drawDepths: () => drawParts(drawDepths) };
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
