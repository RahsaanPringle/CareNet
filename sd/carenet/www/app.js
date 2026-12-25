"use strict";
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const preview = location.protocol === "file:" ||
  (location.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));
const localDate = date => [date.getFullYear(), date.getMonth()+1, date.getDate()].map(v=>String(v).padStart(2,"0")).join("-");
const today = () => localDate(new Date());
const dayLabel = day => day ? new Date(day+"T12:00").toLocaleDateString("en-US",{month:"short",day:"numeric",weekday:"short"}) : "";
const clock = time => time ? new Date("2000-01-01T"+time).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"}) : "";
const displayTime = stamp => stamp ? new Date(stamp).toLocaleString([], {dateStyle:"short",timeStyle:"short"}) : "";
const dialog = $("dialog");
const view = $("#view");
let db, page="home", selected=today(), busy=false, session=0;
const person = id => db.users.find(u=>u.id===id);
const nameOf = id => person(id)?.name || (id ? "Former member" : "Unassigned");
const mine = item => db.me==="admin" || item.author===db.me;
const labels = {home:"Overview",task:"Tasks",appointment:"Appointments",calendar:"Calendar",availability:"Availability",board:"Message board",chat:"Chat wall",map:"Map",people:"Care team",profile:"My profile",admin:"Admin"};
const icons = {
  download:"M12 3V15M7 10L12 15L17 10M4 15V21H20V15",
  home:"M3 10L12 3L21 10V21H14V14H10V21H3Z",
  task:"M4 3H20V21H4ZM8 12L11 15L16 9",
  appointment:"M12 7V12L16 14M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12",
  calendar:"M3 5H21V21H3ZM3 10H21M8 3V7M16 3V7",
  availability:"M3 12L9 18L21 5",
  board:"M3 4H21V18H13L8 22V18H3ZM7 9H17M7 13H14",
  chat:"M4 17A9 8 0 1 1 9 20L3 21Z",
  map:"M12 22Q-3 6 12 2Q27 6 12 22ZM15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10",
  people:"M14 8A4 4 0 1 1 6 8A4 4 0 1 1 14 8M2 21Q10 8 18 21M17 5Q23 8 17 12M18 15Q22 17 22 21",
  profile:"M16 8A4 4 0 1 1 8 8A4 4 0 1 1 16 8M4 21Q12 7 20 21Z",
  admin:"M12 2L21 5Q21 18 12 22Q3 18 3 5ZM8 11L11 14L16 9",
  edit:"M4 16L16 4Q18 2 20 4Q22 6 20 8L8 20L3 21ZM14 6L18 10",
  reply:"M10 5L3 11L10 17V13C16 13 19 15 21 20C21 11 17 9 10 9Z",
  mail:"M3 5H21V19H3ZM3 6L12 13L21 6",
  phone:"M5 3H9L11 8L8 10Q10 14 14 16L16 13L21 15V19Q21 22 16 21Q6 18 3 8Q2 3 5 3Z",
  heart:"M12 21L4 13C-3 5 7 0 12 7C17 0 27 5 20 13Z",
  send:"M3 3L22 12L3 21L6 12ZM6 12H22",
  reopen:"M4 10A8 8 0 1 1 5 17M4 4V10H10",
  done:"M5 12L10 17L20 6",
  refresh:"M20 10A8 8 0 0 0 5 8M20 4V10H14M4 14A8 8 0 0 0 19 16M4 20V14H10"
};
function icon(name){
  if(!Object.hasOwn(icons,name)) return "";
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
}
const actionIcons={edit:"edit",profile:"edit",reply:"reply",patient:"heart"};
function btn(text,action,id="",style=""){
  const glyph=action==="toggle"?(text==="Complete"?"done":"reopen"):actionIcons[action];
  const month=action==="day" && text!=="Today" ? (text==="←"?"Previous month":"Next month") : "";
  return `<button type="button" class="${style}" data-action="${action}" data-id="${esc(id)}"${month?' aria-label="'+month+'"':""}>${icon(glyph)}${esc(text)}</button>`;
}
$("#sync").insertAdjacentHTML("afterbegin",icon("refresh"));
const empty=text=>`<p>${esc(text)}</p>`;
const records=type=>db.items.filter(i=>i.type===type &&
  (type!=="board" || i.author===db.me || i.recipient===db.me));
const byDate=(a,b)=>((a.date||"9999")+(a.time||"")).localeCompare((b.date||"9999")+(b.time||""));
const removeButton=item=>`<button type="button" class="danger" data-action="remove" data-id="${esc(item.id)}" aria-label="Remove" title="Remove">🗑️</button>`;
const tools=item=>mine(item)?`<div class="actions">${item.type==="chat"?"":btn("Edit","edit",item.id)}${removeButton(item)}</div>`:"";
// Build downloads on this device, using only fields intended for the receiving app.
const exportUrls=new Set();
function releaseDownloads(){
  for(const url of exportUrls) URL.revokeObjectURL(url);
  exportUrls.clear();
}
function exportText(value){
  return String(value??"").replace(/\\/g,"\\\\").replace(/\r\n?|\n/g,"\\n").replace(/[,;]/g,"\\$&");
}
const utf8=new TextEncoder();
function foldLine(line){
  let bytes=0, result="";
  for(const char of line){
    const size=utf8.encode(char).length;
    if(bytes+size>75){
      result+="\r\n ";
      bytes=1;
    }
    bytes+=size;
    result+=char;
  }
  return result;
}
function downloadLink(lines,filename,extension,label){
  const text=lines.map(foldLine).join("\r\n")+"\r\n";
  const type=extension==="ics"?"text/calendar":"text/vcard";
  const url=URL.createObjectURL(new Blob([text],{type:type+";charset=utf-8"}));
  exportUrls.add(url);
  const file=filename.replace(/[^\p{L}\p{N}_-]+/gu,"-").slice(0,70);
  return '<a class="export" href="'+url+'" download="'+esc(file)+"."+extension+'">'+icon("download")+label+'</a>';
}
function contactDownload(user){
  const name=exportText(user.name);
  const lines=["BEGIN:VCARD","VERSION:3.0","FN:"+name,"N:;"+name+";;;"];
  if(user.phone) lines.push("TEL;TYPE=VOICE:"+exportText(user.phone));
  if(user.email) lines.push("EMAIL;TYPE=INTERNET:"+exportText(user.email));
  if(user.address) lines.push("ADR:;;"+exportText(user.address)+";;;;");
  if(user.place) lines.push("NOTE:"+exportText(user.place));
  lines.push("END:VCARD");
  return downloadLink(lines,user.name,"vcf","Save contact");
}
function eventDownload(item){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) return "";
  const date=item.date.replaceAll("-","");
  const timed=t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t);
  const at=t=>date+"T"+t.replace(":","")+"00";
  const stamp=new Date().toISOString().replace(/[-:]|\.\d{3}/g,"");
  const uid=encodeURIComponent(item.id)+"@"+(location.hostname||"demo.carenet.local");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//CareNet//Home Care//EN",
    "BEGIN:VEVENT","UID:"+uid,"DTSTAMP:"+stamp];
  // Household times are wall-clock values. Do not convert them to UTC.
  if(timed(item.time)){
    lines.push("DTSTART:"+at(item.time));
    if(timed(item.end)&&item.end>item.time) lines.push("DTEND:"+at(item.end));
  }else lines.push("DTSTART;VALUE=DATE:"+date);
  const shift=item.type==="availability";
  const title=shift?nameOf(item.author)+" — "+item.title:item.title;
  lines.push("SUMMARY:"+exportText(title));
  if(item.assigned) lines.push("DESCRIPTION:"+exportText("Responsible: "+nameOf(item.assigned)));
  const place=[item.place,item.address].filter(Boolean).join(", ");
  if(place) lines.push("LOCATION:"+exportText(place));
  if(validPoint(item)) lines.push("GEO:"+Number(item.lat)+";"+Number(item.lng));
  lines.push("END:VEVENT","END:VCALENDAR");
  return downloadLink(lines,item.date+"-"+item.title,"ics","Add to calendar");
}
function row(i, compact=false) {
  const task=i.type==="task", shift=i.type==="availability";
  const time=[clock(i.time),clock(i.end)].filter(Boolean).join(" – ");
  const details=[page==="calendar"?"":dayLabel(i.date),time,i.place,i.address,shift?nameOf(i.author):nameOf(i.assigned)].filter(Boolean).join(" · ");
  return `<div class="row schedule-row"><div class="grow schedule-info">
    <span class="kind ${esc(i.type)}">${icon(i.done?"done":i.type)}</span>
    <div><strong class="${i.done?"done":""}">${esc(i.title)}</strong><p>${esc(details)}</p>${eventDownload(i)}${page==="appointment"&&validPoint(i)?` <a href="#visit-map" data-action="visit" data-id="${esc(i.id)}">${icon("map")}Show on map</a>`:""}</div></div>${task?btn(i.done?"Reopen":"Complete","toggle",i.id):""}${compact?"":tools(i)}</div>`;
}
function panel(title,to,body){
  return `<section class="panel"><div class="between"><h2>${title}</h2>${btn("View all →","go",to)}</div>${body}</section>`;
}
function home(){
  const tasks=records("task").filter(i=>!i.done).sort(byDate);
  const visits=records("appointment").filter(i=>i.date>=today()).sort(byDate);
  const visitCount=visits.filter(i=>i.date===today()).length;
  const shifts=records("availability").filter(i=>i.date===today()).sort(byDate);
  const note=records("board").at(-1);
  const list=(items,message)=>items.slice(0,3).map(i=>row(i,true)).join("")||empty(message);
  return `<div class="hero"><div><small>Household overview</small><h1>Hello, ${esc(nameOf(db.me).split(" ")[0])}.</h1>
  <p>${tasks.length} open task${tasks.length===1?"":"s"} · ${visitCount} appointment${visitCount===1?"":"s"} today</p></div>
  <svg viewBox="0 0 400 205" aria-hidden="true">
    <circle cx="235" cy="86" r="57" fill="#ffce8d"/>
    <path d="M0 205Q125 45 245 131T420 81V205" fill="#a6d1ba"/>
    <path d="M96 205Q250 85 420 103V205" fill="#68a78e"/>
    <path d="M231 166V108L269 75L307 108V166" fill="#fff4d7"/>
    <path d="M222 110L269 68L316 110" fill="none" stroke="#a95135" stroke-width="11" stroke-linejoin="round"/>
    <path d="M259 165V126H279V165" fill="#20594d"/>
    <path d="M144 176V87M345 173V68" stroke="#22564c" stroke-width="6"/>
    <g fill="#286755"><ellipse cx="144" cy="95" rx="19" ry="48"/><ellipse cx="345" cy="76" rx="24" ry="59"/></g>
    <path d="M40 205Q205 131 400 168V205" fill="#327969"/>
    <path d="M267 152Q157 178 204 205H261Q189 182 272 152" fill="#f6dcb0"/>
  </svg></div><div class="grid">
  ${panel("Open tasks","task",list(tasks,"All caught up."))}
  ${panel("Next appointments","appointment",list(visits,"No upcoming appointments."))}
  ${panel("Available today","availability",list(shifts,"No availability shared for today."))}
  ${panel("Latest message","board",note?message(note,true):empty("No direct messages yet."))}</div>`;
}
function emailAddress(email){
  return encodeURIComponent(email).replace("%40","@").replaceAll("%2B","+");
}
function deliveryLinks(user,text,invite=false){
  const links={};
  if(!user) return links;
  const body=encodeURIComponent(text);
  const email=user.email?.trim();
  if(email && /^[^\s@]+@[^\s@]+$/.test(email))
    links.email="mailto:"+emailAddress(email)+"?subject=CareNet%20message&body="+body;
  if(invite) links.email=links.email?.replace("?subject=CareNet%20message","?subject=CareNet%20invitation")||"mailto:?subject=CareNet%20invitation&body="+body;
  const number=user.phone?.replace(/[().\s-]/g,"");
  const validNumber=number && /^\+?\d{3,15}$/.test(number);
  if(invite||validNumber){
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
    links.sms="sms:"+(validNumber?number:"")+(apple?"&":"?")+"body="+body;
  }
  return links;
}
function directFields(recipient){
  const others=db.users.filter(u=>u.id!==db.me);
  return `<label>To<select name="recipient" required>
    <option value="">Choose a person</option>
    ${others.map(u=>`<option value="${esc(u.id)}" ${u.id===recipient?"selected":""}>${esc(u.name)}${u.id===db.patientId?" (patient)":""}</option>`).join("")}
  </select></label>
  <label>Message<textarea name="title" maxlength="450" required></textarea></label>
  <label>Delivery<select name="delivery"></select></label>
  <p id="deliveryHint"></p>`;
}
function setupDelivery(){
  const {recipient,delivery}=$("#editor").elements;
  function explain(){
    const user=person(recipient.value);
    const target=delivery.value==="email"?user.email:delivery.value==="sms"?user.phone:"";
    $("#deliveryHint").textContent=target
      ?"The board saves first. Review the draft for "+target+" and tap Send in your app."
      :"Only you and the recipient can see this on the board.";
    $("#submit").textContent=target?"Post & open "+(delivery.value==="sms"?"text":"email"):"Post message";
  }
  recipient.onchange=()=>{
    const links=deliveryLinks(person(recipient.value),"");
    delivery.replaceChildren(new Option("Message board only","board"));
    if(links.email) delivery.add(new Option("Message board + email","email"));
    if(links.sms) delivery.add(new Option("Message board + text","sms"));
    explain();
  };
  delivery.onchange=explain;
  recipient.onchange();
}
function directActions(item){
  const sent=item.author===db.me;
  const other=person(sent?item.recipient:item.author);
  const links=sent?deliveryLinks(other,item.title):{};
  return `<div class="actions">
    ${links.email?`<a href="${esc(links.email)}" aria-label="Email copy" title="Email copy">📨</a>`:""}
    ${links.sms?`<a href="${esc(links.sms)}" aria-label="Text copy" title="Text copy">📲</a>`:""}
    ${!sent&&other?`<a href="#editor" data-action="reply" data-id="${esc(other.id)}" aria-haspopup="dialog">${icon("reply")}Reply</a>`:""}
    ${removeButton(item)}</div>`;
}
function openDraft(url){
  location.href=url;
}
function message(item,compact=false){
  const direct=item.type==="board";
  const caption=direct?(item.author===db.me?"To "+nameOf(item.recipient):"From "+nameOf(item.author)):nameOf(item.author);
  return `<div class="stack"><div class="between"><strong>${direct?icon(item.author===db.me?"send":"mail"):""}${esc(caption)}</strong><span class="meta">${esc(displayTime(item.stamp))}</span></div>
  <div class="body">${esc(item.title)}</div>${compact?"":direct?directActions(item):tools(item)}</div>`;
}
function calendar(){
  const d=new Date(selected+"T12:00"), y=d.getFullYear(), m=d.getMonth();
  const cells=Array.from({length:new Date(y,m+1,0).getDate()},(_,i)=>{
    const day=localDate(new Date(y,m,i+1));
    const types=["task","appointment","availability"].filter(type=>db.items.some(i=>i.type===type&&i.date===day&&!i.done));
    return `<button data-action="day" data-id="${day}" class="${day===selected?"selected":""} ${day===today()?"now":""}" aria-label="${day} ${types.join(" ")}" aria-pressed="${day===selected}">${i+1}<span class="dots">${types.map(t=>`<i class="dot ${t}"></i>`).join("")}</span></button>`;
  });
  const agenda=db.items.filter(i=>i.date===selected).sort(byDate);
  return `<section class="panel"><div class="between"><h2>${d.toLocaleDateString("en-US",{month:"long",year:"numeric"})}</h2><div class="actions">
  ${btn("←","day",localDate(new Date(y,m-1,1)))}${btn("Today","day",today())}${btn("→","day",localDate(new Date(y,m+1,1)))}</div></div>
  <div class="week">${"Sun Mon Tue Wed Thu Fri Sat".split(" ").map(s=>"<small>"+s+"</small>").join("")}
  ${"<span></span>".repeat(new Date(y,m,1).getDay())}${cells.join("")}</div>
  <div class="legend">${["appointment","availability","task"].map(type=>`<span><i class="dot ${type}" aria-hidden="true"></i>${type==="task"?"Open task":type==="appointment"?"Appointment":"Availability"}</span>`).join("")}</div></section>
  <section class="panel"><div class="between"><h2>${dayLabel(selected)}</h2><div class="actions">
  ${btn("+ Visit","add","appointment")}${btn("+ Availability","add","availability")}${btn("+ Task","add","task")}</div></div>
  ${agenda.map(i=>`<span class="tag ${esc(i.type)}">${labels[i.type]}</span>`+row(i)).join("")||empty("Nothing scheduled.")}</section>`;
}
function contactDetails(user){
  const lines=[];
  const phone=(user.phone||"").trim();
  const email=(user.email||"").trim();
  if(phone){
    const match=phone.match(/^(\+?[\d().\s-]+?)(?:\s*(?:ext\.?|x)\s*(\d+))?$/i);
    const number=match?.[1].replace(/[^+\d]/g,"");
    const extension=match?.[2]?";ext="+match[2]:"";
    lines.push(number && /\d/.test(number)
      ? `<a href="tel:${number}${extension}">${icon("phone")}${esc(phone)}</a>` : esc(phone));
  }
  if(email){
    const address=emailAddress(email);
    lines.push(`<a href="mailto:${address}">${icon("mail")}${esc(email)}</a>`);
  }
  if(user.place) lines.push(esc(user.place));
  if(user.address) lines.push(icon("map")+esc(user.address));
  return lines.join("<br>") || "No contact details shared.";
}

function contact(u){
  const patient=u.id===db.patientId;
  return `<section class="panel stack"><h2>${esc(u.name)}</h2><span class="tag">${u.id==="admin"?"Coordinator":"Care team"}</span>
  ${patient?`<span class="tag warm">${icon("heart")}Patient</span>`:""}
  ${page==="admin"&&!patient?btn("Set as patient","patient",u.id):""}
  ${!preview&&u.id===db.me?`<p>Sign-in ID: <strong>${esc(u.id)}</strong></p>`:""}
  <p class="contact-details">${contactDetails(u)}</p>
  <div class="contact-links">
    ${contactDownload(u)}
    ${u.id!==db.me?`<a href="#editor" data-action="inviteMember" data-id="${esc(u.id)}" aria-haspopup="dialog">${icon("send")}Invite</a>`:""}
    ${u.id===db.me?'<a href="#editor" data-action="password">Change password</a>':""}
    ${u.id===db.me||db.me==="admin"?`<a href="#editor" data-action="profile" data-id="${esc(u.id)}" aria-haspopup="dialog">${icon("edit")}${u.id===db.me?"Edit my profile":"Edit profile"}</a>`:""}
  </div>
  ${page==="admin"&&u.id!=="admin"?`<div class="actions">${preview?"":btn("Replace key","rotate",u.id)}${btn("Revoke access","revoke",u.id,"danger")}</div>`:""}</section>`;
}
function validPoint(p){
  return [p.lat,p.lng].every(v=>typeof v==="string"&&v.trim()&&Number.isFinite(Number(v)))&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
}
// Only the HTTP loopback demo requests street tiles. The CYD and file preview stay offline.
const streetDemo=preview && location.protocol==="http:";
let zoomChange=0;
function streetLayer(center,pins){
  const latitudeY=lat=>(1-Math.asinh(Math.tan(Number(lat)*Math.PI/180))/Math.PI)/2;
  const x0=(Number(center.lng)+180)/360, y0=latitudeY(center.lat);
  const dx=p=>((Number(p.lng)-Number(center.lng)+540)%360-180)/360;
  const dy=p=>latitudeY(p.lat)-y0;
  // Fit around the center, leaving room for the pin labels at all four edges.
  const extent=Math.max(0,...pins.flatMap(p=>[Math.abs(dx(p))/265,Math.abs(dy(p))/130]));
  const fit=Math.min(16,Math.floor(Math.log2(1/(256*extent))));
  const zoom=Math.min(18,Math.max(0,fit+zoomChange));
  const count=2**zoom, world=256*count;
  const left=x0*world-300, top=y0*world-160;
  let tiles="";
  for(let x=Math.floor(left/256);x*256<left+600;x++){
    for(let y=Math.floor(top/256);y*256<top+320;y++){
      if(y<0||y>=count)continue;
      const url="https://tile.openstreetmap.org/"+zoom+"/"+((x%count+count)%count)+"/"+y+".png";
      tiles+=`<image x="${x*256-left}" y="${y*256-top}" width="256" height="256" href="${url}"/>`;
    }
  }
  return {tiles,zoom,fit,point:p=>[300+dx(p)*world,160+dy(p)*world]};
}
view.addEventListener("error",event=>{
  if(event.target.closest?.(".streets")){
    const layer=event.target.closest(".streets");
    layer.remove();
    const note=$("#tile-status");
    if(note) note.textContent="Street tiles unavailable. Showing pins on the offline grid.";
  }
},true);

let selectedVisit="";
function showVisit(id){
  selectedVisit=id;
  zoomChange=0;
  render();
  $("#visit-map")?.focus();
}
view.addEventListener("change",e=>{
  if(e.target.id==="visit-map") showVisit(e.target.value);
});
function appointmentMap(visits){
  const mapped=visits.filter(validPoint);
  const visit=visits.find(v=>v.id===selectedVisit)||mapped.find(v=>v.date>=today())||mapped.at(-1)||visits[0];
  if(!visit) return "";
  selectedVisit=visit.id;
  return `<div class="visit-map"><label>Appointment location<select id="visit-map">
    ${visits.map(v=>`<option value="${esc(v.id)}" ${visit===v?"selected":""}>${esc([dayLabel(v.date),clock(v.time),v.title].filter(Boolean).join(" - "))}</option>`).join("")}
    </select></label>${mapView(visit)}</div>`;
}
function mapView(visit=null){
  const patient=person(db.patientId);
  const center=visit||patient;
  const centered=center&&validPoint(center);
  const caption=visit?(centered?"Centered on "+visit.title:"Add latitude and longitude to this appointment to see its map."):
!patient?"Choose the patient in Admin to center the map.":
    centered?"Centered on "+patient.name+" · Patient":
    "To center the map, add latitude and longitude to the profile for "+patient.name+".";
  const list=visit?[visit,...db.users]:[...db.users,...records("appointment").sort(byDate)]
    .filter(p=>p===patient||p.place||p.address||validPoint(p))
    .sort((a,b)=>Number(b===patient)-Number(a===patient));
  const pins=list.filter(validPoint);
  const lat=centered?Number(center.lat):0, lng=centered?Number(center.lng):0;
  const stretch=Math.cos(lat*Math.PI/180);
  const offset=p=>((Number(p.lng)-lng+540)%360-180)*stretch;
  const scale=1/Math.max(.00001,...pins.flatMap(p=>[Math.abs(p.lat-lat)/128,Math.abs(offset(p))/260]));
  const streets=streetDemo && centered && pins.every(p=>Math.abs(p.lat)<=85.0511)
    ? streetLayer(center,pins) : null;
  const role=p=>p===patient?"patient":!p.name?"appointment":p.id==="admin"?"admin":"caregiver";
  const colors={patient:"#684198",appointment:"#a44f22",admin:"#235d99",caregiver:"#185a4d"};
  const used=[];
  const plot=!centered?"":pins.map((p,i)=>{
    const [x,y]=streets?streets.point(p):[300+offset(p)*scale,160-(p.lat-lat)*scale];
    let a=x,b=y;
    // Keep the center fixed and connect displaced labels to their actual location.
    for(let n=0;n<160&&used.some(([u,v])=>Math.hypot(a-u,b-v)<36);n++){
      const radius=38+Math.floor(n/8)*36;
      a=Math.max(20,Math.min(580,x+radius*Math.cos(n*Math.PI/4)));
      b=Math.max(20,Math.min(300,y+radius*Math.sin(n*Math.PI/4)));
    }
    used.push([a,b]);
    const color=colors[role(p)];
    return `<line x1="${x}" y1="${y}" x2="${a}" y2="${b}" stroke="${color}" stroke-width="2"/><g class="${role(p)}-pin" transform="translate(${a} ${b})"><title>${esc(p.name||p.title)}</title><circle r="${p===center?19:15}" stroke="white" stroke-width="2" fill="${color}"/><text fill="white" text-anchor="middle" y="5">${i+1}</text></g>`;
  }).reverse().join("");
  return `<section class="panel stack"><h2>${esc(caption)}</h2><p>${streets?"This demo loads street tiles from OpenStreetMap.":"Only shared places appear here."} No live tracking. Opening a map link shares that location with OpenStreetMap.</p>
    ${streets?`<div class="between"><div class="actions">
      ${btn("− Zoom out","zoom",Math.max(0,streets.zoom-1)-streets.fit)}
      ${btn("Fit all","zoom","0")}
      ${btn("+ Zoom in","zoom",Math.min(18,streets.zoom+1)-streets.fit)}
    </div><a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>
    <p id="tile-status" role="status"></p>`:""}
    ${centered?`<svg class="map" role="img" aria-label="${esc(caption)}, north up" viewBox="0 0 600 320"><defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#cfdfd5"/></pattern></defs>
    <rect width="600" height="320" fill="url(#grid)"/>${streets?`<g class="streets">${streets.tiles}</g>`:""}<text x="12" y="24" stroke="white" stroke-width="4" paint-order="stroke">↑ N</text>${plot}</svg><p>Purple for the patient, blue for admin, green for caregivers, orange for appointments.</p>`:""}
    ${visit&&!patient?"<p>No patient selected in Admin.</p>":""}
    ${list.map(p=>{
      const n=centered?pins.indexOf(p):-1;
      const url=!validPoint(p)?"https://www.openstreetmap.org/search?query="+encodeURIComponent(p.address||p.place):"https://www.openstreetmap.org/?mlat="+Number(p.lat)+"&amp;mlon="+Number(p.lng)+"#map=15/"+Number(p.lat)+"/"+Number(p.lng);
      return `<div class="row"><div><strong>${n<0?"":(n+1)+". "}${esc(p.name||p.title)}${p===patient?" · Patient":""}</strong><p>${esc([dayLabel(p.date),clock(p.time),p.place,p.address].filter(Boolean).join(" · "))}</p></div>${p.place||p.address||validPoint(p)?`<a href="${url}" target="_blank" rel="noreferrer">${icon("map")}Open map ↗</a>`:"Location not shared"}</div>`;
    }).join("")||empty("Share a place in your profile or add one to an appointment.")}</section>`;
}
// Remember only the section identifier, scoped to this browser and account.
function pageKey(id){
  return "carenet.v1."+(preview?"demo":"device")+".page."+id;
}
function selectPage(id){
  if(page!==id){selectedVisit="";zoomChange=0;}
  page=Object.hasOwn(labels,id) && (id!=="admin" || db.me==="admin") ? id : "home";
  try { localStorage.setItem(pageKey(db.me),page); } catch { /* Storage is optional. */ }
}
function openMapLink(){
  if(!db || !["#map","#appointments"].includes(location.hash)) return false;
  zoomChange=0;
  selectPage(location.hash==="#appointments"?"appointment":"map");
  // Consume the deep link once so it cannot override later choices or the next user's page.
  try { history.replaceState(history.state,"",location.href.split("#")[0]); } catch { /* Restricted browser. */ }
  return true;
}
function restorePage(){
  if(openMapLink()) return;
  let saved;
  try { saved=localStorage.getItem(pageKey(db.me)); } catch { /* Start at Overview. */ }
  selectPage(saved);
}
window.addEventListener("hashchange",()=>{ if(openMapLink()) render(); });

function render(){
  releaseDownloads();
  const draft=$("#chatInput")?.value||"";
  const navOffset=$("nav").scrollLeft;
  const typing=document.activeElement?.id==="chatInput";
  $("#today").textContent=new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});
  $("#identity").textContent=nameOf(db.me);
  $("nav").innerHTML=Object.entries(labels).map(([id,label])=>id==="admin"&&db.me!=="admin"?"":
    `<button data-action="go" data-id="${id}" ${id===page?'class="active" aria-current="page"':""}>${icon(id)}${label}</button>`).join("");
  $("nav").scrollLeft=navOffset;
  const add={task:"Add task",appointment:"Add appointment",availability:"Share availability",board:db.users.length>1?"New message":"",admin:"Add user"};
  let html=`<div class="heading"><h1>${labels[page]}</h1>${add[page]?btn("+ "+add[page],"add",page,"primary"):""}</div>`;
  const entries=records(page);
  switch(page){
    case "home": html=home(); break;
    case "map": html+=mapView(); break;
    case "appointment":
      html+=appointmentMap(entries.sort(byDate));
      html+='<section class="panel">'+(entries.map(i=>row(i)).join("")||empty("No appointments yet. Add one above."))+'</section>';
      break;
    case "calendar": html+=calendar(); break;
    case "admin": case "people": case "profile":
      html+='<div class="grid">'+(page==="profile"?[person(db.me)]:db.users).map(contact).join("")+"</div>"; break;
    case "board":
      html+='<p class="board-help">Direct messages · Only the sender and recipient see each message here.</p>';
      html+=entries.reverse().map(i=>'<article class="panel">'+message(i)+'</article>').join("")||
        empty(db.users.length>1?"No messages yet. Choose New message to start.":"Add another household member to start messaging."); break;
    case "chat":
      html+='<section class="panel"><p>Everyone in the household can read this chat</p><div class="chatlog" role="log">'+
        (entries.map(i=>`<div class="bubble ${i.author===db.me?"mine":""}">${message(i)}</div>`).join("")||empty("Start the conversation."))+
        '</div><form id="chatForm"><input id="chatInput" aria-label="Message" placeholder="Write a message…" maxlength="400" required><button class="primary">'+icon("send")+'Send</button></form></section>'; break;
    default:
      html+='<section class="panel">'+(entries.sort((a,b)=>Number(!!a.done)-Number(!!b.done)||byDate(a,b)).map(i=>row(i)).join("")||empty("No entries yet. Add one above."))+"</section>";
  }
  view.innerHTML=html;
  if(page==="chat"){
    $(".chatlog").scrollTop=$(".chatlog").scrollHeight;
    $("#chatInput").value=draft;
    if(typing) $("#chatInput").focus();
    $("#chatForm").onsubmit=async event=>{
      event.preventDefault();
      const title=$("#chatInput").value.trim();
      if(title && await run("save",{type:"chat",title,stamp:new Date().toISOString()})){
        if($("#chatInput")?.value.trim()===title) $("#chatInput").value="";
      }
    };
  }
}

const field=(label,id,value="",type="text",max=64,required=false)=>
  `<label>${label}<input name="${id}" type="${type}" value="${esc(value)}" maxlength="${max}" ${required?"required":""}></label>`;
const places=i=>`<p>Optional · Everyone in this household can see this place. Use an approximate location if preferred.</p>
  ${field("Place name","place",i.place,"text",150)}
  ${field("Street address, city, state and ZIP","address",i.address,"text",200)}
  <label>Latitude, longitude
    <input name="coordinates" type="text" autocomplete="off" spellcheck="false"
      placeholder="37.268, -79.941" value="${esc(i.lat||i.lng?[i.lat,i.lng].join(", "):"")}">
  </label>
  <p>Enter the address manually. To place a pin, paste the coordinate pair from Google Maps. Changing the address does not move the pin.</p>`;

function editor(kind,item={}){
  const profile=kind==="profile", invite=kind==="admin";
  const heading=invite?"Add user":profile?(item.id===db.me?"My profile":"Edit profile · "+esc(item.name)):({task:"Task",appointment:"Appointment",board:"New message",availability:"My availability"})[kind];
  let html="<h2>"+heading+"</h2>";
  if(profile||invite){
    html+=field("Display name","name",item.name,"text",64,true);
    if(db.me==="admin"){
      const checked=profile && item.id===db.patientId;
      html+=`<div class="patient-choice">
        <label><input type="checkbox" name="patient" aria-describedby="patient-help" ${checked?"checked":""}> Patient</label>
        <p id="patient-help">${checked?"Uncheck to clear the patient designation.":"Checking this moves the map center to this person and replaces any previous patient."} Admin permissions stay the same.</p>
      </div>`;
    }
    if(profile) html+=field("Phone","phone",item.phone,"tel",40)+field("Email","email",item.email,"email",120)+places(item);
    else if(preview) html+="<p>New demo members use the shared password <strong>pass</strong>.</p>";
    else html+="<p>Share the new key privately. This member will have access to all household entries.</p>";
  } else {
    const shift=kind==="availability";
    html+=kind==="board"?directFields(item.recipient):
      field(shift?"Coverage or activity":"Title","title",item.title??(shift?"Available":""),"text",120,true);
    if(kind!=="board"){
      html+=field("Date","date",item.date??(page==="calendar"?selected:today()),"date",10,kind!=="task");
      html+=field(shift?"Start":"Time","time",item.time,"time",5,kind!=="task");
      if(shift) html+=field("End (same day)","end",item.end,"time",5,true);
      else html+='<label>Responsible person<select name="assigned"><option value="">Unassigned</option>'+
        db.users.map(u=>`<option value="${esc(u.id)}" ${item.assigned===u.id?"selected":""}>${esc(u.name)}</option>`).join("")+"</select></label>";
      if(kind==="appointment") html+=places(item);
    }
  }
  $("#fields").innerHTML=html;
  $("#problem").textContent="";
  $("#submit").hidden=false;
  $("#submit").textContent="Save";
  if(kind==="board") setupDelivery();
  $("#cancel").textContent="Cancel";
  $("#editor").onsubmit=async event=>{
    event.preventDefault();
    const data=Object.fromEntries([...new FormData(event.target)].map(([k,v])=>[k,v.trim()]));
    if("coordinates" in data){
      const pair=data.coordinates.split(",").map(part=>part.trim());
      if(data.coordinates && (pair.length!==2 ||
          !pair.every(part=>part.length<=20 && /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(part)) ||
          !validPoint({lat:pair[0],lng:pair[1]}))){
        $("#problem").textContent="Paste latitude (−90 to 90), then a comma and longitude (−180 to 180).";
        event.target.elements.coordinates.focus();
        return;
      }
      // Preserve the original decimal strings and existing SD record format.
      [data.lat,data.lng]=data.coordinates?pair:["",""];
      delete data.coordinates;
    }
    if(data.end&&data.end<=data.time) return $("#problem").textContent="End time must follow the start time.";
    if(!(data.name||data.title)) return $("#problem").textContent="Please enter some text.";
    if((profile||invite)&&db.me==="admin") data.patient=event.target.elements.patient.checked;
    data.type=kind;
    data.stamp=new Date().toISOString();
    if(kind==="board"){
      const {recipient,title,stamp,delivery}=data;
      const user=person(recipient);
      if(!user||recipient===db.me) return $("#problem").textContent="Choose another household member.";
      const url=deliveryLinks(user,title)[delivery];
      if(delivery!=="board"&&!url) return $("#problem").textContent="Choose an available delivery option.";
      if(!await run("direct",{recipient,title,stamp})) return;
      dialog.close();
      if(url) openDraft(url);
      return;
    }
    const op=profile?(item.id===db.me?"profile":"editProfile"):invite?"invite":"save";
    const ok=await run(op,data,item.id);
    if(ok&&!invite) dialog.close();
  };
  dialog.showModal();
}
function invitation(user,issued=""){
  if(!user) return;
  const key=issued||(preview&&!demoVerifier(user.id)?demoPassword:"");
  const ip=/^\d+\.\d+\.\d+\.\d+$/.test(location.hostname)?location.hostname:"";
  $("#fields").innerHTML=`<div id="invitation"><h2>Invite ${esc(user.name)}</h2>
    ${issued?`<label>${preview?"Demo password":"New access key"}<input readonly value="${esc(issued)}"></label><p>Copy this now. Closing the invitation clears this key.</p>`:""}
    ${preview?"<p>Demo only. For another phone, enter a reachable network URL instead of localhost. Use test credentials only.</p>":""}
    <label>Site URL<input type="url" id="invite-url" required value="${esc(location.protocol==="file:"?"":location.origin+"/")}"></label>
    <label>Server IPv4 address (optional)<input id="invite-ip" inputmode="decimal" placeholder="From the CYD display" value="${ip}" pattern="([0-9]{1,3}\\.){3}[0-9]{1,3}"></label>
    ${key?`<label class="invite-choice"><input type="checkbox" id="invite-key"> Include ${preview?"demo password":"new access key"}</label>`:"<p>Use the member's existing login. Only admins can issue a replacement key.</p>"}
    <label class="invite-choice"><input type="checkbox" id="invite-network"> Include Wi-Fi details</label>
    <div id="network-fields" hidden>
      <label>Network name<input id="invite-ssid" autocomplete="off"></label>
      <label>Wi-Fi password (optional)<input type="password" id="invite-wifi" autocomplete="new-password"></label>
    </div>
    <label>Invitation preview<textarea id="invite-preview" readonly rows="7" autocomplete="off"></textarea></label>
    <p>Check the recipient before sending. A draft or sent message can retain passwords. Consider sharing Wi-Fi separately.</p>
    <div class="contact-links"><a href="#" id="invite-copy">Copy invite</a>
      ${navigator.share?'<a href="#" id="invite-share">Share</a>':""}
      <a href="#" id="invite-email">Email</a><a href="#" id="invite-sms">Text</a>
    </div></div>`;
  const fields=$("#invitation"),output=$("#invite-preview");
  function refresh(){
    const wifi=$("#invite-network").checked;
    $("#network-fields").hidden=!wifi;
    $("#invite-ssid").required=wifi;
    const address=$("#invite-ip").value.trim();
    $("#invite-ip").setCustomValidity(address.split(".").some(n=>Number(n)>255)?"Check the IP address.":"");
    const lines=[(preview?"[CareNet demo] ":"")+"Hi "+user.name+", join our CareNet household.",
      "Connect to the home Wi-Fi first."];
    if(wifi){
      lines.push("Wi-Fi: "+$("#invite-ssid").value);
      if($("#invite-wifi").value) lines.push("Wi-Fi password: "+$("#invite-wifi").value);
    }
    lines.push("Open "+$("#invite-url").value);
    if(address) lines.push("Server IP: "+address);
    if(preview) lines.push("Choose "+user.name+" in the demo.");
    if($("#invite-key")?.checked){
      if(!preview) lines.push("Leave the account ID blank for the first sign-in.");
      lines.push((preview?"Demo password: ":"Access key: ")+key,"Change your password under My profile.");
    }else if(issued&&!preview) lines.push("Ask me for your access key. Leave the account ID blank when using it.");
    else if(!preview) lines.push("Account ID: "+user.id,"Use your password, or leave the ID blank when using an access key.");
    output.value=lines.join("\n");
    $("#problem").textContent="";
  }
  fields.oninput=refresh;
  fields.addEventListener("click",async event=>{
    const link=event.target.closest("a");
    if(!link) return;
    event.preventDefault();
    refresh();
    if(!$("#editor").reportValidity()) return;
    const text=output.value;
    try{
      if(link.id==="invite-copy"){
        output.select();
        if(navigator.clipboard) await navigator.clipboard.writeText(text);
        else if(!document.execCommand("copy")) throw Error();
        $("#problem").textContent="Invitation copied.";
      }else if(link.id==="invite-share") await navigator.share({title:"CareNet invitation",text});
      else{
        const links=deliveryLinks(user,text,true);
        location.href=link.id==="invite-email"?links.email:links.sms;
      }
    }catch(error){
      if(error.name!=="AbortError") $("#problem").textContent="Select the invitation preview and copy it manually.";
    }
  });

  refresh();
  $("#submit").hidden=true;
  $("#cancel").textContent="Done";
  $("#editor").onsubmit=e=>e.preventDefault();
  if(!dialog.open) dialog.showModal();
}

dialog.onclose=()=>{
  if(dialog.open) return;
  $("#fields").replaceChildren();
  $("#editor").onsubmit=null;
  if(preview && db){reloadSnapshot();void syncPreview();}
};
$("#cancel").onclick=()=>{
  $("#invitation")?.remove();
  dialog.close();
};

// Public preview fixture. Never used for HTTPS device authentication.
const demoPassword="pass";
let demoHouse;
function showDemoUsers(){
  const picker=$("#demoUser");
  picker.replaceChildren(...demoHouse.users.map(user=>{
    const roles=[user.id==="admin"?"Admin":"",user.id===demoHouse.patientId?"Patient":""].filter(Boolean);
    return new Option(user.name+" · "+(roles.join(", ")||"Caregiver"),user.id);
  }));
  picker.value=demoHouse.me;
}

const authPrefix="carenet.v2."+(preview?"demo.":"device.");
function rememberValue(name,value){
  try{
    if(value==null) localStorage.removeItem(authPrefix+name);
    else localStorage.setItem(authPrefix+name,JSON.stringify(value));
    return true;
  }catch{ return false; }
}
function readValue(name){
  try{ return JSON.parse(localStorage.getItem(authPrefix+name)); }catch{ return null; }
}
function api(op,data={},id=""){
  return fetch("/api",{method:"POST",cache:"no-store",credentials:"same-origin",redirect:"error",
    headers:{"Content-Type":"application/json","X-CareNet":"1"},
    body:JSON.stringify({op,data,id,rev:db?.rev,as:db?.me}),signal:AbortSignal.timeout(15000)});
}
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
async function derivePassword(password,salt){
  if(!crypto.subtle) throw Error("Password changes require trusted HTTPS or localhost.");
  const material=await crypto.subtle.importKey("raw",utf8.encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:utf8.encode(salt),iterations:600000,hash:"SHA-256"},material,256);
  return hex(new Uint8Array(bits));
}
async function deviceProof(id,password){
  if(!id) return password;
  const response=await api("salt",{},id);
  if(!response.ok) throw Error("Cannot read account settings. Check your connection and firmware.");
  const salt=await response.text();
  return salt?derivePassword(password,salt):password;
}
function demoVerifier(id){
  return readValue("password."+id);
}
async function checkDemo(id,password){
  const record=demoVerifier(id);
  return record ? record.digest===await derivePassword(password,record.salt) : password===demoPassword;
}
function rememberDemo(id){
  const saved=$("#remember").checked ? {id,version:demoVerifier(id)?.salt||""} : null;
  return rememberValue("signedIn",saved);
}
function passwordEditor(){
  const id=db.me, token=session;
  $("#fields").innerHTML=`<h2>Change password</h2>
    <p>${preview?"This changes only this browser’s demo account. Use a test password.":"Your sign-in ID is <strong>"+esc(id)+"</strong>. Use it with your new password. Other devices will need to sign in again."}</p>
    <label>Current password or access key<input name="current" type="password" autocomplete="current-password" maxlength="128" required></label>
    <label>New password (at least 8 characters)<input name="next" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
    <label>Confirm new password<input name="repeat" type="password" autocomplete="new-password" maxlength="128" required></label>`;
  $("#problem").textContent="";
  $("#cancel").textContent="Cancel";
  $("#submit").hidden=false;
  $("#submit").textContent="Change password";
  const form=$("#editor");
  form.onsubmit=async event=>{
    event.preventDefault();
    const {current,next,repeat}=Object.fromEntries(new FormData(form));
    if(next!==repeat) return $("#problem").textContent="The new passwords do not match.";
    if(next===current||next.trim().length<8) return $("#problem").textContent="Choose a different password with at least 8 characters.";
    $("#submit").disabled=true;
    $("#cancel").disabled=true;
    try{
      const salt=hex(crypto.getRandomValues(new Uint8Array(16)));
      const digest=await derivePassword(next,salt);
      if(token!==session||!dialog.open) return;
      if(preview){
        if(!await checkDemo(id,current)) throw Error("Current password is incorrect.");
        if(!rememberValue("password."+id,{salt,digest})) throw Error("Enable browser storage to save your demo password.");
        rememberDemo(id);
      }else{
        const proof=await deviceProof(id,current);
        if(token!==session||!dialog.open) return;
        if(!await run("password",{current:proof,next:digest,salt,remember:$("#remember").checked})) return;
      }
      dialog.close();
      $("#notice").textContent=preview?"Demo password changed on this browser.":"Password changed. Your sign-in ID is "+id+".";
    }catch(error){$("#problem").textContent=error.message;}
    finally{$("#submit").disabled=false;$("#cancel").disabled=false;}
  };
  dialog.showModal();
}

function signOut(){
  releaseDownloads();
  if(preview){
    demoHouse=db;
    showDemoUsers();
    zoomChange=0;
  }
  session++;
  db=null;
  page="home";
  selected=today();
  dialog.close();
  view.replaceChildren();
  $("nav").replaceChildren();
  $("#identity").textContent="";
  $("#notice").textContent="";
  $("#loginError").textContent="";
  $("#shell").hidden=true;
  $("#login").hidden=false;
  $("#key").value="";
  $("#key").focus();
}

// Local preview only. The CYD continues to use its authenticated /api endpoint.
const householdKey="household";
const publicItem=item=>["chat","task","availability","appointment"].includes(item.type);
const syncUrl=preview && location.protocol==="http:" && ["5500","5517"].includes(location.port)
  ? "http://127.0.0.1:5517/api/dev/public" : "";
let pendingIds=[],snapshotId="",syncing=false;
function storageStatus(text){
  $("#storageStatus").textContent=text;
}
function browserSnapshot(){
  let raw;
  try { raw=localStorage.getItem(authPrefix+householdKey); }
  catch { return null; }
  if(!raw) return null;
  const saved=JSON.parse(raw);
  if(!Array.isArray(saved.users)||!Array.isArray(saved.items)||!Array.isArray(saved.pending)||
     !Number.isSafeInteger(saved.rev)||!saved.snapshotId) throw Error("Invalid browser household data.");
  return saved;
}
function adoptSnapshot(saved){
  const {snapshotId:version,pending,...household}=saved;
  pendingIds=pending;
  snapshotId=version;
  return household;
}
function writeSnapshot(state,pending){
  const saved={users:state.users,items:state.items,patientId:state.patientId,rev:state.rev,
    pending,snapshotId:crypto.randomUUID()};
  if(!rememberValue(householdKey,saved)) throw Error("Changes were not saved. Enable browser storage or free up space and retry.");
  adoptSnapshot(saved);
}
function persistPreview(before,after){
  if((browserSnapshot()?.snapshotId||"")!==snapshotId)
    throw Error("CareNet changed in another tab. Refresh before saving again.");
  const pending=new Set(pendingIds);
  const previous=new Map(before.items.filter(publicItem).map(item=>[item.id,item]));
  for(const item of after.items.filter(publicItem)){
    if(JSON.stringify(item)!==JSON.stringify(previous.get(item.id))) pending.add(item.id);
    previous.delete(item.id);
  }
  for(const id of previous.keys()) pending.add(id);
  writeSnapshot(after,[...pending]);
}
function reloadSnapshot(){
  const saved=browserSnapshot();
  if(!saved||saved.snapshotId===snapshotId) return;
  const me=db?.me||demoHouse.me;
  demoHouse={...adoptSnapshot(saved),me};
  if(!db){showDemoUsers();return;}
  db=demoHouse;
  if(!person(me)){
    rememberValue("signedIn",null);
    signOut();
    return;
  }
  render();
}
async function sharedRequest(update){
  const response=await fetch(syncUrl,{
    method:update?"PUT":"GET",headers:{"X-CareNet-Dev":"1",...(update?{"Content-Type":"application/json"}:{})},
    body:update?JSON.stringify(update):undefined,cache:"no-store",credentials:"omit",
    redirect:"error",signal:AbortSignal.timeout(3500)
  });
  if(!response.ok) throw Error("Sync failed: "+response.status);
  const shared=await response.json();
  if(!Number.isSafeInteger(shared.version)||!Array.isArray(shared.items)||!shared.items.every(publicItem))
    throw Error("Invalid shared data");
  return shared;
}
async function syncPreview(){
  if(!syncUrl||!db||syncing||dialog.open||document.hidden) return;
  syncing=true;
  try{
    reloadSnapshot();
    if(!db) return;
    const version=snapshotId, token=session;
    const stale=()=>!db||session!==token||version!==snapshotId||dialog.open||
      (browserSnapshot()?.snapshotId||"")!==version;
    const remote=await sharedRequest();
    if(stale())return;
    const pending=new Set(pendingIds);
    const local=db.items.filter(publicItem);
    let items=remote.items;
    if(!remote.version||pending.size){
      // Replay only local edits and tombstones, keeping unrelated changes from other browsers.
      const merged=new Map((remote.version?items:local).map(item=>[item.id,item]));
      for(const id of pending){
        const item=local.find(row=>row.id===id);
        if(item)merged.set(id,item);
        else merged.delete(id);
      }
      items=(await sharedRequest({version:remote.version,items:[...merged.values()]})).items;
      if(stale())return;
    }
    const changed=JSON.stringify(items)!==JSON.stringify(local);
    if(changed||pending.size||!version){
      const updated={...db,items:[...items,...db.items.filter(i=>!publicItem(i))]};
      writeSnapshot(updated,[]);
      db=updated;
      if(changed)render();
    }
    storageStatus("Shared records synced to local JSON");
  }catch(error){
    storageStatus(pendingIds.length?"Saved in this browser · JSON sync pending":"Browser storage · JSON sync unavailable");
  }finally{syncing=false;}
}
if(preview){
  storageStatus("Browser storage");
  window.addEventListener("storage",event=>{
    if(event.key===authPrefix+householdKey&&!dialog.open) reloadSnapshot();
  });
  if(syncUrl){
    setInterval(syncPreview,8000);
    window.addEventListener("online",syncPreview);
    document.addEventListener("visibilitychange",syncPreview);
  }
}

async function run(op,data={},id="",silent=false){
  if(busy) return false;
  const token=session;
  busy=true;
  $("#submit").disabled=true;
  try{
    let result, conflict=false;
    if(preview){
      if(op==="read"&&db){
        reloadSnapshot();
        if(!db)return false;
      }
      result=db?simulate(op,data,id):demoHouse;
      if(op!=="read") persistPreview(db,result);
    }
    else {
      const request=operation=>api(operation,operation==="read"?{}:data,id);
      let response=await request(op);
      if(token!==session) return false;
      if(response.status===409 && op!=="read"){
        const message=await response.text();
        if(!message.includes("Another person")) throw Error(message);
        conflict=true;
        response=await request("read");
      }
      if(!response.ok){
        if(response.status===401){
          const restoring=!db && op==="read" && silent;
          signOut();
          if(restoring) return false;
        }
        throw Error(await response.text());
      }
      result=await response.json();
    }
    if(token!==session) return false;
    const {issued,...state}=result;
    const signedIn=!db;
    const changed=db?.rev!==state.rev;
    db=state;
    if(preview&&op==="revoke") rememberValue("password."+id,null);
    if(signedIn) restorePage();
    $("#shell").hidden=false;
    $("#login").hidden=true;
    if(!silent||changed||$("#today").dataset.date!==today()) render();
    $("#today").dataset.date=today();
    if(conflict) throw Error("Someone else saved a change. Close this form and review the latest entries before retrying.");
    if(issued) invitation(op==="invite"?db.users.at(-1):person(id),issued);
    if(preview && syncUrl){
      if(pendingIds.length) storageStatus("Saved in this browser · JSON sync pending");
      void syncPreview();
    }
    $("#notice").textContent="";
    return true;
  }catch(error){
    if(!db) $("#login").hidden=false;
    const target=!db?"#loginError":dialog.open?"#problem":"#notice";
    $(target).textContent=error instanceof TypeError||error.name==="TimeoutError"?"Connection unavailable. Refresh to verify the latest changes.":error.message;
    return false;
  }finally{busy=false;$("#submit").disabled=false;}
}

$("#shell").addEventListener("click",event=>{
  const button=event.target.closest("[data-action]");
  if(button?.matches('a[href="#editor"],a[href="#visit-map"]')) event.preventDefault();
  if(!button) return;
  if(busy&&button.dataset.action!=="go"&&button.dataset.action!=="day"){
    $("#notice").textContent="Sync in progress. Please try again in a moment.";
    return;
  }
  const {action,id}=button.dataset;
  const item=db.items.find(i=>i.id===id);
  switch(action){
    case "go": selectPage(id);render();window.scrollTo(0,0);$("nav .active").scrollIntoView({block:"nearest",inline:"nearest"});break;
    case "visit":showVisit(id);break;
    case "zoom":zoomChange=Number(id);render();break;
    case "day":selected=id;render();break;
    case "add":editor(id);break;
    case "inviteMember":invitation(person(id));break;
    case "password":passwordEditor();break;
    case "reply":editor("board",{recipient:id});break;
    case "edit":editor(item.type,item);break;
    case "profile":
      if(person(id)&&(db.me==="admin"||id===db.me)) editor("profile",person(id));
      break;
    case "toggle":run("toggle",{},id);break;
    case "remove":if(confirm(item.type==="board"?"Remove this message from both boards? This cannot recall an email or text.":"Remove this entry for everyone?"))run(action,{},id);break;
    case "patient":
      if(confirm("Set "+nameOf(id)+" as the household patient? This replaces any previous patient and leaves permissions unchanged.")) run("patient",{},id);
      break;
    case "rotate":if(confirm("Invalidate this member’s current key and issue a replacement?"))run(action,{},id);break;
    case "revoke":if(confirm("Remove this member, their profile and availability? Their posts remain and assignments will be cleared."))run(action,{},id);break;
  }
});
$("#login").onsubmit=async event=>{
  event.preventDefault();
  const password=$("#key").value;
  $("#key").value="";
  $("#loginError").textContent="";
  $("#login button").disabled=true;
  try{
    if(preview){
      const choice=$("#demoUser").value;
      if(!demoHouse.users.some(u=>u.id===choice)||!await checkDemo(choice,password)){
        $("#loginError").textContent="Incorrect demo password.";
        $("#key").focus();
        return;
      }
      demoHouse.me=choice;
      rememberValue("remember",$("#remember").checked);
      const remembered=rememberDemo(choice);
      await run("read");
      if(!remembered&&$("#remember").checked) $("#notice").textContent="Browser storage is unavailable. This sign-in lasts until reload.";
    }else{
      const id=$("#accountId").value.trim();
      const proof=await deviceProof(id,password);
      if(await run("login",{proof,remember:$("#remember").checked},id)){
        rememberValue("lastId",$("#remember").checked?db.me:null);
        rememberValue("loggedOut",null);
        rememberValue("remember",$("#remember").checked);
      }
    }
  }catch(error){ $("#loginError").textContent=error.message; }
  finally{ $("#login button").disabled=false; }
};
$("#sync").onclick=()=>run("read");
$("#logout").onclick=async ()=>{
  if(preview){
    rememberValue("signedIn",null);
    signOut();
    return;
  }
  rememberValue("loggedOut",true);
  rememberValue("lastId",null);
  $("#accountId").value="";
  const pending=api("logout");
  signOut();
  $("#login button").disabled=true;
  try{
    const response=await pending;
    if(!response.ok&&response.status!==401) throw Error();
  }catch{
    $("#loginError").textContent="Could not confirm sign-out on the CYD. Clear site cookies before sharing this device.";
  }finally{ $("#login button").disabled=false; }
};
setInterval(()=>{
  if(db&&!preview&&!dialog.open&&!document.hidden) run("read",{},"",true);
},8000);

function sampleHousehold(){
    const stamp=new Date().toISOString();
    return {rev:2,me:"admin",patientId:"u1",users:[
      {id:"admin",name:"Morgan",phone:"(540) 555-0101",email:"morgan@example.com",place:"Caregiver location (demo)",lat:"37.25165173976258",lng:"-79.90616967964702"},
      {id:"u1",name:"Sam",phone:"(540) 555-0102",email:"sam@example.com",place:"Patient home (demo)",lat:"37.27342265847201",lng:"-80.01885546580831"},
      {id:"u2",name:"Lee",phone:"(540) 555-0103",email:"lee@example.com"}],
      items:[
        {id:"a",type:"task",author:"admin",assigned:"u1",title:"Pick up groceries",date:today(),time:"10:30"},
        {id:"b",type:"task",author:"u1",assigned:"u2",title:"Bring clean towels",date:today(),time:"15:00"},
        {id:"c",type:"appointment",author:"admin",assigned:"admin",title:"Care team check-in",date:today(),time:"14:00",place:"Appointment site (demo)",lat:"37.20744067517673",lng:"-79.96455398189727"},
        {id:"g",type:"appointment",author:"admin",assigned:"",title:"Follow-up visit",date:today(),time:"16:00",place:"",address:"",lat:"37.337723809606246",lng:"-79.98251838270076"},
        {id:"d",type:"availability",author:"u1",title:"Morning coverage",date:today(),time:"08:00",end:"12:00"},
        {id:"e",type:"board",author:"u2",recipient:"admin",title:"I’ll bring dinner this evening. Please leave the porch light on.",stamp},
        {id:"f",type:"chat",author:"u1",title:"I’m heading to the store. Do we need anything else?",stamp}
      ]};
}
function simulate(op,data,id){
  const state=structuredClone(db);
  if(state.me!=="admin" && ["invite","revoke","rotate","patient","editProfile"].includes(op))
    throw Error("Only the coordinator can make this change.");
  const original=state.items.find(i=>i.id===id);
  if(op==="direct"){
    if(!person(data.recipient)||data.recipient===state.me||!data.title) throw Error("Choose a recipient and enter a message.");
    state.items.push({...data,id:"i"+(++state.rev),type:"board",author:state.me});
    return state;
  }
  if(op==="save"&&(data.type==="board"||original?.type==="board")) throw Error("Direct messages cannot be edited.");
  if(op==="remove"&&original?.type==="board"){
    if(![original.author,original.recipient].includes(state.me)) throw Error("This message belongs to another conversation.");
  } else if((op==="remove"||op==="save") && id && (!original||!mine(original)))
    throw Error("Only the author or coordinator can change this entry.");
  if(op==="read") return state;
  const next=String(++state.rev);
  if(op==="profile"||op==="editProfile"){
    if(op==="editProfile"&&state.me!=="admin") throw Error("Only the coordinator can edit other profiles.");
    const user=state.users.find(u=>u.id===(op==="profile"?state.me:id));
    if(!user) throw Error("Member no longer exists.");
    for(const field of ["name","phone","email","place","address","lat","lng"]) user[field]=data[field];
  }
  if(op==="invite")state.users.push({id:"u"+next,name:data.name});
  if(state.me==="admin"&&["invite","profile","editProfile"].includes(op)){
    const target=op==="invite"?"u"+next:op==="profile"?state.me:id;
    if(data.patient===true)state.patientId=target;
    else if(data.patient===false&&target===state.patientId)delete state.patientId;
  }
  if(op==="invite")state.issued=demoPassword;
  if(op==="patient"&&state.me==="admin"&&person(id))state.patientId=id;
  if(op==="revoke"){
    if(state.patientId===id)delete state.patientId;
    state.users=state.users.filter(u=>u.id!==id);
    state.items=state.items.filter(i=>i.type!=="availability"||i.author!==id);
    state.items.forEach(i=>{if(i.assigned===id)i.assigned="";});
  }
  const item=state.items.find(i=>i.id===id);
  if(op==="save"){
    if(item)Object.assign(item,data);
    else state.items.push({...data,id:crypto.randomUUID(),author:state.me});
  }
  if(op==="toggle")item.done=!item.done;
  if(op==="remove")state.items=state.items.filter(i=>i.id!==id);
  return state;
}
// Revalidate after a back/forward-cache return without logging out on page changes.
window.addEventListener("pageshow",event=>{ if(event.persisted) location.reload(); });
if(preview){
  demoHouse=sampleHousehold();
  const directory=readValue("directory");
  if(Array.isArray(directory?.users)&&directory.users[0]?.id==="admin"&&Number.isSafeInteger(directory.rev)){
    demoHouse.users=directory.users.filter(u=>/^(admin|u[0-9]+)$/.test(u?.id)&&typeof u.name==="string")
      .map(({id,name})=>({...demoHouse.users.find(u=>u.id===id),id,name}));
    demoHouse.rev=directory.rev;
    if(!demoHouse.users.some(u=>u.id===demoHouse.patientId)) delete demoHouse.patientId;
  }
  try{
    const saved=browserSnapshot();
    if(saved) demoHouse={...adoptSnapshot(saved),me:"admin"};
  }catch{
    $("#login").hidden=false;
    $("#loginError").textContent="Cannot read saved household data. Back up the browser data before resetting it.";
    $("#login button").disabled=true;
    throw Error("Invalid CareNet household snapshot");
  }
  $("#demoPicker").hidden=false;
  $("#accountField").hidden=true;
  $("#remember").checked=readValue("remember")!==false;
  $("#loginHint").textContent="Fictional household · Initial password: "+demoPassword+". Use a test password only.";
  $("#credentialLabel").textContent="Demo password";
  $("#key").autocomplete="off";
  showDemoUsers();
  const remembered=readValue("signedIn");
  if(remembered && demoHouse.users.some(u=>u.id===remembered.id) &&
     remembered.version===(demoVerifier(remembered.id)?.salt||"")){
    demoHouse.me=remembered.id;
    run("read");
  }else $("#login").hidden=false;
}else{
  $("#remember").checked=readValue("remember")!==false;
  $("#accountId").value=readValue("lastId")||"";
  if(readValue("loggedOut")) $("#login").hidden=false;
  else run("read",{},"",true);
}
