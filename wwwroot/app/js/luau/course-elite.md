# Speed | Measure first, then make it fast
## el-measure | Measure before you change | os.clock, growth, and where the time really goes
Guessing what is slow is nearly always wrong. Measure. `os.clock()` counts seconds with a very fine clock, and one run is never enough.
```lua
local function measure(name, times, fn)
	fn() -- one run to warm up
	local start = os.clock()
	for _ = 1, times do
		fn()
	end
	local each = (os.clock() - start) / times
	print(string.format("%-14s %.3f ms", name, each * 1000))
end

local list, set = {}, {}
for i = 1, 2000 do
	list[i] = i
	set[i] = true
end

measure("search a list", 50, function()
	local found = 0
	for i = 1, 2000, 20 do
		if table.find(list, i) then
			found += 1
		end
	end
	return found
end)
measure("look in a set", 50, function()
	local found = 0
	for i = 1, 2000, 20 do
		if set[i] then
			found += 1
		end
	end
	return found
end)
```
The numbers here are from this practice runner, not from Roblox. What carries over is the **growth**: with ten times as many entries, the list takes ten times as long, and the set takes just as long as before.
| How it grows | Example | 100 things | 10,000 things |
| Always the same | A key in a table | 1 | 1 |
| With the number | One loop | 100 | 10,000 |
| With its square | Everyone against everyone | 10,000 | 100,000,000 |
A frame at 60 per second lasts 16.7 milliseconds, for everything together. If your script takes 3 of them, that is a lot.
In Studio use the **Script Profiler** to see which functions take the time, and the **MicroProfiler** (Ctrl F6) to see single frames. `debug.profilebegin("name")` and `debug.profileend()` put your own label into it.
! Fast code that runs once at the start is wasted work. Look for what runs every frame, for every player or for every part.
? 50 players, and each one is compared with each other one every frame. Then 100 players join. How much more work is it?
- Twice as much
+ About nine times as much
- The same
= 50 times 50 is 2,500. 150 times 150 is 22,500. Squares are what kills servers.
> `common(a, b)` counts how many entries of `a` are also in `b`. Make it grow with the number of entries, not with its square. Nothing appears twice in a list.
```start
local function common(a, b)
	local n = 0
	for _, x in a do
		for _, y in b do
			if x == y then
				n += 1
			end
		end
	end
	return n
end

print(common({ 1, 2, 3 }, { 2, 3, 4 }))
```
```check
assert(common({ 1, 2, 3 }, { 2, 3, 4 }) == 2, "{1, 2, 3} and {2, 3, 4} have two in common.")
assert(common({}, { 1 }) == 0, "An empty list has nothing in common.")
local reads = 0
local function counted(n, from)
	local real = {}
	for i = 1, n do
		real[i] = from + i
	end
	return setmetatable({}, {
		__iter = function()
			return function(_, i)
				i = (i or 0) + 1
				reads += 1
				if real[i] then
					return i, real[i]
				end
				return nil
			end
		end,
		__len = function()
			return n
		end,
		__index = function(_, i)
			reads += 1
			return real[i]
		end,
	})
end
assert(common(counted(300, 0), counted(300, 150)) == 150, "Two lists of 300 that overlap by half should give 150.")
assert(reads < 2000, `It still looks at {reads} entries for two lists of 300. Make a set from one of them first.`)
```
```answer
local function common(a, b)
	local has = {}
	for _, y in b do
		has[y] = true
	end
	local n = 0
	for _, x in a do
		if has[x] then
			n += 1
		end
	end
	return n
end

print(common({ 1, 2, 3 }, { 2, 3, 4 }))
```
~ One loop over b that fills a set, then one loop over a that asks the set.

## el-pool | Pools instead of garbage | Reuse parts, tables and UI slots
`Instance.new` and `Destroy` are expensive, and every table you throw away has to be collected later. For things that come and go all the time (bullets, damage numbers, inventory slots) keep the used ones and hand them out again.
```lua
local Pool = {}
Pool.__index = Pool

function Pool.new(make, reset)
	return setmetatable({ free = {}, make = make, reset = reset, made = 0 }, Pool)
end

function Pool:Take()
	local thing = table.remove(self.free)
	if not thing then
		thing = self.make()
		self.made += 1
	end
	return thing
end

function Pool:Give(thing)
	self.reset(thing)
	table.insert(self.free, thing)
end

local bullets = Pool.new(function()
	local part = Instance.new("Part")
	part.Name = "Bullet"
	part.Anchored = true
	part.Parent = workspace
	return part
end, function(part)
	part.Position = Vector3.new(0, 10000, 0) -- far away, instead of taking it out of workspace
end)

for shot = 1, 20 do
	local b = bullets:Take()
	b.Position = Vector3.new(shot, 5, 0)
	task.delay(0.1, function()
		bullets:Give(b)
	end)
	task.wait(0.05)
end
print("20 shots,", bullets.made, "parts")
```
Moving a part is cheap, changing its `Parent` is not. That is why resting parts wait far away.
A bag with 500 items works the same in UI: make only the slots that fit on the screen plus one row, and fill them with other items while the player scrolls.
For plain tables: `table.create(n)` makes room at once, and `table.clear(t)` empties a table but keeps its room for the next frame.
! The classic pool bug: something is given back but still used somewhere, or given back twice. Then two bullets share one part. Reset everything, and forget your variable after `Give`.
? When is a pool not worth it?
- For damage numbers
+ For a boss that appears once in ten minutes
- For bullets
= Pools pay off when many things live briefly. Otherwise they are only more code.
> Protect the pool: `Give` must ignore a thing that is already in the pool, and `Take` must never hand out more than `max` things at the same time (it returns nil then).
```start
local Pool = {}
Pool.__index = Pool

function Pool.new(make, max)
	return setmetatable({ free = {}, make = make, max = max }, Pool)
end

function Pool:Take()
	return table.remove(self.free) or self.make()
end

function Pool:Give(thing)
	table.insert(self.free, thing)
end
```
```check
local n = 0
local p = Pool.new(function()
	n += 1
	return { id = n }
end, 2)
local a, b = p:Take(), p:Take()
assert(a and b and a ~= b, "The first two should be two different things.")
assert(p:Take() == nil, "With a maximum of 2, the third Take should give nil.")
p:Give(a)
p:Give(a)
local c = p:Take()
assert(c == a, "The one that was given back should be reused.")
assert(p:Take() == nil, "It was given back twice, and now two users hold the same thing, or more than 2 are out.")
p:Give({ id = 99 })
p:Give(b)
assert(p:Take() == b, "Only things that came from this pool should be handed out.")
assert(n == 2, `Only 2 should have been made, not {n}.`)
```
```answer
local Pool = {}
Pool.__index = Pool

function Pool.new(make, max)
	return setmetatable({ free = {}, make = make, max = max, out = {}, count = 0 }, Pool)
end

function Pool:Take()
	if self.count >= self.max then
		return nil
	end
	local thing = table.remove(self.free) or self.make()
	self.out[thing] = true
	self.count += 1
	return thing
end

function Pool:Give(thing)
	if not self.out[thing] then
		return
	end
	self.out[thing] = nil
	self.count -= 1
	table.insert(self.free, thing)
end
```
~ Remember in a set which things are out. Give only accepts what is in that set.

## el-buffer | Buffers and bits | Send a tenth of the data
A `buffer` is a block of bytes. You decide what each byte means. The same data as a table costs many times more, because names and types travel with it.
```lua
-- One NPC: id (2 bytes), x and z in tenths of a stud (2 each), health in percent (1), flags (1)
local BYTES = 8

local function pack(list)
	local b = buffer.create(#list * BYTES)
	for i, npc in list do
		local at = (i - 1) * BYTES
		buffer.writeu16(b, at, npc.id)
		buffer.writei16(b, at + 2, math.round(npc.x * 10))
		buffer.writei16(b, at + 4, math.round(npc.z * 10))
		buffer.writeu8(b, at + 6, math.round(npc.health * 100))
		buffer.writeu8(b, at + 7, bit32.bor(if npc.angry then 1 else 0, if npc.boss then 2 else 0))
	end
	return b
end

local function unpackAll(b)
	local list = {}
	for at = 0, buffer.len(b) - BYTES, BYTES do
		local flags = buffer.readu8(b, at + 7)
		table.insert(list, {
			id = buffer.readu16(b, at),
			x = buffer.readi16(b, at + 2) / 10,
			z = buffer.readi16(b, at + 4) / 10,
			health = buffer.readu8(b, at + 6) / 100,
			angry = bit32.btest(flags, 1),
			boss = bit32.btest(flags, 2),
		})
	end
	return list
end

local b = pack({ { id = 7, x = 12.34, z = -80.5, health = 0.755, angry = true }, { id = 300, x = 0, z = 5, health = 1, boss = true } })
print(buffer.len(b), "bytes for two NPCs")
for _, npc in unpackAll(b) do
	print(npc.id, npc.x, npc.z, npc.health, npc.angry, npc.boss)
end
```
| Type | Bytes | Holds |
| `u8`, `i8` | 1 | 0 to 255, -128 to 127 |
| `u16`, `i16` | 2 | 0 to 65,535, -32,768 to 32,767 |
| `u32`, `i32` | 4 | 0 to about 4.29 billion, plus or minus 2.1 billion |
| `f32` | 4 | Decimal numbers, about 7 digits |
| `f64` | 8 | What Luau uses for every number |
Bytes are counted from **0**, not from 1. Rounding is a choice: a tenth of a stud is invisible for an NPC across the map.
For things that are sent all the time and may get lost (positions, effects) use an `UnreliableRemoteEvent`. It may drop messages or change their order, and it drops everything over 1,000 bytes.
Libraries such as Zap or ByteNet write this code for you from a description. They are under Resources.
! A number that doesn't fit wraps around: 300 written as `u8` becomes 44. Clamp first. And when a client sends you a buffer, check its length before you read.
? 8 flags such as angry, boss, frozen. How many bytes do they need?
- 8, one for each
+ 1, one bit for each
- 16
= A byte has 8 bits. bit32.bor puts them in, bit32.btest asks for one.
> Pack a colour of three numbers from 0 to 255 into **one** number of 24 bits, and get it back: `pack(r, g, b)` and `unpackColor(n)`.
```start
local function pack(r, g, b)
	return r + g + b
end

local function unpackColor(n)
	return n, n, n
end

print(unpackColor(pack(255, 128, 0)))
```
```check
assert(pack(255, 128, 0) == 16744448, "255, 128, 0 should be 16744448 (FF8000).")
for _, c in { { 0, 0, 0 }, { 1, 2, 3 }, { 255, 255, 255 }, { 18, 200, 77 } } do
	local r, g, b = unpackColor(pack(c[1], c[2], c[3]))
	assert(r == c[1] and g == c[2] and b == c[3], `{c[1]}, {c[2]}, {c[3]} came back as {r}, {g}, {b}.`)
end
```
```answer
local function pack(r, g, b)
	return bit32.bor(bit32.lshift(r, 16), bit32.lshift(g, 8), b)
end

local function unpackColor(n)
	return bit32.band(bit32.rshift(n, 16), 255), bit32.band(bit32.rshift(n, 8), 255), bit32.band(n, 255)
end

print(unpackColor(pack(255, 128, 0)))
```
~ Red is shifted left by 16 bits, green by 8. To read, shift back and keep the last 8 bits with bit32.band(x, 255).

## el-grid | Who is near? | A spatial grid instead of everyone against everyone
100 towers and 500 enemies: asking each pair is 50,000 distances per frame. Cut the map into cells instead, and only look into the cells around you.
```lua
local CELL = 20
local cells = {}

local function key(x, z)
	return Vector2.new(x // CELL, z // CELL)
end

local function insert(thing)
	local k = tostring(key(thing.x, thing.z))
	cells[k] = cells[k] or {}
	table.insert(cells[k], thing)
end

local looked = 0
local function near(x, z, radius)
	local found = {}
	local low, high = key(x - radius, z - radius), key(x + radius, z + radius)
	for cx = low.X, high.X do
		for cz = low.Y, high.Y do
			for _, thing in cells[tostring(Vector2.new(cx, cz))] or {} do
				looked += 1
				local dx, dz = thing.x - x, thing.z - z
				if dx * dx + dz * dz <= radius * radius then
					table.insert(found, thing)
				end
			end
		end
	end
	return found
end

local rng = Random.new(1)
for i = 1, 2000 do
	insert({ id = i, x = rng:NextNumber(0, 1000), z = rng:NextNumber(0, 1000) })
end
print(#near(500, 500, 30), "are near, and it looked at", looked, "of 2000")
```
Squared distances save the square root. `dx * dx + dz * dz <= radius * radius` gives the same answer.
Text as a key is easy to read, but makes garbage. In hot code use one number: `cx * 65536 + cz`, or a table of tables.
Choose cells about as big as your usual radius. Too small: many cells to visit. Too big: too many things in each.
For parts, Roblox has this built in: `workspace:GetPartBoundsInRadius`. Your own grid is for data without parts, such as thousands of simulated enemies.
! Things that move have to change their cell. Do it only when the cell really changes, not every frame.
? A cell is 20 studs and the radius is 30. How many cells may be looked at?
- 1
- 9
+ Up to 16
= 60 studs across can touch four cells in each direction.
> Finish `Grid:Move(id, x, z)`: it puts the thing into the cell of the new place and takes it out of the old one. `Grid:Count(x, z)` tells how many are in the cell there.
```start
local Grid = {}
Grid.__index = Grid

function Grid.new(size)
	return setmetatable({ size = size, cells = {}, where = {} }, Grid)
end

function Grid:Key(x, z)
	return `{x // self.size},{z // self.size}`
end

function Grid:Move(id, x, z)
	local k = self:Key(x, z)
	self.cells[k] = self.cells[k] or {}
	table.insert(self.cells[k], id)
end

function Grid:Count(x, z)
	local n = 0
	for _ in self.cells[self:Key(x, z)] or {} do
		n += 1
	end
	return n
end
```
```check
local g = Grid.new(10)
g:Move("a", 5, 5)
g:Move("b", 6, 6)
assert(g:Count(1, 1) == 2, "Two things are in the first cell.")
g:Move("a", 7, 7)
assert(g:Count(1, 1) == 2, "Moving inside a cell must not count twice.")
g:Move("a", 25, 5)
assert(g:Count(1, 1) == 1 and g:Count(21, 9) == 1, "After moving to another cell it should only be in the new one.")
g:Move("a", -3, 5)
assert(g:Count(-9, 1) == 1 and g:Count(1, 1) == 1, "Places below 0 have their own cells.")
assert(next(g.cells["2,0"] or {}) == nil, "The old cell should be empty.")
```
```answer
local Grid = {}
Grid.__index = Grid

function Grid.new(size)
	return setmetatable({ size = size, cells = {}, where = {} }, Grid)
end

function Grid:Key(x, z)
	return `{x // self.size},{z // self.size}`
end

function Grid:Move(id, x, z)
	local k, old = self:Key(x, z), self.where[id]
	if k == old then
		return
	end
	if old then
		self.cells[old][id] = nil
	end
	self.cells[k] = self.cells[k] or {}
	self.cells[k][id] = true
	self.where[id] = k
end

function Grid:Count(x, z)
	local n = 0
	for _ in self.cells[self:Key(x, z)] or {} do
		n += 1
	end
	return n
end
```
~ Make each cell a set, with the id as the key. self.where[id] remembers the cell it is in now.

## el-parallel | Native code and parallel Luau | When one core and plain bytecode are not enough
Two switches for heavy maths. Both only help **after** you have measured, and after the algorithm is right.
**Native code.** `--!native` at the top compiles the functions of a server Script to machine code. `@native` in front of a function does it for that one only. It helps with loops full of numbers, vectors and buffers. It does little for code that mostly calls Roblox functions, and it costs memory and start-up time, so don't put it everywhere.
```lua
--!native
-- With types, the compiler knows what it gets and leaves out checks
local function sum(list: { number }): number
	local total = 0
	for _, n in list do
		total += n
	end
	return total
end

local numbers = table.create(1000, 0.5)
print(sum(numbers))
```
**Parallel Luau.** Scripts under different `Actor` instances can run on several cores. They can read the game at the same time, but not change most of it. So you calculate in parallel and write in series. This one only runs in Studio, so read it:
| Line | What it does |
| `task.desynchronize()` | From here on it runs in parallel |
| `task.synchronize()` | Back in line: now you may change Instances |
| `signal:ConnectParallel(fn)` | The function begins in parallel |
| `actor:SendMessage(topic, ...)` | Gives work to another Actor |
| `SharedTable` | Data that several Actors use without copying |
The pattern is always the same: one Actor for each group of NPCs. On Heartbeat, in parallel, each looks for targets and works out paths. Then `task.synchronize()`, and it moves its own NPCs.
The practice is to **split** the work evenly. This is plain Luau, and works here:
```lua
local function split(list, parts)
	local out = {}
	for p = 1, parts do
		out[p] = {}
	end
	for i, thing in list do
		table.insert(out[(i - 1) % parts + 1], thing)
	end
	return out
end

for i, share in split({ "a", "b", "c", "d", "e", "f", "g" }, 3) do
	print(`Actor {i}:`, table.concat(share, " "))
end
```
! `require` can't be called while in parallel. Load modules first. And each Actor gets its **own copy** of a module, so a counter in a module isn't shared.
? An NPC script does raycasts in parallel and then sets `Humanoid.WalkSpeed`. What is missing in between?
- `task.wait()`
+ `task.synchronize()`
- A second Actor
= Reading and calculating may happen in parallel. Changing properties has to be back in series.
> Another way to keep frames smooth is to spread work over time. Write `spread(list, budget, work)`: it calls `work` for each entry and does `task.wait()` after every `budget` entries, but not after the last one.
```start
local function spread(list, budget, work)
	for _, thing in list do
		work(thing)
	end
end
```
```after
local times = {}
local list = table.create(10, 1)
spread(list, 4, function()
	table.insert(times, os.clock())
	print("work", #times)
end)
print("spread is done")
```
```check
local real, waits, seen = task.wait, 0, {}
assert(string.find(OUT, "work 10", 1, true), "All ten entries should be worked on.")
assert(string.find(SRC, "task.wait", 1, true), "It never waits, so everything lands in one frame.")
local marks = {}
local thread = coroutine.create(function()
	local env = { 1, 2, 3, 4, 5, 6, 7, 8 }
	spread(env, 4, function(n)
		table.insert(seen, n)
		table.insert(marks, #seen)
	end)
	waits = -1
end)
coroutine.resume(thread)
assert(#seen == 4, `Before the first wait there should be 4 entries done, not {#seen}.`)
coroutine.resume(thread)
assert(#seen == 8 and waits == -1, "After the last entry it should not wait again.")
assert(real, "")
```
```answer
local function spread(list, budget, work)
	for i, thing in list do
		work(thing)
		if i % budget == 0 and i < #list then
			task.wait()
		end
	end
end
```
~ i % budget == 0 tells you that a group is full. The last entry is #list.

# Algorithms | Heaps, paths, luck and landscapes
## el-heap | A priority queue | The next event, without sorting
"Which cooldown ends next?", "which path looks best?": you need the smallest of many again and again, while new ones arrive. Sorting each time is waste. A **heap** keeps only the smallest on top, and adding or taking costs a handful of steps, even with thousands of entries.
```lua
local Heap = {}
Heap.__index = Heap

function Heap.new()
	return setmetatable({}, Heap)
end

function Heap:Push(value, rank)
	local i = #self + 1
	self[i] = { value = value, rank = rank }
	while i > 1 and self[i // 2].rank > self[i].rank do -- climb while the parent is bigger
		self[i], self[i // 2] = self[i // 2], self[i]
		i //= 2
	end
end

function Heap:Pop()
	local top, last = self[1], table.remove(self)
	if not top then
		return nil
	end
	if #self > 0 then
		self[1] = last
		local i = 1
		while true do -- sink while a child is smaller
			local small = i
			for child = i * 2, i * 2 + 1 do
				if self[child] and self[child].rank < self[small].rank then
					small = child
				end
			end
			if small == i then
				break
			end
			self[i], self[small] = self[small], self[i]
			i = small
		end
	end
	return top.value, top.rank
end

local events = Heap.new()
events:Push("boss", 90)
events:Push("chest", 15)
events:Push("rain", 40)
events:Push("coins", 5)
for _ = 1, 4 do
	print(events:Pop())
end
```
It is a tree in a plain list: the children of number `i` are `2 * i` and `2 * i + 1`, its parent is `i // 2`. No links, no extra tables.
With one heap, a single loop can run thousands of timers: look at the top, wait until then, do it, repeat.
! A heap is **not** a sorted list. Only the first entry is certain. If you need all in order, take them out one by one, or sort once.
? 10,000 timers are running. How many entries does a Push compare with at most?
- 10,000
- 5,000
+ About 14
= Each step up halves the number, and 2 to the power of 14 is 16,384.
> With a heap at hand, write `merge(lists)`: it takes several lists that are already sorted and returns one sorted list. Any way that gives the right result is fine.
```start
local function merge(lists)
	return lists[1]
end

print(table.concat(merge({ { 1, 5, 9 }, { 2, 6 }, { 0, 7 } }), " "))
```
```check
local function m(lists)
	return table.concat(merge(lists), " ")
end
assert(m({ { 1, 5, 9 }, { 2, 6 }, { 0, 7 } }) == "0 1 2 5 6 7 9", "It should give 0 1 2 5 6 7 9, and gave " .. m({ { 1, 5, 9 }, { 2, 6 }, { 0, 7 } }))
assert(m({}) == "" and m({ {}, { 3 } }) == "3", "Empty lists should be fine.")
assert(m({ { 1, 1 }, { 1 } }) == "1 1 1", "Equal numbers must all be kept.")
local a = { 1, 4 }
merge({ a, { 2 } })
assert(#a == 2, "The lists that come in should not be changed.")
```
```answer
local function merge(lists)
	local at, out = {}, {}
	for i in lists do
		at[i] = 1
	end
	while true do
		local best = nil
		for i, list in lists do
			local value = list[at[i]]
			if value ~= nil and (best == nil or value < lists[best][at[best]]) then
				best = i
			end
		end
		if best == nil then
			return out
		end
		table.insert(out, lists[best][at[best]])
		at[best] += 1
	end
end

print(table.concat(merge({ { 1, 5, 9 }, { 2, 6 }, { 0, 7 } }), " "))
```
~ Remember for each list how far you are. Then take the smallest of the front entries, again and again.

## el-path | Find the way: A* | Pathfinding on a grid of your own
`PathfindingService` walks characters through a 3D world. For tower defence, board games, builders or thousands of units you often have a **grid**, and A* (say "A star") on it is short and fast.
It always goes on from the cell with the smallest `steps so far + guess to the goal`. The guess pulls it in the right direction.
```lua
local MAP = {
	"S..#....",
	".#.#.##.",
	".#...#..",
	".#####.#",
	".......G",
}

local function find(what)
	for y, row in MAP do
		local x = string.find(row, what, 1, true)
		if x then
			return x, y
		end
	end
	return nil
end

local sx, sy = find("S")
local gx, gy = find("G")
local WIDE = #MAP[1]
local function id(x, y)
	return (y - 1) * WIDE + x
end
local function guess(x, y)
	return math.abs(x - gx) + math.abs(y - gy)
end

local open = { { x = sx, y = sy } }
local steps, from = { [id(sx, sy)] = 0 }, {}
local looked = 0
while #open > 0 do
	local best = 1 -- with a heap this is quicker
	for i, c in open do
		if steps[id(c.x, c.y)] + guess(c.x, c.y) < steps[id(open[best].x, open[best].y)] + guess(open[best].x, open[best].y) then
			best = i
		end
	end
	local now = table.remove(open, best)
	looked += 1
	if now.x == gx and now.y == gy then
		break
	end
	for _, d in { { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } } do
		local x, y = now.x + d[1], now.y + d[2]
		local free = MAP[y] and x >= 1 and x <= WIDE and string.sub(MAP[y], x, x) ~= "#"
		local n = steps[id(now.x, now.y)] + 1
		if free and n < (steps[id(x, y)] or math.huge) then
			steps[id(x, y)] = n
			from[id(x, y)] = now
			table.insert(open, { x = x, y = y })
		end
	end
end

local rows = {}
for y, row in MAP do
	rows[y] = string.split(row, "")
end
local back = from[id(gx, gy)]
while back and not (back.x == sx and back.y == sy) do
	rows[back.y][back.x] = "o"
	back = from[id(back.x, back.y)]
end
for _, row in rows do
	print(table.concat(row))
end
print(steps[id(gx, gy)], "steps, looked at", looked, "cells")
```
The way is read **backwards**: every cell remembers where it was reached from.
The guess must never be too high, or the way found may not be the shortest. On a grid with four directions, count the steps as if there were no walls.
Many units with the **same** goal, as in tower defence? Search once from the goal over the whole map, and let every unit walk to the neighbour with the smallest number. That is a flow field.
! If there is no way, the loop simply ends with an empty list. Handle that, or your unit stands still for ever.
? What does A* do if the guess is always 0?
- It finds nothing
+ It still finds the shortest way, but looks in all directions equally
- It runs in circles
= Without a guess it is Dijkstra's algorithm: right, but it looks at more cells.
> Write `distance(map, goalX, goalY)`: a table `d[y][x]` with the number of steps from each free cell to the goal, four directions. Cells that can't be reached, and walls, stay nil. This is a flow field.
```start
local function distance(map, goalX, goalY)
	local d = {}
	for y in map do
		d[y] = {}
	end
	d[goalY][goalX] = 0
	return d
end
```
```check
local d = distance({ "..#.", ".##.", "...." }, 1, 1)
assert(d[1][1] == 0 and d[1][2] == 1 and d[2][1] == 1, "The goal is 0, and its neighbours are 1.")
assert(d[3][4] == 5, "The corner at the bottom right is 5 steps away, not " .. tostring(d[3][4]))
assert(d[1][4] == 7, "The top right corner is 7 steps away, around the wall, not " .. tostring(d[1][4]))
assert(d[1][3] == nil, "A wall has no distance.")
local e = distance({ ".#." }, 1, 1)
assert(e[1][3] == nil, "A cell that can't be reached should stay nil.")
```
```answer
local function distance(map, goalX, goalY)
	local d = {}
	for y in map do
		d[y] = {}
	end
	d[goalY][goalX] = 0
	local queue, at = { { goalX, goalY } }, 1
	while queue[at] do
		local x, y = queue[at][1], queue[at][2]
		at += 1
		for _, s in { { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } } do
			local nx, ny = x + s[1], y + s[2]
			local cell = map[ny] and nx >= 1 and string.sub(map[ny], nx, nx) or ""
			if cell == "." and d[ny][nx] == nil then
				d[ny][nx] = d[y][x] + 1
				table.insert(queue, { nx, ny })
			end
		end
	end
	return d
end
```
~ A queue: begin with the goal, and give each new neighbour one more than the cell you come from. Go through the queue with a counter instead of table.remove.

## el-luck | Luck you can trust | Weights, seeds, and testing chances
A drop table has weights. Add them up, take a random point on that line, and see in whose part it lies. The important half is the second one: **test** what really comes out.
```lua
local LOOT = {
	{ name = "Common", weight = 80 },
	{ name = "Rare", weight = 18 },
	{ name = "Legendary", weight = 2 },
}

local function roll(rng, loot)
	local total = 0
	for _, entry in loot do
		total += entry.weight
	end
	local point = rng:NextNumber() * total
	for _, entry in loot do
		point -= entry.weight
		if point < 0 then
			return entry.name
		end
	end
	return loot[#loot].name
end

local rng, count = Random.new(7), {}
local TIMES = 20000
for _ = 1, TIMES do
	local name = roll(rng, LOOT)
	count[name] = (count[name] or 0) + 1
end
for _, entry in LOOT do
	print(string.format("%-10s %.1f%%", entry.name, count[entry.name] / TIMES * 100))
end
```
With `Random.new(seed)` the same seed gives the same results: perfect for tests, for daily shops that are equal on all servers (use the date as the seed), and for finding a bug again.
Pure luck is cruel: at 2%, about one player in eight still has nothing after 100 rolls. Many games therefore count the misses and guarantee a hit after a while, and tell the players so.
! If players pay for random items with Robux, directly or through a currency they bought, Roblox requires you to show the odds before they buy, and to respect `PolicyService` for places where it isn't allowed. Read the current rules before you build it.
? Why should the roll happen on the server?
- `Random` doesn't exist on the client
+ A client could roll again and again until it likes the result
- It is faster there
= Whoever rolls decides. That must not be the player's own computer.
> Write `rollWithPity(rng, misses)`: a Legendary has a chance of 2%, and is certain when `misses` is 49 or more. Return whether it hit, and the new number of misses.
```start
local function rollWithPity(rng, misses)
	return rng:NextNumber() < 0.02, misses
end
```
```check
local rng2 = Random.new(3)
local misses, longest, hits, run = 0, 0, 0, 0
for _ = 1, 20000 do
	local hit
	hit, misses = rollWithPity(rng2, misses)
	assert(typeof(hit) == "boolean" and typeof(misses) == "number", "Return two values: true or false, and a number.")
	run += 1
	if hit then
		assert(misses == 0, "After a hit, the misses should start at 0 again.")
		longest = math.max(longest, run)
		hits += 1
		run = 0
	end
end
assert(longest <= 50, `Somebody had to roll {longest} times. The 50th has to hit.`)
assert(longest == 50, "The guarantee comes too early.")
assert(hits > 400 and hits < 800, `{hits} hits in 20,000 rolls doesn't fit a chance of 2% with a guarantee.`)
```
```answer
local function rollWithPity(rng, misses)
	if misses >= 49 or rng:NextNumber() < 0.02 then
		return true, 0
	end
	return false, misses + 1
end
```
~ Two ways to hit: misses is 49 or more, or the roll is under 0.02. Return 0 misses then, otherwise one more.

## el-noise | Worlds from a seed | math.noise, layers, and why everybody sees the same
`math.noise(x, y, z)` gives smooth random values, usually between -1 and 1. Neighbouring points are similar, so it looks like hills. The same input always gives the same output, on every server and every client.
```lua
local SEED, WIDE, HIGH = 12.7, 56, 14

local function height(x, z)
	local h, size, strength = 0, 18, 1
	for _ = 1, 3 do -- big shapes first, then finer and weaker ones
		h += math.noise(x / size, z / size, SEED) * strength
		size /= 2
		strength /= 2
	end
	return h
end

local SIGNS = { "~", "~", ".", ":", "^", "A" }
for z = 1, HIGH do
	local row = {}
	for x = 1, WIDE do
		local level = math.clamp(math.floor((height(x, z) + 0.75) / 1.5 * #SIGNS) + 1, 1, #SIGNS)
		row[x] = SIGNS[level]
	end
	print(table.concat(row))
end
```
Layers make it look natural: one for mountains, a finer and weaker one for hills, one more for bumps. They are called octaves.
Because the world follows from the seed, you save only the **seed** and what players changed. A map of a million blocks becomes one number and a short list.
Make several maps from different seeds and combine them: height, moisture, temperature. Dry and low is a desert, wet and high is snow.
! At whole numbers, `math.noise` is always 0. `math.noise(3, 7)` is a flat world. Divide the coordinates by something.
? What do you have to save for a huge generated world?
- Every block
+ The seed, and the changes that players made
- Nothing at all
= The rest can be worked out again at any time, exactly the same.
> Write `tree(x, z, seed)`: true for about 1 in 10 whole coordinates, looking random, but always the same for the same place and seed. Don't use one shared random generator.
```start
local rng = Random.new()
local function tree(x, z, seed)
	return rng:NextNumber() < 0.1
end

print(tree(1, 1, 5))
```
```check
local first, count = {}, 0
for x = 1, 60 do
	for z = 1, 60 do
		local t = tree(x, z, 5)
		first[x * 100 + z] = t
		if t then
			count += 1
		end
	end
end
assert(count > 200 and count < 540, `{count} trees on 3,600 places. It should be about 360.`)
local changed, other = 0, 0
for x = 60, 1, -1 do
	for z = 1, 60 do
		if tree(x, z, 5) ~= first[x * 100 + z] then
			changed += 1
		end
		if tree(x, z, 6) ~= first[x * 100 + z] then
			other += 1
		end
	end
end
assert(changed == 0, "Asked a second time, the same place gave another answer.")
assert(other > 100, "Another seed should give another forest.")
```
```answer
local function tree(x, z, seed)
	local rng = Random.new(x * 73856 + z * 19349663 + seed * 834927)
	rng:NextNumber()
	return rng:NextNumber() < 0.1
end

print(tree(1, 1, 5))
```
~ Make a new Random for each place, with a seed that is worked out from x, z and the seed of the world.

# Big systems | Data-driven games, networking and tests
## el-ecs | Entities, components, systems | Data in tables, behaviour in loops
With classes, a "burning flying boss" needs yet another class. In an **ECS** an enemy is only a number, and what it has is stored in tables: `Health`, `Burning`, `Flying`. Systems go over everything that has certain components.
```lua
local World = {}
World.__index = World
function World.new()
	return setmetatable({ nextId = 0, stores = {} }, World)
end
function World:Entity()
	self.nextId += 1
	return self.nextId
end
function World:Set(id, component, value)
	self.stores[component] = self.stores[component] or {}
	self.stores[component][id] = value
end
function World:Get(id, component)
	local store = self.stores[component]
	return store and store[id]
end
function World:Each(first, second)
	return coroutine.wrap(function()
		for id, a in self.stores[first] or {} do
			local b = self:Get(id, second)
			if b ~= nil then
				coroutine.yield(id, a, b)
			end
		end
	end)
end

local world = World.new()
local wolf, dragon, rock = world:Entity(), world:Entity(), world:Entity()
world:Set(wolf, "Health", 30)
world:Set(dragon, "Health", 500)
world:Set(rock, "Position", Vector3.new(1, 0, 1))
world:Set(wolf, "Burning", { damage = 8, left = 2 })
world:Set(dragon, "Burning", { damage = 8, left = 1 })

local function burnSystem(w)
	for id, health, burn in w:Each("Health", "Burning") do
		w:Set(id, "Health", health - burn.damage)
		burn.left -= 1
		if burn.left == 0 then
			w:Set(id, "Burning", nil)
		end
	end
end

for second = 1, 3 do
	burnSystem(world)
	print(second, "wolf", world:Get(wolf, "Health"), "dragon", world:Get(dragon, "Health"))
end
```
To set something on fire, you add a component. Not one line in Wolf or Dragon changes. A chest can burn too, if it has health.
Saving and sending get easy as well: everything is plain data.
In a real project use jecs or Matter. They keep entities with the same components next to each other in memory, and go through tens of thousands of them each frame.
! Don't rebuild a small game as an ECS. It pays off with many kinds of things that share behaviour in ever new combinations.
? A new "Frozen" effect should stop movement. What do you write?
- A FrozenWolf class
+ A `Frozen` component, and the movement system skips whoever has it
- An if in every enemy script
= One component, one place in one system, and it works for everything that moves.
> Write `moveSystem(world, dt)`: everything with `Position` and `Velocity` moves by `Velocity * dt`, but not if it has `Frozen`.
```start
local World = {}
World.__index = World
function World.new()
	return setmetatable({ stores = { Position = {}, Velocity = {}, Frozen = {} } }, World)
end

local function moveSystem(world, dt)
end

local w = World.new()
w.stores.Position[1] = Vector3.new(0, 0, 0)
w.stores.Velocity[1] = Vector3.new(10, 0, 0)
moveSystem(w, 0.5)
print(w.stores.Position[1])
```
```check
local x = World.new()
local p, v = x.stores.Position, x.stores.Velocity
p[1], v[1] = Vector3.new(0, 0, 0), Vector3.new(10, 0, 2)
p[2], v[2] = Vector3.new(5, 5, 5), Vector3.new(1, 1, 1)
x.stores.Frozen[2] = true
p[3] = Vector3.new(7, 7, 7)
v[4] = Vector3.new(1, 0, 0)
moveSystem(x, 0.5)
assert(p[1] == Vector3.new(5, 0, 1), "Number 1 should be at 5, 0, 1. It is at " .. tostring(p[1]))
assert(p[2] == Vector3.new(5, 5, 5), "Number 2 is frozen and should not move.")
assert(p[3] == Vector3.new(7, 7, 7), "Number 3 has no Velocity and should stay.")
assert(p[4] == nil, "Number 4 has no Position and should not get one.")
```
```answer
local World = {}
World.__index = World
function World.new()
	return setmetatable({ stores = { Position = {}, Velocity = {}, Frozen = {} } }, World)
end

local function moveSystem(world, dt)
	local position, frozen = world.stores.Position, world.stores.Frozen
	for id, velocity in world.stores.Velocity do
		if position[id] and not frozen[id] then
			position[id] += velocity * dt
		end
	end
end

local w = World.new()
w.stores.Position[1] = Vector3.new(0, 0, 0)
w.stores.Velocity[1] = Vector3.new(10, 0, 0)
moveSystem(w, 0.5)
print(w.stores.Position[1])
```
~ Loop over Velocity, and look up Position and Frozen with the same id.

## el-reactive | State that updates itself | What React, Fusion and Vide do inside
Forgetting to update one label is the most common UI bug. In reactive code you never update by hand: you say what a value **depends on**, and it is worked out again whenever that changes.
```lua
local running = nil -- the effect that is being worked out right now

local function state(value)
	local users = {}
	return function(...)
		if select("#", ...) == 0 then
			if running then
				users[running] = true -- whoever reads me, depends on me
			end
			return value
		end
		local new = ...
		if new ~= value then
			value = new
			for effect in table.clone(users) do
				effect()
			end
		end
		return value
	end
end

local function effect(fn)
	local function run()
		local before = running
		running = run
		fn()
		running = before
	end
	run()
end

local coins, price = state(100), state(80)
effect(function()
	print(if coins() >= price() then `Buy ({price()})` else `{price() - coins()} coins missing`)
end)
coins(50)
price(40)
price(40) -- nothing changed, so nothing happens
```
Nobody told `coins` who uses it. Reading it while an effect runs is enough. That is the whole trick behind signals in modern UI libraries.
In a real screen the effect sets `button.Text` instead of printing, and the libraries add cleaning up, batching and lists.
Keep one direction: events change state, state changes the screen. The screen never is the state.
! Don't change a state inside an effect that reads the same state. It triggers itself for ever.
? What makes the effect run again when the price changes?
- A loop that checks every frame
+ It read `price()` while it ran, so price remembered it
- A `Changed` event of the label
= Reading is subscribing. That is why nobody has to list what depends on what.
> Write `computed(fn)`: it returns a function that gives the current result of `fn`, and others can depend on it like on a state. Use `state` and `effect`.
```start
local running = nil
local function state(value)
	local users = {}
	return function(...)
		if select("#", ...) == 0 then
			if running then
				users[running] = true
			end
			return value
		end
		local new = ...
		if new ~= value then
			value = new
			for effect in table.clone(users) do
				effect()
			end
		end
		return value
	end
end
local function effect(fn)
	local function run()
		local before = running
		running = run
		fn()
		running = before
	end
	run()
end

local function computed(fn)
	local value = fn()
	return function()
		return value
	end
end
```
```check
local a, b = state(2), state(3)
local sum = computed(function()
	return a() + b()
end)
assert(sum() == 5, "2 + 3 should be 5.")
a(10)
assert(sum() == 13, "After a became 10, the sum should be 13. It is " .. tostring(sum()))
local seen = {}
effect(function()
	table.insert(seen, sum())
end)
b(5)
assert(seen[#seen] == 15 and #seen == 2, "An effect that uses the computed value should run again when it changes.")
local double = computed(function()
	return sum() * 2
end)
a(0)
assert(double() == 10, "A computed value should also be able to depend on another one.")
```
```answer
local running = nil
local function state(value)
	local users = {}
	return function(...)
		if select("#", ...) == 0 then
			if running then
				users[running] = true
			end
			return value
		end
		local new = ...
		if new ~= value then
			value = new
			for effect in table.clone(users) do
				effect()
			end
		end
		return value
	end
end
local function effect(fn)
	local function run()
		local before = running
		running = run
		fn()
		running = before
	end
	run()
end

local function computed(fn)
	local result = state(nil)
	effect(function()
		result(fn())
	end)
	return function()
		return result()
	end
end
```
~ A state for the result, and an effect that writes fn() into it. What you return reads that state.

## el-delta | Send only what changed | Snapshots, differences, and who needs to know
Sending a player's whole data at every change is the most common waste in big games. Send everything **once**, and after that only the differences.
```lua
local GONE = "\0gone"

local function diff(old, new)
	local changes, any = {}, false
	for key, value in new do
		local before = old[key]
		if typeof(value) == "table" and typeof(before) == "table" then
			local inner = diff(before, value)
			if inner then
				changes[key], any = inner, true
			end
		elseif value ~= before then
			changes[key], any = value, true
		end
	end
	for key in old do
		if new[key] == nil then
			changes[key], any = GONE, true
		end
	end
	return if any then changes else nil
end

local before = { coins = 100, level = 3, pets = { Fox = 1, Owl = 2 }, boost = "x2" }
local after = { coins = 150, level = 3, pets = { Fox = 1, Owl = 5 } }
local changes = diff(before, after)
print(changes)
print("nothing new:", diff(after, after))
```
`nil` can't say "this is gone", because nil in a table means that there is nothing to send. So a special value stands for it.
Collect the changes and send them ten times a second at most, not at every single coin. The eye doesn't notice, the network does.
And send to those who need it: your inventory only to you, a trade only to the two, the position of an NPC only to those nearby.
! Remote messages of a `RemoteEvent` arrive in order. With an `UnreliableRemoteEvent` they may not, and some never do. Differences need the reliable one, or a full snapshot from time to time.
? A player joins in the middle of the round. What do they need first?
- All changes since the start
+ A full snapshot, and then the changes from there on
- Only the next change
= A difference is useless if you don't have what it differs from.
> Write the other side: `apply(data, changes)` changes `data` so that it is like the server's again. Changes may be nested, and `GONE` removes a key.
```start
local GONE = "\0gone"

local function apply(data, changes)
	for key, value in changes do
		data[key] = value
	end
end
```
```check
local d = { coins = 100, level = 3, pets = { Fox = 1, Owl = 2 }, boost = "x2" }
local pets = d.pets
apply(d, { coins = 150, pets = { Owl = 5 }, boost = GONE })
assert(d.coins == 150 and d.level == 3, "coins should be 150, and level should stay 3.")
assert(d.boost == nil, "boost should be gone.")
assert(d.pets.Owl == 5 and d.pets.Fox == 1, "Only Owl changed. Fox has to stay.")
assert(d.pets == pets, "The inner table should be changed, not replaced.")
apply(d, { pets = { Fox = GONE }, quests = { Fishing = 2 } })
assert(d.pets.Fox == nil and d.quests.Fishing == 2, "Removing inside and adding a new table should work.")
```
```answer
local GONE = "\0gone"

local function apply(data, changes)
	for key, value in changes do
		if value == GONE then
			data[key] = nil
		elseif typeof(value) == "table" and typeof(data[key]) == "table" then
			apply(data[key], value)
		else
			data[key] = value
		end
	end
end
```
~ Three cases: gone, both are tables (then apply calls itself), and everything else.

## el-predict | Prediction and rollback | Feels instant, and still can't be cheated
The server decides, but its answer takes a tenth of a second. If the player waits for it, everything feels like rubber. So the client does it **at once**, remembers its inputs, and corrects itself when the server's answer comes.
```lua
-- Position on a line. Both sides use the very same step function.
local function step(x, input)
	return math.clamp(x + input * 2, 0, 20)
end

-- client
local x, tick_, waiting = 10, 0, {}
local function press(input)
	tick_ += 1
	x = step(x, input) -- at once
	table.insert(waiting, { tick = tick_, input = input })
	print(`tick {tick_}: I am at {x}`)
end

local function answer(serverTick, serverX)
	while waiting[1] and waiting[1].tick <= serverTick do
		table.remove(waiting, 1) -- the server has seen these
	end
	local fixed = serverX
	for _, w in waiting do -- do the rest again, from the true place
		fixed = step(fixed, w.input)
	end
	print(`server says {serverX} at tick {serverTick}: {if fixed == x then "I was right" else `corrected from {x} to {fixed}`}`)
	x = fixed
end

press(1)
press(1)
press(1)
answer(1, 12) -- as predicted
answer(2, 9) -- another player pushed me back
press(-1)
```
The correction is not "jump to where the server says": that is the past. You go back, and do your newest inputs again on top. That is called **reconciliation**, or rollback and resimulation.
Roblox has this built in now: the **server authority** model. With `Workspace.AuthorityMode` set to `Server`, the server runs the physics and the characters, clients predict, and the engine rolls back. It asks for the Input Action System, streaming and a fixed simulation step. For a new competitive game look at it first, before you write your own.
What you learned here still helps: the step must be the same on both sides. No `math.random`, no `os.clock` in it, only state and input.
! Never predict what hurts to take back: a kill, a purchase, a rare drop. Play the sound and the animation, but wait for the server with the result.
? Why does the client keep inputs that it has sent already?
- To send them again
+ To do them again on top of the server's answer
- For a replay
= The answer is about an earlier moment. What came after it has to be added again.
> Write `reconcile(serverX, serverTick, waiting, step)`: it returns the corrected position, and a new list with only the inputs that the server hasn't seen yet.
```start
local function reconcile(serverX, serverTick, waiting, step)
	return serverX, waiting
end
```
```check
local function add(x, input)
	return x + input
end
local w = { { tick = 4, input = 1 }, { tick = 5, input = 2 }, { tick = 6, input = 10 } }
local x, left = reconcile(100, 4, w, add)
assert(x == 112, `From 100, with 2 and 10 done again, it should be 112, not {x}.`)
assert(#left == 2 and left[1].tick == 5, "Ticks 5 and 6 should still be waiting.")
local y, none = reconcile(50, 9, w, add)
assert(y == 50 and #none == 0, "If the server has seen everything, its position counts.")
assert(#w == 3, "The list that comes in should not be changed.")
local z = reconcile(10, 0, { { tick = 1, input = 3 }, { tick = 2, input = 2 } }, function(a, b)
	return a * b
end)
assert(z == 60, "Use the step function that was given, in the order of the ticks.")
```
```answer
local function reconcile(serverX, serverTick, waiting, step)
	local x, left = serverX, {}
	for _, w in waiting do
		if w.tick > serverTick then
			x = step(x, w.input)
			table.insert(left, w)
		end
	end
	return x, left
end
```
~ Go through the list in order. Skip what the server has seen, and do step for the others.

## el-tests | Tests that catch it before players do | A test runner in thirty lines
Whoever changes a big game without tests breaks something every week. Tests are little programs that say what must be true. The rules of your game (prices, damage, upgrades of old saves) are plain functions, and easy to test.
```lua
local results = { good = 0, bad = 0 }

local function test(name, fn)
	local ok, problem = pcall(fn)
	if ok then
		results.good += 1
	else
		results.bad += 1
		print(`FAILED {name}: {problem}`)
	end
end

local function expect(got)
	return {
		is = function(want)
			if got ~= want then
				error(`expected {want}, got {got}`, 2)
			end
		end,
		near = function(want, by)
			if math.abs(got - want) > (by or 0.001) then
				error(`expected about {want}, got {got}`, 2)
			end
		end,
	}
end

-- the code under test
local function damage(power, armor)
	return power * 100 / (100 + armor)
end

test("no armor takes full damage", function()
	expect(damage(50, 0)).is(50)
end)
test("100 armor halves it", function()
	expect(damage(50, 100)).is(25)
end)
test("damage never heals", function()
	expect(damage(50, -150) >= 0).is(true)
end)
print(results.good, "good,", results.bad, "failed")
```
The third test found a real hole: with armor under -100 the damage turns negative, and hits heal. That is what tests are for: the cases you didn't play.
To test code that needs the clock, luck or a data store, hand those in: `newShop(store, now, rng)`. In the test you give it a fake store and a clock that you set.
Whenever a bug is found, first write a test that fails because of it, then fix it. It can never come back unnoticed.
! Don't test Roblox. That `Instance.new` works is not your job. Test your rules and your calculations.
? Which part is the easiest to test?
- The tween of the shop window
+ A function that works out the price from level and discount
- A script that does everything in one Touched handler
= Values in, a value out, no world around it. Good structure and testable code are the same thing.
> `cooldown(now)` makes an ability that may be used every 5 seconds. The clock is handed in, so it can be tested without waiting. Make it right: it can be used at once, and `use()` returns whether it worked.
```start
local function cooldown(now)
	local last = 0
	return {
		use = function()
			last = now()
			return true
		end,
	}
end

local a = cooldown(os.clock)
print(a.use())
```
```check
local t = 0
local c = cooldown(function()
	return t
end)
assert(c.use() == true, "The first use should work at once, also when the clock is at 0.")
assert(c.use() == false, "Directly after that it should not work.")
t = 4.9
assert(c.use() == false, "After 4.9 seconds it is still too early.")
t = 5
assert(c.use() == true, "After 5 seconds it should work. A refused use must not start the time again.")
t = 9
assert(c.use() == false, "The 5 seconds count from the last use that worked.")
```
```answer
local function cooldown(now)
	local last = -math.huge
	return {
		use = function()
			local t = now()
			if t - last < 5 then
				return false
			end
			last = t
			return true
		end,
	}
end

local a = cooldown(os.clock)
print(a.use())
```
~ Begin with -math.huge as the last use, and set it only when the use worked.
