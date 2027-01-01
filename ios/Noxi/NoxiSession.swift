import SwiftUI
import UIKit
import WebKit

// The web view retains message handlers. Keep the owner weak so closing a
// window also releases its session.
@MainActor
private final class NavigationMessages: NSObject, WKScriptMessageHandler {
    weak var owner: NoxiSession?
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        owner?.receive(message)
    }
}

@MainActor
final class NoxiSession: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    // Optional installer default. The address can also be entered on first launch.
    static let defaultSite = "https://lumi-lectura-r7v2.awakemap2048.chatgpt.site/"
    private static let key = "NoxiSite"
    let web: WKWebView
    @Published private(set) var site: URL?
    @Published private(set) var displayHost = ""
    @Published private(set) var screen: Destination = .home
    @Published private(set) var ready = false
    @Published private(set) var attached = false
    @Published private(set) var opening = false
    @Published private(set) var focus = false
    @Published private(set) var modal = false
    @Published private(set) var theme: ColorScheme?
    @Published private(set) var status = "Connecting"
    @Published private(set) var pending = 0
    @Published private(set) var level = 1
    @Published private(set) var xp = 0
    @Published private(set) var failure: String?
    @Published var notice: String?
    private var lastImpact: TimeInterval = 0
    private var started = false
    private var downloads = [ObjectIdentifier: URL]()

    override init() {
        let config = WKWebViewConfiguration()
        let messages = NavigationMessages()
        config.applicationNameForUserAgent = "NoxiIOS/1.0"
        config.websiteDataStore = .default()
        config.userContentController.add(messages, name: "noxi")
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        messages.owner = self
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.scrollView.keyboardDismissMode = .interactive
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = .clear
    }

    static func address(_ raw: String) -> URL? {
        let clean = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard var parts = URLComponents(string: clean),
              parts.scheme?.lowercased() == "https",
              let host = parts.host?.lowercased(), !host.isEmpty, host.contains("."),
              host != "github.com", !host.hasSuffix(".github.com"),
              parts.user == nil, parts.password == nil, parts.query == nil,
              parts.path.isEmpty || parts.path == "/",
              parts.port.map({ (1...65535).contains($0) }) ?? true else { return nil }
        parts.fragment = nil
        parts.path = "/"
        return parts.url
    }

    func start() {
        guard !started else { return }
        started = true
        if let site = Self.address(UserDefaults.standard.string(forKey: Self.key) ?? Self.defaultSite) {
            connect(site)
        }
    }

    func connect(_ url: URL) {
        guard pending == 0 else { return }
        site = url
        UserDefaults.standard.set(url.absoluteString, forKey: Self.key)
        reload()
    }

    func reload() {
        guard let site else { return }
        web.stopLoading()
        reset()
        displayHost = site.host ?? ""
        opening = true
        web.load(URLRequest(url: site, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
    }

    func back() {
        if web.canGoBack { web.goBack() }
        else { reload() }
    }

    private func reset() {
        attached = false
        ready = false
        focus = false
        modal = false
        failure = nil
        pending = 0
        theme = nil
        status = "Connecting"
    }

    private func sameSite(_ url: URL?) -> Bool {
        guard let url, let site else { return false }
        return url.scheme == "https" && url.host?.lowercased() == site.host?.lowercased()
            && (url.port ?? 443) == (site.port ?? 443)
    }

    fileprivate func receive(_ message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard let site, message.frameInfo.isMainFrame, message.webView === web,
              origin.protocol == "https", origin.host.lowercased() == site.host?.lowercased(),
              (origin.port == 0 ? 443 : origin.port) == (site.port ?? 443),
              sameSite(web.url),
              let body = message.body as? [String: Any], body["version"] as? Int == 1 else { return }
        if let style = body["haptic"] as? String {
            let now = Date().timeIntervalSinceReferenceDate
            guard attached, ready, UIDevice.current.userInterfaceIdiom == .phone,
                  UIApplication.shared.applicationState == .active,
                  style == "soft" || style == "light", now - lastImpact >= 0.1 else { return }
            lastImpact = now
            let feedback = UIImpactFeedbackGenerator(style: style == "soft" ? .soft : .light)
            feedback.impactOccurred(intensity: 0.45)
            return
        }
        guard let name = body["screen"] as? String, let page = Destination(rawValue: name),
              let sync = body["status"] as? String,
              ["Synced", "Syncing", "Saving", "Retry sync"].contains(sync) else { return }
        let first = !attached
        screen = page
        status = sync
        ready = body["ready"] as? Bool ?? false
        theme = body["theme"] as? String == "dark" ? .dark : .light
        pending = body["pending"] as? Int ?? 0
        level = body["level"] as? Int ?? 1
        xp = body["xp"] as? Int ?? 0
        modal = body["modal"] as? Bool ?? false
        focus = body["focus"] as? Bool ?? false
        attached = true
        opening = false
        failure = nil
        if first {
            // Only hide web navigation after native navigation is available.
            web.evaluateJavaScript("""
                document.documentElement.dataset.noxiApp = 'ios';
                window.dispatchEvent(new Event('noxi:attached'));
                """, completionHandler: nil)
        }
    }

    func send(_ command: String) {
        guard attached, !modal, sameSite(web.url),
              Destination(rawValue: command) != nil ||
              ["Import", "Settings", "Profile", "Sync"].contains(command) else { return }
        // Only these fixed identifiers can reach JavaScript.
        web.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('noxi:command', {detail:'\(command)'}))",
            completionHandler: nil
        )
    }

    func pause() {
        if attached && sameSite(web.url) {
            web.evaluateJavaScript("window.dispatchEvent(new Event('noxi:pause'))", completionHandler: nil)
        }
    }

    func resume() {
        if attached && sameSite(web.url) {
            web.evaluateJavaScript("window.dispatchEvent(new Event('noxi:resume'))", completionHandler: nil)
        }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        reset()
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        displayHost = webView.url?.host ?? ""
        opening = false
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        opening = false
        displayHost = webView.url?.host ?? ""
        if attached { resume() }
    }

    private func failed(_ error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        reset()
        opening = false
        failure = error.localizedDescription
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        failed(error)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }

    // Sign-in uses the site's regular hosted redirect flow and WebKit's
    // persistent cookie store. Other sites never receive native commands.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if action.shouldPerformDownload || url.scheme == "blob" {
            decisionHandler(attached && sameSite(webView.url) && action.sourceFrame.isMainFrame ? .download : .cancel)
            return
        }
        if url.scheme == "about" && action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
            return
        }
        guard url.scheme == "https" else { decisionHandler(.cancel); return }
        if action.targetFrame == nil {
            decisionHandler(.cancel)
            if sameSite(url) || !attached { webView.load(action.request) }
            else { UIApplication.shared.open(url) }
            return
        }
        if attached && action.targetFrame?.isMainFrame == true && !sameSite(url)
            && action.navigationType == .linkActivated {
            decisionHandler(.cancel)
            UIApplication.shared.open(url)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction,
                 didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let name = (suggestedFilename as NSString).lastPathComponent
        guard ["csv", "tsv", "json"].contains((name as NSString).pathExtension.lowercased()) else {
            completionHandler(nil)
            notice = "This type of file cannot be exported here."
            return
        }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let file = folder.appendingPathComponent(name)
            downloads[ObjectIdentifier(download)] = file
            completionHandler(file)
        } catch {
            completionHandler(nil)
            notice = "Couldn’t prepare this export."
        }
    }

    private var presenter: UIViewController? {
        var current = web.window?.rootViewController
        while let next = current?.presentedViewController { current = next }
        return current
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        guard let parent = presenter else {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
            notice = "Please retry the export with Noxi open."
            return
        }
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = parent.view
        share.popoverPresentationController?.sourceRect = CGRect(
            x: parent.view.bounds.midX, y: parent.view.bounds.midY, width: 1, height: 1)
        share.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        parent.present(share, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
            notice = "This export could not be saved. Please try again."
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        guard frame.isMainFrame, sameSite(webView.url), let parent = presenter else {
            completionHandler(nil)
            return
        }
        let dialog = UIAlertController(title: "Noxi", message: prompt, preferredStyle: .alert)
        dialog.addTextField { $0.text = defaultText }
        dialog.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        dialog.addAction(UIAlertAction(title: "Save", style: .default) { [weak dialog] _ in
            completionHandler(dialog?.textFields?.first?.text)
        })
        parent.present(dialog, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard frame.isMainFrame, sameSite(webView.url), let parent = presenter else {
            completionHandler(false)
            return
        }
        let dialog = UIAlertController(title: "Noxi", message: message, preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        dialog.addAction(UIAlertAction(title: "Confirm", style: .default) { _ in completionHandler(true) })
        parent.present(dialog, animated: true)
    }
}
