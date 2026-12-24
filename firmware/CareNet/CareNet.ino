#include <WiFi.h>
#include <ESPmDNS.h>
#include <NetBIOS.h>
#include <SD.h>
#include <TFT_eSPI.h>
#include <esp_https_server.h>
#include <mbedtls/base64.h>
#include "configuration.h"
#include <mbedtls/sha256.h>
#include <esp_random.h>
constexpr uint8_t sdChipSelectPin = 5;
constexpr uint8_t backlightPin = 21;
constexpr uint16_t serverPort = 443;
constexpr uint32_t wifiTimeoutMs = 20000;
constexpr size_t maxPemBytes = 8192;
constexpr char configPath[] = "/config.json";
constexpr char webRoot[] = "/carenet/www";
constexpr char certificatePath[] = "/carenet/tls/server.crt";
constexpr char privateKeyPath[] = "/carenet/tls/server.key";

httpd_handle_t httpsServer = nullptr;
TFT_eSPI display;
care::Configuration config;
String statusLines[6];
IPAddress activeAddress;
char* certificatePem = nullptr;
char* privateKeyPem = nullptr;
bool serverStarted = false;
bool mdnsReady = false;
bool netbiosReady = false;

void drawStatus() {
  display.fillScreen(TFT_BLACK);
  display.setTextColor(TFT_CYAN, TFT_BLACK);
  display.setTextSize(2);
  display.setCursor(8, 5);
  display.print("CareNet HTTPS");
  display.setTextSize(1);
  display.setTextColor(TFT_WHITE, TFT_BLACK);
  display.setCursor(8, 36);
  display.print("IP: " + activeAddress.toString());
  display.setCursor(8, 52);
  display.print("Host: ");
  display.print(config.hostname);
  display.setCursor(8, 68);
  display.print("Network: ");
  display.print("Household Wi-Fi");
  for (uint8_t i = 0; i < 6; ++i) {
    display.setCursor(8, 98 + i * 20);
    display.print(statusLines[i]);
  }
}

void logEvent(const String& message) {
  Serial.println(message);
  for (uint8_t i = 1; i < 6; ++i) statusLines[i - 1] = statusLines[i];
  statusLines[5] = message.substring(0, 48);
  drawStatus();
}

void haltStartup(const String& message) {
  logEvent(message);
  logEvent("Fix setup and restart device");
  while (true) delay(1000);
}

bool loadConfiguration() {
  File file = SD.open(configPath, FILE_READ);
  if (!file || file.isDirectory()) {
    if (file) file.close();
    logEvent("Missing /config.json");
    return false;
  }
  if (file.size() == 0 || file.size() > care::maxConfigBytes) {
    file.close();
    logEvent("Config must be 1-4096 bytes");
    return false;
  }
  JsonDocument document;
  const DeserializationError error = deserializeJson(document, file);
  file.close();
  if (error) {
    logEvent("Invalid config JSON: " + String(error.c_str()));
    return false;
  }
  const char* validationError = care::parseConfiguration(document.as<JsonVariantConst>(), config);
  if (validationError) {
    logEvent(validationError);
    return false;
  }
  logEvent("Configuration loaded");
  return true;
}

bool loadPemFile(const char* path, char*& output) {
  File file = SD.open(path, FILE_READ);
  if (!file || file.isDirectory()) {
    if (file) file.close();
    logEvent("Missing TLS certificate or key");
    return false;
  }
  const size_t size = file.size();
  if (size == 0 || size > maxPemBytes) {
    file.close();
    logEvent("TLS PEM must be 1-8192 bytes");
    return false;
  }
  char* pem = static_cast<char*>(malloc(size + 1));
  if (!pem) {
    file.close();
    logEvent("Not enough memory for TLS PEM");
    return false;
  }
  const size_t received = file.readBytes(pem, size);
  file.close();
  if (received != size) {
    free(pem);
    logEvent("TLS PEM read failed");
    return false;
  }
  pem[size] = '\0';
  output = pem;
  return true;
}

#include "api.h"

bool startHttpsServer() {
  httpd_ssl_config_t tlsConfig = HTTPD_SSL_CONFIG_DEFAULT();
  tlsConfig.httpd.stack_size = 12288;
  tlsConfig.httpd.max_open_sockets = 3;
  tlsConfig.httpd.lru_purge_enable = true;
  tlsConfig.httpd.server_port = serverPort;
  tlsConfig.httpd.uri_match_fn = httpd_uri_match_wildcard;
  tlsConfig.servercert = reinterpret_cast<const uint8_t*>(certificatePem);
  tlsConfig.servercert_len = strlen(certificatePem) + 1;
  tlsConfig.prvtkey_pem = reinterpret_cast<const uint8_t*>(privateKeyPem);
  tlsConfig.prvtkey_len = strlen(privateKeyPem) + 1;
  esp_err_t result = httpd_ssl_start(&httpsServer, &tlsConfig);
  if (result != ESP_OK) {
    logEvent("HTTPS start failed: " + String(esp_err_to_name(result)));
    return false;
  }
  httpd_uri_t allRequests = {};
  allRequests.uri = "/*";
  allRequests.handler = requestHandler;
  const httpd_method_t methods[] = {HTTP_GET, HTTP_POST};
  for (const httpd_method_t method : methods) {
    allRequests.method = method;
    result = httpd_register_uri_handler(httpsServer, &allRequests);
    if (result != ESP_OK) {
      httpd_ssl_stop(httpsServer);
      httpsServer = nullptr;
      logEvent("HTTPS route setup failed");
      return false;
    }
  }
  serverStarted = true;
  return true;
}

void stopHttpsServer() {
  if (httpsServer) httpd_ssl_stop(httpsServer);
  httpsServer = nullptr;
  serverStarted = false;
}

void stopNetworkNames() {
  MDNS.end();
  if (netbiosReady) NBNS.end();
  mdnsReady = false;
  netbiosReady = false;
}

void startNetworkNames() {
  if (!MDNS.begin(config.hostname)) {
    MDNS.end();
    logEvent("mDNS failed; use IP address");
  } else if (!MDNS.addService("https", "tcp", serverPort)) {
    MDNS.end();
    logEvent("mDNS service failed; use IP");
  } else {
    mdnsReady = true;
    logEvent("Open https://" + String(config.hostname) + ".local/");
  }
  netbiosReady = NBNS.begin(config.hostname);
  if (!netbiosReady) logEvent("NetBIOS failed; use IP address");
}

void setup() {
  Serial.begin(115200);
  pinMode(backlightPin, OUTPUT);
  digitalWrite(backlightPin, HIGH);
  display.init();
  display.setRotation(1);
  logEvent("Starting HTTPS firmware");
  if (!SD.begin(sdChipSelectPin)) haltStartup("SD card mount failed");
  if (!loadConfiguration()) haltStartup("Configuration rejected");
  if (!SD.exists("/carenet") && !SD.mkdir("/carenet")) {
    haltStartup("Web root parent creation failed");
  }
  if (!SD.exists(webRoot) && !SD.mkdir(webRoot)) haltStartup("Web root creation failed");
  if (!SD.exists(webRoot)) haltStartup("Web root is not a directory");
  if (!loadPemFile(certificatePath, certificatePem) || !loadPemFile(privateKeyPath, privateKeyPem)) {
    haltStartup("TLS certificate/key setup failed");
  }
  if (!WiFi.setHostname(config.hostname)) haltStartup("Wi-Fi hostname setup failed");
  if (!WiFi.mode(WIFI_STA)) haltStartup("Wi-Fi station startup failed");
  if (!WiFi.setAutoReconnect(true)) haltStartup("Wi-Fi auto-reconnect failed");
  WiFi.begin(config.ssid, config.wifiPassword);
  const uint32_t started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < wifiTimeoutMs) delay(100);
  if (WiFi.status() != WL_CONNECTED || WiFi.localIP() == IPAddress(0, 0, 0, 0)) {
    haltStartup("Wi-Fi failed; check router/config");
  }
  activeAddress = WiFi.localIP();
  if (!startHttpsServer()) haltStartup("HTTPS server startup failed");
  logEvent("Open https://" + activeAddress.toString());
  startNetworkNames();
}

void loop() {
  const IPAddress address = WiFi.status() == WL_CONNECTED ? WiFi.localIP() : IPAddress(0, 0, 0, 0);
  if (address != activeAddress) {
    stopNetworkNames();
    stopHttpsServer();
    activeAddress = address;
    if (address == IPAddress(0, 0, 0, 0)) {
      logEvent("Wi-Fi lost; waiting for reconnect");
    } else {
      if (!startHttpsServer()) logEvent("HTTPS restart failed");
      else logEvent("Reconnected: " + address.toString());
      startNetworkNames();
    }
  }
  delay(2);
}


