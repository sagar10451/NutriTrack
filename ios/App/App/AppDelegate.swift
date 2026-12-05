import UIKit
import Capacitor
import UserNotifications
import HealthKit

/// Native notification bridge used by the web UI for iOS authorization and
/// scheduling. It calls UserNotifications directly and always resolves/rejects
/// the Capacitor call from the system callback.
@objc(NutriTrackNotificationsPlugin)
public class NutriTrackNotificationsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NutriTrackNotificationsPlugin"
    public let jsName = "NutriTrackNotifications"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scheduleTest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scheduleReminders", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelReminders", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkICloud", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readICloudBackup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeICloudBackup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestHealthAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getTodaySteps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getProvisioningProfileExpiration", returnType: CAPPluginReturnPromise)
    ]

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            if settings.authorizationStatus == .notDetermined {
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
                    DispatchQueue.main.async {
                        if let error = error {
                            call.reject(error.localizedDescription)
                        } else {
                            call.resolve(["granted": granted])
                        }
                    }
                }
            } else {
                let granted = settings.authorizationStatus == .authorized ||
                    settings.authorizationStatus == .provisional ||
                    settings.authorizationStatus == .ephemeral
                DispatchQueue.main.async { call.resolve(["granted": granted]) }
            }
        }
    }

    @objc func scheduleTest(_ call: CAPPluginCall) {
        let content = UNMutableNotificationContent()
        content.title = "NutriTrack test"
        content.body = "Notifications are working on this iPhone."
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 3, repeats: false)
        let request = UNNotificationRequest(identifier: "nutritrack-test", content: content, trigger: trigger)
        UNUserNotificationCenter.current().add(request) { error in
            DispatchQueue.main.async {
                if let error = error { call.reject(error.localizedDescription) }
                else { call.resolve() }
            }
        }
    }

    @objc func scheduleReminders(_ call: CAPPluginCall) {
        guard let entries = call.getArray("notifications", JSObject.self) else {
            call.reject("Reminder list is missing")
            return
        }

        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            let legacyIDs: Set<String> = ["1", "2", "3", "100", "101", "999"]
            let ids = pending.map(\.identifier).filter { $0.hasPrefix("nutritrack-") || legacyIDs.contains($0) }
            center.removePendingNotificationRequests(withIdentifiers: ids)

            let group = DispatchGroup()
            let errors = NSLock()
            var firstError: Error?

            for entry in entries {
                guard let id = entry["id"] as? Int,
                      let title = entry["title"] as? String,
                      let body = entry["body"] as? String,
                      let schedule = entry["schedule"] as? JSObject,
                      let on = schedule["on"] as? JSObject,
                      let hour = on["hour"] as? Int,
                      let minute = on["minute"] as? Int else { continue }

                var components = DateComponents()
                components.year = on["year"] as? Int
                components.month = on["month"] as? Int
                components.day = on["day"] as? Int
                components.hour = hour
                components.minute = minute
                components.weekday = on["weekday"] as? Int

                let content = UNMutableNotificationContent()
                content.title = title
                content.body = body
                content.sound = .default
                let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: schedule["repeats"] as? Bool ?? true)
                let request = UNNotificationRequest(identifier: "nutritrack-\(id)", content: content, trigger: trigger)
                group.enter()
                center.add(request) { error in
                    if let error = error {
                        errors.lock(); if firstError == nil { firstError = error }; errors.unlock()
                    }
                    group.leave()
                }
            }

            group.notify(queue: .main) {
                if let error = firstError { call.reject(error.localizedDescription) }
                else { call.resolve(["scheduled": entries.count]) }
            }
        }
    }

    @objc func cancelReminders(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            let legacyIDs: Set<String> = ["1", "2", "3", "100", "101", "999"]
            let ids = pending.map(\.identifier).filter { $0.hasPrefix("nutritrack-") || legacyIDs.contains($0) }
            center.removePendingNotificationRequests(withIdentifiers: ids)
            DispatchQueue.main.async { call.resolve() }
        }
    }

    private let iCloudContainerIdentifier = "iCloud.com.nutritrack.app"
    private let iCloudBackupPath = "Documents/NutriTrackData/backup.json"
    private let healthStore = HKHealthStore()

    @objc func requestHealthAuthorization(_ call: CAPPluginCall) {
#if DEBUG
        // The free Personal Team provisioning profile does not include HealthKit.
        call.resolve(["available": false])
#else
        guard HKHealthStore.isHealthDataAvailable(), let steps = HKObjectType.quantityType(forIdentifier: .stepCount) else {
            call.resolve(["available": false])
            return
        }
        healthStore.requestAuthorization(toShare: [], read: [steps]) { _, error in
            DispatchQueue.main.async {
                if let error = error { call.reject(error.localizedDescription) }
                else { call.resolve(["available": true]) }
            }
        }
#endif
    }

    @objc func getTodaySteps(_ call: CAPPluginCall) {
#if DEBUG
        call.resolve(["available": false, "hasData": false, "steps": 0])
#else
        guard HKHealthStore.isHealthDataAvailable(), let steps = HKObjectType.quantityType(forIdentifier: .stepCount) else {
            call.resolve(["available": false, "hasData": false, "steps": 0])
            return
        }
        let start = Calendar.current.startOfDay(for: Date())
        let predicate = HKQuery.predicateForSamples(withStart: start, end: Date(), options: .strictStartDate)
        let query = HKStatisticsQuery(quantityType: steps, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, result, error in
            DispatchQueue.main.async {
                if let error = error { call.reject(error.localizedDescription); return }
                guard let quantity = result?.sumQuantity() else { call.resolve(["available": true, "hasData": false, "steps": 0]); return }
                call.resolve(["available": true, "hasData": true, "steps": Int(quantity.doubleValue(for: HKUnit.count()))])
            }
        }
        healthStore.execute(query)
#endif
    }

    private func readASN1Element(_ bytes: [UInt8], at offset: Int) -> (tag: UInt8, start: Int, end: Int)? {
        guard offset + 2 <= bytes.count else { return nil }
        let tag = bytes[offset]
        var cursor = offset + 1
        let firstLength = Int(bytes[cursor]); cursor += 1
        let length: Int
        if firstLength < 0x80 {
            length = firstLength
        } else {
            let count = firstLength & 0x7f
            guard count > 0, count <= 4, cursor + count <= bytes.count else { return nil }
            var parsed = 0
            for _ in 0..<count { parsed = (parsed << 8) | Int(bytes[cursor]); cursor += 1 }
            length = parsed
        }
        let end = cursor + length
        guard end <= bytes.count else { return nil }
        return (tag, cursor, end)
    }

    private func provisioningProfilePlistData(_ data: Data) -> Data? {
        let bytes = [UInt8](data)
        guard let contentInfo = readASN1Element(bytes, at: 0), contentInfo.tag == 0x30,
              let contentType = readASN1Element(bytes, at: contentInfo.start), contentType.tag == 0x06,
              let explicitSignedData = readASN1Element(bytes, at: contentType.end), explicitSignedData.tag == 0xa0,
              let signedData = readASN1Element(bytes, at: explicitSignedData.start), signedData.tag == 0x30,
              let version = readASN1Element(bytes, at: signedData.start),
              let digestAlgorithms = readASN1Element(bytes, at: version.end),
              let encapsulatedContentInfo = readASN1Element(bytes, at: digestAlgorithms.end), encapsulatedContentInfo.tag == 0x30,
              let encapsulatedType = readASN1Element(bytes, at: encapsulatedContentInfo.start), encapsulatedType.tag == 0x06,
              let explicitContent = readASN1Element(bytes, at: encapsulatedType.end), explicitContent.tag == 0xa0,
              let content = readASN1Element(bytes, at: explicitContent.start), content.tag == 0x04 else { return nil }
        return Data(bytes[content.start..<content.end])
    }

    @objc func getProvisioningProfileExpiration(_ call: CAPPluginCall) {
        guard let profileURL = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let profileData = try? Data(contentsOf: profileURL) else {
            call.resolve(["expirationDate": NSNull()])
            return
        }
        guard let plistData = provisioningProfilePlistData(profileData),
              let plist = try? PropertyListSerialization.propertyList(from: plistData, options: [], format: nil),
              let profile = plist as? [String: Any],
              let expiration = profile["ExpirationDate"] as? Date else {
            call.resolve(["expirationDate": NSNull()]); return
        }
        call.resolve(["expirationDate": expiration.timeIntervalSince1970 * 1000])
    }

    private func iCloudBackupURL() throws -> URL {
        guard FileManager.default.ubiquityIdentityToken != nil else {
            throw NSError(domain: "NutriTrackICloud", code: 1, userInfo: [NSLocalizedDescriptionKey: "Sign in to iCloud and enable iCloud Drive on this iPhone."])
        }
        guard let container = FileManager.default.url(forUbiquityContainerIdentifier: iCloudContainerIdentifier) else {
            throw NSError(domain: "NutriTrackICloud", code: 2, userInfo: [NSLocalizedDescriptionKey: "NutriTrack's iCloud container is unavailable. Check the iCloud capability in Xcode."])
        }
        let directory = container.appendingPathComponent("Documents/NutriTrackData", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory.appendingPathComponent("backup.json")
    }

    @objc func checkICloud(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .utility).async {
            do {
                _ = try self.iCloudBackupURL()
                DispatchQueue.main.async { call.resolve(["available": true]) }
            } catch {
                DispatchQueue.main.async { call.resolve(["available": false, "message": error.localizedDescription]) }
            }
        }
    }

    @objc func readICloudBackup(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .utility).async {
            do {
                let url = try self.iCloudBackupURL()
                guard FileManager.default.fileExists(atPath: url.path) else {
                    DispatchQueue.main.async { call.resolve(["exists": false, "data": ""]) }
                    return
                }

                var coordinationError: NSError?
                var readError: Error?
                var data: Data?
                let coordinator = NSFileCoordinator(filePresenter: nil)
                coordinator.coordinate(readingItemAt: url, options: [], error: &coordinationError) { coordinatedURL in
                    do { data = try Data(contentsOf: coordinatedURL) }
                    catch { readError = error }
                }
                if let error = coordinationError ?? readError { throw error }
                let text = String(data: data ?? Data(), encoding: .utf8) ?? ""
                DispatchQueue.main.async { call.resolve(["exists": true, "data": text]) }
            } catch {
                DispatchQueue.main.async { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func writeICloudBackup(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = text.data(using: .utf8) else {
            call.reject("Backup data is missing")
            return
        }
        DispatchQueue.global(qos: .utility).async {
            do {
                let url = try self.iCloudBackupURL()
                if !FileManager.default.fileExists(atPath: url.path) {
                    try data.write(to: url, options: .atomic)
                } else {
                    var coordinationError: NSError?
                    var writeError: Error?
                    let coordinator = NSFileCoordinator(filePresenter: nil)
                    coordinator.coordinate(writingItemAt: url, options: .forReplacing, error: &coordinationError) { coordinatedURL in
                        do { try data.write(to: coordinatedURL, options: .atomic) }
                        catch { writeError = error }
                    }
                    if let error = coordinationError ?? writeError { throw error }
                }
                DispatchQueue.main.async { call.resolve(["saved": true]) }
            } catch {
                DispatchQueue.main.async { call.reject(error.localizedDescription) }
            }
        }
    }
}

final class NutriTrackBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NutriTrackNotificationsPlugin())
    }
}

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
