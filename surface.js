// WebGL port of /project1/raindrop/glsl1_compute and
// /project1/raindrop_ball/glsl1_compute in raindrop.toe.
const DROP_LIMIT = 10;
const SURFACE_SPAN = 5.6;
const ORB_RADIUS = 2.17;
const PACKET_CUTOFF = 3.25;

function createView() {
  return {
    pan: [0, 0],
    rotation: [0, 0, 0, 1],
    orbit: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
  };
}

function rotateView(view, dx, dy, height) {
  const distance = Math.hypot(dx, dy);
  if (!distance) return;
  const halfAngle = Math.PI * distance / (2 * height);
  const axisScale = -Math.sin(halfAngle) / distance;
  const ax = dy * axisScale;
  const ay = dx * axisScale;
  const aw = Math.cos(halfAngle);
  const [x, y, z, w] = view.rotation;
  const next = [w * ax + x * aw - z * ay, w * ay + y * aw + z * ax,
    z * aw + x * ay - y * ax, w * aw - x * ax - y * ay];
  const length = Math.hypot(...next);
  const [a, b, c, d] = view.rotation = next.map((component) => component / length);
  view.orbit.set([
    1 - 2 * (b * b + c * c), 2 * (a * b + c * d), 2 * (a * c - b * d),
    2 * (a * b - c * d), 1 - 2 * (a * a + c * c), 2 * (b * c + a * d),
    2 * (a * c + b * d), 2 * (b * c - a * d), 1 - 2 * (a * a + b * b),
  ]);
}

function surfacePoint(u, v, aspect, zoom, shape, view) {
  const x = (u - 0.5) * aspect * SURFACE_SPAN / zoom;
  const y = (v - 0.5) * SURFACE_SPAN / zoom;
  if (shape === "orb") {
    const fit = Math.max(1, 0.9 / aspect);
    const px = (x - Math.min(aspect, 1.6) * 0.41 / zoom) * fit;
    const py = (y + 0.18 / zoom) * fit;
    const depth = ORB_RADIUS ** 2 - px ** 2 - py ** 2;
    if (depth < 0) return null;
    const pz = Math.sqrt(depth);
    const m = view.orbit;
    return [m[0] * px + m[3] * py + m[6] * pz,
      m[1] * px + m[4] * py + m[7] * pz, m[2] * px + m[5] * py + m[8] * pz];
  }
  const px = x + view.pan[0];
  const py = y + view.pan[1];
  return [0.96377 * px - 0.26673 * py, (0.26673 * px + 0.96377 * py) * 1.63, 0];
}

const surfaceVertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 point = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = point;
  gl_Position = vec4(point * 2.0 - 1.0, 0.0, 1.0);
}
`;

const surfaceFragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform vec4 uDrops[${DROP_LIMIT}];
uniform vec4 uPackets[${DROP_LIMIT}];
uniform int uCount;
uniform vec3 uDeep;
uniform vec3 uBody;
uniform vec3 uCrest;
uniform float uFrequency;
uniform float uFalloff;
uniform float uZoom;
uniform vec2 uPan;
uniform mat3 uOrbit;
uniform float uLight;
uniform float uGrain;
uniform float uFilm;
uniform bool uOrb;

float hash(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

// Each source's advancing radius, fade, width and annulus bounds are
// prepared once per frame. Only fragments near that annulus evaluate the wave.
vec4 rippleField(vec3 position) {
  float height = 0.0;
  vec3 gradient = vec3(0.0);
  for (int i = 0; i < uCount; i++) {
    vec4 drop = uDrops[i];
    vec4 data = uPackets[i];
    vec3 direction = position - drop.xyz;
    float squaredDistance = dot(direction, direction);
    if (squaredDistance < data.z || squaredDistance > data.w) continue;
    float dist = sqrt(squaredDistance);

    float signedRingDistance = dist - drop.w;
    float phase = signedRingDistance * uFrequency;
    float wave = cos(phase);
    float width = signedRingDistance * data.y;
    float taper = 1.0 - smoothstep(2.9, ${PACKET_CUTOFF}, abs(width));
    float packet = exp(-width * width - dist * uFalloff) * data.x * taper;
    height += wave * packet;

    // The derivative yields a continuous normal even at the screen resolution limit.
    float slope = -uFrequency * sin(phase) - wave *
      (2.0 * width * data.y + uFalloff);
    gradient += packet * slope * direction / max(dist, 0.0001);
  }
  return vec4(gradient, height);
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 span = vec2(aspect, 1.0) * ${SURFACE_SPAN};
  vec2 screenPoint = (uv - 0.5) * span / uZoom;
  vec2 q = screenPoint + uPan;
  vec2 paintUV = uOrb ? uv : 0.5 + q / span;
  vec2 centered = paintUV - vec2(0.65, 0.38);
  float glow = exp(-dot(centered * vec2(1.25, 1.5), centered * vec2(1.25, 1.5)) * 1.7);
  float haze = exp(-length((paintUV - vec2(0.97, 0.29)) * vec2(1.3, 1.7)) * 2.25);
  vec3 colour = mix(uDeep, uBody, 0.15 + 0.46 * glow);
  colour += uCrest * haze * 0.085;

  vec3 baseNormal = vec3(0.0, 0.0, 1.0);
  vec3 point = vec3(0.96377 * q.x - 0.26673 * q.y, (0.26673 * q.x + 0.96377 * q.y) * 1.63, 0.0);
  if (uFilm > 0.5) {
    float wash = clamp(0.51 + 0.30 * sin(paintUV.x * 2.8 + paintUV.y * 3.9 - 1.5)
      + 0.12 * sin(paintUV.x * 5.4 - paintUV.y * 2.5), 0.0, 1.0);
    float softLight = exp(-length((paintUV - vec2(0.12, 0.83)) * vec2(1.1, 1.38)) * 2.4);
    colour = mix(mix(uDeep, uBody, wash), uCrest, 0.46 * softLight);
  }
  float mask = 1.0;
  if (uOrb) {
    float fit = max(1.0, 0.9 / aspect);
    vec2 orb = (screenPoint - vec2(min(aspect, 1.6) * 0.41, -0.18) / uZoom) * fit;
    float depth = ${(ORB_RADIUS ** 2).toFixed(4)} - dot(orb, orb);
    float maskWidth = max(fwidth(depth), 0.0001);
    mask = smoothstep(-maskWidth, maskWidth, depth);
    point = vec3(orb, sqrt(max(depth, 0.0)));
    baseNormal = normalize(point);
  }

  float footprint = max(length(dFdx(point)), length(dFdy(point)));
  float bandLimit = 1.0 - smoothstep(1.15, 3.14, footprint * uFrequency);
  if (mask > 0.0) {
    vec4 field = rippleField(uOrb ? uOrbit * point : point) * bandLimit;
    if (uOrb) field.xyz = transpose(uOrbit) * field.xyz;
    vec3 tangent = field.xyz - baseNormal * dot(baseNormal, field.xyz);
    float slope = length(tangent);
    vec3 normal = normalize(baseNormal - tangent * (0.82 / (1.0 + 0.12 * slope)));
    vec3 light = normalize(vec3(-0.37, 0.72, 0.84));
    vec3 sideLight = normalize(vec3(0.72, -0.34, 0.47));
    vec3 eye = vec3(0.0, 0.0, 1.0);
    float facing = max(dot(normal, eye), 0.0);
    float diffuse = max(dot(normal, light), 0.0);
    float broad = pow(max(dot(normal, normalize(light + eye)), 0.0), 14.0);
    float pin = pow(max(dot(normal, normalize(sideLight + eye)), 0.0), 56.0);
    float fresnel = pow(1.0 - facing, 2.8);
    float ribbon = smoothstep(0.02, 0.4, slope);
    vec3 water;
    if (uFilm > 0.5) {
      water = colour + uLight * (
        uCrest * (0.25 * broad * ribbon + 0.16 * pin + 0.29 * max(field.w, 0.0))
        - uDeep * (0.16 * ribbon * (1.0 - diffuse) + 0.55 * max(-field.w, 0.0)));
      if (uOrb) water = mix(water * (0.62 + 0.45 * diffuse), uCrest, 0.25 * fresnel);
    } else {
      float tint = clamp(0.15 + diffuse * (0.21 + 0.23 * glow) + 0.58 * field.w, 0.0, 1.0);
      water = mix(uDeep, uBody, tint);
      water += uBody * (0.32 * glow + 0.29 * fresnel);
      water += uCrest * uLight * (broad * (0.10 + 0.34 * ribbon) + 0.67 * pin + 0.19 * fresnel);
      water += uCrest * (max(field.w, 0.0) * 0.34 + 0.036 * haze);
      if (uOrb) water += uCrest * pow(1.0 - max(baseNormal.z, 0.0), 5.0) * 0.34;
    }
    colour = mix(colour, water, mask);
  }
  if (uOrb) colour *= mix(0.37, 1.0, mask);

  float shade = smoothstep(0.0, 0.74, length((uv - vec2(0.18, 0.88)) * vec2(1.09, 1.4)));
  colour *= mix(mix(0.62, 1.06, shade), 1.0, uFilm);
  float vignette = smoothstep(0.37, 0.86, length(uv - 0.5));
  colour *= 1.0 - vignette * mix(0.30, 0.06, uFilm);
  colour += (hash(gl_FragCoord.xy) - 0.5) * uGrain * mix(0.12, 0.24, uFilm);
  fragColor = vec4(clamp(colour, 0.0, 1.0), 1.0);
}
`;

function smoothUnit(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

function dropPacket(drop, age, thickness) {
  if (age <= 0 || age >= drop.life) return null;
  if (!drop.manual) return { fade: Math.sin(Math.PI * age / drop.life), width: thickness };
  return {
    fade: smoothUnit(age / 0.36) * smoothUnit((drop.life - age) / (drop.life * 0.65)),
    width: thickness * (0.16 + 0.84 * smoothUnit(age / 0.64)),
  };
}

function createSurface(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!gl) throw new Error("A WebGL 2 context could not be created.");

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  const program = gl.createProgram();
  const vertex = compile(gl.VERTEX_SHADER, surfaceVertex);
  const fragment = compile(gl.FRAGMENT_SHADER, surfaceFragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }

  gl.useProgram(program);
  const uniforms = Object.fromEntries(
    ["uResolution", "uDrops[0]", "uPackets[0]", "uCount", "uDeep", "uBody", "uCrest",
      "uFrequency", "uFalloff", "uZoom", "uPan", "uOrbit",
      "uOrb", "uLight", "uGrain", "uFilm"].map((name) => [name, gl.getUniformLocation(program, name)])
  );
  const points = new Float32Array(DROP_LIMIT * 4);
  const packets = new Float32Array(DROP_LIMIT * 4);

  function draw(settings, drops, time, width, height, view) {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);

    let count = 0;
    for (const drop of drops) {
      const packet = dropPacket(drop, time - drop.born, settings.thickness);
      if (!packet || !settings.amplitude) continue;
      const base = 4 * count;
      const cutoff = packet.width * PACKET_CUTOFF;
      points.set(drop.position, base);
      points[base + 3] = drop.radius;
      packets[base] = packet.fade * settings.amplitude;
      packets[base + 1] = 1 / packet.width;
      packets[base + 2] = Math.max(0, drop.radius - cutoff) ** 2;
      packets[base + 3] = (drop.radius + cutoff) ** 2;
      count++;
    }
    gl.uniform2f(uniforms.uResolution, width, height);
    if (count) {
      gl.uniform4fv(uniforms["uDrops[0]"], points, 0, count * 4);
      gl.uniform4fv(uniforms["uPackets[0]"], packets, 0, count * 4);
    }
    gl.uniform1i(uniforms.uCount, count);
    gl.uniform3fv(uniforms.uDeep, settings.deep);
    gl.uniform3fv(uniforms.uBody, settings.body);
    gl.uniform3fv(uniforms.uCrest, settings.crest);
    gl.uniform1f(uniforms.uFrequency, settings.frequency);
    gl.uniform1f(uniforms.uFalloff, settings.falloff);
    gl.uniform1f(uniforms.uZoom, settings.zoom);
    gl.uniform2fv(uniforms.uPan, view.pan);
    gl.uniformMatrix3fv(uniforms.uOrbit, false, view.orbit);
    gl.uniform1f(uniforms.uLight, settings.light);
    gl.uniform1f(uniforms.uGrain, settings.grain);
    gl.uniform1f(uniforms.uFilm, settings.film);
    gl.uniform1i(uniforms.uOrb, settings.shape === "orb" ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { draw };
}
