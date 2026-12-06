// DematrixShop — сервер заявок и чата поддержки
// Запуск: node server.js   (Node 16+, без зависимостей)
// Сайт и API раздаются с одного адреса, данные лежат в data.json

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const ROOT = fs.existsSync(path.join(__dirname, "public", "index.html")) ? path.join(__dirname, "public") : __dirname;
const DATA_FILE = path.join(__dirname, "data.json");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Dematrix2026";

let db = { orders: [], chats: {}, seq: 1 };

function loadDb(){
  try{
    if(fs.existsSync(DATA_FILE)){ var _raw = fs.readFileSync(DATA_FILE, "utf8").replace(/^\uFEFF/, "").trim(); if(_raw) db = JSON.parse(_raw); }
  }catch(e){ console.error("db read error", e.message); }
  if(!Array.isArray(db.orders)) db.orders = [];
  if(!db.chats || typeof db.chats !== "object") db.chats = {};
  if(!db.seq) db.seq = db.orders.length + 1;
}
function saveDb(){
  try{ fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), "utf8"); }
  catch(e){ console.error("db write error", e.message); }
}
loadDb();

const ALLOWED = (process.env.ALLOWED_ORIGIN || "*").split(",").map(s => s.trim()).filter(Boolean);

function setCors(req, res){
  const origin = req.headers.origin || "";
  const allow = ALLOWED.indexOf("*") > -1 ? "*" : (ALLOWED.indexOf(origin) > -1 ? origin : ALLOWED[0] || "");
  if(allow){
    res.setHeader("Access-Control-Allow-Origin", allow);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pass");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function json(res, code, obj){
  const body = JSON.stringify(obj);
  res.writeHead(code, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"});
  res.end(body);
}
function readBody(req){
  return new Promise(function(resolve){
    const chunks = [];
    let size = 0;
    req.on("data", function(c){ chunks.push(c); size += c.length; if(size > 1e6) req.destroy(); });
    req.on("end", function(){
      try{
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      }catch(e){ resolve({}); }
    });
  });
}
function isAdmin(req){
  return (req.headers["x-admin-pass"] || "") === ADMIN_PASSWORD;
}
const MIME = {".html":"text/html; charset=utf-8", ".js":"application/javascript; charset=utf-8",
  ".css":"text/css; charset=utf-8", ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg",
  ".webp":"image/webp", ".svg":"image/svg+xml", ".json":"application/json; charset=utf-8", ".ico":"image/x-icon"};

const server = http.createServer(async function(req, res){
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  const p = url.pathname;

  setCors(req, res);
  if(req.method === "OPTIONS"){ res.writeHead(204); return res.end(); }

  // ---------- API ----------
  if(p === "/api/orders" && req.method === "GET"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    const status = url.searchParams.get("status");
    const list = status ? db.orders.filter(o => o.status === status) : db.orders;
    return json(res, 200, {orders: list.slice().sort((a,b) => (b.ts||0)-(a.ts||0))});
  }

  if(p === "/api/orders" && req.method === "POST"){
    const body = await readBody(req);
    const order = {
      id: "QR" + String(Date.now()).slice(-6),
      n: db.seq++,
      ts: Date.now(),
      sum: Number(body.sum) || 0,
      items: Array.isArray(body.items) ? body.items : [],
      names: Array.isArray(body.names) ? body.names : [],
      user: String(body.user || "").slice(0,120),
      email: String(body.email || "").slice(0,160),
      gameId: String(body.gameId || "").slice(0,40),
      method: String(body.method || "sbp").slice(0,20),
      status: "created"
    };
    db.orders.push(order);
    saveDb();
    return json(res, 200, {order: order});
  }

  if(p === "/api/orders/status" && req.method === "POST"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    const body = await readBody(req);
    const o = db.orders.find(x => x.id === body.id);
    if(!o) return json(res, 404, {error: "not found"});
    const allowed = ["created","paid","done","cancelled"];
    if(allowed.indexOf(body.status) === -1) return json(res, 400, {error: "bad status"});
    o.status = body.status;
    o.updated = Date.now();
    saveDb();
    return json(res, 200, {order: o});
  }

  if(p === "/api/order" && req.method === "GET"){
    const id = url.searchParams.get("id");
    const o = db.orders.find(x => x.id === id);
    if(!o) return json(res, 404, {error: "not found"});
    return json(res, 200, {order: {id: o.id, status: o.status, sum: o.sum, ts: o.ts}});
  }

  if(p === "/api/chats" && req.method === "GET"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    return json(res, 200, {chats: db.chats});
  }

  if(p === "/api/chat" && req.method === "POST"){
    const body = await readBody(req);
    const key = String(body.key || "guest").slice(0,160);
    const text = String(body.text || "").slice(0,1000);
    const from = body.from === "admin" ? "admin" : "user";
    if(!text) return json(res, 400, {error: "empty"});
    if(from === "admin" && !isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    if(!db.chats[key]) db.chats[key] = {msgs: [], name: String(body.name || "").slice(0,80), email: key};
    db.chats[key].msgs.push({from: from, text: text, ts: Date.now(), read: from === "admin"});
    db.chats[key].updated = Date.now();
    saveDb();
    return json(res, 200, {ok: true, chat: db.chats[key]});
  }

  if(p.startsWith("/api/chat/") && req.method === "GET"){
    const key = decodeURIComponent(p.slice("/api/chat/".length));
    return json(res, 200, {chat: db.chats[key] || {msgs: []}});
  }

  if(p === "/api/chat/read" && req.method === "POST"){
    if(!isAdmin(req)) return json(res, 401, {error: "unauthorized"});
    const body = await readBody(req);
    const c = db.chats[body.key];
    if(c) (c.msgs || []).forEach(m => { if(m.from === "user") m.read = true; });
    saveDb();
    return json(res, 200, {ok: true});
  }

  // ---------- статика ----------
  let file = p === "/" ? "/index.html" : p;
  file = path.normalize(file).replace(/^(\.\.[\/\\])+/, "");
  const full = path.join(ROOT, file);
  if(!full.startsWith(ROOT)) return json(res, 403, {error: "forbidden"});
  fs.readFile(full, function(err, data){
    if(err){
      res.writeHead(404, {"Content-Type": "text/plain; charset=utf-8"});
      return res.end("404");
    }
    res.writeHead(200, {"Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream"});
    res.end(data);
  });
});

server.listen(PORT, function(){
  console.log("DematrixShop server запущен на порту " + PORT);
  console.log("Админ-пароль: " + ADMIN_PASSWORD);
  console.log("Заявки: " + db.orders.length + ", чатов: " + Object.keys(db.chats).length);
});
