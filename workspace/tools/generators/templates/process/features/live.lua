-- {{TITLE}}: a live match (permaweb-frontend, references/live-play.md). It runs
-- on a second copy of this process on a HyperBEAM node's own scheduler, which
-- orders a message in well under a second. The wallet signs one Join that names
-- a session key; that key signs the moves.
-- A node orders a process's messages one at a time, about 6 to 10 a second in
-- all, so a message carries a batch of steps, never one step per key press.

local WIDTH, HEIGHT, MAX_PLAYERS, MAX_STEPS, IDLE = 16, 9, 8, 16, 300
App.limits.{{feature}} = { width = WIDTH, height = HEIGHT, players = MAX_PLAYERS, steps = MAX_STEPS }
local STEP = { u = { 0, -1 }, d = { 0, 1 }, l = { -1, 0 }, r = { 1, 0 } }

-- The coin's cell depends only on how many were taken, so every node agrees.
local function coin(n)
  local h = (n * 2654435761 + 12345) % 4294967296
  return { x = h % WIDTH, y = (h // 65536) % HEIGHT }
end

Setup(function(app)
  app.{{feature}} = app.{{feature}} or { players = {}, sessions = {}, count = 0, taken = 0, coin = coin(0) }
end)

local function drop(s, k)
  local p = s.players[k]
  if not p then return end
  s.sessions[key(p.session)] = nil
  s.players[k] = nil
  s.count = s.count - 1
end

-- Makes room by dropping the player idle the longest, once idle for IDLE slots.
local function make_room(s, slot)
  local oldest
  for k, p in pairs(s.players) do
    if not oldest or p.seen < s.players[oldest].seen or (p.seen == s.players[oldest].seen and k < oldest) then oldest = k end
  end
  if oldest and slot - s.players[oldest].seen >= IDLE then drop(s, oldest) end
end

--- Joins the match, signed by the wallet. The session key it names signs the moves.
--- @tags Session (the session key's address)
Handlers.{{Feature}}Join = function(app, msg, ctx)
  local s = app.{{feature}}
  local session, why = txid(msg.session, "Session")
  if not session then return reject(app, ctx, why) end
  if not ctx.from then return reject(app, ctx, "no sender") end
  if s.sessions[key(session)] then return reject(app, ctx, "this session key is already in use") end
  local k, slot = key(ctx.from), tonumber(ctx.slot) or 0
  local p = s.players[k]
  if p then
    s.sessions[key(p.session)] = nil
  else
    if s.count >= MAX_PLAYERS then make_room(s, slot) end
    if s.count >= MAX_PLAYERS then return reject(app, ctx, "full: " .. MAX_PLAYERS .. " players") end
    p = { by = ctx.from, x = s.count * 2 % WIDTH, y = s.count % HEIGHT, score = 0 }
    s.players[k] = p
    s.count = s.count + 1
  end
  p.session, p.seq, p.seen = session, 0, slot
  s.sessions[key(session)] = k
  return { joined = true }
end

--- Plays a batch of steps, signed by the session key.
--- @tags Seq (a whole number above the last one, so a copied message can't be replayed), Steps (1-16 of u, d, l, r)
Handlers.{{Feature}}Move = function(app, msg, ctx)
  local s = app.{{feature}}
  local p = s.players[s.sessions[key(ctx.from)] or ""]
  if not p then return reject(app, ctx, "join first") end
  local seq, why = int(msg.seq, "Seq", p.seq + 1)
  if not seq then return reject(app, ctx, why) end
  local steps, bad = text(msg.steps, "Steps", 1, MAX_STEPS)
  if not steps then return reject(app, ctx, bad) end
  if steps:find("[^udlr]") then return reject(app, ctx, "Steps may hold only u, d, l and r") end
  for i = 1, #steps do
    local c = steps:sub(i, i)
    p.x = math.max(0, math.min(WIDTH - 1, p.x + STEP[c][1]))
    p.y = math.max(0, math.min(HEIGHT - 1, p.y + STEP[c][2]))
    if p.x == s.coin.x and p.y == s.coin.y then
      p.score, s.taken = p.score + 1, s.taken + 1
      s.coin = coin(s.taken)
    end
  end
  p.seq, p.seen = seq, tonumber(ctx.slot) or p.seen
  return { seq = seq }
end

--- Leaves the match, signed by the wallet or its session key.
--- @tags none
Handlers.{{Feature}}Leave = function(app, _msg, ctx)
  local s = app.{{feature}}
  local k = s.sessions[key(ctx.from)] or key(ctx.from)
  if not s.players[k] then return reject(app, ctx, "not in the match") end
  drop(s, k)
  return { left = true }
end

--- The match now: the board, the coin and every player with the last Seq played.
--- @params none
Reads.{{Feature}}State = function(app)
  local s, players = app.{{feature}}, {}
  for _, p in pairs(s.players) do
    players[#players + 1] = { by = p.by, x = p.x, y = p.y, score = p.score, seq = p.seq, session = p.session }
  end
  table.sort(players, function(a, b) return a.by < b.by end)
  return { width = WIDTH, height = HEIGHT, coin = s.coin, players = players }
end
