struct Pose {
  yaw: f32,
  pitch: f32,
  wave: f32,
  phase: f32,
  scale: vec2f,
}

@group(0) @binding(0) var<uniform> pose: Pose;

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f,
  @location(1) color: vec3f,
  @location(2) point: vec3f,
}

fn turn(p: vec3f) -> vec3f {
  let cy = cos(pose.yaw);
  let sy = sin(pose.yaw);
  let cx = cos(pose.pitch);
  let sx = sin(pose.pitch);
  let q = vec3f(cy * p.x + sy * p.z, p.y, cy * p.z - sy * p.x);
  return vec3f(q.x, cx * q.y - sx * q.z, sx * q.y + cx * q.z);
}

@vertex fn vertex(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
) -> Vertex {
  let amount = clamp(0.6 - position.y, 0.0, 1.0);
  let phase = position.x * 7.0 + position.y * 5.0 - pose.phase;
  let displacement = pose.wave * amount * amount;
  let p = turn(position + vec3f(displacement * sin(phase), 0.0, displacement * cos(phase)));
  let perspective = 1.0 - p.z * 0.22;
  return Vertex(vec4f(p.xy * pose.scale, 0.5 - p.z * 0.35, perspective), turn(normal), color, p);
}

@fragment fn fragment(input: Vertex) -> @location(0) vec4f {
  let n = normalize(input.normal);
  let light = normalize(vec3f(-0.4, 0.72, 0.9));
  let view = normalize(vec3f(-input.point.xy * 0.55, 1.0));
  let facing = max(0.0, dot(n, view));
  let diffuse = 0.41 + 0.59 * max(0.0, dot(n, light));
  let highlight = pow(max(0.0, dot(n, normalize(light + view))), 24.0);
  let ribbon = pow(max(0.0, dot(n, normalize(vec3f(0.72, -0.38, 0.8)))), 7.0);
  let rim = pow(1.0 - facing, 2.4);
  let copper = mix(vec3f(0.58, 0.29, 0.17), input.color, 0.65);
  let liquid = copper * diffuse + highlight * vec3f(0.62, 0.48, 0.34)
    + ribbon * vec3f(0.18, 0.12, 0.07) + rim * vec3f(0.20, 0.13, 0.09);
  return vec4f(liquid, 1.0);
}
