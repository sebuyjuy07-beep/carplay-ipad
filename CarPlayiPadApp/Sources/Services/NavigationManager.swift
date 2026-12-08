import Foundation
import MapKit
import CoreLocation
import AVFoundation
import Combine

@MainActor
final class NavigationManager: NSObject, ObservableObject {
    @Published var userLocation: CLLocationCoordinate2D?
    @Published var speedKmh: Int = 0
    @Published var gpsAuthorized: Bool = false
    @Published var followUser: Bool = true
    @Published var showTraffic: Bool = true

    // Search & Autocomplete
    @Published var originQuery: String = ""
    @Published var destQuery: String = ""
    @Published var activeSearchField: SearchField = .destination
    @Published var suggestions: [MKLocalSearchCompletion] = []
    @Published var isSearching: Bool = false

    // Route & Turn-by-Turn
    @Published var customOrigin: SavedPlace?
    @Published var destinationPlace: SavedPlace?
    @Published var activeRoute: MKRoute?
    @Published var routeSteps: [MKRoute.Step] = []
    @Published var currentStepIndex: Int = 0
    @Published var distanceToNextStep: CLLocationDistance = 0
    @Published var voiceEnabled: Bool = true

    // Saved Places
    @Published var savedHome: SavedPlace?
    @Published var savedWork: SavedPlace?

    enum SearchField {
        case origin
        case destination
    }

    private let locationManager = CLLocationManager()
    private let completer = MKLocalSearchCompleter()
    private let synthesizer = AVSpeechSynthesizer()
    private var spokenEarlyIndices = Set<Int>()
    private var spokenNowIndices = Set<Int>()

    private let homeKey = "carplay_saved_home_v1"
    private let workKey = "carplay_saved_work_v1"

    override init() {
        super.init()
        loadSavedPlaces()

        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        locationManager.distanceFilter = 5
        locationManager.requestWhenInUseAuthorization()
        locationManager.startUpdatingLocation()

        completer.delegate = self
        completer.resultTypes = [.pointOfInterest, .address, .query]
    }

    private func loadSavedPlaces() {
        if let data = UserDefaults.standard.data(forKey: homeKey),
           let place = try? JSONDecoder().decode(SavedPlace.self, from: data) {
            savedHome = place
        }
        if let data = UserDefaults.standard.data(forKey: workKey),
           let place = try? JSONDecoder().decode(SavedPlace.self, from: data) {
            savedWork = place
        }
    }

    func saveHome(_ place: SavedPlace) {
        savedHome = place
        if let data = try? JSONEncoder().encode(place) {
            UserDefaults.standard.set(data, forKey: homeKey)
        }
        speak("บันทึก \(place.name) เป็นที่อยู่บ้านแล้ว")
    }

    func saveWork(_ place: SavedPlace) {
        savedWork = place
        if let data = try? JSONEncoder().encode(place) {
            UserDefaults.standard.set(data, forKey: workKey)
        }
        speak("บันทึก \(place.name) เป็นที่ทำงานแล้ว")
    }

    func updateQuery(_ text: String, field: SearchField) {
        activeSearchField = field
        if field == .origin {
            originQuery = text
        } else {
            destQuery = text
        }

        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.count < 2 {
            suggestions = []
            return
        }

        if let loc = userLocation {
            completer.region = MKCoordinateRegion(
                center: loc,
                latitudinalMeters: 50_000,
                longitudinalMeters: 50_000
            )
        }
        completer.queryFragment = trimmed
    }

    func selectSuggestion(_ completion: MKLocalSearchCompletion, saveAsHome: Bool = false) {
        isSearching = true
        let request = MKLocalSearch.Request(completion: completion)
        let search = MKLocalSearch(request: request)
        search.start { [weak self] response, _ in
            guard let self else { return }
            Task { @MainActor in
                self.isSearching = false
                guard let item = response?.mapItems.first else { return }
                let coord = item.placemark.coordinate
                let name = item.name ?? completion.title
                let place = SavedPlace(name: name, latitude: coord.latitude, longitude: coord.longitude)

                self.suggestions = []
                if saveAsHome {
                    self.saveHome(place)
                    return
                }

                if self.activeSearchField == .origin {
                    self.customOrigin = place
                    self.originQuery = name
                    if let dest = self.destinationPlace {
                        self.calculateRoute(to: dest)
                    }
                } else {
                    self.destQuery = name
                    self.calculateRoute(to: place)
                }
            }
        }
    }

    func searchAndNavigate(_ query: String) {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        isSearching = true
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = trimmed
        if let loc = userLocation {
            request.region = MKCoordinateRegion(center: loc, latitudinalMeters: 40_000, longitudinalMeters: 40_000)
        }
        MKLocalSearch(request: request).start { [weak self] response, _ in
            guard let self else { return }
            Task { @MainActor in
                self.isSearching = false
                guard let item = response?.mapItems.first else { return }
                let coord = item.placemark.coordinate
                let place = SavedPlace(name: item.name ?? trimmed, latitude: coord.latitude, longitude: coord.longitude)
                self.suggestions = []
                self.calculateRoute(to: place)
            }
        }
    }

    func useCurrentGpsAsOrigin() {
        customOrigin = nil
        originQuery = ""
        if let dest = destinationPlace {
            calculateRoute(to: dest)
        }
    }

    func swapOriginAndDestination() {
        guard let dest = destinationPlace else { return }
        let oldOrigin: SavedPlace
        if let custom = customOrigin {
            oldOrigin = custom
        } else if let gps = userLocation {
            oldOrigin = SavedPlace(name: "ตำแหน่ง GPS ปัจจุบัน", latitude: gps.latitude, longitude: gps.longitude)
        } else {
            return
        }
        customOrigin = dest
        originQuery = dest.name
        destQuery = oldOrigin.name
        calculateRoute(to: oldOrigin)
    }

    func calculateRoute(to dest: SavedPlace) {
        let originCoord = customOrigin?.coordinate ?? userLocation ?? CLLocationCoordinate2D(latitude: 13.7563, longitude: 100.5018)
        destinationPlace = dest
        followUser = false

        let request = MKDirections.Request()
        request.source = MKMapItem(placemark: MKPlacemark(coordinate: originCoord))
        request.destination = MKMapItem(placemark: MKPlacemark(coordinate: dest.coordinate))
        request.transportType = .automobile
        request.requestsAlternateRoutes = false

        MKDirections(request: request).calculate { [weak self] response, _ in
            guard let self else { return }
            Task { @MainActor in
                guard let route = response?.routes.first else { return }
                self.activeRoute = route
                self.routeSteps = route.steps.filter { !$0.instructions.isEmpty }
                self.currentStepIndex = 0
                self.spokenEarlyIndices.removeAll()
                self.spokenNowIndices.removeAll()

                if let first = self.routeSteps.first {
                    self.distanceToNextStep = first.distance
                    let km = String(format: "%.1f", route.distance / 1000)
                    self.speak("เริ่มนำทางไปยัง \(dest.name) ระยะทาง \(km) กิโลเมตร \(first.instructions)")
                }
            }
        }
    }

    func clearRoute() {
        synthesizer.stopSpeaking(at: .immediate)
        activeRoute = nil
        destinationPlace = nil
        routeSteps = []
        currentStepIndex = 0
        followUser = true
    }

    func speak(_ text: String) {
        guard voiceEnabled, !text.isEmpty else { return }
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "th-TH")
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate
        synthesizer.speak(utterance)
    }

    private func checkNavigationProgress(_ loc: CLLocation) {
        guard !routeSteps.isEmpty, currentStepIndex < routeSteps.count else { return }
        let step = routeSteps[currentStepIndex]
        let stepCoord = step.polyline.coordinate
        let stepLocation = CLLocation(latitude: stepCoord.latitude, longitude: stepCoord.longitude)
        let dist = loc.distance(from: stepLocation)
        distanceToNextStep = dist

        if dist <= 200 && dist > 45 && !spokenEarlyIndices.contains(currentStepIndex) {
            spokenEarlyIndices.insert(currentStepIndex)
            let rounded = Int((dist / 10).rounded() * 10)
            speak("อีก \(rounded) เมตร \(step.instructions)")
        }

        if dist <= 45 && !spokenNowIndices.contains(currentStepIndex) {
            spokenNowIndices.insert(currentStepIndex)
            speak(step.instructions)
            if currentStepIndex < routeSteps.count - 1 {
                currentStepIndex += 1
            }
        }
    }
}

extension NavigationManager: CLLocationManagerDelegate {
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor in
            self.gpsAuthorized = (status == .authorizedWhenInUse || status == .authorizedAlways)
            if self.gpsAuthorized {
                manager.startUpdatingLocation()
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latest = locations.last else { return }
        Task { @MainActor in
            self.userLocation = latest.coordinate
            self.gpsAuthorized = true
            let kmh = latest.speed >= 0 ? Int((latest.speed * 3.6).rounded()) : 0
            self.speedKmh = kmh
            self.checkNavigationProgress(latest)
        }
    }
}

extension NavigationManager: MKLocalSearchCompleterDelegate {
    nonisolated func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {
        let results = Array(completer.results.prefix(6))
        Task { @MainActor in
            self.suggestions = results
        }
    }

    nonisolated func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: Error) {
        Task { @MainActor in
            self.suggestions = []
        }
    }
}
