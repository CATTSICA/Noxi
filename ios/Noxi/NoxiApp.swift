import SwiftUI
import UIKit
import UserNotifications
import WebKit

@main
@MainActor
struct NoxiApp: App {
    @StateObject private var session = NoxiSession()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            Workspace(session: session)
                .tint(Color.accentColor)
                .preferredColorScheme(session.theme)
                .onChange(of: phase) { _, next in
                    if next == .active { session.resume() }
                    if next == .background { session.pause() }
                }
        }
    }
}

enum Destination: String, CaseIterable, Identifiable {
    case home = "Home", library = "Library", reader = "Reader", words = "Vocabulary"
    case cards = "Flashcards", stats = "Statistics", health = "Health", usage = "Usage"
    var id: String { rawValue }
    var title: String {
        switch self {
        case .health: return "Data health"
        case .usage: return "API usage"
        default: return rawValue
        }
    }
    var symbol: String {
        switch self {
        case .home: return "house"
        case .library: return "books.vertical"
        case .reader: return "book"
        case .words: return "text.book.closed"
        case .cards: return "rectangle.on.rectangle"
        case .stats: return "chart.bar"
        case .health: return "heart.text.square"
        case .usage: return "chart.xyaxis.line"
        }
    }
    static let tabs: [Self] = [.home, .library, .reader, .words]
}

@MainActor
struct WebContent: UIViewRepresentable {
    let session: NoxiSession
    func makeUIView(context: Context) -> WKWebView { session.web }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

@MainActor
struct Workspace: View {
    @ObservedObject var session: NoxiSession
    @State private var more = false
    @State private var configure = false
    @State private var changeAfterMenu = false
    @Environment(\.dynamicTypeSize) var textSize

    var body: some View {
        Group {
            if session.site == nil {
                ConnectionView(session: session)
            } else {
                GeometryReader { proxy in
                    let sidebar = proxy.size.width >= 990 && !textSize.isAccessibilitySize
                    let navigation = session.attached && !session.focus
                    HStack(spacing: 0) {
                        if navigation && sidebar {
                            sideMenu.frame(width: 218)
                            Divider()
                        }
                        VStack(spacing: 0) {
                            if !session.attached {
                                connectionBar
                                Divider()
                            }
                            WebContent(session: session)
                                .frame(maxWidth: .infinity, maxHeight: .infinity)
                                .overlay {
                                    if let reason = session.failure {
                                        failureView(reason)
                                    } else if session.opening && !session.attached {
                                        VStack(spacing: 12) {
                                            Image("Cat").resizable().frame(width: 70, height: 70)
                                                .accessibilityHidden(true)
                                            Text("Opening Noxi…").font(.headline)
                                        }
                                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                                        .background(Color(uiColor: .systemBackground))
                                        .allowsHitTesting(false)
                                    }
                                }
                            if navigation && !sidebar {
                                Divider()
                                phoneTabs
                            }
                        }
                    }
                    .background(Color(uiColor: .systemBackground))
                }
            }
        }
        .sheet(isPresented: $more, onDismiss: {
            if changeAfterMenu {
                changeAfterMenu = false
                configure = true
            }
        }) { moreSheet }
        .sheet(isPresented: $configure) { ConnectionView(session: session) }
        .onAppear { session.start() }
        .alert("Noxi", isPresented: Binding(get: { session.notice != nil },
                                          set: { if !$0 { session.notice = nil } })) {
            Button("OK") { session.notice = nil }
        } message: { Text(session.notice ?? "") }
    }

    private var connectionBar: some View {
        HStack {
            Button { session.back() } label: {
                Image(systemName: "chevron.left").frame(width: 44, height: 44)
            }.accessibilityLabel("Go back")
            Spacer()
            Text(session.displayHost).font(.footnote.weight(.medium)).lineLimit(1)
            Spacer()
            Button { more = true } label: {
                Image(systemName: "ellipsis.circle").frame(width: 44, height: 44)
            }.accessibilityLabel("Connection options")
        }.padding(.horizontal, 6)
    }

    private var sideMenu: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Image("Cat").resizable().frame(width: 39, height: 39).accessibilityHidden(true)
                Text("Noxi").font(.title.bold())
            }.padding(.horizontal, 12).padding(.top)
            accountSummary.padding(.horizontal, 12)
            Divider()
            ScrollView {
                VStack(spacing: 4) {
                    ForEach(Destination.allCases) { tab in
                        let selected = session.screen == tab
                        Button { session.send(tab.rawValue) } label: {
                            Label(tab.title, systemImage: tab.symbol)
                                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                                .padding(.horizontal, 12)
                                .foregroundStyle(selected ? Color.accentColor : Color.primary)
                                .background(selected ? Color.accentColor.opacity(0.13) : Color.clear,
                                            in: RoundedRectangle(cornerRadius: 12))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(selected ? .isSelected : [])
                    }
                }
            }
            Button { more = true } label: {
                Label("More", systemImage: "ellipsis.circle").frame(minHeight: 44)
            }.padding(.leading, 12)
        }
        .padding(12)
        .disabled(session.modal)
        .background(Color(uiColor: .secondarySystemBackground))
    }

    private var phoneTabs: some View {
        HStack(spacing: 0) {
            ForEach(Destination.tabs) { tab in
                tabButton(tab == .words ? "Words" : tab.title, icon: tab.symbol,
                          selected: session.screen == tab) { session.send(tab.rawValue) }
            }
            tabButton("More", icon: "ellipsis.circle",
                      selected: !Destination.tabs.contains(session.screen)) { more = true }
        }
        .padding(.vertical, 3)
        .background(.bar)
        .disabled(session.modal)
    }

    private func tabButton(_ title: String, icon: String, selected: Bool,
                           action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 3) {
                Image(systemName: icon).symbolVariant(selected ? .fill : .none)
                    .font(.system(size: 20, weight: .medium))
                if !textSize.isAccessibilitySize {
                    Text(title).font(.caption2.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8)
                }
            }
            .foregroundStyle(selected ? Color.accentColor : Color.secondary)
            .frame(maxWidth: .infinity, minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var accountSummary: some View {
        VStack(alignment: .leading, spacing: 5) {
            if session.ready {
                Text("Level \(session.level) · \(session.xp) XP")
                    .font(.subheadline.bold()).monospacedDigit()
            }
            Label(session.status, systemImage: session.status == "Synced" ? "checkmark.icloud" : "icloud")
                .font(.caption).foregroundStyle(.secondary)
            if session.pending > 0 {
                Text("Pending changes · \(session.pending)").font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    private var moreSheet: some View {
        NavigationStack {
            List {
                if session.attached {
                    Section {
                        accountSummary
                        Button { command("Sync") } label: { Label("Sync now", systemImage: "arrow.clockwise") }
                        if session.screen == .reader {
                            Button { command("Settings") } label: { Label("Reading settings", systemImage: "textformat.size") }
                        }
                        Button { command("Import") } label: { Label("Import text", systemImage: "plus") }
                            .disabled(!session.ready)
                    }
                    Section("Study and activity") {
                        ForEach(Destination.allCases.filter { !Destination.tabs.contains($0) }) { tab in
                            Button { command(tab.rawValue) } label: { Label(tab.title, systemImage: tab.symbol) }
                        }
                    }
                }
                Section("On this device") {
                    NavigationLink { DailyReminder() } label: {
                        Label("Daily reminder", systemImage: "bell")
                    }
                }
                if !session.attached {
                    Section("Website mode") {
                        Text("Sign in to your Noxi website. The app navigation appears when the site runs the mobile update. If sign-in does not finish here, use Safari to access your library.")
                    }
                }
                Section {
                    if let site = session.site {
                        Link(destination: site) { Label("Open in Safari", systemImage: "safari") }
                    }
                    Button { more = false; session.reload() } label: {
                        Label("Reopen Noxi", systemImage: "arrow.triangle.2.circlepath")
                    }.disabled(session.pending > 0)
                    Button {
                        changeAfterMenu = true
                        more = false
                    } label: { Label("Website address", systemImage: "globe") }
                    .disabled(session.pending > 0)
                } header: { Text("Connection") } footer: {
                    Text("Use the same Noxi website and account on every device. Opening another site connects to a different library.")
                }
            }
            .navigationTitle("Noxi")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { more = false } } }
        }
    }

    private func command(_ value: String) {
        more = false
        session.send(value)
    }

    private func failureView(_ reason: String) -> some View {
        VStack(spacing: 16) {
            Image("Cat").resizable().frame(width: 72, height: 72).accessibilityHidden(true)
            Text("Couldn’t open Noxi").font(.title3.bold())
            Text(reason).foregroundStyle(.secondary).multilineTextAlignment(.center)
            Button("Try again") { session.reload() }.buttonStyle(.borderedProminent)
            Button("Check website address") { configure = true }
        }
        .padding(26).frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(uiColor: .systemBackground))
    }
}

@MainActor
struct ConnectionView: View {
    @ObservedObject var session: NoxiSession
    @Environment(\.dismiss) private var dismiss
    @State private var address = ""
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Image("Cat").resizable().frame(width: 82, height: 82).accessibilityHidden(true)
                    Text("Bună!").font(.largeTitle.bold())
                    Text("Connect to your Noxi library").font(.title2.bold())
                    Text("Enter the HTTPS address where you read Romanian. Sign in with the same account you use on the website.")
                        .foregroundStyle(.secondary)
                    TextField("https://", text: $address)
                        .keyboardType(.URL).textContentType(.URL).textInputAutocapitalization(.never)
                        .autocorrectionDisabled().textFieldStyle(.roundedBorder)
                        .accessibilityLabel("Noxi website address")
                    if !address.isEmpty && NoxiSession.address(address) == nil {
                        Text("Use your Noxi website’s home address. GitHub links and files won’t work here.")
                            .foregroundStyle(.secondary).font(.footnote)
                    }
                    Button {
                        if let url = NoxiSession.address(address) {
                            let changing = session.site != nil
                            session.connect(url)
                            if changing { dismiss() }
                        }
                    } label: {
                        Text("Connect to Noxi").frame(maxWidth: .infinity, minHeight: 36)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(NoxiSession.address(address) == nil || session.pending > 0)
                }
                .padding(24).frame(maxWidth: 490)
            }.frame(maxWidth: .infinity)
            .toolbar {
                if session.site != nil {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                }
            }
            .onAppear { address = session.site?.absoluteString ?? NoxiSession.defaultSite }
        }
    }
}

@MainActor
private struct DailyReminder: View {
    private static let identifier = "noxi.daily.reading"
    @Environment(\.scenePhase) private var phase
    @Environment(\.openURL) private var openURL
    @State private var time = Calendar.current.date(from: DateComponents(hour: 20, minute: 0)) ?? Date()
    @State private var scheduled: Date?
    @State private var denied = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        Form {
            Section {
                DatePicker("Reading time", selection: $time, displayedComponents: .hourAndMinute)
                if let scheduled {
                    Text("Scheduled daily at \(scheduled.formatted(date: .omitted, time: .shortened))")
                }
                if denied {
                    Text("Notifications are off for Noxi.")
                    Button("Open notification settings") {
                        if let url = URL(string: UIApplication.openNotificationSettingsURLString) {
                            openURL(url)
                        }
                    }
                } else {
                    Button(scheduled == nil ? "Enable daily reminder" : "Save time") {
                        Task { await save() }
                    }
                }
                if scheduled != nil {
                    Button("Turn off", role: .destructive) {
                        UNUserNotificationCenter.current().removePendingNotificationRequests(
                            withIdentifiers: [Self.identifier])
                        scheduled = nil
                        error = nil
                    }
                }
                if let error { Text(error).foregroundStyle(.red) }
            } footer: {
                Text("This device can remind you offline. The alert repeats every day, even after you study. If you already use streak alerts or a calendar reminder, you may get two notifications.")
            }
            .disabled(busy)
        }
        .navigationTitle("Daily reminder")
        .task { await refresh(loadTime: true) }
        .onChange(of: phase) { _, value in
            if value == .active && !busy { Task { await refresh(loadTime: false) } }
        }
    }

    private func refresh(loadTime: Bool) async {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        let requests = await center.pendingNotificationRequests()
        let pending = requests.first { $0.identifier == Self.identifier }
        let trigger = pending?.trigger as? UNCalendarNotificationTrigger
        denied = settings.authorizationStatus == .denied
        scheduled = trigger?.nextTriggerDate()
        if loadTime, let scheduled { time = scheduled }
    }

    private func save() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        error = nil
        let center = UNUserNotificationCenter.current()
        do {
            guard try await center.requestAuthorization(options: [.alert, .sound]) else {
                denied = true
                return
            }
            let content = UNMutableNotificationContent()
            content.title = "Noxi"
            content.body = "Time for a little Romanian reading."
            content.sound = .default
            let components = Calendar.current.dateComponents([.hour, .minute], from: time)
            let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: true)
            // Reusing the identifier replaces the previous time in a single request.
            try await center.add(UNNotificationRequest(identifier: Self.identifier,
                                                        content: content, trigger: trigger))
            await refresh(loadTime: true)
        } catch {
            self.error = "Couldn’t schedule a reminder. Check notification settings and try again."
        }
    }
}
