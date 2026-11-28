import MediaPlayer
import UIKit

// Lock-screen / Control Center command enables. The YouTube page is the only player, so this is the single owner of
// `isEnabled`: Next / Previous follow the queue, play / pause always work while a page player is active, and back / forward
// 10 s (plus the scrubber) show for anything seekable (a YouTube live stream is not).
// Never flip these off the main thread.
enum ZuviaRemote {
  static func refresh(active: Bool, live: Bool, hasNext: Bool, hasPrevious: Bool) {
    let apply = {
      let c = MPRemoteCommandCenter.shared()
      c.playCommand.isEnabled = active
      c.pauseCommand.isEnabled = active
      c.togglePlayPauseCommand.isEnabled = active
      c.nextTrackCommand.isEnabled = active && hasNext
      c.previousTrackCommand.isEnabled = active && hasPrevious
      let seek = active && !live
      c.changePlaybackPositionCommand.isEnabled = seek
      c.skipForwardCommand.isEnabled = seek
      c.skipBackwardCommand.isEnabled = seek
      c.changeShuffleModeCommand.isEnabled = false
      c.changeRepeatModeCommand.isEnabled = false
    }
    if Thread.isMainThread { apply() } else { DispatchQueue.main.async(execute: apply) }
  }
}

// Now Playing artwork (the YouTube thumbnail): cached, size-limited, time-limited, https only. A failed or missing image
// leaves the lock screen without a picture; nothing here can throw or crash.
enum ZuviaArtwork {
  private static let cache: NSCache<NSString, UIImage> = {
    let c = NSCache<NSString, UIImage>()
    c.countLimit = 40
    return c
  }()

  // `completion` always runs on the main thread, with nil when the image could not be loaded.
  static func fetch(_ url: URL, completion: @escaping (UIImage?) -> Void) {
    guard url.scheme?.lowercased() == "https" else { DispatchQueue.main.async { completion(nil) }; return }
    let key = url.absoluteString as NSString
    if let hit = cache.object(forKey: key) { DispatchQueue.main.async { completion(hit) }; return }
    var request = URLRequest(url: url)
    request.timeoutInterval = 8
    URLSession.shared.dataTask(with: request) { data, response, _ in
      var image: UIImage?
      let okStatus = (response as? HTTPURLResponse).map { (200..<300).contains($0.statusCode) } ?? true
      if okStatus, let data = data, data.count > 0, data.count < 4_000_000 { image = UIImage(data: data) }
      if let image = image, image.size.width > 0, image.size.height > 0 {
        cache.setObject(image, forKey: key)
      } else {
        image = nil
      }
      DispatchQueue.main.async { completion(image) }
    }.resume()
  }

  // A 640 pt square on Zuvia black: the 16:9 thumbnail is aspect-filled (centre crop), softly rounded, hairline edge.
  static func square(_ image: UIImage) -> UIImage {
    let side: CGFloat = 640
    guard image.size.width > 0, image.size.height > 0 else { return image }
    let format = UIGraphicsImageRendererFormat.default()
    format.opaque = false
    let renderer = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format)
    return renderer.image { _ in
      let rect = CGRect(x: 0, y: 0, width: side, height: side)
      let clip = UIBezierPath(roundedRect: rect, cornerRadius: side * 0.05)
      UIColor.black.setFill()
      clip.fill()
      clip.addClip()
      let scale = max(side / image.size.width, side / image.size.height)
      let w = image.size.width * scale
      let h = image.size.height * scale
      image.draw(in: CGRect(x: rect.midX - w / 2, y: rect.midY - h / 2, width: w, height: h))
      UIColor(white: 1, alpha: 0.10).setStroke()
      let edge = UIBezierPath(roundedRect: rect.insetBy(dx: 0.5, dy: 0.5), cornerRadius: side * 0.05)
      edge.lineWidth = 1
      edge.stroke()
    }
  }
}
