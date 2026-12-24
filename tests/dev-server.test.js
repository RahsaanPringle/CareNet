"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {once}=require("node:events");
const {server}=require("../dev-server.js");

test("public JSON survives restart and rejects stale or private writes",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"care-test-"));
  const file=path.join(dir,"public.json");
  let svc,base;
  async function start(){
    svc=server(dir).listen(0,"127.0.0.1");
    await once(svc,"listening");
    base="http://127.0.0.1:"+svc.address().port;
  }
  async function close(){
    await new Promise(resolve=>svc.close(resolve));
  }
  t.after(async()=>{
    if(svc?.listening)await close();
    if(fs.existsSync(file))fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  await start();
  const request=(data,origin="http://localhost:5500")=>fetch(base+"/api/dev/public",{
    method:data?"PUT":"GET",headers:{"X-CareNet-Dev":"1",Origin:origin},body:data&&JSON.stringify(data)});
  const post={id:"x",type:"chat",title:"Hello",author:"u1"};
  assert.equal((await request()).status,200);
  assert.equal((await request({version:0,items:[post]})).status,200);
  assert.equal((await request({version:0,items:[]})).status,409);
  assert.equal((await request({version:1,items:[{...post,type:"board"}]})).status,400);
  assert.equal((await request({version:1,items:[{...post,recipient:"admin"}]})).status,400);
  assert.equal((await request(null,"https://example.org")).status,403);
  assert.equal((await fetch(base+"/.dev-data/public.json")).status,404);
  await close();
  await start();
  assert.deepEqual(await (await request()).json(),{version:1,items:[post]});
  assert.equal((await request({version:1,items:[]})).status,200);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,"utf8")).items,[]);
  fs.writeFileSync(file,"broken");
  assert.equal((await request({version:2,items:[]})).status,500);
  assert.equal(fs.readFileSync(file,"utf8"),"broken");
});
