import Foundation
import CoreLocation

enum DashboardLayout: String, CaseIterable {
    case split
    case map
    case media
}

enum MediaMode: String, CaseIterable {
    case music
    case video
}

struct MediaTrack: Identifiable, Codable, Equatable {
    let id: String // YouTube Video ID
    var title: String
    var artist: String

    var thumbnailURL: URL? {
        URL(string: "https://i.ytimg.com/vi/\(id)/hqdefault.jpg")
    }
}

struct SavedPlace: Codable, Equatable {
    var name: String
    var latitude: Double
    var longitude: Double

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }
}

enum StarterPresets {
    static let musicQueue: [MediaTrack] = [
        MediaTrack(id: "4xDzrJKXOOY", title: "synthwave radio - chill synth / retro beats", artist: "Lofi Girl"),
        MediaTrack(id: "5qap5aO4i9A", title: "Chillhop Radio - jazzy & lofi hip hop beats", artist: "Chillhop Music"),
        MediaTrack(id: "DWcJFNfaw9c", title: "Night Drive Synthwave Mix", artist: "YouTube Music Preset")
    ]

    static let videoQueue: [MediaTrack] = [
        MediaTrack(id: "aqz-KE-bpKQ", title: "Big Buck Bunny (4K Demo)", artist: "Blender Foundation"),
        MediaTrack(id: "LXb3EKWsInQ", title: "COSTA RICA IN 4K 60fps HDR", artist: "Jacob + Katie Schwarz")
    ]
}
