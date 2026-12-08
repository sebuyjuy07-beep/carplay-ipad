import SwiftUI
import WebKit

final class YouTubeWebController: ObservableObject {
    @Published var mode: MediaMode = .music
    @Published var isPlaying: Bool = false
    @Published var currentIndex: Int = 0
    @Published var musicQueue: [MediaTrack] = StarterPresets.musicQueue
    @Published var videoQueue: [MediaTrack] = StarterPresets.videoQueue

    weak var webView: WKWebView?

    var activeQueue: [MediaTrack] {
        mode == .music ? musicQueue : videoQueue
    }

    var currentTrack: MediaTrack? {
        guard !activeQueue.isEmpty, currentIndex < activeQueue.count else { return nil }
        return activeQueue[currentIndex]
    }

    func switchMode(_ newMode: MediaMode) {
        mode = newMode
        currentIndex = 0
        isPlaying = false
        if let first = activeQueue.first {
            cueVideo(first.id)
        }
    }

    func selectTrack(at index: Int) {
        guard !activeQueue.isEmpty else { return }
        currentIndex = (index + activeQueue.count) % activeQueue.count
        if let track = currentTrack {
            loadVideo(track.id)
        }
    }

    func togglePlayPause() {
        if isPlaying {
            webView?.evaluateJavaScript("window.carplayPause && window.carplayPause();")
            isPlaying = false
        } else {
            webView?.evaluateJavaScript("window.carplayPlay && window.carplayPlay();")
            isPlaying = true
        }
    }

    func nextTrack() {
        selectTrack(at: currentIndex + 1)
    }

    func prevTrack() {
        selectTrack(at: currentIndex - 1)
    }

    func addCustomURL(_ raw: String) -> Bool {
        guard let id = extractYouTubeID(raw) else { return false }
        let track = MediaTrack(id: id, title: "Custom Track (\(id))", artist: mode == .music ? "YouTube Music" : "YouTube")
        if mode == .music {
            musicQueue.insert(track, at: 0)
        } else {
            videoQueue.insert(track, at: 0)
        }
        currentIndex = 0
        loadVideo(id)
        return true
    }

    private func loadVideo(_ id: String) {
        isPlaying = true
        webView?.evaluateJavaScript("window.carplayLoad && window.carplayLoad('\(id)', true);")
    }

    private func cueVideo(_ id: String) {
        webView?.evaluateJavaScript("window.carplayLoad && window.carplayLoad('\(id)', false);")
    }

    private func extractYouTubeID(_ input: String) -> String? {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.count == 11, trimmed.range(of: "^[a-zA-Z0-9_-]{11}$", options: .regularExpression) != nil {
            return trimmed
        }
        guard let url = URL(string: trimmed), let host = url.host else { return nil }
        if host.contains("youtu.be") {
            let id = url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            return id.count >= 11 ? String(id.prefix(11)) : nil
        }
        if let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
           let v = comps.queryItems?.first(where: { $0.name == "v" })?.value {
            return String(v.prefix(11))
        }
        return nil
    }
}

struct MediaPlayerView: View {
    @ObservedObject var controller: YouTubeWebController
    @State private var showAddDrawer = false
    @State private var urlInput = ""

    var body: some View {
        VStack(spacing: 12) {
            // Mode Switcher & Add Link
            HStack {
                HStack(spacing: 4) {
                    ModePill(title: "YouTube Music", dotColor: .pink, isSelected: controller.mode == .music) {
                        controller.switchMode(.music)
                    }
                    ModePill(title: "YouTube", dotColor: .red, isSelected: controller.mode == .video) {
                        controller.switchMode(.video)
                    }
                }
                .padding(4)
                .background(Color.primary.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 14))

                Spacer()

                Button("+ วางลิงก์") {
                    showAddDrawer.toggle()
                }
                .font(.caption.bold())
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Color.primary.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }

            if showAddDrawer {
                HStack(spacing: 8) {
                    TextField("วางลิงก์ YouTube / YT Music หรือ Video ID...", text: $urlInput)
                        .textFieldStyle(.roundedBorder)
                    Button("เล่น") {
                        if controller.addCustomURL(urlInput) {
                            urlInput = ""
                            showAddDrawer = false
                        }
                    }
                    .font(.subheadline.bold())
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(Color.pink)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            }

            // Stage: WKWebView (Video) + Music Card Overlay (Music Mode)
            ZStack {
                YouTubeWebViewRepresentable(controller: controller)
                    .opacity(controller.mode == .video ? 1 : 0.01)

                if controller.mode == .music, let track = controller.currentTrack {
                    HStack(spacing: 14) {
                        AsyncImage(url: track.thumbnailURL) { img in
                            img.resizable().scaledToFill()
                        } placeholder: {
                            Color.gray.opacity(0.3)
                        }
                        .frame(width: 96, height: 96)
                        .clipShape(RoundedRectangle(cornerRadius: 14))

                        VStack(alignment: .leading, spacing: 6) {
                            Text("YT Music Mode")
                                .font(.caption2.bold())
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Color.pink.opacity(0.85))
                                .foregroundStyle(.white)
                                .clipShape(Capsule())

                            Text(track.title)
                                .font(.headline)
                                .lineLimit(2)

                            Text(track.artist)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }
                        Spacer()
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(
                        LinearGradient(colors: [Color.pink.opacity(0.25), Color.blue.opacity(0.18)], startPoint: .topLeading, endPoint: .bottomTrailing)
                    )
                }
            }
            .aspectRatio(16 / 9, contentMode: .fit)
            .background(Color.black)
            .clipShape(RoundedRectangle(cornerRadius: 18))

            // Transport Controls
            HStack(spacing: 20) {
                Button {
                    controller.prevTrack()
                } label: {
                    Image(systemName: "backward.fill")
                        .font(.title3)
                        .frame(width: 52, height: 52)
                        .background(Color.primary.opacity(0.08))
                        .clipShape(Circle())
                }

                Button {
                    controller.togglePlayPause()
                } label: {
                    Image(systemName: controller.isPlaying ? "pause.fill" : "play.fill")
                        .font(.title2)
                        .frame(width: 62, height: 62)
                        .background(Color.blue)
                        .foregroundStyle(.white)
                        .clipShape(Circle())
                }

                Button {
                    controller.nextTrack()
                } label: {
                    Image(systemName: "forward.fill")
                        .font(.title3)
                        .frame(width: 52, height: 52)
                        .background(Color.primary.opacity(0.08))
                        .clipShape(Circle())
                }
            }

            // Queue List
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(controller.mode == .music ? "เพลย์ลิสต์เพลง (YouTube Music Mode)" : "รายการวิดีโอ (YouTube)")
                        .font(.caption.bold())
                        .foregroundStyle(.secondary)
                    Spacer()
                    Text("\(controller.activeQueue.count) รายการ")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                ScrollView {
                    LazyVStack(spacing: 6) {
                        ForEach(Array(controller.activeQueue.enumerated()), id: \.element.id) { idx, item in
                            HStack(spacing: 10) {
                                AsyncImage(url: item.thumbnailURL) { img in
                                    img.resizable().scaledToFill()
                                } placeholder: {
                                    Color.gray.opacity(0.3)
                                }
                                .frame(width: 48, height: 34)
                                .clipShape(RoundedRectangle(cornerRadius: 8))

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(item.title)
                                        .font(.subheadline.bold())
                                        .lineLimit(1)
                                    Text(item.artist)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }
                                Spacer()
                            }
                            .padding(8)
                            .background(idx == controller.currentIndex ? Color.blue.opacity(0.18) : Color.primary.opacity(0.05))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(idx == controller.currentIndex ? Color.blue : Color.clear, lineWidth: 1.5)
                            )
                            .onTapGesture {
                                controller.selectTrack(at: idx)
                            }
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 24))
    }
}

private struct ModePill: View {
    let title: String
    let dotColor: Color
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Circle().fill(dotColor).frame(width: 8, height: 8)
                Text(title).font(.caption.bold())
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .background(isSelected ? Color(.systemBackground) : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }
}

private struct YouTubeWebViewRepresentable: UIViewRepresentable {
    @ObservedObject var controller: YouTubeWebController

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.isScrollEnabled = false
        controller.webView = webView

        let initialID = controller.currentTrack?.id ?? "4xDzrJKXOOY"
        let html = """
        <!DOCTYPE html>
        <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
          <style>
            html, body { margin:0; padding:0; width:100%; height:100%; background:#000; overflow:hidden; }
            #player { width:100%; height:100%; }
          </style>
        </head>
        <body>
          <div id="player"></div>
          <script src="https://www.youtube.com/iframe_api"></script>
          <script>
            var player = null;
            function onYouTubeIframeAPIReady() {
              player = new YT.Player('player', {
                width: '100%',
                height: '100%',
                videoId: '\(initialID)',
                playerVars: { playsinline: 1, rel: 0, modestbranding: 1 }
              });
            }
            window.carplayPlay = function() { if (player && player.playVideo) player.playVideo(); };
            window.carplayPause = function() { if (player && player.pauseVideo) player.pauseVideo(); };
            window.carplayLoad = function(id, autoplay) {
              if (!player) return;
              if (autoplay && player.loadVideoById) player.loadVideoById(id);
              else if (player.cueVideoById) player.cueVideoById(id);
            };
          </script>
        </body>
        </html>
        """
        webView.loadHTMLString(html, baseURL: URL(string: "https://www.youtube.com"))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
