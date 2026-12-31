import UIKit
import CoreBluetooth
import WebKit

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Kiln", sessionRole: session.role)
        config.delegateClass = KilnScene.self
        return config
    }
}

final class KilnScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = Remote()
        window.makeKeyAndVisible()
        self.window = window
    }
    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? Remote)?.emit("resume")
    }
}

final class Remote: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let service = CBUUID(string: "FEE7"), info = CBUUID(string: "180A")
    private let readID = CBUUID(string: "FEC2"), writeID = CBUUID(string: "FEC1")
    private let modelID = CBUUID(string: "2A24"), vendorID = CBUUID(string: "2A29")
    private var central: CBCentralManager?
    private var devices = [String: CBPeripheral]()
    private var names = [String: String]()
    private var peer: CBPeripheral?
    private var input: CBCharacteristic?, output: CBCharacteristic?
    private var model = "", vendor = ""
    private let batteryService = CBUUID(string:"180F"), batteryLevel = CBUUID(string:"2A19")
    private var dataReady = false, linked = false
    private var battery: CBCharacteristic?
    private var wide = false, scanPending = false, automatic = false, subscribed = false, control = false
    private var deadline: Timer?
    private var web: WKWebView!
    private var saved: String { UserDefaults.standard.string(forKey: "device") ?? "" }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "ember")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 22/255, green: 23/255, blue: 20/255, alpha: 1)
        view = web
        if let file = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web") {
            web.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.isFileURL == true ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { close(); webView.reload() }
    func emit(_ type: String, _ fields: [String: Any] = [:]) {
        var event = fields
        event["type"] = type
        guard let data = try? JSONSerialization.data(withJSONObject: event), let json = String(data: data, encoding: .utf8) else { return }
        web?.evaluateJavaScript("window.receive && receive(\(json))")
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? String,
              let item = try? JSONSerialization.jsonObject(with: Data(body.utf8)) as? [String:Any] else { return }
        switch item["op"] as? String {
        case "boot": emit("boot", ["saved":saved])
        case "scan":
            close()
            wide = item["wide"] as? Bool == true
            automatic = item["auto"] as? Bool == true
            scanPending = true
            if central == nil { central = CBCentralManager(delegate: self, queue: .main) }
            else if let central { centralManagerDidUpdateState(central) }
        case "connect":
            guard let id = item["id"] as? String, let p = devices[id], central?.state == .poweredOn else {
                fail("Scan again to find this device."); return
            }
            close()
            peer = p
            p.delegate = self
            central?.connect(p)
            deadline = Timer.scheduledTimer(withTimeInterval: 15, repeats: false) { [weak self] _ in
                self?.fail("Connection timed out. Disconnect other apps and try again.")
            }
        case "write":
            guard control, subscribed, input?.isNotifying == true, let p = peer, let output, let values = item["bytes"] as? [Int],
                  values.allSatisfy({ (0...255).contains($0) }), Commands.allowed(values) else { return }
            let type: CBCharacteristicWriteType = output.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
            if type == .withoutResponse && !p.canSendWriteWithoutResponse { fail("Bluetooth is busy. Reconnect to retry."); return }
            p.writeValue(Data(values.map { UInt8($0) }), for: output, type: type)
        case "stop": close()
        case "forget": UserDefaults.standard.removeObject(forKey: "device"); close()
        default: break
        }
    }
    private func close() {
        deadline?.invalidate()
        if central?.isScanning == true { central?.stopScan() }
        scanPending = false
        if let peer { peer.delegate = nil; central?.cancelPeripheralConnection(peer) }
        peer = nil; input = nil; output = nil; battery = nil; dataReady = false; linked = false
        model = ""; vendor = ""; control = false; subscribed = false
    }
    private func fail(_ message: String) { close(); emit("error", ["message":message]) }
    private func mismatch() { fail("This device didn’t report a supported Dr. Dabber model. Choose another Switch.") }
    func centralManagerDidUpdateState(_ manager: CBCentralManager) {
        switch manager.state {
        case .poweredOn:
            guard scanPending else { return }
            scanPending = false
            devices.removeAll(); names.removeAll()
            manager.scanForPeripherals(withServices: nil)
            for p in manager.retrieveConnectedPeripherals(withServices: [service]) {
                self.centralManager(manager, didDiscover: p, advertisementData: [CBAdvertisementDataServiceUUIDsKey: [service]], rssi: 127)
            }
            deadline = Timer.scheduledTimer(withTimeInterval: 12, repeats: false) { [weak self] _ in
                self?.central?.stopScan(); self?.emit("end")
            }
        case .unauthorized: fail("Allow Bluetooth for Kiln in Settings, then try again.")
        case .poweredOff: fail("Turn on Bluetooth and try again.")
        case .unsupported: fail("This device does not support Bluetooth Low Energy.")
        default: break
        }
    }
    func centralManager(_ manager: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String:Any], rssi RSSI: NSNumber) {
        let id = p.identifier.uuidString
        guard manager.isScanning, devices[id] == nil, !automatic || saved == id else { return }
        let name = ad[CBAdvertisementDataLocalNameKey] as? String ?? p.name ?? "Nearby accessory"
        let uuids = ad[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
        if (ad[CBAdvertisementDataIsConnectable] as? NSNumber)?.boolValue == false { return }
        guard automatic || wide || uuids.contains(service) || name.range(of: "(switch[ _-]*(2|²|go)|dr[. ]*dabber|^swg|^drd[ _-])", options: [.regularExpression, .caseInsensitive]) != nil else { return }
        devices[id] = p; names[id] = name
        var data: [String:Any] = ["name": name, "id": id, "auto": automatic]
        if RSSI.intValue < 0 { data["rssi"] = RSSI.intValue }
        emit("found", data)
    }
    func centralManager(_ manager: CBCentralManager, didConnect p: CBPeripheral) {
        if peer === p { p.discoverServices([service,info,batteryService]) }
    }
    func centralManager(_ manager: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if peer === p { close(); emit("lost") }
    }
    func centralManager(_ manager: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if peer === p { close(); emit("lost") }
    }
    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard peer === p else { return }
        guard error == nil, let services = p.services,
              let details = services.first(where: {$0.uuid == info}) else { mismatch(); return }
        if let data = services.first(where: {$0.uuid == service}) {
            p.discoverCharacteristics([readID,writeID], for: data)
        } else { dataReady = true }
        if let b = services.first(where: {$0.uuid == batteryService}) {
            p.discoverCharacteristics([batteryLevel], for: b)
        }
        p.discoverCharacteristics([modelID,vendorID], for: details)
    }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        guard peer === p else { return }
        if s.uuid == batteryService {
            battery = s.characteristics?.first { $0.uuid == batteryLevel && $0.properties.contains(.read) }
            if linked, let battery { p.readValue(for: battery) }
            return
        }
        guard error == nil, let chars = s.characteristics else { mismatch(); return }
        if s.uuid == info {
            guard let a = chars.first(where: {$0.uuid == modelID}), let b = chars.first(where: {$0.uuid == vendorID}) else { mismatch(); return }
            p.readValue(for: a); p.readValue(for: b)
        } else {
            input = chars.first(where: {$0.uuid == readID})
            output = chars.first(where: {$0.uuid == writeID})
            dataReady = true
            subscribe(p)
        }
    }
    private func subscribe(_ p: CBPeripheral) {
        guard dataReady, !model.isEmpty, !vendor.isEmpty, !subscribed, !linked else { return }
        let maker = vendor.lowercased().filter { $0.isLetter }
        let short = model.lowercased().replacingOccurrences(of: "²", with: "2").filter { $0.isLetter || $0.isNumber }.replacingOccurrences(of: "drdabber", with: "")
        let go = ["switchgo","swg","go"].contains(short)
        guard maker.hasPrefix("drdabber"), go || short == "switch2" else { mismatch(); return }
        guard let input, !input.properties.intersection([.notify,.indicate]).isEmpty else {
            if go { finish(p, basic: true) } else { mismatch() }
            return
        }
        control = output != nil && short == "switch2"
        subscribed = true
        p.setNotifyValue(true, for: input)
    }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        guard peer === p, c === input else { return }
        guard error == nil, c.isNotifying else { fail("Your Switch declined live updates. Disconnect other apps and try again."); return }
        finish(p, basic: false)
    }
    private func finish(_ p: CBPeripheral, basic: Bool) {
        guard !linked else { return }
        linked = true
        deadline?.invalidate()
        let id = p.identifier.uuidString
        UserDefaults.standard.set(id, forKey: "device")
        emit("ready", ["id":id,"name":names[id] ?? model,"model":model,"control":control,"basic":basic])
        if let battery { p.readValue(for:battery) }
    }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard peer === p else { return }
        if c.uuid == batteryLevel {
            if linked, error == nil, let n = c.value?.first, n <= 100 { emit("battery", ["value":Int(n)]) }
            return
        }
        guard error == nil, let value = c.value else { mismatch(); return }
        if c === input { emit("packet", ["bytes":Array(value)]); return }
        let v = String(decoding:value,as:UTF8.self).trimmingCharacters(in:.whitespacesAndNewlines.union(.controlCharacters))
        if c.uuid == modelID { model = v }
        if c.uuid == vendorID { vendor = v }
        subscribe(p)
    }
    func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) {
        if p === peer && error != nil { fail("The Switch didn’t accept the command. Reconnect to check its settings.") }
    }
}
