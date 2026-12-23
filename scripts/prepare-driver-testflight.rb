require 'json'
require 'base64'
require 'spaceship'

project_path = 'driver-app/ios/App/App.xcodeproj/project.pbxproj'
project = File.read(project_path)
version = JSON.parse(File.read('driver-app/package.json')).fetch('version')
versions = project.scan(/MARKETING_VERSION = ([^;]+);/).flatten.uniq
builds = project.scan(/CURRENT_PROJECT_VERSION = (\d+);/).flatten.uniq
abort 'Package and iOS project versions disagree' unless versions == [version] && builds.length == 1

secret = ENV.fetch('APP_STORE_CONNECT_API_KEY_P8_BASE64')
key = secret.include?('BEGIN PRIVATE KEY') ? secret : Base64.decode64(secret)
key_id = ENV.fetch('APP_STORE_CONNECT_API_KEY_KEY_ID')
issuer = ENV.fetch('APP_STORE_CONNECT_API_KEY_ISSUER_ID')
Spaceship::ConnectAPI.token = Spaceship::ConnectAPI::Token.create(key_id: key_id, issuer_id: issuer, key: key)
app = Spaceship::ConnectAPI::App.find('vn.lamnguyenship.driver')
abort 'Driver app not found in App Store Connect' unless app
remote = Spaceship::ConnectAPI::Build.all(app_id: app.id, sort: '-uploadedDate', limit: 200)
latest = remote.map { |build| build.version.to_i }.max || 0
number = [builds.first.to_i, latest + 1].max
project.gsub!(/CURRENT_PROJECT_VERSION = \d+;/, "CURRENT_PROJECT_VERSION = #{number};")
File.write(project_path, project)

key_path = File.join(ENV.fetch('RUNNER_TEMP'), 'driver-asc-api-key.json')
File.write(key_path, JSON.generate(key_id: key_id, issuer_id: issuer, key: key, in_house: false), perm: 0600)
File.open(ENV.fetch('GITHUB_ENV'), 'a') do |file|
  file.puts "DRIVER_ASC_KEY_PATH=#{key_path}"
  file.puts "DRIVER_IOS_VERSION=#{version}"
  file.puts "DRIVER_IOS_BUILD=#{number}"
end
puts "App Store Connect latest build: #{latest}; preparing #{version} (#{number})"
File.open(ENV.fetch('GITHUB_STEP_SUMMARY'), 'a') { |file| file.puts "Driver TestFlight: **#{version} (#{number})**. Latest observed Apple build: #{latest}." }
