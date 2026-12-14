// Huddle: self-hosted chat server. Zero dependencies, needs Node 18+.
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_FILE || path.join(__dirname, "data.json");
let db = { users: {}, sessions: {}, channels: [{ id: "general", name: "general" }], messages: [] };
try { db = Object.assign(db, JSON.parse(fs.readFileSync(DATA, "utf8"))); } catch (e) {}
let t = null;
const save = () => { clearTimeout(t); t = setTimeout(() => fs.writeFile(DATA, JSON.stringify(db), () => {}), 300); };
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString("hex");
const clients = new Set();
const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
const broadcast = (type, data) => clients.forEach(c => c.res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`));
const attempts = {};
function limited(ip) { const n = Date.now(), a = (attempts[ip] = (attempts[ip] || []).filter(x => n - x < 60000)); a.push(n); return a.length > 10; }
function body(req) {
  return new Promise((ok, no) => {
    let s = ""; req.on("data", d => { s += d; if (s.length > 10000) { no(); req.destroy(); } });
    req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch (e) { no(); } });
  });
}
const who = (req, url) => {
  const tok = (req.headers.authorization || "").replace("Bearer ", "") || url.searchParams.get("token");
  return db.sessions[tok] || null;
};
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(__dirname, "public", "index.html")));
    }
    if (req.method === "POST" && (url.pathname === "/api/signup" || url.pathname === "/api/login")) {
      if (limited(req.socket.remoteAddress)) return send(res, 429, { error: "Too many attempts. Wait a minute." });
      const { name, password } = await body(req);
      if (!/^[A-Za-z0-9_]{3,20}$/.test(name || "")) return send(res, 400, { error: "Username: 3-20 letters, numbers or _" });
      if (typeof password !== "string" || password.length < 6 || password.length > 100) return send(res, 400, { error: "Password must be 6+ characters" });
      const key = name.toLowerCase();
      if (url.pathname === "/api/signup") {
        if (db.users[key]) return send(res, 409, { error: "That username is taken" });
        const salt = crypto.randomBytes(16).toString("hex");
        db.users[key] = { name, salt, hash: hash(password, salt) };
      } else {
        const u = db.users[key];
        const ok = u && crypto.timingSafeEqual(Buffer.from(u.hash, "hex"), Buffer.from(hash(password, u.salt), "hex"));
        if (!ok) return send(res, 401, { error: "Wrong username or password" });
      }
      const token = crypto.randomBytes(32).toString("hex");
      db.sessions[token] = db.users[key].name; save();
      return send(res, 200, { token, name: db.users[key].name });
    }
    const me = who(req, url);
    if (!me) return send(res, 401, { error: "Please log in" });
    if (req.method === "GET" && url.pathname === "/api/init")
      return send(res, 200, { me, channels: db.channels, messages: db.messages.slice(-300) });
    if (req.method === "GET" && url.pathname === "/api/stream") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.write(": hi\n\n"); const c = { res }; clients.add(c);
      const ping = setInterval(() => res.write(": ping\n\n"), 25000);
      return req.on("close", () => { clearInterval(ping); clients.delete(c); });
    }
    if (req.method === "POST" && url.pathname === "/api/messages") {
      const { ch, text } = await body(req);
      if (typeof text !== "string" || !text.trim() || text.length > 1000) return send(res, 400, { error: "Bad message" });
      if (!db.channels.some(c => c.id === ch)) return send(res, 400, { error: "No such channel" });
      const m = { id: crypto.randomUUID(), ch, user: me, text: text.trim(), ts: Date.now() };
      db.messages.push(m); if (db.messages.length > 5000) db.messages.splice(0, 1000);
      save(); broadcast("msg", m); return send(res, 200, m);
    }
    if (req.method === "POST" && url.pathname === "/api/channels") {
      const { name } = await body(req);
      if (!/^[A-Za-z0-9_-]{2,24}$/.test(name || "")) return send(res, 400, { error: "Channel: 2-24 letters, numbers, - or _" });
      const id = name.toLowerCase();
      if (db.channels.some(c => c.id === id)) return send(res, 409, { error: "Channel exists" });
      const c = { id, name }; db.channels.push(c); save(); broadcast("chan", c); return send(res, 200, c);
    }
    send(res, 404, { error: "Not found" });
  } catch (e) { send(res, 400, { error: "Bad request" }); }
}).listen(PORT, () => console.log("Huddle running on http://localhost:" + PORT));
