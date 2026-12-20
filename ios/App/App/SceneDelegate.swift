import UIKit
import Capacitor
import CarPlay
import MediaPlayer

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = SonaraBridgeController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

final class SonaraBridgeController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SonaraMediaControls())
    }
}

@objc(SonaraMediaControls)
final class SonaraMediaControls: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SonaraMediaControls"
    let jsName = "MediaControls"
    let pluginMethods: [CAPPluginMethod] = ["update", "stop", "setLibrary"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    static weak var current: SonaraMediaControls?
    static var refreshCar: (() -> Void)?
    var lists: [String: [JSObject]] = [:]
    var titles: JSObject = [:]

    override func load() {
        Self.current = self
        let commands = MPRemoteCommandCenter.shared()
        let actions = [(commands.playCommand, "play"), (commands.pauseCommand, "pause"),
                       (commands.nextTrackCommand, "next"), (commands.previousTrackCommand, "prev")]
        for (command, action) in actions {
            command.addTarget { [weak self] _ in
                guard let self else { return .commandFailed }
                self.send(action)
                return .success
            }
        }
        commands.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let self, let seek = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            self.notifyListeners("action", data: ["action": "seek", "position": seek.positionTime])
            return .success
        }
        DispatchQueue.main.async { Self.refreshCar?() }
    }

    func send(_ action: String, arg: String? = nil) {
        var data: [String: Any] = ["action": action]
        if let arg { data["arg"] = arg }
        notifyListeners("action", data: data, retainUntilConsumed: true)
    }

    private var artworkURL: URL?
    private var artwork: MPMediaItemArtwork?
    private var artworkTask: URLSessionDataTask?

    @objc func update(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let center = MPNowPlayingInfoCenter.default()
            let url = call.getString("artwork").flatMap { URL(string: $0) }
            if self.artworkURL != url {
                self.artworkTask?.cancel()
                self.artworkURL = url
                self.artwork = nil
                if let url, url.scheme == "https" {
                    self.artworkTask = URLSession.shared.dataTask(with: url) { data, _, _ in
                        guard let data, let image = UIImage(data: data) else { return }
                        DispatchQueue.main.async {
                            guard self.artworkURL == url, var info = center.nowPlayingInfo else { return }
                            let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                            self.artwork = artwork
                            info[MPMediaItemPropertyArtwork] = artwork
                            center.nowPlayingInfo = info
                        }
                    }
                    self.artworkTask?.resume()
                }
            }
            var info: [String: Any] = [
                MPMediaItemPropertyTitle: call.getString("title") ?? "",
                MPMediaItemPropertyArtist: call.getString("artist") ?? "",
                MPMediaItemPropertyPlaybackDuration: call.getDouble("duration") ?? 0,
                MPNowPlayingInfoPropertyElapsedPlaybackTime: call.getDouble("position") ?? 0,
                MPNowPlayingInfoPropertyPlaybackRate: call.getBool("playing") == true ? 1.0 : 0.0
            ]
            if let artwork = self.artwork { info[MPMediaItemPropertyArtwork] = artwork }
            center.nowPlayingInfo = info
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            call.resolve()
        }
    }

    @objc func setLibrary(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.titles = call.getObject("titles") ?? [:]
            for key in ["queue", "liked", "recent"] {
                self.lists[key] = call.getArray(key, JSObject.self) ?? []
            }
            Self.refreshCar?()
            call.resolve()
        }
    }
}

final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
    private var controller: CPInterfaceController?
    private var library: CPListTemplate?

    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didConnect interfaceController: CPInterfaceController) {
        controller = interfaceController
        let list = CPListTemplate(title: "Sonara", sections: [])
        library = list
        SonaraMediaControls.refreshCar = { [weak self] in self?.updateLibrary() }
        updateLibrary()
        interfaceController.setRootTemplate(list, animated: false, completion: nil)
    }

    func templateApplicationScene(_ scene: CPTemplateApplicationScene, didDisconnectInterfaceController interfaceController: CPInterfaceController) {
        SonaraMediaControls.refreshCar = nil
        library = nil
        controller = nil
    }

    private func updateLibrary() {
        guard let media = SonaraMediaControls.current else { return }
        let sections = ["queue", "liked", "recent"].compactMap { key -> CPListSection? in
            let rows = (media.lists[key] ?? []).prefix(30).compactMap { track -> CPListItem? in
                guard let id = track["id"] as? String else { return nil }
                let row = CPListItem(text: track["title"] as? String, detailText: track["artist"] as? String)
                row.handler = { [weak self, weak media] _, done in
                    media?.send("playId", arg: "\(key)/\(id)")
                    done()
                    self?.controller?.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
                }
                return row
            }
            return rows.isEmpty ? nil : CPListSection(items: rows, header: media.titles[key] as? String, sectionIndexTitle: nil)
        }
        library?.updateSections(sections)
    }
}
