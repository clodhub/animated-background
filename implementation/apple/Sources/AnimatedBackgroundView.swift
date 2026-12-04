#if canImport(UIKit)
import SwiftUI
import UIKit

public struct BackgroundScene: Equatable {
    public var id: String
    public var back, front: UIImage?
    public var anchor: Double
    public var fronts: [SceneFront]
    public var glyphs: String

    public init(id: String = "default", back: UIImage? = nil, front: UIImage? = nil, anchor: Double = 0.5,
                fronts: [SceneFront] = [], glyphs: String = "") {
        precondition(anchor.isFinite && (0...1).contains(anchor) && glyphs.unicodeScalars.count <= 8)
        self.id = id; self.back = back; self.front = front; self.anchor = anchor
        self.fronts = fronts; self.glyphs = glyphs
    }

    public static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.id == rhs.id && lhs.back === rhs.back && lhs.front === rhs.front && lhs.anchor == rhs.anchor
            && lhs.fronts == rhs.fronts && lhs.glyphs == rhs.glyphs
    }
}

private struct BackgroundLayer {
    let tokens: ThemeTokens
    let scene: BackgroundScene
    let time: Double
}

private final class BackgroundVisibilityView: UIView {
    var changed: ((Bool) -> Void)?
    private var lastVisible: Bool?

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        for name in [UIWindow.didBecomeVisibleNotification, UIWindow.didBecomeHiddenNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(refresh), name: name, object: nil)
        }
    }

    required init?(coder: NSCoder) { fatalError("Background visibility views are created in code") }
    deinit { NotificationCenter.default.removeObserver(self) }

    override func didMoveToWindow() { super.didMoveToWindow(); refresh() }
    override func layoutSubviews() { super.layoutSubviews(); refresh() }

    @objc func refresh() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            var visible = false
            if let window = self.window, !window.isHidden {
                visible = self.convert(self.bounds, to: window).intersects(window.bounds)
                var ancestor: UIView? = self
                while let view = ancestor {
                    if view.isHidden || view.alpha == 0 { visible = false }
                    ancestor = view.superview
                }
            }
            if self.lastVisible != visible { self.lastVisible = visible; self.changed?(visible) }
        }
    }
}

private struct BackgroundVisibility: UIViewRepresentable {
    let frame: CGRect
    let changed: (Bool) -> Void

    func makeUIView(context: Context) -> BackgroundVisibilityView { BackgroundVisibilityView() }
    func updateUIView(_ view: BackgroundVisibilityView, context: Context) {
        view.changed = changed
        view.refresh()
    }
}

public struct AnimatedBackgroundView: View {
    public var tokens: ThemeTokens
    public var scene: BackgroundScene
    public var figures, running: Bool
    private let style: BackgroundStyle
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reducedMotion
    @State private var visible = false
    @State private var clock = BackgroundClock()
    @State private var displayedTokens: ThemeTokens
    @State private var displayedScene: BackgroundScene
    @State private var previous: BackgroundLayer?
    @State private var changedAt = 0.0

    public init(tokens: ThemeTokens, scene: BackgroundScene = BackgroundScene(), figures: Bool = true,
                running: Bool = true, settings: BackgroundSettings? = nil) throws(BackgroundError) {
        self.tokens = tokens; self.scene = scene; self.figures = figures; self.running = running
        let selected: BackgroundSettings
        if let settings { selected = settings } else { selected = try BackgroundSettings.installed() }
        self.style = try BackgroundMath.style(selected)
        _displayedTokens = State(initialValue: tokens)
        _displayedScene = State(initialValue: scene)
    }

    private var active: Bool { running && visible && phase == .active && !reducedMotion }
    private var now: Double { Date().timeIntervalSinceReferenceDate }

    public var body: some View {
        GeometryReader { geometry in
            TimelineView(.animation(paused: !active)) { timeline in
                let time = clock.time(at: timeline.date.timeIntervalSinceReferenceDate)
                Canvas { context, size in
                    if let previous, active {
                        draw(previous, context: context, size: size)
                        var layer = context
                        let duration = max(0, displayedTokens.motion.duration.long) / 1000
                        let fraction = duration == 0 ? 1 : min(1, max(0, (time - changedAt) / duration))
                        layer.opacity = Self.eased(fraction, displayedTokens.motion.easing.standard)
                        layer.drawLayer { draw(BackgroundLayer(tokens: displayedTokens, scene: displayedScene, time: time),
                                               context: $0, size: size) }
                    } else {
                        draw(BackgroundLayer(tokens: displayedTokens, scene: displayedScene, time: time),
                             context: context, size: size)
                    }
                }
                .onChange(of: time) { _, value in
                    if value - changedAt >= displayedTokens.motion.duration.long / 1000 { previous = nil }
                }
            }
            .background(BackgroundVisibility(frame: geometry.frame(in: .global), changed: { visible = $0 }))
            .onAppear { reconcile() }
            .onDisappear { visible = false; reconcile() }
        }
        .onChange(of: active) { _, _ in reconcile() }
        .onChange(of: tokens) { _, _ in change() }
        .onChange(of: scene) { _, _ in change() }
        .ignoresSafeArea()
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }

    private func reconcile() {
        clock.setRunning(active, at: now)
        if !active { previous = nil }
    }

    private func change() {
        let time = clock.time(at: now)
        previous = active ? BackgroundLayer(tokens: displayedTokens, scene: displayedScene, time: time) : nil
        changedAt = time
        displayedTokens = tokens
        displayedScene = scene
    }

    private static func colour(_ value: ThemeColour) -> Color {
        Color(.sRGB, red: value.red, green: value.green, blue: value.blue, opacity: value.alpha)
    }

    private static func eased(_ progress: Double, _ points: [Double]) -> Double {
        guard progress > 0 && progress < 1 else { return progress }
        func curve(_ time: Double, _ first: Double, _ second: Double) -> Double {
            3 * pow(1 - time, 2) * time * first + 3 * (1 - time) * time * time * second + time * time * time
        }
        var lower = 0.0, upper = 1.0
        for _ in 0..<24 {
            let middle = (lower + upper) / 2
            if curve(middle, points[0], points[2]) < progress { lower = middle } else { upper = middle }
        }
        return curve((lower + upper) / 2, points[1], points[3])
    }

    private func draw(_ layer: BackgroundLayer, context: GraphicsContext, size: CGSize) {
        let colours = BackgroundMath.colours(layer.tokens), scene = layer.scene, time = layer.time
        let full = Path(CGRect(origin: .zero, size: size))
        context.fill(full, with: .color(Self.colour(colours.fill)))
        if let back = scene.back, back.size.width > 0 && back.size.height > 0 {
            let scale = max(size.width / back.size.width, size.height / back.size.height)
            let w = back.size.width * scale, h = back.size.height * scale
            context.draw(Image(uiImage: back), in: CGRect(x: (size.width - w) / 2,
                y: (size.height - h) * scene.anchor, width: w, height: h))
        }
        let light = BackgroundMath.flicker(style, time), glyphs = scene.glyphs.unicodeScalars.map(String.init)
        if !glyphs.isEmpty {
            for particle in BackgroundMath.makeParticles(glyphCount: glyphs.count) {
                guard let frame = BackgroundMath.glyphFrame(particle, style: style, t: time * style.speed,
                    light: light, width: size.width, height: size.height) else { continue }
                var drawing = context
                drawing.opacity = frame.alpha
                drawing.translateBy(x: frame.x, y: frame.y)
                drawing.rotate(by: .degrees(frame.rotation))
                drawing.draw(Text(glyphs[frame.sprite]).font(.system(size: frame.size * 0.9))
                    .foregroundStyle(Self.colour(colours.glyph)), at: .zero)
            }
        }
        for speck in BackgroundMath.makeSpecks().prefix(style.specks) {
            let frame = BackgroundMath.speckFrame(speck, style: style, t: time, width: size.width, height: size.height)
            context.fill(Path(ellipseIn: CGRect(x: frame.x - frame.radius, y: frame.y - frame.radius,
                width: frame.radius * 2, height: frame.radius * 2)),
                with: .color(Self.colour(colours.speck).opacity(frame.alpha)))
        }
        let glow = Self.colour(colours.glow)
        let centre = CGPoint(x: size.width * 0.5, y: size.height * (style.glowFromTop ? -0.1 : 1.05))
        context.fill(full, with: .radialGradient(Gradient(colors: [glow.opacity(0.22 * light),
            glow.opacity(0.08 * light), .clear]), center: centre, startRadius: 0, endRadius: size.height * 0.9))
        context.fill(full, with: .radialGradient(Gradient(colors: [.clear,
            Self.colour(colours.vignette).opacity(colours.vignetteAlpha)]),
            center: CGPoint(x: size.width / 2, y: size.height / 2), startRadius: 0,
            endRadius: max(size.width, size.height) * 0.75))
        if figures, let front = scene.front, front.size.width > 0 && front.size.height > 0 {
            for figure in scene.fronts {
                let box = BackgroundMath.figureBox(figure, imageWidth: front.size.width, imageHeight: front.size.height,
                    width: size.width, height: size.height)
                var drawing = context
                drawing.translateBy(x: box.x + box.w / 2, y: box.y + box.h / 2)
                drawing.scaleBy(x: figure.flipX ? -1 : 1, y: figure.flipY ? -1 : 1)
                drawing.draw(Image(uiImage: front), in: CGRect(x: -box.w / 2, y: -box.h / 2, width: box.w, height: box.h))
            }
        }
    }
}
#endif
