Pod::Spec.new do |s|
  s.name           = 'ZuviaMedia'
  s.version        = '1.0.0'
  s.summary        = 'Zuvia YouTube background playback bridge'
  s.description    = 'Audio session, lock-screen Now Playing and remote commands, track-switch hold and YouTube ad rule list for Zuvia.'
  s.author         = 'Zuvia'
  s.homepage       = 'https://example.invalid/zuvia'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'MediaPlayer', 'WebKit', 'UIKit'
  s.source_files   = '**/*.swift'
end
