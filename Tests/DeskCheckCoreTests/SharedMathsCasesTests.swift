import Foundation
import Testing

@testable import DeskCheckCore

/// Intent source: the cross-platform prototype spec asks for one file of test numbers that both the Swift
/// maths and the desktop app's TypeScript port must pass, so the two copies cannot drift apart.
/// The TypeScript side is desktop/test/shared-maths.test.ts; both read Tests/shared/maths-cases.json.
@Suite struct SharedMathsCasesTests {
    struct Cases: Decodable {
        var toleranceCm: Double
        var readings: [ReadingCase]
        var medians: [MedianCase]
        var advice: [AdviceCase]
    }

    struct Point: Decodable {
        var x: Double
        var y: Double
    }

    struct Eyes: Decodable {
        var left: Point
        var right: Point
        var imageWidth: Double
        var imageHeight: Double
        var yaw: Double
    }

    struct Camera: Decodable {
        var focalWidths: Double
        var pitch: Double
    }

    struct SetupValues: Decodable {
        var screenTopHeightCm: Double?
        var lensOffsetCm: Double?
        var builtIn: Bool?
    }

    struct Reading: Decodable {
        var distanceCm: Double
        var eyeAboveScreenTopCm: Double
        var eyeHeightAboveDeskCm: Double?
    }

    struct ReadingCase: Decodable {
        var name: String
        var eyes: Eyes
        var camera: Camera
        var setup: SetupValues
        var expected: Reading?
    }

    struct MedianCase: Decodable {
        var name: String
        var values: [Double]
        var expected: Double?
    }

    struct AdviceItem: Decodable, Equatable {
        var status: String
        var sentence: String
    }

    struct AdviceCase: Decodable {
        var name: String
        var reading: Reading
        var fixed: [String]
        var expected: [AdviceItem]
    }

    static let cases: Cases = {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("shared/maths-cases.json")
        // A missing or unreadable file must fail the run, never pass it with no cases.
        let data = try! Data(contentsOf: file)
        return try! JSONDecoder().decode(Cases.self, from: data)
    }()

    @Test func everyCaseFileSectionHasCases() {
        #expect(!Self.cases.readings.isEmpty)
        #expect(!Self.cases.medians.isEmpty)
        #expect(!Self.cases.advice.isEmpty)
    }

    @Test(arguments: cases.readings.map(\.name))
    func reading(_ name: String) throws {
        let c = try #require(Self.cases.readings.first { $0.name == name })
        let eyes = EyePoints(
            left: .init(x: c.eyes.left.x, y: c.eyes.left.y), right: .init(x: c.eyes.right.x, y: c.eyes.right.y),
            imageWidth: c.eyes.imageWidth, imageHeight: c.eyes.imageHeight, yaw: c.eyes.yaw)
        let setup = Setup(
            screenTopHeightCm: c.setup.screenTopHeightCm, lensOffsetCm: c.setup.lensOffsetCm, builtIn: c.setup.builtIn ?? false)
        let r = Geometry.reading(eyes, camera: CameraModel(focalWidths: c.camera.focalWidths, pitch: c.camera.pitch), setup: setup)
        guard let expected = c.expected else {
            #expect(r == nil)
            return
        }
        let got = try #require(r)
        let tolerance = Self.cases.toleranceCm
        #expect(abs(got.distanceCm - expected.distanceCm) <= tolerance)
        #expect(abs(got.eyeAboveScreenTopCm - expected.eyeAboveScreenTopCm) <= tolerance)
        #expect(abs(got.eyeHeightAboveDeskCm - (expected.eyeHeightAboveDeskCm ?? .nan)) <= tolerance)
    }

    @Test(arguments: cases.medians.map(\.name))
    func median(_ name: String) throws {
        let c = try #require(Self.cases.medians.first { $0.name == name })
        #expect(Geometry.median(c.values) == c.expected)
    }

    @Test(arguments: cases.advice.map(\.name))
    func advice(_ name: String) throws {
        let c = try #require(Self.cases.advice.first { $0.name == name })
        let fixed = Set(try c.fixed.map { try #require(Adjustment(rawValue: $0)) })
        let reading = PostureReading(
            distanceCm: c.reading.distanceCm, eyeAboveScreenTopCm: c.reading.eyeAboveScreenTopCm, eyeHeightAboveDeskCm: 0)
        let got = AdviceEngine.advise(reading, fixed: fixed).map { item -> AdviceItem in
            let status: String
            switch item.status {
            case .good: status = "good"
            case .adjust: status = "adjust"
            case .fixed: status = "fixed"
            }
            return AdviceItem(status: status, sentence: item.sentence)
        }
        #expect(got == c.expected)
    }
}
