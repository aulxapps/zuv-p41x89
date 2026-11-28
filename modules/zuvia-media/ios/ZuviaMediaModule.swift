import ExpoModulesCore
import AVFoundation
import MediaPlayer
import UIKit
import WebKit

// Zuvia's only native module: what the YouTube WebView stack needs from iOS, and nothing else.
// JS → native: playback audio session, "a JS player is active", lock-screen / Control Center Now Playing text, the YouTube
// ad / tracker rule list, the queue's next / previous availability, and the track-switch background hold.
// Native → JS: lock screen / steering wheel / headphone commands ("onRemoteCommand": play, pause, seek, seekBy, next,
// previous) and audio interruptions ("onAudioInterruption").
public class ZuviaMediaModule: Module {
  private var phoneCommandsReady = false
  private var interruptionObserver: NSObjectProtocol?
  // Which artwork URL the lock screen currently expects (a late download for an older video is dropped).
  private var jsArtworkKey: String?
  private var jsLastTitle: String?
  // A JS-driven player (the YouTube embed in the WebView) is the active player: lock screen / Control Center / steering
  // wheel play + pause are forwarded to JS as "onRemoteCommand" (play / pause), alongside next / previous.
  private var jsPlayerActive = false
  private var jsRemoteReady = false
  private var jsLiveStream = false
  private var jsPlaying = false
  private var jsHasPrevious = false
  private var jsHasNext = false
  private var jsWantsPlayback = false
  private var appInForeground = true
  private var lifecycleObservers: [NSObjectProtocol] = []
  private var resumeWork: [DispatchWorkItem] = []
  // Next / previous pressed while locked: iOS suspends an app (and its web pages) seconds after its audio stops, which is exactly
  // what happens between one YouTube song and the next. A short background task keeps the app and the page awake until the new
  // song really plays (or ~12 s at most), and a few play-if-paused nudges start it if the page was held back.
  private var trackSwitchTask: UIBackgroundTaskIdentifier = .invalid
  private var trackSwitchWork: [DispatchWorkItem] = []
  // True after a successful setActive(true) for the current `.playback` session. Cleared when an
  // interruption begins so we re-activate afterwards — not on lock, which must not re-set the
  // session mid-play (that causes a dropout and a volume dip).
  private var playbackSessionActive = false

  // Keep this result-builder body thin: Xcode 26's type checker otherwise gives up
  // on the large inferred closures.
  public func definition() -> ModuleDefinition {
    Name("ZuviaMedia")

    Events("onRemoteCommand", "onAudioInterruption")

    OnCreate { self.onCreate() }
    OnStartObserving { self.onStartObserving() }
    OnStopObserving { self.onStopObserving() }
    OnDestroy { self.onDestroy() }

    Function("activateAudioSession") { () -> Bool in
      self.activateAudioSession()
    }
    Function("setJSPlayerActive") { (active: Bool) in
      self.setJSPlayerActive(active)
    }
    Function("holdTrackSwitch") { () in
      self.holdTrackSwitchSoon()
    }
    Function("setJSNowPlaying") { (json: String) in
      self.setJSNowPlaying(json)
    }
    Function("setYoutubeAdBlock") { (rules: String, enabled: Bool) in
      self.setYoutubeAdBlock(rules: rules, enabled: enabled)
    }
    Function("setPhoneQueue") { (hasPrevious: Bool, hasNext: Bool) in
      self.setPhoneQueue(hasPrevious: hasPrevious, hasNext: hasNext)
    }
  }

  // MARK: - Lifecycle (moved out of definition() so the result builder stays typable)

  private func onCreate() {
    observeAppLifecycle()
  }

  // Calls, Siri, alarms: tell JS when an interruption ends and the system says playback should resume, so JS players
  // (expo-video, the YouTube page) can pick up again.
  private func onStartObserving() {
    interruptionObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance(), queue: .main
    ) { [weak self] note in
      guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
            let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
      if type == .began { self?.playbackSessionActive = false }
      var payload: [String: Any] = ["type": type == .began ? "began" : "ended"]
      if type == .ended {
        let opts = AVAudioSession.InterruptionOptions(rawValue: (note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt) ?? 0)
        payload["shouldResume"] = opts.contains(.shouldResume)
      }
      self?.sendEvent("onAudioInterruption", payload)
    }
  }

  private func onStopObserving() {
    if let o = interruptionObserver { NotificationCenter.default.removeObserver(o) }
    interruptionObserver = nil
  }

  private func onDestroy() {
    if let o = interruptionObserver { NotificationCenter.default.removeObserver(o) }
    for o in lifecycleObservers { NotificationCenter.default.removeObserver(o) }
    lifecycleObservers.removeAll()
    cancelResumeWork()
  }

  // MARK: - JS functions

  // Playback audio session, active before a JS player starts (YouTube embed, films): `.playback` category so sound
  // continues with the screen locked and the silent switch on, and routes to Bluetooth / AirPlay.
  // Video uses `.moviePlayback`; a YouTube live stream uses `.default`
  // (`.moviePlayback` can leave audio-only streams silent on device).
  private func activateAudioSession() -> Bool {
    return setPlaybackSession(mode: .moviePlayback)
  }

  private func setPlaybackSession(mode: AVAudioSession.Mode) -> Bool {
    let session = AVAudioSession.sharedInstance()
    let alreadyConfigured =
      session.category == .playback
      && session.mode == mode
      && session.categoryOptions.isEmpty
    // Re-setting the category or re-activating an already-correct `.playback` session mid-play
    // causes a brief silence and a volume dip when the user locks the phone. Options must stay
    // empty: mixWithOthers / duckOthers would lower the volume.
    if alreadyConfigured && playbackSessionActive {
      return true
    }
    do {
      if !alreadyConfigured {
        try session.setCategory(.playback, mode: mode, options: [])
      }
      try session.setActive(true)
      playbackSessionActive = true
      return true
    } catch {
      playbackSessionActive = false
      return false
    }
  }

  // YouTube (and other JS players) must keep playing when the screen locks. Re-assert the
  // `.playback` session only if it is no longer correct, then inject play-if-paused in every
  // WKWebView. Retries after short delays catch a late page pause, but must not call setCategory
  // again and must not call play() if the video is already playing.
  private let resumePlayJS = """
  (function(){try{
    if(window.__carveeAllowPause===true)return;
    // A pre-loading (muted, hidden) YouTube page or the browse page: never unmute or start it.
    if(window.__carveeStandby===true)return;
    window.__carveeBackground=true;
    var v=document.querySelector('video');
    if(v){
      if(v.muted)v.muted=false;
      if(v.paused&&!v.ended){var r=v.play();if(r&&r.catch)r.catch(function(){})}
    }else if(window.__carveeYt&&window.__carveeYt.play){
      window.__carveeYt.play();
    }else if(window.ytp&&window.ytp.playVideo){
      window.ytp.playVideo();
    }else if(window.movie_player&&window.movie_player.playVideo){
      window.movie_player.playVideo();
    }
  }catch(e){}})();true;
  """

  private func observeAppLifecycle() {
    let names: [Notification.Name] = [
      UIApplication.willResignActiveNotification,
      UIApplication.didEnterBackgroundNotification,
      UIApplication.protectedDataWillBecomeUnavailableNotification,
    ]
    for name in names {
      let o = NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        self?.appInForeground = false
        self?.keepJsPlaybackAlive()
      }
      lifecycleObservers.append(o)
    }
    let fg = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.appInForeground = true
      self?.cancelResumeWork()
      self?.endTrackSwitch()
      self?.injectAllWebViews("window.__carveeBackground=false;true;")
    }
    lifecycleObservers.append(fg)
  }

  private func cancelResumeWork() {
    resumeWork.forEach { $0.cancel() }
    resumeWork.removeAll()
  }

  private func keepJsPlaybackAlive() {
    guard jsPlayerActive, jsWantsPlayback else { return }
    // Locking must not change the sound at all. The page is already playing through a `.playback` session (WebKit may have set
    // its own mode): switching the mode (e.g. to `.moviePlayback`, which adds signal processing) or re-activating the session at
    // the moment of the lock is what made the volume drop. Only a session that is not `.playback` at all (or mixes / ducks) is fixed.
    let current = AVAudioSession.sharedInstance()
    if !(current.category == .playback && current.categoryOptions.isEmpty) {
      _ = setPlaybackSession(mode: jsLiveStream ? .default : .moviePlayback)
    }
    // Never clear __carveeAllowPause here: it is set when the user (or the car) paused on purpose, and a lock must not undo that.
    injectAllWebViews("window.__carveeBackground=true;true;")
    injectAllWebViews(resumePlayJS)
    if !resumeWork.isEmpty { return }
    for delay in [0.15, 0.5, 1.0, 2.0] {
      let work = DispatchWorkItem { [weak self] in
        guard let self = self, self.jsWantsPlayback, self.jsPlayerActive else { return }
        self.injectAllWebViews(self.resumePlayJS)
      }
      resumeWork.append(work)
      DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }
  }

  private func holdForTrackSwitch() {
    guard !appInForeground, jsPlayerActive, !jsLiveStream else { return }
    jsWantsPlayback = true
    if trackSwitchTask == .invalid {
      trackSwitchTask = UIApplication.shared.beginBackgroundTask(withName: "ZuviaTrackSwitch") { [weak self] in
        self?.endTrackSwitch()
      }
    }
    trackSwitchWork.forEach { $0.cancel() }
    trackSwitchWork.removeAll()
    // YouTube holds a new video back for about as long as the ad it would have shown (8-16 s measured in WebKit with ad blocking),
    // so the switch window covers ~27 s (iOS grants about 30 s of background time) with play nudges up to 24 s.
    for delay in [1.0, 2.5, 4.0, 6.0, 9.0, 12.0, 15.0, 18.0, 21.0, 24.0] {
      let work = DispatchWorkItem { [weak self] in
        guard let self = self, !self.appInForeground, self.jsWantsPlayback, self.jsPlayerActive else { return }
        self.injectAllWebViews(self.resumePlayJS)
      }
      trackSwitchWork.append(work)
      DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }
    let done = DispatchWorkItem { [weak self] in self?.endTrackSwitch() }
    trackSwitchWork.append(done)
    DispatchQueue.main.asyncAfter(deadline: .now() + 27.0, execute: done)
  }

  private func holdTrackSwitchSoon() {
    DispatchQueue.main.async { [weak self] in self?.holdForTrackSwitch() }
  }

  private func endTrackSwitch() {
    trackSwitchWork.forEach { $0.cancel() }
    trackSwitchWork.removeAll()
    if trackSwitchTask != .invalid {
      UIApplication.shared.endBackgroundTask(trackSwitchTask)
      trackSwitchTask = .invalid
    }
  }

  private func injectAllWebViews(_ js: String) {
    for web in allWebViews() {
      web.evaluateJavaScript(js, completionHandler: nil)
    }
  }

  // MARK: - YouTube ad / tracker blocking (WKContentRuleList; owner's decision 23 Nov 2026; kill switch EXPO_PUBLIC_YOUTUBE_ADBLOCK)
  // Compiled once by WebKit (cached on disk by identifier), then attached only to WKWebViews that are showing youtube.com, so the
  // app's own ad SDK views are never affected (every rule is also limited to youtube.com pages by "if-domain").
  private var adRuleList: WKContentRuleList?
  private var adRuleCompiling = false
  private var adBlockEnabled = false
  private var adBlockedViews = Set<ObjectIdentifier>()

  private func setYoutubeAdBlock(rules: String, enabled: Bool) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      self.adBlockEnabled = enabled
      if !enabled {
        self.removeAdRules()
        return
      }
      if let list = self.adRuleList {
        self.attachAdRules(list)
        return
      }
      if self.adRuleCompiling { return }
      guard let store = WKContentRuleListStore.default() else { return }
      self.adRuleCompiling = true
      store.compileContentRuleList(forIdentifier: "zuvia-youtube-adblock-v1", encodedContentRuleList: rules) { [weak self] list, _ in
        DispatchQueue.main.async {
          guard let self = self else { return }
          self.adRuleCompiling = false
          guard let list = list else { return }
          self.adRuleList = list
          if self.adBlockEnabled { self.attachAdRules(list) }
        }
      }
    }
  }

  private func attachAdRules(_ list: WKContentRuleList) {
    let webs = allWebViews()
    // forget views that are gone, so a new WebView at a reused address still gets the rules
    adBlockedViews.formIntersection(webs.map { ObjectIdentifier($0) })
    for web in webs {
      guard let host = web.url?.host, host == "youtube.com" || host.hasSuffix(".youtube.com") else { continue }
      let id = ObjectIdentifier(web)
      if adBlockedViews.contains(id) { continue }
      adBlockedViews.insert(id)
      web.configuration.userContentController.add(list)
    }
  }

  private func removeAdRules() {
    guard let list = adRuleList else { return }
    for web in allWebViews() {
      web.configuration.userContentController.remove(list)
    }
    adBlockedViews.removeAll()
  }

  private func allWebViews() -> [WKWebView] {
    var found: [WKWebView] = []
    var seen = Set<ObjectIdentifier>()
    func walk(_ view: UIView) {
      if let web = view as? WKWebView {
        let id = ObjectIdentifier(web)
        if !seen.contains(id) {
          seen.insert(id)
          found.append(web)
        }
      }
      for child in view.subviews { walk(child) }
    }
    for scene in UIApplication.shared.connectedScenes {
      guard let windowScene = scene as? UIWindowScene else { continue }
      for window in windowScene.windows { walk(window) }
    }
    return found
  }

  // A JS-driven player is (in)active. While active, lock-screen play / pause go to JS ("onRemoteCommand").
  private func setJSPlayerActive(_ active: Bool) {
    DispatchQueue.main.async { [weak self] in
      self?.configureJSPlayer(active: active)
    }
  }

  // Lock screen / Control Center Now Playing text for a JS-driven player (the YouTube page).
  // JSON: title, artist, artworkUrl?, playing, live?, elapsed?, duration?. Main thread. Never throws: bad JSON is ignored.

  private func setJSNowPlaying(_ json: String) {
    DispatchQueue.main.async { [weak self] in
      guard let self = self,
            let data = json.data(using: .utf8),
            let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return }
      let title = ((obj["title"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      let artist = ((obj["artist"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      let live = (obj["live"] as? Bool) ?? false
      let playing = (obj["playing"] as? Bool) ?? true
      // The real speed of the page's <video>: 0 while the next song is still loading, so the lock-screen clock never runs over silence.
      let rate: Double = {
        guard let r = (obj["rate"] as? NSNumber)?.doubleValue, r.isFinite, r >= 0 else { return 1.0 }
        return min(r, 4.0)
      }()
      // The new song is really playing: the track-switch hold is no longer needed.
      if playing && rate > 0 { self.endTrackSwitch() }
      let artworkUrl = obj["artworkUrl"] as? String
      self.jsLiveStream = live
      self.jsPlaying = playing
      // A deliberate pause (lock-screen pause reaching the page) ends every keep-alive / retry at once, locked or not.
      let userPaused = !playing && ((obj["userPaused"] as? Bool) ?? false)
      if userPaused { self.cancelResumeWork(); self.endTrackSwitch() }
      if playing { self.jsWantsPlayback = true } else if self.appInForeground || userPaused { self.jsWantsPlayback = false }
      self.applyJSRemoteCommandEnables()
      let center = MPNowPlayingInfoCenter.default()
      var info: [String: Any] = center.nowPlayingInfo ?? [:]
      let previousKey = self.jsArtworkKey
      let key = "\(title)|\(artist)|\(artworkUrl ?? "")"
      let newItem = self.jsLastTitle != title
      self.jsLastTitle = title
      if newItem { info.removeValue(forKey: MPMediaItemPropertyArtwork) }  // never show the previous video's picture
      info[MPMediaItemPropertyTitle] = title.isEmpty ? "Zuvia" : title
      info[MPMediaItemPropertyArtist] = artist.isEmpty ? (live ? "Live" : "YouTube") : artist
      info[MPMediaItemPropertyAlbumTitle] = "Zuvia"
      info[MPNowPlayingInfoPropertyMediaType] = MPNowPlayingInfoMediaType.audio.rawValue
      info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = 1.0
      info[MPNowPlayingInfoPropertyPlaybackRate] = playing && !live ? rate : (playing ? 1.0 : 0.0)
      if live {
        info[MPNowPlayingInfoPropertyIsLiveStream] = true
        info.removeValue(forKey: MPMediaItemPropertyPlaybackDuration)
        info.removeValue(forKey: MPNowPlayingInfoPropertyElapsedPlaybackTime)
      } else {
        info[MPNowPlayingInfoPropertyIsLiveStream] = false
        if let elapsed = obj["elapsed"] as? Double, elapsed.isFinite, elapsed >= 0 {
          info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = elapsed
          self.jsElapsedAt = Date()
        }
        if let duration = obj["duration"] as? Double, duration.isFinite, duration > 0 {
          info[MPMediaItemPropertyPlaybackDuration] = duration
        }
      }
      center.nowPlayingInfo = info
      center.playbackState = playing ? .playing : .paused
      if previousKey != key {
        self.jsArtworkKey = key
        if let s = artworkUrl, let url = URL(string: s) {
          self.fetchJSArtwork(url, key: key)
        }
      }
    }
  }

  private func youtubeArtworkFallbacks(_ url: URL) -> [URL] {
    guard url.host?.contains("ytimg.com") == true else { return [url] }
    var urls = [url]
    for name in ["maxresdefault.jpg", "sddefault.jpg", "hqdefault.jpg"] {
      let path = ["maxresdefault.jpg", "sddefault.jpg", "hqdefault.jpg"].reduce(url.path) { acc, v in acc.replacingOccurrences(of: v, with: name) }
      if let next = URL(string: path, relativeTo: url)?.absoluteURL, !urls.contains(next) {
        urls.append(next)
      }
    }
    return urls
  }

  private func fetchJSArtwork(_ url: URL, key: String, rest: [URL]? = nil) {
    let remaining = rest ?? Array(youtubeArtworkFallbacks(url).dropFirst())
    ZuviaArtwork.fetch(url) { [weak self] image in
      guard let self = self, self.jsArtworkKey == key else { return }
      if let image = image {
        var i = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
        let square = ZuviaArtwork.square(image)
        i[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: square.size) { _ in square }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = i
        return
      }
      guard let next = remaining.first else { return }
      self.fetchJSArtwork(next, key: key, rest: Array(remaining.dropFirst()))
    }
  }

  private func setPhoneQueue(hasPrevious: Bool, hasNext: Bool) {
    DispatchQueue.main.async { [weak self] in
      self?.configurePhoneCommands(hasPrevious: hasPrevious, hasNext: hasNext)
    }
  }

  private func configureJSPlayer(active: Bool) {
    jsPlayerActive = active
    if !active {
      jsWantsPlayback = false
      cancelResumeWork()
      jsArtworkKey = nil
      jsLastTitle = nil
    }
    let center = MPRemoteCommandCenter.shared()
    if active && !jsRemoteReady {
      jsRemoteReady = true
      center.playCommand.addTarget { [weak self] _ in
        guard let self = self, self.jsPlayerActive else { return .noActionableNowPlayingItem }
        self.jsWantsPlayback = true
        self.sendEvent("onRemoteCommand", ["command": "play"])
        return .success
      }
      center.pauseCommand.addTarget { [weak self] _ in
        guard let self = self, self.jsPlayerActive else { return .noActionableNowPlayingItem }
        self.jsWantsPlayback = false
        self.cancelResumeWork()
        self.sendEvent("onRemoteCommand", ["command": "pause"])
        return .success
      }
      center.togglePlayPauseCommand.addTarget { [weak self] _ in
        guard let self = self, self.jsPlayerActive else { return .noActionableNowPlayingItem }
        let pause = self.jsWantsPlayback || self.jsPlaying
        self.jsWantsPlayback = !pause
        if pause { self.cancelResumeWork() }
        self.sendEvent("onRemoteCommand", ["command": pause ? "pause" : "play"])
        return .success
      }
      center.changePlaybackPositionCommand.addTarget { [weak self] event in
        guard let self = self, self.jsPlayerActive,
              let e = event as? MPChangePlaybackPositionCommandEvent else { return .noActionableNowPlayingItem }
        self.sendEvent("onRemoteCommand", ["command": "seek", "position": e.positionTime])
        return .success
      }
      center.skipForwardCommand.preferredIntervals = [10]
      center.skipForwardCommand.addTarget { [weak self] event in
        guard let self = self, self.jsPlayerActive else { return .noActionableNowPlayingItem }
        let step = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
        self.moveJSElapsed(by: step)
        self.sendEvent("onRemoteCommand", ["command": "seekBy", "delta": step])
        return .success
      }
      center.skipBackwardCommand.preferredIntervals = [10]
      center.skipBackwardCommand.addTarget { [weak self] event in
        guard let self = self, self.jsPlayerActive else { return .noActionableNowPlayingItem }
        let step = (event as? MPSkipIntervalCommandEvent)?.interval ?? 10
        self.moveJSElapsed(by: -step)
        self.sendEvent("onRemoteCommand", ["command": "seekBy", "delta": -step])
        return .success
      }
    }
    applyJSRemoteCommandEnables()
    if !active { MPNowPlayingInfoCenter.default().nowPlayingInfo = nil }
  }

  // Lock-screen back / forward 10 s: the timeline moves at once (clamped to 0 ... duration, same rate), before the page has even
  // seeked; the page's own report after the seek then confirms the real position.
  private var jsElapsedAt: Date?
  private func moveJSElapsed(by delta: Double) {
    guard delta.isFinite else { return }
    let center = MPNowPlayingInfoCenter.default()
    guard var info = center.nowPlayingInfo, let elapsed = info[MPNowPlayingInfoPropertyElapsedPlaybackTime] as? Double else { return }
    let rate = (info[MPNowPlayingInfoPropertyPlaybackRate] as? Double) ?? 0
    let ran = jsElapsedAt.map { max(0, Date().timeIntervalSince($0)) * rate } ?? 0
    var t = max(0, elapsed + ran + delta)
    if let duration = info[MPMediaItemPropertyPlaybackDuration] as? Double, duration > 0 { t = min(t, duration) }
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = t
    center.nowPlayingInfo = info
    jsElapsedAt = Date()
  }

  // Records the JS player's facts and refreshes the lock-screen / Control Center command enables (ZuviaRemote, one owner).
  private func applyJSRemoteCommandEnables() {
    ZuviaRemote.refresh(active: jsPlayerActive, live: jsLiveStream, hasNext: jsHasNext, hasPrevious: jsHasPrevious)
  }

  private func configurePhoneCommands(hasPrevious: Bool, hasNext: Bool) {
    let center = MPRemoteCommandCenter.shared()
    if !phoneCommandsReady {
      phoneCommandsReady = true
      center.nextTrackCommand.addTarget { [weak self] _ in
        guard let self = self, self.jsPlayerActive else { return .noActionableNowPlayingItem }
        self.holdForTrackSwitch()
        self.sendEvent("onRemoteCommand", ["command": "next"])
        return .success
      }
      center.previousTrackCommand.addTarget { [weak self] _ in
        guard let self = self, self.jsPlayerActive else { return .noActionableNowPlayingItem }
        self.holdForTrackSwitch()
        self.sendEvent("onRemoteCommand", ["command": "previous"])
        return .success
      }
    }
    jsHasPrevious = hasPrevious
    jsHasNext = hasNext
    applyJSRemoteCommandEnables()
  }
}
