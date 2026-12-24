#pragma once

// The HTTPS server dispatches handlers on a single worker. Never serve the data directory.
constexpr char dbPath[] = "/carenet/house.json";
constexpr char backupPath[] = "/carenet/house.bak";
constexpr char tempPath[] = "/carenet/house.tmp";
constexpr size_t maxHouse = 10240;
constexpr size_t maxStored = maxHouse + 12*320; // reserve authentication metadata separately

String hexText(const uint8_t* bytes, size_t count) {
  String result;
  result.reserve(count * 2);
  for (size_t i = 0; i < count; i++) {
    char pair[3];
    snprintf(pair, sizeof pair, "%02x", bytes[i]);
    result += pair;
  }
  return result;
}

String keyDigest(const String& key) {
  uint8_t digest[32];
  if (mbedtls_sha256((const unsigned char*)key.c_str(), key.length(), digest, 0)) return "";
  return hexText(digest, sizeof digest);
}

bool loadHouse(JsonDocument& db) {
  if (!SD.exists(dbPath)) {
    if (SD.exists(backupPath)) {
      if (!SD.rename(backupPath, dbPath)) return false;
    } else {
      if (SD.exists(tempPath)) return false;
      db["rev"] = 0;
      JsonObject owner = db["users"].to<JsonArray>().add<JsonObject>();
      owner["id"] = "admin";
      owner["name"] = "Coordinator";
      db["items"].to<JsonArray>();
      return !db.overflowed();
    }
  }
  File f = SD.open(dbPath, FILE_READ);
  return f && f.size() <= maxStored && !deserializeJson(db, f) &&
    db["users"].is<JsonArray>() && db["users"][0]["id"] == "admin" &&
    db["items"].is<JsonArray>() && db["rev"].is<unsigned>();
}

bool saveHouse(JsonDocument& db) {
  size_t authBytes=0;
  for (JsonObject user:db["users"].as<JsonArray>()) {
    for (const char* name:{"hash","salt","session","previous"}) {
      if (!user[name].isNull()) authBytes+=strlen(name)+measureJson(user[name])+4;
    }
  }
  if (db.overflowed() || measureJson(db)>maxStored || measureJson(db)>maxHouse+authBytes) return false;
  File f = SD.open(tempPath, FILE_WRITE);
  if (!f) return false;
  size_t written = serializeJson(db, f);
  f.flush();
  bool ok = !f.getWriteError() && written == measureJson(db) && f.size() == written;
  f.close();
  if (!ok) { SD.remove(tempPath); return false; }
  if (SD.exists(dbPath)) {
    if (SD.exists(backupPath) && !SD.remove(backupPath)) return false;
    if (!SD.rename(dbPath, backupPath)) return false;
  }
  if (SD.rename(tempPath, dbPath)) return true;
  if (SD.exists(backupPath)) SD.rename(backupPath, dbPath);
  return false;
}

esp_err_t reply(httpd_req_t* req, const char* status, const char* message) {
  httpd_resp_set_status(req, status);
  httpd_resp_set_type(req, "text/plain; charset=utf-8");
  return httpd_resp_send(req, message, HTTPD_RESP_USE_STRLEN);
}

int locate(JsonArray list, const String& id) {
  int i = 0;
  for (JsonObject row : list) {
    if (row["id"] == id) return i;
    i++;
  }
  return -1;
}

bool fields(JsonObject dest, JsonObject src, const char* field, size_t limit, bool required=false) {
  if (!src[field].is<const char*>()) return !required && src[field].isNull();
  JsonString value = src[field].as<JsonString>();
  if (value.size() > limit || (required && !value.size()) || strlen(value.c_str()) != value.size()) return false;
  dest[field] = src[field];
  return true;
}

bool placeFields(JsonObject dest, JsonObject src) {
  return fields(dest,src,"place",150) && fields(dest,src,"address",200) &&
         fields(dest,src,"lat",20) && fields(dest,src,"lng",20);
}

// Keys bootstrap accounts. Changed passwords use a per-account Web Crypto PBKDF2 proof.
// The SD card holds a digest of that proof and digests of two random device tokens.
String sessionToken(httpd_req_t* req) {
  char header[768]={};
  if (httpd_req_get_hdr_value_str(req,"Cookie",header,sizeof header)!=ESP_OK) return "";
  String cookies=String("; ")+header;
  const String prefix="; __Host-carenet=";
  int start=cookies.indexOf(prefix);
  if (start<0) return "";
  start+=prefix.length();
  String token=cookies.substring(start,cookies.indexOf(';',start));
  return token.length()==32 ? keyDigest(token) : String("");
}

bool validProof(JsonObject user, const String& proof) {
  if (!proof.length()) return false;
  if (user["id"]=="admin" && user["hash"].isNull() && user["salt"].isNull())
    return proof==config.adminPassword;
  String hash=keyDigest(proof);
  return hash.length()==64 && user["hash"]==hash;
}

esp_err_t household(httpd_req_t* req) {
  // A cross-site HTML form cannot provide this header. No CORS origins are allowed.
  char marker[4]={};
  if (httpd_req_get_hdr_value_str(req,"X-CareNet",marker,sizeof marker)!=ESP_OK || strcmp(marker,"1"))
    return reply(req,"403 Forbidden","Refresh the CareNet web files.");
  if (!req->content_len || req->content_len > 2048) return reply(req,"413 Payload Too Large","Shorten this entry.");
  String body;
  body.reserve(req->content_len);
  char chunk[256];
  while (body.length() < req->content_len) {
    int n = httpd_req_recv(req,chunk,min(sizeof chunk,req->content_len-body.length()));
    if (n <= 0) return ESP_FAIL;
    body.concat(chunk,n);
  }
  JsonDocument input, db;
  if (deserializeJson(input,body) || !input.is<JsonObject>()) return reply(req,"400 Bad Request","Invalid request.");
  if (!loadHouse(db)) return reply(req,"503 Service Unavailable","Cannot read the household file. Check the SD card.");
  JsonArray users = db["users"], items = db["items"];
  String op = input["op"] | "";
  String id = input["id"] | "";
  JsonObject data = input["data"].as<JsonObject>();
  if (op=="salt") {
    int index=locate(users,id);
    String salt=index<0 ? "" : (users[index]["salt"] | "");
    return reply(req,"200 OK",salt.c_str());
  }
  const bool login=op=="login", change=op=="password", logout=op=="logout";
  int who=-1;
  String token=sessionToken(req);
  if (login) {
    String proof=data["proof"] | "";
    for (size_t i=0;i<users.size();++i) {
      JsonObject user=users[i];
      if (id.length() && user["id"]!=id) continue;
      if (!user["salt"].isNull() && !id.length()) continue;
      if (validProof(user,proof)) { who=i; break; }
    }
    if (who<0) {
      delay(300);
      return reply(req,"401 Unauthorized","Check the account ID and password or access key.");
    }
  } else if (token.length()==64) {
    for (size_t i=0;i<users.size();++i) {
      if (users[i]["session"]==token || users[i]["previous"]==token) { who=i; break; }
    }
  }
  if (who<0) return reply(req,"401 Unauthorized","Please sign in again.");
  const bool admin=who==0;
  JsonObject account=users[who];
  String me=account["id"].as<String>();
  // A tab left open under a different account must not apply its actions to this one.
  if (!login && input["as"].is<const char*>() && input["as"]!=me)
    return reply(req,"401 Unauthorized","The signed-in account changed. Reload CareNet.");
  String cookie;
  if (login || change || logout) {
    if (logout) {
      if (account["session"]==token) account.remove("session");
      else account.remove("previous");
      cookie="__Host-carenet=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0";
    } else {
      if (change) {
        String salt=data["salt"] | "";
        String proof=data["next"] | "";
        if (!validProof(account,data["current"] | ""))
          return reply(req,"403 Forbidden","Current password or access key is incorrect.");
        if (salt.length()!=32 || proof.length()!=64 ||
            strspn(salt.c_str(),"0123456789abcdef")!=32 ||
            strspn(proof.c_str(),"0123456789abcdef")!=64)
          return reply(req,"400 Bad Request","Invalid password format.");
        String digest=keyDigest(proof);
        if (digest.length()!=64) return ESP_FAIL;
        account["hash"]=digest;
        account["salt"]=salt;
        account.remove("previous");
      } else if (!account["session"].isNull() && account["session"]!=token) {
        account["previous"]=account["session"].as<String>();
      }
      uint8_t random[16];
      esp_fill_random(random,sizeof random);
      String value=hexText(random,sizeof random);
      String digest=keyDigest(value);
      if (value.length()!=32 || digest.length()!=64) return ESP_FAIL;
      account["session"]=digest;
      cookie="__Host-carenet="+value+"; Path=/; Secure; HttpOnly; SameSite=Strict";
      if (data["remember"]==true) cookie+="; Max-Age=15552000";
    }
    if (!saveHouse(db)) return reply(req,"507 Insufficient Storage","Could not save the session. Check SD storage.");
    httpd_resp_set_hdr(req,"Set-Cookie",cookie.c_str());
    if (logout) return reply(req,"200 OK","Signed out");
    op="read";
  }
  // Older board entries were public announcements. Keep them in household chat.
  for (JsonObject item:items) {
    if (item["type"]=="board" && item["recipient"].isNull()) item["type"]="chat";
  }
  String issued;
  auto invalid = [&]() { return reply(req,"400 Bad Request","Check the required fields and entry length."); };
  auto denied = [&]() { return reply(req,"403 Forbidden","You do not have permission for this change."); };
  if (op!="read") {
    if (!input["rev"].is<unsigned>() || input["rev"]!=db["rev"].as<unsigned>())
      return reply(req,"409 Conflict","Another person made a change. Review and try again.");
    unsigned next = db["rev"].as<unsigned>()+1;
    if (op=="patient") {
      if (!admin) return denied();
      if (!id.length() || locate(users,id)<0) return invalid();
      db["patientId"]=id;
    } else if (op=="invite" || op=="revoke" || op=="rotate") {
      if (!admin) return denied();
      int index = locate(users,id);
      if (op=="invite") {
        if (users.size()>=12) return reply(req,"409 Conflict","This household already has 12 members.");
        JsonObject member = users.add<JsonObject>();
        if (!fields(member,data,"name",64,true)) return invalid();
        member["id"] = String("u")+next;
        if (data["patient"]==true) db["patientId"]=member["id"].as<String>();
        index=users.size()-1;
      }
      if (index<=0) return denied();
      if (op=="revoke") {
        if (db["patientId"]==id) db.remove("patientId");
        for (JsonObject item:items) {
          if (item["assigned"]==id) item.remove("assigned");
        }
        for (int i=int(items.size())-1;i>=0;i--)
          if (items[i]["type"]=="availability" && items[i]["author"]==id) items.remove(i);
        users.remove(index);
      } else {
        uint8_t bytes[16];
        esp_fill_random(bytes,sizeof bytes);
        issued=hexText(bytes,sizeof bytes);
        String hash=keyDigest(issued);
        if (hash.length()!=64) return invalid();
        users[index].remove("salt");
        users[index].remove("session");
        users[index].remove("previous");
        users[index]["hash"]=hash;
      }
    } else if (op=="profile" || op=="editProfile") {
      int target = who;
      if (op=="editProfile") {
        if (!admin) return denied();
        target = locate(users,id);
        if (target<0) return invalid();
      } else if (id.length() && id!=me) return denied();
      JsonObject user = users[target];
      if (!data["patient"].isNull()) {
        if (!admin) return denied();
        if (!data["patient"].is<bool>()) return invalid();
        String targetId=user["id"].as<String>();
        if (data["patient"].as<bool>()) db["patientId"]=targetId;
        else if (db["patientId"]==targetId) db.remove("patientId");
      }
      if (!fields(user,data,"name",64,true) || !fields(user,data,"phone",40) ||
          !fields(user,data,"email",120) || !placeFields(user,data)) return invalid();
    } else {
      int index = locate(items,id);
      if (op=="toggle") {
        if (index<0 || items[index]["type"]!="task") return invalid();
        items[index]["done"]=!items[index]["done"].as<bool>();
      } else if (op=="remove") {
        if (index<0) return denied();
        if (items[index]["type"]=="board") {
          if (items[index]["author"]!=me && items[index]["recipient"]!=me) return denied();
        } else if (!admin && items[index]["author"]!=me) return denied();
        items.remove(index);
      } else if (op=="direct") {
        // Separate operation so older firmware cannot turn a private message into a public post.
        String recipient=data["recipient"] | "";
        if (id.length() || recipient==me || !recipient.length() || locate(users,recipient)<0) return invalid();
        JsonObject message=items.add<JsonObject>();
        message["id"]=String("i")+next;
        message["type"]="board";
        message["author"]=me;
        message["recipient"]=recipient;
        if (!fields(message,data,"title",1800,true) || !fields(message,data,"stamp",32,true)) return invalid();
      } else if (op=="save") {
        String type = data["type"] | "";
        if (type!="task" && type!="appointment" && type!="availability" && type!="chat") return invalid();
        if (id.length() && (index<0 || items[index]["type"]!=type || (!admin && items[index]["author"]!=me))) return denied();
        JsonObject item = index<0 ? items.add<JsonObject>() : items[index].as<JsonObject>();
        if (index<0) {
          item["id"]=String("i")+next;
          item["author"]=me;
          item["type"]=type;
        }
        if (!fields(item,data,"title",480,true) || !fields(item,data,"stamp",32)) return invalid();
        if (type=="appointment" || type=="availability" || type=="task") {
          if (!fields(item,data,"date",10,type!="task") || !fields(item,data,"time",5,type!="task") ||
              !fields(item,data,"end",5,type=="availability")) return invalid();
          if (type=="availability" && item["end"].as<String>()<=item["time"].as<String>()) return invalid();
          if (type=="appointment" && !placeFields(item,data)) return invalid();
          if (type!="availability") {
            String assigned=data["assigned"] | "";
            if (assigned.length() && locate(users,assigned)<0) return invalid();
            item["assigned"]=assigned;
          }
        }
      } else return invalid();
    }
    db["rev"]=next;
    if (!saveHouse(db)) return reply(req,"507 Insufficient Storage","Save failed. Check SD storage or remove older entries.");
  }
  // Filter only the outgoing response, after persisting the complete household.
  for (int i=int(items.size())-1;i>=0;i--) {
    JsonObject item=items[i];
    if (item["type"]=="board" && item["author"]!=me && item["recipient"]!=me) items.remove(i);
  }
  for (JsonObject user:users) {
    user.remove("hash");
    user.remove("salt");
    user.remove("session");
    user.remove("previous");
  }
  db["me"]=me;
  if (issued.length()) db["issued"]=issued;
  if (db.overflowed()) return reply(req,"503 Service Unavailable","Memory low.");
  httpd_resp_set_type(req,"application/json");
  String output;
  if (!output.reserve(measureJson(db)+1)) return reply(req,"503 Service Unavailable","Memory low.");
  serializeJson(db,output);
  return httpd_resp_send(req,output.c_str(),output.length());
}

esp_err_t requestHandler(httpd_req_t* req) {
  httpd_resp_set_hdr(req,"Cache-Control","no-store");
  httpd_resp_set_hdr(req,"X-Content-Type-Options","nosniff");
  httpd_resp_set_hdr(req,"Referrer-Policy","no-referrer");
  httpd_resp_set_hdr(req,"Content-Security-Policy","default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  String path=req->uri;
  if (req->method==HTTP_POST && path=="/api") return household(req);
  if (path=="/") path="/index.html";
  if (req->method!=HTTP_GET || (path!="/index.html" && path!="/ideas.html" && path!="/app.js" && path!="/style.css" && path!="/FavIcon.png"))
    return reply(req,"404 Not Found","Not found");
  File file=SD.open(String(webRoot)+path,FILE_READ);
  if (!file) return reply(req,"503 Service Unavailable","Missing web files");
  httpd_resp_set_type(req,path=="/FavIcon.png"?"image/png":
                          path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/html; charset=utf-8");
  char buffer[1024];
  while (file.available()) {
    int count=file.read((uint8_t*)buffer,sizeof buffer);
    if (count<=0 || httpd_resp_send_chunk(req,buffer,count)!=ESP_OK) return ESP_FAIL;
  }
  return httpd_resp_send_chunk(req,nullptr,0);
}
