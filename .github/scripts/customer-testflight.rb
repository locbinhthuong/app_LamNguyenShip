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
  if state == 'VALID' && internal_state == 'IN_BETA_TESTING'
    break
  end
  raise "TestFlight processing timed out: #{state}/#{internal_state}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
  sleep 30
end

# Apple manages automatic internal distribution. Its IN_BETA_TESTING state is
# the confirmation; POSTing internal groups to build.betaGroups is rejected.
# Keep this verification read-only after the binary has been uploaded.
report = {
  app_id: app_id, version: version, build: build_number, build_id: build.id,
  processing_state: build.processing_state,
  internal_state: build.build_beta_detail&.internal_build_state,
  commit: ENV['GITHUB_SHA']
}
File.write('customer-testflight-result.json', JSON.pretty_generate(report))
puts "TestFlight verified: #{version} (#{build_number}), VALID / IN_BETA_TESTING."
if ENV['GITHUB_STEP_SUMMARY']
  File.open(ENV['GITHUB_STEP_SUMMARY'], 'a') do |file|
    file.puts "## Customer TestFlight\n\nVersion **#{version} (#{build_number})** confirmed by Apple: **VALID / IN_BETA_TESTING**.\n\nCommit: `#{ENV['GITHUB_SHA']}`"
  end
end
