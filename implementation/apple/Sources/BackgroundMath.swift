import Foundation

public enum BackgroundValue: Codable, Equatable, Sendable {
    case string(String), number(Double), boolean(Bool), null

    public init(from decoder: any Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() { self = .null }
        else if let text = try? value.decode(String.self) { self = .string(text) }
        else if let flag = try? value.decode(Bool.self) { self = .boolean(flag) }
        else { self = .number(try value.decode(Double.self)) }
    }

    public func encode(to encoder: any Encoder) throws {
        var value = encoder.singleValueContainer()
        switch self {
        case .string(let text): try value.encode(text)
        case .number(let number): try value.encode(number)
        case .boolean(let flag): try value.encode(flag)
        case .null: try value.encodeNil()
        }
    }
}

public enum BackgroundError: Error, Equatable, Sendable {
    case invalidSettings(name: String, value: BackgroundValue)

    public var name: String { "InvalidSettings" }
    public var code: Int { 1 }
    public var data: [String: BackgroundValue] {
        switch self {
        case .invalidSettings(let name, let value): ["name": .string(name), "value": value]
        }
    }
}

public struct BackgroundSettings: Codable, Equatable, Sendable {
    public let style: String
    public let density, speed: Int

    public init(style: String = "rising", density: Int = 100, speed: Int = 100) {
        self.style = style; self.density = density; self.speed = speed
    }

    public static func installed() throws(BackgroundError) -> Self {
        try parse(BackgroundInstalled.values.mapValues(BackgroundValue.string))
    }

    public static func parse(_ values: [String: BackgroundValue]) throws(BackgroundError) -> Self {
        var style = "rising", density = 100, speed = 100
        for name in ["style", "density", "speed"] {
            guard let raw = values[name] else { continue }
            if case .string(let text) = raw,
               text.range(of: #"^\{\{[A-Za-z][A-Za-z0-9]*\}\}$"#, options: .regularExpression) != nil { continue }
            if name == "style" {
                guard case .string(let text) = raw, ["rising", "settling"].contains(text) else {
                    throw .invalidSettings(name: name, value: raw)
                }
                style = text
            } else {
                let number: Double?
                switch raw {
                case .number(let value): number = value
                case .string(let text):
                    number = text.range(of: #"^-?(?:0|[1-9][0-9]*)$"#, options: .regularExpression) != nil ? Double(text) : nil
                default: number = nil
                }
                guard let number, number.isFinite, number.rounded(.towardZero) == number,
                      number >= (name == "density" ? 0 : 1), number <= (name == "density" ? 150 : 200) else {
                    throw .invalidSettings(name: name, value: raw)
                }
                if name == "density" { density = Int(number) } else { speed = Int(number) }
            }
        }
        return Self(style: style, density: density, speed: speed)
    }
}

public struct BackgroundStyle: Codable, Equatable, Sendable {
    public let glowFromTop, speckUp: Bool
    public let speed, glyphOpacity: Double
    public let specks: Int
}

public struct BackgroundColours: Codable, Equatable, Sendable {
    public let fill, glyph, glow, speck, vignette: ThemeColour
    public let vignetteAlpha: Double
}

public struct GlyphParticle: Codable, Equatable, Sendable {
    public let x, y, period, phase, spin, sway: Double
    public let sprite: Int
}

public struct Speck: Codable, Equatable, Sendable {
    public let x, phase, period, size, wobble: Double
}

public struct GlyphFrame: Codable, Equatable, Sendable {
    public let x, y, size, alpha, rotation: Double
    public let sprite: Int
}

public struct SpeckFrame: Codable, Equatable, Sendable {
    public let x, y, radius, alpha: Double
}

public struct SceneFront: Codable, Equatable, Sendable {
    public let at: String
    public let h, maxW: Double
    public let flipX, flipY: Bool

    public init(at: String, h: Double, maxW: Double, flipX: Bool = false, flipY: Bool = false) {
        precondition(["tl", "bl", "br"].contains(at) && h.isFinite && maxW.isFinite)
        self.at = at; self.h = h; self.maxW = maxW; self.flipX = flipX; self.flipY = flipY
    }
}

public struct FigureBox: Codable, Equatable, Sendable {
    public let x, y, w, h: Double
}

private struct BackgroundRandom {
    var state: UInt32
    mutating func next() -> Double {
        state = state &* 1664525 &+ 1013904223
        return Double(state) / 4294967296
    }
}

public enum BackgroundMath {
    public static func style(_ settings: BackgroundSettings) throws(BackgroundError) -> BackgroundStyle {
        guard ["rising", "settling"].contains(settings.style) else {
            throw .invalidSettings(name: "style", value: .string(settings.style))
        }
        guard (0...150).contains(settings.density) else {
            throw .invalidSettings(name: "density", value: .number(Double(settings.density)))
        }
        guard (1...200).contains(settings.speed) else {
            throw .invalidSettings(name: "speed", value: .number(Double(settings.speed)))
        }
        return BackgroundStyle(glowFromTop: settings.style == "settling", speckUp: settings.style == "rising",
            speed: Double(settings.speed) / 100, glyphOpacity: 0.2 + 0.003 * Double(settings.density),
            specks: Int(floor(0.8 * Double(settings.density) + 0.5)))
    }

    public static func colours(_ tokens: ThemeTokens) -> BackgroundColours {
        let base = tokens.colour.surface.base, dark = tokens.scheme == "dark"
        return BackgroundColours(fill: base,
            glyph: colourOver(extraColour(tokens, "backgroundGlyph") ?? tokens.colour.action.primary, base),
            glow: colourOver(extraColour(tokens, "backgroundGlow")
                ?? adjustLightness(tokens.colour.action.primary, dark ? 0.1 : -0.1), base),
            speck: colourOver(extraColour(tokens, "backgroundSpeck") ?? tokens.colour.text.primary, base),
            vignette: dark ? ThemeColour(rgba: 0x000000ff) : colourOver(tokens.colour.text.primary, base),
            vignetteAlpha: dark ? 0.75 : 0.15)
    }

    public static func makeParticles(count: Int = 14, glyphCount: Int = 4) -> [GlyphParticle] {
        precondition(count >= 0 && glyphCount > 0)
        return (0..<count).map { index in
            var random = BackgroundRandom(state: UInt32(truncatingIfNeeded: index &* 7919 &+ 13))
            return GlyphParticle(x: random.next() * 1.6 - 0.8, y: random.next() * 1.4 - 0.7,
                period: 14 + random.next() * 12, phase: random.next(), spin: (random.next() - 0.5) * 30,
                sway: random.next() * 6.283, sprite: Int(floor(random.next() * Double(glyphCount))))
        }
    }

    public static func makeSpecks(count: Int = 120) -> [Speck] {
        precondition(count >= 0)
        return (0..<count).map { index in
            var random = BackgroundRandom(state: UInt32(truncatingIfNeeded: index &* 31 &+ 7))
            return Speck(x: random.next(), phase: random.next(), period: 18 + random.next() * 20,
                size: 1.5 + random.next() * 2.5, wobble: random.next() * 6.283)
        }
    }

    public static func flicker(_ style: BackgroundStyle, _ time: Double) -> Double {
        style.glowFromTop ? 0.75 + 0.1 * sin(time * 0.7)
            : 0.6 + 0.2 * sin(time * 1.3) * sin(time * 0.7)
    }

    private static func clamp(_ value: Double) -> Double { min(1, max(0, value)) }

    public static func glyphFrame(_ p: GlyphParticle, style: BackgroundStyle, t: Double, light: Double,
                                  width: Double, height: Double, sizeBase: Double? = nil) -> GlyphFrame? {
        let z = 1 - (t / p.period + p.phase).truncatingRemainder(dividingBy: 1), depth = 0.08 + z * 0.92
        let x = width * (0.5 + p.x / depth * 0.5 + 0.02 * sin(t * 0.6 + p.sway))
        let y = height * (0.5 + p.y / depth * 0.5 + 0.015 * sin(t * 0.8 + p.sway * 2))
        let size = (sizeBase ?? width) * (0.1 / depth)
        if x < -size || x > width + size || y < -size || y > height + size { return nil }
        let alpha = style.glyphOpacity * clamp((1 - z) * 4) * clamp(z * 5)
            * (0.6 + 0.4 * min(light, 1.2)) * (1 - depth * 0.5)
        return alpha <= 0.01 ? nil : GlyphFrame(x: x, y: y, size: size, alpha: alpha,
            rotation: p.spin * (1 - z), sprite: p.sprite)
    }

    public static func speckFrame(_ p: Speck, style: BackgroundStyle, t: Double,
                                  width: Double, height: Double) -> SpeckFrame {
        let phase = (t / p.period + p.phase).truncatingRemainder(dividingBy: 1)
        let y = style.speckUp ? 1 - phase : phase
        let x = p.x + 0.02 * sin(t * 0.5 + p.wobble)
        let alpha = (0.25 + 0.2 * sin(t * 1.3 + p.wobble)) * clamp(1 - abs(y - 0.5) * 1.2)
        return SpeckFrame(x: x * width, y: y * height, radius: p.size, alpha: alpha)
    }

    public static func figureBox(_ front: SceneFront, imageWidth: Double, imageHeight: Double,
                                 width: Double, height: Double) -> FigureBox {
        precondition(imageWidth > 0 && imageHeight > 0)
        let scale = min(front.h * height / imageHeight, front.maxW * width / imageWidth)
        let w = imageWidth * scale, h = imageHeight * scale
        return FigureBox(x: front.at == "br" ? width - w : 0, y: front.at == "tl" ? 0 : height - h, w: w, h: h)
    }
}

public struct BackgroundClock: Sendable {
    private var elapsed = 0.0
    private var started: Double?

    public init() {}
    public func time(at now: Double) -> Double { elapsed + (started.map { max(0, now - $0) } ?? 0) }
    public mutating func setRunning(_ running: Bool, at now: Double) {
        if running && started == nil { started = now }
        else if !running && started != nil { elapsed = time(at: now); started = nil }
    }
}
