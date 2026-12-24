// CareNet loopback-only development server. No dependencies, no CYD required.
"use strict";
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const {randomUUID}=require("node:crypto");

const port=5517;
const web=path.join(__dirname,"sd","carenet","www");
const folder=path.join(__dirname,".dev-data");
const types={ "index.html":"text/html", "ideas.html":"text/html", "app.js":"text/javascript",
  "style.css":"text/css", "FavIcon.png":"image/png" };
const allowed=new Set(["id","type","author","title","stamp","date","time","end","assigned","done","place","address","lat","lng"]);
const validId=id=>typeof id==="string" && /^[a-z0-9-]{1,64}$/i.test(id);
function valid(item){
  return item && validId(item.id) && validId(item.author) &&
    ["chat","task","appointment","availability"].includes(item.type) &&
    typeof item.title==="string" && !!item.title.trim() &&
    Object.entries(item).every(([k,v])=>allowed.has(k) &&
      (k==="done"? typeof v==="boolean":typeof v==="string"&&v.length<=500));
}
function validItems(items){
  return Array.isArray(items)&&items.every(valid)&&new Set(items.map(i=>i.id)).size===items.length;
}
function server(directory=folder){
  const file=path.join(directory,"public.json");
  return http.createServer(async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    const send=(status,text,type="text/plain")=>{
      res.writeHead(status,{"Content-Type":type});
      res.end(text);
    };
    const local=req.socket.localPort;
    if(!["localhost","127.0.0.1"].some(host=>req.headers.host===host+":"+local))
      return send(403,"Loopback only");
    const route=req.url.split("?")[0];
    if(route!=="/api/dev/public"){
      const name=route==="/"?"index.html":route.slice(1);
      if(req.method!=="GET"||!Object.hasOwn(types,name))return send(404,"Not found");
      try{return send(200,fs.readFileSync(path.join(web,name)),types[name]);}
      catch{return send(500,"Could not load page");}
    }
    const origin=req.headers.origin;
    if(origin){
      if(!["http://localhost:5500","http://127.0.0.1:5500","http://[::1]:5500",
        "http://"+req.headers.host].includes(origin))return send(403,"Unknown site");
      res.setHeader("Access-Control-Allow-Origin",origin);
      res.setHeader("Vary","Origin");
    }
    if(req.method==="OPTIONS"){
      res.setHeader("Access-Control-Allow-Methods","GET, PUT");
      res.setHeader("Access-Control-Allow-Headers","Content-Type, X-CareNet-Dev");
      return send(204,"");
    }
    if(!["GET","PUT"].includes(req.method)||req.headers["x-carenet-dev"]!=="1")
      return send(403,"Use CareNet development mode");
    let update;
    if(req.method==="PUT"){
      try{
        const chunks=[];
        let size=0;
        for await(const chunk of req){
          size+=chunk.length;
          if(size>2*1024*1024)return send(413,"Data exceeds 2 MiB");
          chunks.push(chunk);
        }
        update=JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if(!Number.isSafeInteger(update?.version)||!validItems(update.items))return send(400,"Invalid shared records");
      }catch{return send(400,"Invalid JSON");}
    }
    // No await between the revision check and rename. Writes from this process cannot interleave.
    try{
      let state={version:0,items:[]};
      if(fs.existsSync(file)){
        state=JSON.parse(fs.readFileSync(file,"utf8"));
        if(!Number.isSafeInteger(state.version)||state.version<1||!validItems(state.items))
          throw Error("Invalid public.json");
      }
      if(update){
        if(update.version!==state.version)return send(409,"Refresh and retry");
        state={version:state.version+1,items:update.items};
        fs.mkdirSync(directory,{recursive:true});
        const tmp=file+"."+randomUUID()+".tmp";
        fs.writeFileSync(tmp,JSON.stringify(state,null,2)+"\n",{flag:"wx",mode:0o600,flush:true});
        fs.renameSync(tmp,file);
      }
      return send(200,JSON.stringify(state),"application/json");
    }catch(error){
      console.error(error.message);
      return send(500,"Cannot read or save public.json. Check the development server.");
    }
  });
}
if(require.main===module){
  server().listen(port,"127.0.0.1",()=>{
    console.log("CareNet JSON service ready at http://127.0.0.1:"+port);
    console.log("Keep using http://localhost:5500/ with Five Server. Otherwise open http://localhost:"+port+"/");
    console.log("Shared records: "+path.join(folder,"public.json"));
  });
}
module.exports={server};

