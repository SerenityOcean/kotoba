import MetalKit
import SwiftUI

/// 日の出: one vermilion sun on plain paper, behind the name on the sign-in page. It comes up when the
/// page opens, its light turning slowly inside a fine print-like grain and its foot dissolving in
/// dots. It leans a little toward a finger, and turns quicker while the app talks to the server.
struct Sunrise: UIViewRepresentable {
  /// The middle of the sun in points, and its radius.
  var center: CGPoint
  var radius: CGFloat
  var busy: Bool
  var touch: CGPoint?
  var still: Bool

  func makeCoordinator() -> Renderer { Renderer() }
  func makeUIView(context: Context) -> MTKView {
    let view = MTKView(frame: .zero, device: MTLCreateSystemDefaultDevice())
    view.colorPixelFormat = .bgra8Unorm
    // Clear until the first frame: the paper behind shows through.
    view.isOpaque = false
    view.backgroundColor = .clear
    view.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
    view.preferredFramesPerSecond = 60
    view.autoResizeDrawable = false
    view.isUserInteractionEnabled = false
    view.delegate = context.coordinator
    context.coordinator.prepare(view)
    return view
  }
  func updateUIView(_ view: MTKView, context: Context) {
    let r = context.coordinator
    r.target = SIMD4(Float(center.x), Float(center.y), Float(radius), busy ? 1 : 0)
    if let touch { r.finger = SIMD2(Float(touch.x), Float(touch.y)) }
    r.touching = touch != nil
    r.still = still
    // Reduce Motion: a settled picture, drawn again only when something on the page moves.
    view.isPaused = still
    view.enableSetNeedsDisplay = still
    if still { view.setNeedsDisplay() }
  }

  @MainActor final class Renderer: NSObject, MTKViewDelegate {
    var target = SIMD4<Float>(195, 170, 62, 0)
    var finger = SIMD2<Float>(195, 400)
    var touching = false
    var still = false
    private var now: SIMD4<Float>?
    private var pull: Float = 0
    private var clock: Float = 0
    private var last = CACurrentMediaTime()
    private var began = CACurrentMediaTime()
    private var queue: MTLCommandQueue?
    private var pipeline: MTLRenderPipelineState?

    private struct Uniforms {
      var size: SIMD2<Float>
      var finger: SIMD2<Float>
      var ring: SIMD4<Float>
      var time, born, pull, pad: Float
    }

    /// Compiled once, in the background; `warm` does it before the page is asked for.
    private static var ready: MTLRenderPipelineState?
    static func warm() async {
      guard ready == nil, let device = MTLCreateSystemDefaultDevice() else { return }
      ready = await build(device, .bgra8Unorm)
    }
    func prepare(_ view: MTKView) {
      guard let device = view.device else { return }
      queue = device.makeCommandQueue()
      let format = view.colorPixelFormat
      Task { [weak view] in
        // The page is usable before the sun appears.
        if Self.ready == nil { Self.ready = await Self.build(device, format) }
        pipeline = Self.ready
        began = CACurrentMediaTime()
        last = began
        if still { view?.setNeedsDisplay() }
      }
    }
    nonisolated private static func build(_ device: MTLDevice, _ format: MTLPixelFormat) async
      -> MTLRenderPipelineState?
    {
      guard let library = try? await device.makeLibrary(source: source, options: nil) else { return nil }
      let d = MTLRenderPipelineDescriptor()
      d.vertexFunction = library.makeFunction(name: "full")
      d.fragmentFunction = library.makeFunction(name: "rise")
      d.colorAttachments[0].pixelFormat = format
      return try? await device.makeRenderPipelineState(descriptor: d)
    }
    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}
    func draw(in view: MTKView) {
      let points = view.bounds.size
      guard points.width > 0, let pipeline, let queue else { return }
      // Two pixels a point: the edge of the sun is crisp.
      let wanted = CGSize(width: (points.width * 2).rounded(), height: (points.height * 2).rounded())
      if view.drawableSize != wanted { view.drawableSize = wanted }
      guard let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable,
        let buffer = queue.makeCommandBuffer(), let encoder = buffer.makeRenderCommandEncoder(descriptor: pass)
      else { return }
      let t = CACurrentMediaTime()
      let dt = Float(min(0.05, t - last))
      last = t
      // The sun glides to its new place when the keyboard opens.
      let ring = still ? target : (now ?? target) + (target - (now ?? target)) * (1 - exp(-dt * 7))
      now = ring
      pull += ((touching ? 1 : 0) - pull) * (1 - exp(-dt * (touching ? 7 : 2)))
      clock += dt * (1 + ring.w * 2.2)
      var u = Uniforms(
        size: SIMD2(Float(points.width), Float(points.height)), finger: finger, ring: ring,
        time: still ? 12 : clock, born: still ? 1 : Float(min(1, (t - began) / 1.9)), pull: pull, pad: 0)
      encoder.setRenderPipelineState(pipeline)
      encoder.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 0)
      encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
      encoder.endEncoding()
      buffer.present(drawable)
      buffer.commit()
    }

    nonisolated private static let source = """
      #include <metal_stdlib>
      using namespace metal;
      struct U { float2 size; float2 finger; float4 sun; float time, born, pull, pad; };
      struct V { float4 at [[position]]; float2 uv; };
      vertex V full(uint i [[vertex_id]]) {
        float2 p = float2((i << 1) & 2, i & 2);
        V v; v.at = float4(p * 2 - 1, 0, 1); v.uv = float2(p.x, 1 - p.y); return v;
      }
      float hash(float2 p) { p = fract(p * float2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(float2 p) {
        float2 i = floor(p), f = fract(p); f = f * f * (3 - 2 * f);
        return mix(mix(hash(i), hash(i + float2(1, 0)), f.x),
                   mix(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
      }
      fragment float4 rise(V in [[stage_in]], constant U &u [[buffer(0)]]) {
        float2 at = in.uv * u.size;
        float t = u.time, R = u.sun.z;
        float up = 1 - pow(1 - u.born, 4);                 // quick at first, settling
        float2 lean = (u.finger - u.sun.xy) * 0.05 * u.pull;
        float2 c = u.sun.xy + lean + float2(0, (1 - up) * R * 1.5);
        float2 d = (at - c) / R;
        float r = length(d);

        // Light turning slowly inside.
        float2 flow = float2(noise(d * 0.9 + float2(t * 0.10, -t * 0.07)), noise(d * 0.9 + float2(4.7 - t * 0.08, t * 0.09)));
        float lit = d.y * 0.55 + 0.42 + (flow.x - 0.5) * 0.75 + (flow.y - 0.5) * 0.35 * d.x;
        float2 near = (at - u.finger) / R;
        lit += 0.35 * exp(-dot(near, near) * 3) * u.pull;
        float3 deep = float3(0.780, 0.165, 0.095), mid = float3(0.900, 0.300, 0.165), warm = float3(0.965, 0.560, 0.360);
        float3 color = mix(deep, mid, smoothstep(0.05, 0.55, lit));
        color = mix(color, warm, smoothstep(0.55, 1.15, lit));

        // A true circle. Its foot thins into printed dots, like ink running out, and never into fog.
        float disc = 1 - smoothstep(1 - 0.7 / R, 1 + 0.7 / R, r);
        float g = hash(floor(at * 2));
        float thin = smoothstep(0.12, 1.06, d.y);
        float cover = disc * smoothstep(thin * 1.12 - 0.22, thin * 1.12 + 0.02, 0.35 * g + 0.65 * hash(floor(at * 2) + 91.7));
        color += (g - 0.5) * 0.07;
        float a = cover * smoothstep(0.0, 0.25, u.born);
        return float4(color * a, a);
      }
      """
  }
}
