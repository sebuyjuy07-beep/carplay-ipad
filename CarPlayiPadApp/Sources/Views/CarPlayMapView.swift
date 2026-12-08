import SwiftUI
import MapKit

struct CarPlayMapView: View {
    @ObservedObject var nav: NavigationManager
    @Binding var isDarkMode: Bool
    @State private var showStepsDrawer = false

    var body: some View {
        ZStack {
            AppleMapRepresentable(nav: nav, isDarkMode: isDarkMode)
                .ignoresSafeArea()

            VStack(spacing: 10) {
                // Origin + Destination Search Card
                VStack(spacing: 6) {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(Color.blue)
                            .frame(width: 10, height: 10)
                        TextField(
                            "จุดเริ่มต้น: ตำแหน่ง GPS ปัจจุบัน",
                            text: Binding(
                                get: { nav.originQuery },
                                set: { nav.updateQuery($0, field: .origin) }
                            )
                        )
                        .font(.subheadline)
                        .submitLabel(.search)

                        Button {
                            nav.useCurrentGpsAsOrigin()
                        } label: {
                            Image(systemName: "location.fill")
                                .font(.caption)
                                .padding(7)
                                .background(Color.primary.opacity(0.1))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                        }

                        Button {
                            nav.swapOriginAndDestination()
                        } label: {
                            Image(systemName: "arrow.up.arrow.down")
                                .font(.caption)
                                .padding(7)
                                .background(Color.primary.opacity(0.1))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)

                    Divider().opacity(0.25)

                    HStack(spacing: 8) {
                        Circle()
                            .fill(Color.pink)
                            .frame(width: 10, height: 10)
                        TextField(
                            "ไปที่ไหน? พิมพ์ชื่อสถานที่ หรือที่อยู่...",
                            text: Binding(
                                get: { nav.destQuery },
                                set: { nav.updateQuery($0, field: .destination) }
                            )
                        )
                        .font(.body)
                        .submitLabel(.go)
                        .onSubmit {
                            nav.searchAndNavigate(nav.destQuery)
                        }

                        if !nav.destQuery.isEmpty {
                            Button {
                                nav.destQuery = ""
                                nav.suggestions = []
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundStyle(.secondary)
                            }
                        }

                        Button("นำทาง") {
                            nav.searchAndNavigate(nav.destQuery)
                        }
                        .font(.subheadline.bold())
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Color.blue)
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .padding(.horizontal, 10)
                    .padding(.bottom, 6)
                }
                .padding(.top, 6)
                .background(.ultraThinMaterial)
                .clipShape(RoundedRectangle(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).stroke(Color.primary.opacity(0.1)))

                // Autocomplete Dropdown
                if !nav.suggestions.isEmpty {
                    ScrollView {
                        LazyVStack(spacing: 4) {
                            ForEach(nav.suggestions, id: \.self) { item in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(item.title)
                                            .font(.subheadline.bold())
                                            .lineLimit(1)
                                        if !item.subtitle.isEmpty {
                                            Text(item.subtitle)
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .lineLimit(1)
                                        }
                                    }
                                    Spacer()
                                    Button("🏠 บ้าน") {
                                        nav.selectSuggestion(item, saveAsHome: true)
                                    }
                                    .font(.caption.bold())
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 5)
                                    .background(Color.primary.opacity(0.1))
                                    .clipShape(RoundedRectangle(cornerRadius: 8))
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .contentShape(Rectangle())
                                .onTapGesture {
                                    nav.selectSuggestion(item)
                                }
                            }
                        }
                        .padding(6)
                    }
                    .frame(maxHeight: 240)
                    .background(.ultraThinMaterial)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                }

                // Turn-by-Turn Green Banner
                if !nav.routeSteps.isEmpty, nav.currentStepIndex < nav.routeSteps.count {
                    let currentStep = nav.routeSteps[nav.currentStepIndex]
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 12) {
                            Image(systemName: "arrow.triangle.turn.up.right.diamond.fill")
                                .font(.title2)
                                .frame(width: 44, height: 44)
                                .background(Color.white.opacity(0.18))
                                .clipShape(RoundedRectangle(cornerRadius: 12))

                            VStack(alignment: .leading, spacing: 2) {
                                Text(formatDistance(nav.distanceToNextStep))
                                    .font(.title3.bold())
                                Text(currentStep.instructions)
                                    .font(.subheadline)
                                    .lineLimit(2)
                            }
                            Spacer()

                            Button {
                                showStepsDrawer.toggle()
                            } label: {
                                Image(systemName: "list.bullet")
                                    .frame(width: 36, height: 36)
                                    .background(Color.black.opacity(0.25))
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                            }

                            Button {
                                nav.voiceEnabled.toggle()
                            } label: {
                                Image(systemName: nav.voiceEnabled ? "speaker.wave.2.fill" : "speaker.slash.fill")
                                    .frame(width: 36, height: 36)
                                    .background(Color.black.opacity(0.25))
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                            }
                        }

                        if nav.currentStepIndex + 1 < nav.routeSteps.count {
                            let nextStep = nav.routeSteps[nav.currentStepIndex + 1]
                            Text("ถัดไป: \(nextStep.instructions)")
                                .font(.caption)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color.black.opacity(0.22))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                        }

                        if showStepsDrawer {
                            ScrollView {
                                VStack(alignment: .leading, spacing: 6) {
                                    ForEach(Array(nav.routeSteps.enumerated()), id: \.offset) { idx, step in
                                        HStack {
                                            Text("\(idx + 1). \(step.instructions)")
                                                .font(.caption)
                                                .fontWeight(idx == nav.currentStepIndex ? .bold : .regular)
                                            Spacer()
                                            Text(formatDistance(step.distance))
                                                .font(.caption2)
                                                .opacity(0.85)
                                        }
                                        .padding(6)
                                        .background(idx == nav.currentStepIndex ? Color.white.opacity(0.18) : Color.clear)
                                        .clipShape(RoundedRectangle(cornerRadius: 6))
                                    }
                                }
                            }
                            .frame(maxHeight: 160)
                        }
                    }
                    .padding(12)
                    .foregroundStyle(.white)
                    .background(
                        LinearGradient(colors: [Color(red: 0.11, green: 0.54, blue: 0.29), Color(red: 0.08, green: 0.42, blue: 0.23)], startPoint: .topLeading, endPoint: .bottomTrailing)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                } else {
                    // Quick Pins
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            PinButton(title: "🏠 บ้าน") {
                                if let home = nav.savedHome {
                                    nav.calculateRoute(to: home)
                                } else {
                                    nav.searchAndNavigate("สยามพารากอน")
                                }
                            }
                            PinButton(title: "💼 ที่ทำงาน") {
                                if let work = nav.savedWork {
                                    nav.calculateRoute(to: work)
                                } else {
                                    nav.searchAndNavigate("อโศก")
                                }
                            }
                            PinButton(title: "⛽ ปั๊มน้ำมัน") {
                                nav.searchAndNavigate("ปั๊มน้ำมัน")
                            }
                            PinButton(title: "☕ คาเฟ่") {
                                nav.searchAndNavigate("คาเฟ่")
                            }
                        }
                    }
                }

                Spacer()

                // Route Summary Banner
                if let route = nav.activeRoute, let dest = nav.destinationPlace {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(dest.name)
                                .font(.headline)
                            Text("\(String(format: "%.1f", route.distance / 1000)) กม. • ประมาณ \(max(1, Int(route.expectedTravelTime / 60))) นาที")
                                .font(.caption)
                                .opacity(0.9)
                        }
                        Spacer()
                        Button("จบการนำทาง") {
                            showStepsDrawer = false
                            nav.clearRoute()
                        }
                        .font(.subheadline.bold())
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(Color.black.opacity(0.28))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                    .padding(14)
                    .foregroundStyle(.white)
                    .background(Color.blue.opacity(0.94))
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                }

                // Speedometer & Map Controls
                HStack(alignment: .bottom) {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text("\(nav.speedKmh)")
                            .font(.system(size: 30, weight: .heavy, design: .rounded))
                        Text("km/h")
                            .font(.caption.bold())
                            .foregroundStyle(.secondary)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(.ultraThinMaterial)
                    .clipShape(RoundedRectangle(cornerRadius: 16))

                    Spacer()

                    HStack(spacing: 8) {
                        Button {
                            nav.showTraffic.toggle()
                        } label: {
                            Image(systemName: "car.2.fill")
                                .frame(width: 48, height: 48)
                                .background(.ultraThinMaterial)
                                .foregroundStyle(nav.showTraffic ? Color.green : Color.primary)
                                .clipShape(RoundedRectangle(cornerRadius: 14))
                        }

                        Button {
                            nav.followUser = true
                        } label: {
                            Image(systemName: "location.fill")
                                .frame(width: 48, height: 48)
                                .background(.ultraThinMaterial)
                                .clipShape(RoundedRectangle(cornerRadius: 14))
                        }
                    }
                }
            }
            .padding(14)
        }
        .clipShape(RoundedRectangle(cornerRadius: 24))
    }

    private func formatDistance(_ meters: CLLocationDistance) -> String {
        if meters >= 1000 {
            return String(format: "%.1f กม.", meters / 1000)
        }
        return "\(max(10, Int((meters / 10).rounded() * 10))) ม."
    }
}

private struct PinButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(.ultraThinMaterial)
                .clipShape(Capsule())
        }
    }
}

private struct AppleMapRepresentable: UIViewRepresentable {
    @ObservedObject var nav: NavigationManager
    var isDarkMode: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator(nav: nav)
    }

    func makeUIView(context: Context) -> MKMapView {
        let mapView = MKMapView()
        mapView.delegate = context.coordinator
        mapView.showsUserLocation = true
        mapView.showsCompass = true
        mapView.showsTraffic = nav.showTraffic
        mapView.overrideUserInterfaceStyle = isDarkMode ? .dark : .light
        mapView.setRegion(
            MKCoordinateRegion(
                center: CLLocationCoordinate2D(latitude: 13.7563, longitude: 100.5018),
                latitudinalMeters: 4000,
                longitudinalMeters: 4000
            ),
            animated: false
        )
        return mapView
    }

    func updateUIView(_ mapView: MKMapView, context: Context) {
        mapView.overrideUserInterfaceStyle = isDarkMode ? .dark : .light
        mapView.showsTraffic = nav.showTraffic

        if nav.followUser, let loc = nav.userLocation {
            let region = MKCoordinateRegion(center: loc, latitudinalMeters: 1500, longitudinalMeters: 1500)
            mapView.setRegion(region, animated: true)
        }

        // Update route overlay & annotations
        mapView.removeOverlays(mapView.overlays)
        mapView.removeAnnotations(mapView.annotations.filter { !($0 is MKUserLocation) })

        if let origin = nav.customOrigin {
            let ann = MKPointAnnotation()
            ann.coordinate = origin.coordinate
            ann.title = "จุดเริ่มต้น: \(origin.name)"
            mapView.addAnnotation(ann)
        }

        if let dest = nav.destinationPlace {
            let ann = MKPointAnnotation()
            ann.coordinate = dest.coordinate
            ann.title = dest.name
            mapView.addAnnotation(ann)
        }

        if let route = nav.activeRoute {
            mapView.addOverlay(route.polyline)
            if !nav.followUser {
                mapView.setVisibleMapRect(
                    route.polyline.boundingMapRect,
                    edgePadding: UIEdgeInsets(top: 220, left: 40, bottom: 130, right: 40),
                    animated: true
                )
            }
        }
    }

    final class Coordinator: NSObject, MKMapViewDelegate {
        let nav: NavigationManager

        init(nav: NavigationManager) {
            self.nav = nav
        }

        func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
            if let polyline = overlay as? MKPolyline {
                let renderer = MKPolylineRenderer(polyline: polyline)
                renderer.strokeColor = UIColor.systemBlue
                renderer.lineWidth = 6
                return renderer
            }
            return MKOverlayRenderer(overlay: overlay)
        }

        func mapView(_ mapView: MKMapView, regionWillChangeAnimated animated: Bool) {
            if !animated {
                Task { @MainActor in
                    nav.followUser = false
                }
            }
        }
    }
}
