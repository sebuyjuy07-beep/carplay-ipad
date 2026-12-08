import SwiftUI

struct ContentView: View {
    @StateObject private var nav = NavigationManager()
    @StateObject private var media = YouTubeWebController()
    @State private var layout: DashboardLayout = .split
    @State private var isDarkMode: Bool = true
    @State private var showSettings: Bool = false
    @State private var currentTime: Date = Date()

    private let timer = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        HStack(spacing: 12) {
            // Left CarPlay Dock
            VStack(spacing: 12) {
                VStack(spacing: 2) {
                    Text(timeString(currentTime))
                        .font(.title3.bold())
                    Text(dateString(currentTime))
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                VStack(spacing: 4) {
                    HStack(spacing: 4) {
                        Circle()
                            .fill(nav.gpsAuthorized ? Color.green : Color.orange)
                            .frame(width: 7, height: 7)
                        Text(nav.gpsAuthorized ? "GPS" : "NO GPS")
                            .font(.caption2.bold())
                    }
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(Color.primary.opacity(0.08))
                    .clipShape(Capsule())
                }

                Spacer()

                VStack(spacing: 10) {
                    DockTabButton(icon: "rectangle.split.2x1.fill", label: "หน้าหลัก", isActive: layout == .split) {
                        layout = .split
                    }
                    DockTabButton(icon: "map.fill", label: "แผนที่", isActive: layout == .map) {
                        layout = .map
                    }
                    DockTabButton(icon: "play.circle.fill", label: "มีเดีย", isActive: layout == .media) {
                        layout = .media
                    }
                }

                Spacer()

                VStack(spacing: 8) {
                    Button {
                        isDarkMode.toggle()
                    } label: {
                        Image(systemName: isDarkMode ? "moon.fill" : "sun.max.fill")
                            .frame(width: 46, height: 46)
                            .background(Color.primary.opacity(0.08))
                            .clipShape(RoundedRectangle(cornerRadius: 14))
                    }

                    Button {
                        showSettings = true
                    } label: {
                        Image(systemName: "gearshape.fill")
                            .frame(width: 46, height: 46)
                            .background(Color.primary.opacity(0.08))
                            .clipShape(RoundedRectangle(cornerRadius: 14))
                    }
                }
            }
            .frame(width: 86)
            .padding(.vertical, 14)
            .padding(.horizontal, 8)
            .background(Color(.secondarySystemBackground))
            .clipShape(RoundedRectangle(cornerRadius: 24))

            // Main Workspace
            GeometryReader { geo in
                HStack(spacing: 12) {
                    if layout == .split || layout == .map {
                        CarPlayMapView(nav: nav, isDarkMode: $isDarkMode)
                            .frame(width: layout == .split ? geo.size.width * 0.61 : geo.size.width)
                    }

                    if layout == .split || layout == .media {
                        MediaPlayerView(controller: media)
                            .frame(width: layout == .split ? geo.size.width * 0.39 - 12 : geo.size.width)
                    }
                }
            }
        }
        .padding(12)
        .background(Color(.systemBackground))
        .preferredColorScheme(isDarkMode ? .dark : .light)
        .onReceive(timer) { now in
            currentTime = now
        }
        .onAppear {
            UIApplication.shared.isIdleTimerDisabled = true
        }
        .sheet(isPresented: $showSettings) {
            SettingsSheet(nav: nav)
        }
    }

    private func timeString(_ date: Date) -> String {
        let fmt = DateFormatter()
        fmt.locale = Locale(identifier: "th_TH")
        fmt.dateFormat = "HH:mm"
        return fmt.string(from: date)
    }

    private func dateString(_ date: Date) -> String {
        let fmt = DateFormatter()
        fmt.locale = Locale(identifier: "th_TH")
        fmt.dateFormat = "E d MMM"
        return fmt.string(from: date)
    }
}

private struct DockTabButton: View {
    let icon: String
    let label: String
    let isActive: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.title3)
                Text(label)
                    .font(.caption2.bold())
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 10)
            .background(isActive ? Color.blue : Color.clear)
            .foregroundStyle(isActive ? Color.white : Color.secondary)
            .clipShape(RoundedRectangle(cornerRadius: 16))
        }
    }
}

private struct SettingsSheet: View {
    @ObservedObject var nav: NavigationManager
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section("ที่อยู่ส่วนตัว (Apple Maps)") {
                    Text("บ้าน: \(nav.savedHome?.name ?? "ยังไม่ได้ตั้งค่า")")
                    Text("ที่ทำงาน: \(nav.savedWork?.name ?? "ยังไม่ได้ตั้งค่า")")

                    Button("บันทึกตำแหน่งปัจจุบันเป็น 🏠 บ้าน") {
                        if let loc = nav.userLocation {
                            nav.saveHome(SavedPlace(name: "บ้าน (ตำแหน่งที่บันทึก)", latitude: loc.latitude, longitude: loc.longitude))
                        }
                    }

                    Button("บันทึกตำแหน่งปัจจุบันเป็น 💼 ที่ทำงาน") {
                        if let loc = nav.userLocation {
                            nav.saveWork(SavedPlace(name: "ที่ทำงาน (ตำแหน่งที่บันทึก)", latitude: loc.latitude, longitude: loc.longitude))
                        }
                    }
                }

                Section("การใช้งาน") {
                    Text("• แผนที่ใช้ Apple MapKit ฟรี ไม่ต้องใช้ API Key")
                    Text("• ค้นหาสถานที่แล้วกด '🏠 บ้าน' เพื่อตั้งเป็นที่อยู่ตัวเองได้")
                    Text("• หน้าจอจะเปิดค้างไว้ตลอดขณะใช้งานแอปนี้")
                }
            }
            .navigationTitle("ตั้งค่า CarPlay iPad")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("ปิด") { dismiss() }
                }
            }
        }
    }
}
