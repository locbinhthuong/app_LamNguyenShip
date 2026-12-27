require 'json'
require 'fastlane_core'
require 'pilot'
require 'spaceship'

# Keep retries on the same build: an upload can succeed before Apple finishes
# processing. Re-running CI must resume that build, not upload a duplicate.
app_id = '6764319400'
bundle_id = 'vn.lamnguyenship.customer'
ipa = ENV.fetch('IPA_PATH')
key_path = ENV.fetch('API_KEY_PATH')
version = FastlaneCore::IpaFileAnalyser.fetch_app_version(ipa)
build_number = FastlaneCore::IpaFileAnalyser.fetch_app_build(ipa)
raise 'Unexpected app bundle' unless FastlaneCore::IpaFileAnalyser.fetch_app_identifier(ipa) == bundle_id
expected_version = JSON.parse(File.read('frontend/package.json')).fetch('version')
raise 'IPA version differs from package version' unless version == expected_version

Spaceship::ConnectAPI.token = Spaceship::ConnectAPI::Token.from(filepath: key_path)
find_build = lambda do
  Spaceship::ConnectAPI::Build.all(app_id: app_id, version: version,
                                  build_number: build_number, platform: 'IOS', limit: 1).first
end
build = find_build.call
if build
  puts "Resuming existing TestFlight build #{version} (#{build_number})."
else
  options = FastlaneCore::Configuration.create(Pilot::Options.available_options, {
    api_key_path: key_path, ipa: ipa, apple_id: app_id,
    app_identifier: bundle_id, app_platform: 'ios',
    skip_waiting_for_build_processing: true,
    distribute_external: false
  })
  Pilot::BuildManager.new.upload(options)
end

deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 1800
loop do
  build = find_build.call
  state = build&.processing_state || 'WAITING_FOR_APPLE'
  internal_state = build&.build_beta_detail&.internal_build_state
  puts "TestFlight #{version} (#{build_number}): #{state}; internal=#{internal_state || 'pending'}"
  raise "Apple rejected build: #{state}" if %w[FAILED INVALID].include?(state)
  raise 'Build has expired' if build&.expired
  if state == 'VALID' && %w[READY_FOR_BETA_TESTING IN_BETA_TESTING].include?(internal_state)
    break
  end
  raise "TestFlight processing timed out: #{state}/#{internal_state}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
  sleep 30
end

# Use the app's existing internal tester groups; never create testers or submit
# a public App Store release as part of a TestFlight build.
app = Spaceship::ConnectAPI::App.get(app_id: app_id)
groups = app.get_beta_groups.select(&:is_internal_group)
raise 'Build processed but the app has no internal TestFlight group' if groups.empty?
build.add_beta_groups(beta_groups: groups)
build = Spaceship::ConnectAPI::Build.get(build_id: build.id)
report = {
  app_id: app_id, version: version, build: build_number, build_id: build.id,
  processing_state: build.processing_state,
  internal_state: build.build_beta_detail&.internal_build_state,
  internal_group_count: groups.length, commit: ENV['GITHUB_SHA']
}
File.write('customer-testflight-result.json', JSON.pretty_generate(report))
puts "TestFlight verified: #{version} (#{build_number}), #{groups.length} existing internal group(s)."
if ENV['GITHUB_STEP_SUMMARY']
  File.open(ENV['GITHUB_STEP_SUMMARY'], 'a') do |file|
    file.puts "## Customer TestFlight\n\nVersion **#{version} (#{build_number})** processed by Apple and assigned to #{groups.length} existing internal testing group(s).\n\nCommit: `#{ENV['GITHUB_SHA']}`"
  end
end
