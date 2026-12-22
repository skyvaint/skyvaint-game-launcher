# Stronger code | Closures, metatables, iterators and types
## adv-closure | Private state with closures | Functions that remember, and what they keep alive
A function can use the local variables around it, even after the outer function has returned. Those variables then belong to it alone. That is the strongest privacy Luau has: no other script can reach them.
```lua
local function newWallet(start)
	local coins = start -- nobody outside can touch this

	return {
		add = function(n)
			assert(n > 0, "add wants a number above 0")
			coins += n
		end,
		spend = function(n)
			if n <= 0 or n > coins then
				return false
			end
			coins -= n
			return true
		end,
		read = function()
			return coins
		end,
	}
end

local wallet = newWallet(100)
wallet.add(50)
print(wallet.spend(120), wallet.read())
print(wallet.spend(120), wallet.read())
print(wallet.coins) -- there is no such field
```
Each call of `newWallet` makes its own `coins`. Two players never share one by accident.
Compare with a class: methods in a metatable are made once for all objects, closures are made anew for each object. For a hundred objects nobody notices. For tens of thousands of bullets, use the class.
! A closure keeps everything it uses alive. A connected function that mentions `player` keeps that Player in memory until you disconnect it.
? Two wallets are made with `newWallet`. What do they share?
- The variable `coins`
+ Nothing that changes: each call made its own variables
- Everything, because it is the same function
= Local variables are made anew at every call. The closures of one call share them, those of another call have others.
> Write `once(fn)`: it returns a function that runs `fn` the first time only, and gives back that first result every time after.
```start
local function once(fn)
	return fn
end

local load = once(function()
	print("loading")
	return 42
end)
print(load(), load())
```
```check
local runs = 0
local f = once(function(x)
	runs += 1
	return x
end)
assert(f(7) == 7, "The first call should give the result of fn, with its arguments.")
assert(f(9) == 7, "The second call should give the first result again.")
assert(runs == 1, `fn ran {runs} times.`)
local n = 0
local g = once(function()
	n += 1
	return nil
end)
g()
g()
assert(n == 1, "It also has to run only once when the result is nil.")
```
```answer
local function once(fn)
	local done, result = false, nil
	return function(...)
		if not done then
			done = true
			result = fn(...)
		end
		return result
	end
end

local load = once(function()
	print("loading")
	return 42
end)
print(load(), load())
```
~ Two variables around the inner function: whether it ran, and what came out. A nil result must count as well.

## adv-meta | Metatables beyond classes | Defaults, guards and computed fields
You know `__index` with a table. It can also be a **function**, called for every key that is missing. `__newindex` is called when a new key is written. With both you control a table completely.
```lua
-- A config that shouts when a name is misspelled, instead of giving nil
local function strict(name, data)
	return setmetatable({}, {
		__index = function(_, key)
			local value = data[key]
			if value == nil then
				error(`{name} has no field called {key}`, 2)
			end
			return value
		end,
		__newindex = function(_, key)
			error(`{name}.{key} can't be changed`, 2)
		end,
		__iter = function()
			return next, data
		end,
	})
end

local Config = strict("Config", { WalkSpeed = 16, RoundTime = 120 })
print(Config.RoundTime)
print(pcall(function()
	return Config.RoundTiem
end))
print(pcall(function()
	Config.WalkSpeed = 100
end))
for key, value in Config do
	print(key, value)
end
```
The outer table stays empty on purpose. `__newindex` only fires for keys that don't exist yet, so if the data were in the table itself, writing would go straight through.
For a table that only has to be read-only, `table.freeze` is simpler and faster. It is shallow: freeze inner tables too.
! `rawget` and `rawset` go past the metamethods. You need them inside your own `__index` and `__newindex` when they work on the same table, or they call themselves for ever.
? Why does `__newindex` not fire for `t.x = 2` when `t.x` is already 1?
- Metatables ignore numbers
+ It is only asked for keys that are not in the table yet
- It needs `__index` as well
= That is why guards keep the real data in a second table and leave the outer one empty.
> Make `counts` a table in which every missing key counts as 0, so that `counts.Apple += 1` works at once. A key that was only read must not be stored.
```start
local counts = {}

for _, fruit in { "Apple", "Pear", "Apple" } do
	counts[fruit] = (counts[fruit] or 0) + 1
end
print(counts.Apple, counts.Pear, counts.Plum)
```
```check
assert(counts.Plum == 0, "A missing key should be 0.")
assert(counts.Apple == 2 and counts.Pear == 1, "Apple should be 2 and Pear 1.")
assert(rawget(counts, "Plum") == nil, "Reading Plum should not store it.")
counts.Kiwi += 1
assert(counts.Kiwi == 1, "counts.Kiwi += 1 should work at once.")
```
```answer
local counts = setmetatable({}, {
	__index = function()
		return 0
	end,
})

for _, fruit in { "Apple", "Pear", "Apple" } do
	counts[fruit] += 1
end
print(counts.Apple, counts.Pear, counts.Plum)
```
~ An __index function that returns 0 for every missing key. It must not write anything.

## adv-operators | Your own values | __add, __eq, __lt, __tostring and friends
Vector3 can be added with `+`. Your own types can do that too. It is worth it for things that behave like numbers: money, damage, stats, time.
```lua
local Stats = {}
Stats.__index = Stats

function Stats.new(power, armor)
	return setmetatable({ power = power, armor = armor }, Stats)
end

function Stats.__add(a, b)
	return Stats.new(a.power + b.power, a.armor + b.armor)
end

function Stats.__mul(a, n)
	return Stats.new(a.power * n, a.armor * n)
end

function Stats.__eq(a, b)
	return a.power == b.power and a.armor == b.armor
end

function Stats.__tostring(s)
	return `{s.power} power, {s.armor} armor`
end

local base = Stats.new(10, 5)
local sword = Stats.new(25, 0)
local shield = Stats.new(0, 30)
print(base + sword + shield)
print((base + sword) * 2)
print(Stats.new(10, 5) == base)
```
| Metamethod | When it is asked |
| `__add`, `__sub`, `__mul`, `__div`, `__mod`, `__pow`, `__idiv`, `__unm` | `+ - * / % ^ //` and minus in front |
| `__concat` | `..` |
| `__eq`, `__lt`, `__le` | `==`, `<`, `<=` (and `~=`, `>`, `>=`) |
| `__len` | `#` |
| `__call` | The value is used like a function |
| `__iter` | A `for` loop goes through it |
| `__tostring` | `print` and `tostring` |
Return a **new** value from `+`. If `a + b` changes `a`, nobody will ever find the bug.
! `__eq` works only between two tables. `stats == 5` is always false, and is not even asked.
? A player's stats are `base + sword`. The sword is taken off. What should happen?
- `base` has to be repaired with a minus
+ You add up base and what is still worn, and get a new value
- `__add` has to remember the sword
= Because `+` never changed base, the right sum is always one line away. Adding and subtracting on one value drifts sooner or later.
> Give `Money` a `+`, a `<` and a `tostring` that shows `1.25 M`, `3.4 K` or `950` (two digits at most, no zeros at the end).
```start
local Money = {}
Money.__index = Money

function Money.new(amount)
	return setmetatable({ amount = amount }, Money)
end

print(Money.new(950).amount)
```
```check
local function show(n)
	return tostring(Money.new(n))
end
assert(show(950) == "950", "950 should be shown as 950, not " .. show(950))
assert(show(3400) == "3.4 K", "3400 should be shown as 3.4 K, not " .. show(3400))
assert(show(1250000) == "1.25 M", "1250000 should be shown as 1.25 M, not " .. show(1250000))
assert(show(2000) == "2 K", "2000 should be shown as 2 K, not " .. show(2000))
local a, b = Money.new(100), Money.new(250)
assert((a + b).amount == 350, "100 + 250 should be 350.")
assert(a.amount == 100, "a + b must not change a.")
assert(a < b and not (b < a), "100 should be less than 250.")
```
```answer
local Money = {}
Money.__index = Money

function Money.new(amount)
	return setmetatable({ amount = amount }, Money)
end

function Money.__add(a, b)
	return Money.new(a.amount + b.amount)
end

function Money.__lt(a, b)
	return a.amount < b.amount
end

function Money.__tostring(m)
	for _, unit in { { 1e6, " M" }, { 1e3, " K" } } do
		if m.amount >= unit[1] then
			return `{math.floor(m.amount / unit[1] * 100) / 100}{unit[2]}`
		end
	end
	return tostring(m.amount)
end

print(Money.new(950) + Money.new(2450))
```
~ math.floor(x * 100) / 100 keeps two digits and drops zeros by itself.

## adv-iterators | Your own for loops | Coroutines and __iter
A `for ... in` loop calls a function again and again until it gives nil. That function can be a coroutine: you write an ordinary loop, and `coroutine.yield` hands out one value at a time.
```lua
-- Every cell around a point, in rings from the inside out
local function rings(x, y, radius)
	return coroutine.wrap(function()
		coroutine.yield(x, y)
		for r = 1, radius do
			for dx = -r, r do
				for dy = -r, r do
					if math.max(math.abs(dx), math.abs(dy)) == r then
						coroutine.yield(x + dx, y + dy)
					end
				end
			end
		end
	end)
end

local n = 0
for x, y in rings(5, 5, 2) do
	n += 1
	if n <= 4 then
		print(x, y)
	end
end
print(n, "cells")
```
The caller can `break` at any time, and the rest is never worked out. That is the gain over building a big list first.
With `__iter` an object says itself how it is looped over: `for slot, item in inventory do`.
```lua
local Bag = {}
Bag.__index = Bag
function Bag.new()
	return setmetatable({ slots = {}, size = 6 }, Bag)
end
function Bag:__iter()
	local i = 0
	return function()
		repeat
			i += 1
		until i > self.size or self.slots[i]
		if i <= self.size then
			return i, self.slots[i]
		end
		return nil
	end
end

local bag = Bag.new()
bag.slots[2] = "Sword"
bag.slots[5] = "Potion"
for slot, item in bag do
	print(slot, item)
end
```
! Coroutines cost more than a plain loop. In code that runs for thousands of things every frame, write the loop out.
? What does `coroutine.yield(value)` do inside the iterator?
- Ends the coroutine
+ Hands out the value and sleeps until the loop asks for the next one
- Waits one frame
= The coroutine keeps all its local variables while it sleeps. That is why the code can stay so simple.
> Write `pairsOf(list)`: it gives every pair of two different entries once. For A, B, C: A B, A C, B C.
```start
local function pairsOf(list)
	return coroutine.wrap(function()
		coroutine.yield(list[1], list[2])
	end)
end

for a, b in pairsOf({ "A", "B", "C" }) do
	print(a, b)
end
```
```check
local out = {}
for a, b in pairsOf({ 1, 2, 3, 4 }) do
	table.insert(out, `{a}{b}`)
end
assert(table.concat(out, " ") == "12 13 14 23 24 34", "For 1, 2, 3, 4 it gives: " .. table.concat(out, " "))
for _ in pairsOf({ "alone" }) do
	error("One entry alone has no pair.")
end
```
```answer
local function pairsOf(list)
	return coroutine.wrap(function()
		for i = 1, #list do
			for j = i + 1, #list do
				coroutine.yield(list[i], list[j])
			end
		end
	end)
end

for a, b in pairsOf({ "A", "B", "C" }) do
	print(a, b)
end
```
~ Two loops. The second one begins at i + 1, so no pair comes twice.

## adv-types | Strict types | --!strict, generics, unions that can't be misused
`--!strict` in the first line makes Studio check your types while you type. The code runs the same. The mistakes show up before you press Play.
```lua
--!strict
type Rarity = "Common" | "Rare" | "Legendary"
type Item = {
	name: string,
	rarity: Rarity,
	price: number,
	level: number?, -- may be missing
}

local function cost(item: Item): number
	return item.price * (item.level or 1)
end

-- A generic: what comes in decides what goes out
local function find<T>(list: { T }, test: (T) -> boolean): T?
	for _, value in list do
		if test(value) then
			return value
		end
	end
	return nil
end

local items: { Item } = {
	{ name = "Bow", rarity = "Common", price = 80 },
	{ name = "Crown", rarity = "Legendary", price = 5000, level = 2 },
}
local best = find(items, function(item)
	return item.rarity == "Legendary"
end)
if best then
	print(best.name, cost(best)) -- inside the if, Studio knows it is not nil
end
```
The strongest trick is a **tagged union**: a result is either good or bad, and the type forces you to look which.
```lua
--!strict
type Result<T> = { ok: true, value: T } | { ok: false, reason: string }

local function parse(text: string): Result<number>
	local n = tonumber(text)
	if n then
		return { ok = true, value = n }
	end
	return { ok = false, reason = `"{text}" is not a number` }
end

for _, text in { "12", "twelve" } do
	local r = parse(text)
	if r.ok then
		print(r.value * 2)
	else
		print(r.reason)
	end
end
```
Write `export type` in a module, and other scripts can use the type: `Items.Item`.
For a class: `export type Pet = typeof(Pet.new("", 0))` gives you the type of whatever the constructor makes.
! Types are a promise to yourself, not a wall. What comes from a RemoteEvent can be anything, whatever the annotation says. Check it with `typeof` when it arrives.
? What does `T?` mean as a result?
- The type is unknown
+ Either a T or nil, so you have to check before you use it
- T is converted to a string
= In strict mode Studio complains if you use it without looking.
> Write the type-safe `checkItem(data: any): Item?`. It returns the data only if `name` is a string, `price` is a number of 0 or more that is not nan, and it is a table. Otherwise nil.
```start
--!strict
type Item = { name: string, price: number }

local function checkItem(data: any): Item?
	return data
end

print(checkItem({ name = "Bow", price = 80 }))
```
```check
local good = { name = "Bow", price = 80 }
assert(checkItem(good) == good, "A good item should come back.")
assert(checkItem(nil) == nil and checkItem("Bow") == nil and checkItem(5) == nil, "Something that is not a table should give nil, without an error.")
assert(checkItem({ name = 5, price = 80 }) == nil, "The name has to be a string.")
assert(checkItem({ name = "Bow", price = "80" }) == nil, "The price has to be a number.")
assert(checkItem({ name = "Bow", price = -1 }) == nil, "A price below 0 should be refused.")
assert(checkItem({ name = "Bow", price = 0 / 0 }) == nil, "nan is a number for typeof, but not a price.")
```
```answer
--!strict
type Item = { name: string, price: number }

local function checkItem(data: any): Item?
	if typeof(data) ~= "table" then
		return nil
	end
	if typeof(data.name) ~= "string" or typeof(data.price) ~= "number" then
		return nil
	end
	if data.price ~= data.price or data.price < 0 then
		return nil
	end
	return data
end

print(checkItem({ name = "Bow", price = 80 }) ~= nil)
```
~ nan is the only number that is not equal to itself: price ~= price.

# Patterns that last | Signals, cleanup, states and queues
## adv-signal | Your own events | Parts of a game that don't know each other
When the round ends, the shop closes, the music changes and the stats are saved. If the round script calls all three, it has to know all three. With a signal it says "it ended", and whoever cares listens.
```lua
local Signal = {}
Signal.__index = Signal

function Signal.new()
	return setmetatable({ listeners = {} }, Signal)
end

function Signal:Connect(fn)
	local listeners = self.listeners
	listeners[fn] = true
	return {
		Disconnect = function()
			listeners[fn] = nil
		end,
	}
end

function Signal:Fire(...)
	for fn in table.clone(self.listeners) do
		task.spawn(fn, ...)
	end
end

local roundEnded = Signal.new()
roundEnded:Connect(function(winner)
	print("Music: fanfare for", winner)
end)
local shop = roundEnded:Connect(function()
	print("Shop: open again")
end)

roundEnded:Fire("Ace")
shop.Disconnect()
roundEnded:Fire("Bo")
```
Three details matter. It goes through a **clone**, so a listener may disconnect while the signal fires. It uses `task.spawn`, so one listener that waits or fails doesn't stop the others. And `Connect` gives something back that ends it.
A `BindableEvent` does the same, but copies tables that you send and drops their metatables. A plain Luau signal passes the very same table.
! The order in which listeners run is not promised. If B has to come after A, let A fire a second signal, or call B yourself.
? A listener waits five seconds. What do the others do meanwhile?
- They wait too
+ They run at once, because each one has its own thread
- They are disconnected
= task.spawn starts each listener separately. Calling fn(...) directly would hold up the rest.
> Add `Signal:Once(fn)`: it runs fn at the next Fire only, and then is gone.
```start
local Signal = {}
Signal.__index = Signal

function Signal.new()
	return setmetatable({ listeners = {} }, Signal)
end

function Signal:Connect(fn)
	self.listeners[fn] = true
	return {
		Disconnect = function()
			self.listeners[fn] = nil
		end,
	}
end

function Signal:Fire(...)
	for fn in table.clone(self.listeners) do
		task.spawn(fn, ...)
	end
end

function Signal:Once(fn)
	return self:Connect(fn)
end

local s = Signal.new()
s:Once(print)
s:Fire("first")
s:Fire("second")
```
```check
local s2, got = Signal.new(), {}
s2:Once(function(a, b)
	table.insert(got, a + b)
end)
s2:Fire(1, 2)
s2:Fire(3, 4)
assert(#got == 1 and got[1] == 3, `It should run once and get all values. It ran {#got} times.`)
local ran = false
local c = s2:Once(function()
	ran = true
end)
c.Disconnect()
s2:Fire()
assert(not ran, "What Once returns should also be able to end it early.")
local deep = 0
s2:Once(function()
	deep += 1
	if deep < 5 then
		s2:Fire()
	end
end)
s2:Fire()
assert(deep == 1, "Disconnect before you call fn, or a Fire inside fn runs it again.")
```
```answer
local Signal = {}
Signal.__index = Signal

function Signal.new()
	return setmetatable({ listeners = {} }, Signal)
end

function Signal:Connect(fn)
	self.listeners[fn] = true
	return {
		Disconnect = function()
			self.listeners[fn] = nil
		end,
	}
end

function Signal:Fire(...)
	for fn in table.clone(self.listeners) do
		task.spawn(fn, ...)
	end
end

function Signal:Once(fn)
	local connection
	connection = self:Connect(function(...)
		connection.Disconnect()
		fn(...)
	end)
	return connection
end

local s = Signal.new()
s:Once(print)
s:Fire("first")
s:Fire("second")
```
~ Connect a small function that first disconnects itself and then calls fn.

## adv-cleanup | Clean up everything | One object that owns connections, parts and threads
Most memory leaks in Roblox are connections and loops that outlive the thing they were for. Give everything you start one owner, and end it all with one call.
```lua
local Cleaner = {}
Cleaner.__index = Cleaner

function Cleaner.new()
	return setmetatable({ tasks = {} }, Cleaner)
end

function Cleaner:Add(thing)
	table.insert(self.tasks, thing)
	return thing
end

function Cleaner:Clean()
	local tasks = self.tasks
	self.tasks = {}
	for i = #tasks, 1, -1 do -- last in, first out
		local thing = tasks[i]
		local kind = typeof(thing)
		if kind == "function" then
			thing()
		elseif kind == "thread" then
			task.cancel(thing)
		elseif kind == "RBXScriptConnection" then
			thing:Disconnect()
		elseif kind == "Instance" then
			thing:Destroy()
		end
	end
end

local cleaner = Cleaner.new()
local part = cleaner:Add(Instance.new("Part"))
part.Parent = workspace
cleaner:Add(part.Changed:Connect(function(what)
	print("changed", what)
end))
cleaner:Add(task.spawn(function()
	while true do
		task.wait(0.2)
		part.Transparency += 0.1
	end
end))
cleaner:Add(function()
	print("all gone")
end)

task.wait(0.5)
cleaner:Clean()
task.wait(0.5)
print("part is in", part.Parent)
```
Make one cleaner per player, per round and per tool that is held. When the player leaves or the round ends, call `Clean`.
The well known modules for this are Janitor, Maid and Trove. They do what you see here, with more comfort.
! `Destroy` disconnects the events **of that Instance**. A connection to `RunService.Heartbeat` that uses the part goes on for ever, and keeps the part in memory.
? A tool connects to Heartbeat when it is equipped. Where should that connection end?
- Nowhere, Roblox does it
- When the server closes
+ When it is unequipped, by the cleaner of that tool
= Equip a hundred times without cleaning, and a hundred functions run every frame.
> Let `Clean` also handle tables that have a `Destroy` method (your own classes), and make a second `Clean` do nothing.
```start
local Cleaner = {}
Cleaner.__index = Cleaner

function Cleaner.new()
	return setmetatable({ tasks = {} }, Cleaner)
end

function Cleaner:Add(thing)
	table.insert(self.tasks, thing)
	return thing
end

function Cleaner:Clean()
	for _, thing in self.tasks do
		if typeof(thing) == "function" then
			thing()
		elseif typeof(thing) == "Instance" then
			thing:Destroy()
		end
	end
end
```
```check
local c, log = Cleaner.new(), {}
local pet = { Destroy = function(self)
	table.insert(log, "pet " .. tostring(self.name))
end, name = "Fox" }
c:Add(function()
	table.insert(log, "fn")
end)
c:Add(pet)
c:Clean()
assert(table.find(log, "pet Fox"), "The Destroy of a table was not called as a method (with a colon).")
assert(table.find(log, "fn"), "Functions should still be called.")
local n = #log
c:Clean()
assert(#log == n, "The second Clean did it all again.")
```
```answer
local Cleaner = {}
Cleaner.__index = Cleaner

function Cleaner.new()
	return setmetatable({ tasks = {} }, Cleaner)
end

function Cleaner:Add(thing)
	table.insert(self.tasks, thing)
	return thing
end

function Cleaner:Clean()
	local tasks = self.tasks
	self.tasks = {}
	for i = #tasks, 1, -1 do
		local thing = tasks[i]
		if typeof(thing) == "function" then
			thing()
		elseif typeof(thing) == "Instance" then
			thing:Destroy()
		elseif typeof(thing) == "table" and thing.Destroy then
			thing:Destroy()
		end
	end
end
```
~ Put a new empty table into self.tasks before you go through the old one.

## adv-states | State machines | No more five booleans that contradict each other
`isAttacking`, `isStunned`, `isDead`: with three booleans there are eight combinations, and most of them make no sense. A state machine has exactly one state, and a table of where you may go from there.
```lua
local GO = {
	Idle = { Chase = true, Dead = true },
	Chase = { Idle = true, Attack = true, Stunned = true, Dead = true },
	Attack = { Chase = true, Stunned = true, Dead = true },
	Stunned = { Chase = true, Dead = true },
	Dead = {},
}
local ENTER = {
	Chase = function() print("  runs after you") end,
	Attack = function() print("  swings") end,
	Stunned = function() print("  sees stars") end,
	Dead = function() print("  drops loot") end,
}

local state = "Idle"
local function go(to)
	if not GO[state][to] then
		print(`no: {state} to {to}`)
		return false
	end
	print(`{state} to {to}`)
	state = to
	if ENTER[to] then
		ENTER[to]()
	end
	return true
end

go("Chase")
go("Attack")
go("Stunned")
go("Attack") -- stunned: not allowed
go("Dead")
go("Chase") -- dead stays dead
```
The table is the whole behaviour at a glance. Add an exit function per state too: stop the animation, clear the cleaner.
The same works for rounds (Lobby, Countdown, Playing, Results), for doors, menus and weapons.
! Don't keep the state on the client only. If it decides about damage or loot, the server owns it, and the client is told.
? What is the main gain over several booleans?
+ Impossible combinations can't happen, because there is only one value
- It is always faster
- It works without functions
= "Dead and attacking" can't be written down in a state machine.
> Finish `Machine.new(start, moves)` with `:Go(to)`. It returns true if it was allowed. It calls `machine.onChange(from, to)` if there is one, after the state has changed.
```start
local Machine = {}
Machine.__index = Machine

function Machine.new(start, moves)
	return setmetatable({ state = start, moves = moves, onChange = nil }, Machine)
end

function Machine:Go(to)
	self.state = to
end

local door = Machine.new("Closed", { Closed = { Open = true, Locked = true }, Open = { Closed = true }, Locked = { Closed = true } })
door:Go("Open")
print(door.state)
```
```check
local seen = {}
local d = Machine.new("Closed", { Closed = { Open = true, Locked = true }, Open = { Closed = true }, Locked = { Closed = true } })
assert(d:Go("Open") == true and d.state == "Open", "Closed to Open should work without onChange too, and give true.")
d.onChange = function(from, to)
	table.insert(seen, `{from} {to} {d.state}`)
end
assert(not d:Go("Locked") and d.state == "Open", "An open door can't be locked.")
assert(#seen == 0, "onChange was called although nothing changed.")
d:Go("Closed")
assert(seen[1] == "Open Closed Closed", "onChange should get from and to, after the state has changed.")
assert(not d:Go("Nonsense"), "An unknown state should give false.")
```
```answer
local Machine = {}
Machine.__index = Machine

function Machine.new(start, moves)
	return setmetatable({ state = start, moves = moves, onChange = nil }, Machine)
end

function Machine:Go(to)
	local from = self.state
	local allowed = self.moves[from]
	if not (allowed and allowed[to]) then
		return false
	end
	self.state = to
	if self.onChange then
		self.onChange(from, to)
	end
	return true
end

local door = Machine.new("Closed", { Closed = { Open = true, Locked = true }, Open = { Closed = true }, Locked = { Closed = true } })
door:Go("Open")
print(door.state)
```
~ Look into self.moves[self.state][to] first, and remember the old state before you change it.

## adv-queue | One after the other | Queues, and why two saves must not overtake each other
Everything that waits (saving, buying, loading) can be started a second time before the first is done. Then the older answer may arrive last and win. A queue per player keeps the order.
```lua
local queues = {}

local function inOrder(key, job)
	local queue = queues[key]
	if queue then
		table.insert(queue, job)
		return
	end
	queue = { job }
	queues[key] = queue
	task.spawn(function()
		while queue[1] do
			local ok, problem = pcall(queue[1])
			if not ok then
				warn(problem)
			end
			table.remove(queue, 1)
		end
		queues[key] = nil
	end)
end

local function save(value, seconds)
	return function()
		task.wait(seconds) -- the internet takes its time
		print("saved", value)
	end
end

inOrder("Ace", save("1: 100 coins", 0.6))
inOrder("Ace", save("2: 40 coins", 0.1))
inOrder("Bo", save("Bo: 7 coins", 0.2))
```
Without the queue, save 2 would arrive first and save 1 would then overwrite it with the old number. That is how items get duplicated.
The `pcall` matters: one failed job must not stop all that come after it.
! A queue can grow without end if jobs come in faster than they finish. For saves, keep only the newest waiting one. For what players send, limit the length.
? Bo's save ran while Ace's queue was still busy. Why?
- Bo's was shorter
+ Each key has its own queue
- `pcall` skipped it
= Order only matters for the same data. Different players don't have to wait for each other.
> Write `latest(job)`: while one job runs, only the **newest** of the waiting ones is kept. When the running one is done, that one runs.
```start
local function latest(job)
	task.spawn(job)
end

for i = 1, 5 do
	latest(function()
		task.wait(0.3)
		print("saved", i)
	end)
end
```
```after
task.wait(3)
```
```check
assert(OUT == "saved 1\nsaved 5", "It should save 1 (which was running) and then 5 (the newest), nothing else. It printed:\n" .. OUT)
```
```answer
local running, waiting = false, nil

local function latest(job)
	waiting = job
	if running then
		return
	end
	running = true
	task.spawn(function()
		while waiting do
			local now = waiting
			waiting = nil
			pcall(now)
		end
		running = false
	end)
end

for i = 1, 5 do
	latest(function()
		task.wait(0.3)
		print("saved", i)
	end)
end
```
~ One variable for "running" and one for the job that waits. A new job simply replaces the waiting one.

# Safe games | Remotes, saving and money that hold
## adv-remote | Remotes that can't be abused | Types, limits and rate limits
A cheater can call any RemoteEvent, with anything, as often as they like. So every handler asks the same questions: is it the right **type**, is it **allowed** for this player now, and is it **too often**?
```lua
-- FILE: Server (Script)
local remote = Instance.new("RemoteEvent")
remote.Name = "Equip"

-- A bucket: up to 5 at once, and 2 new ones each second
local buckets = {}
local function allowed(player)
	local now = os.clock()
	local b = buckets[player] or { tokens = 5, at = now }
	b.tokens = math.min(5, b.tokens + (now - b.at) * 2)
	b.at = now
	buckets[player] = b
	if b.tokens < 1 then
		return false
	end
	b.tokens -= 1
	return true
end
game:GetService("Players").PlayerRemoving:Connect(function(player)
	buckets[player] = nil
end)

local owned = { Sword = true, Bow = true }
remote.OnServerEvent:Connect(function(player, name)
	if not allowed(player) then
		return
	end
	if typeof(name) ~= "string" or #name > 30 or not owned[name] then
		print("refused", typeof(name))
		return
	end
	print(player.Name, "holds", name)
end)
remote.Parent = game:GetService("ReplicatedStorage")

-- FILE: Client (LocalScript)
local remote = game:GetService("ReplicatedStorage"):WaitForChild("Equip")
remote:FireServer("Bow")
remote:FireServer(nil)
remote:FireServer({ "Sword" })
for _ = 1, 20 do
	remote:FireServer("Sword") -- a cheater hammers the remote
end
```
The bucket is kinder than "one per second": a player who clicks three times quickly is fine, a script that sends hundreds is not.
Numbers need special care. `nan` passes every comparison as false, so `if amount > have then return end` lets it through. Check `n == n`, that it is whole with `n % 1 == 0`, and its limits.
! Never put your check in the LocalScript only. It is a courtesy to honest players. The server's check is the one that counts.
? The client sends `{ item = "Sword", price = 1 }`. What does the server use?
- Both, after checking that price is a number
+ Only the name of the item. The price comes from the server's own table
- Neither, tables can't be sent
= Never send what the server knows already. What isn't sent can't be faked.
> Write `goodAmount(n)`: true only for whole numbers from 1 to 99.
```start
local function goodAmount(n)
	return n >= 1 and n <= 99
end

print(goodAmount(5))
```
```check
assert(goodAmount(1) and goodAmount(99) and goodAmount(50), "1, 50 and 99 are fine.")
for _, bad in { 0, -5, 100, 1.5, math.huge, -math.huge } do
	assert(not goodAmount(bad), `{bad} should be refused.`)
end
assert(goodAmount(0 / 0) == false, "nan should be refused.")
assert(goodAmount("5") == false and goodAmount(nil) == false and goodAmount({}) == false, "Something that isn't a number should give false, without an error.")
```
```answer
local function goodAmount(n)
	return typeof(n) == "number" and n >= 1 and n <= 99 and n % 1 == 0
end

print(goodAmount(5))
```
~ The type comes first, so the comparisons are never asked about a string or a table.

## adv-save | Saving that never loses anything | Session locks, retries and versions
`SetAsync` when a player leaves is fine until they hop to another server quickly. The new server loads **before** the old one has saved, and later overwrites. The answer is a **session lock**: the save itself says which server owns it.
```lua
local store = game:GetService("DataStoreService"):GetDataStore("Players")
local LOCK_SECONDS = 30 * 60

local function load(key, server)
	local mine = nil
	local ok, problem = pcall(function()
		store:UpdateAsync(key, function(old)
			old = old or { data = { coins = 0 } }
			local lock = old.lock
			if lock and lock.server ~= server and os.time() - lock.at < LOCK_SECONDS then
				return nil -- somebody else has it: change nothing
			end
			old.lock = { server = server, at = os.time() }
			mine = old.data
			return old
		end)
	end)
	if not ok then
		warn(problem)
	end
	return mine
end

local function save(key, server, data, leaving)
	return pcall(function()
		store:UpdateAsync(key, function(old)
			if not old or not old.lock or old.lock.server ~= server then
				return nil -- not ours any more: never write
			end
			old.data = data
			old.lock = if leaving then nil else { server = server, at = os.time() }
			return old
		end)
	end)
end

local data = load("player_1", "server A")
data.coins += 50
print("B may load:", load("player_1", "server B") ~= nil)
save("player_1", "server A", data, true)
print("B after A left:", load("player_1", "server B").coins)
```
`UpdateAsync` reads and writes in one go, so two servers can't slip in between. Returning nil from it changes nothing.
Save every few minutes too, on `PlayerRemoving`, and in `game:BindToClose` for when the server shuts down.
If loading fails, do **not** give the player an empty save and carry on. Kick them with a friendly text, or you will overwrite years of play with zero.
In a real game use a tested module. ProfileStore does all of this, and is under Resources. Now you know what it protects you from.
! Use the user id in the key, such as `player_` and `player.UserId`. Names change.
? The save can't be loaded because Roblox has a hiccup. What is right?
- Start with 0 coins and save later
+ Don't let them play with a save that may be overwritten: try again, then tell them and stop
- Ignore the lock
= An empty save that is written back is the worst bug a game can have. Nobody can repair it afterwards.
> Old saves look different from new ones. Write `upgrade(data)`: version 1 has `coins`, version 2 has `money = { coins = ... }`, version 3 adds `pets = {}`. Bring any save, also nil, to version 3.
```start
local function upgrade(data)
	return data
end

print(upgrade({ version = 1, coins = 70 }))
```
```check
local a = upgrade({ version = 1, coins = 70 })
assert(a.version == 3 and a.money and a.money.coins == 70 and a.coins == nil, "Version 1 should become version 3 with money.coins 70 and without the old coins.")
assert(typeof(a.pets) == "table", "pets is missing.")
local b = upgrade({ version = 2, money = { coins = 5 } })
assert(b.version == 3 and b.money.coins == 5 and typeof(b.pets) == "table", "Version 2 should keep its coins and get pets.")
local c = upgrade({ version = 3, money = { coins = 1 }, pets = { "Fox" } })
assert(c.pets[1] == "Fox", "Version 3 should stay as it is.")
local d = upgrade(nil)
assert(d.version == 3 and d.money.coins == 0, "A new player should start at version 3 with 0 coins.")
assert(upgrade({ coins = 9 }).money.coins == 9, "The very first saves had no version at all.")
```
```answer
local STEPS = {
	[1] = function(data)
		data.money = { coins = data.coins or 0 }
		data.coins = nil
	end,
	[2] = function(data)
		data.pets = {}
	end,
}

local function upgrade(data)
	data = data or { version = 1, coins = 0 }
	local version = data.version or 1
	while STEPS[version] do
		STEPS[version](data)
		version += 1
	end
	data.version = version
	return data
end

print(upgrade({ version = 1, coins = 70 }).money.coins)
```
~ One function for each step from one version to the next, and a loop that does the steps in order.

## adv-receipt | Purchases that arrive exactly once | Receipts, and why granting is the hard part
Roblox tells your game about a developer product purchase with a **receipt**, and repeats it until you answer "processed". The server may crash between giving and answering, so the same receipt can come twice. Give the item and remember the receipt **in the same save**.
```lua
-- How the core of it works. The save is a plain table here.
local save = { gems = 0, receipts = {} }
local GIVE = {
	[111] = function(data)
		data.gems += 100
	end,
}

local function process(receipt)
	local give = GIVE[receipt.ProductId]
	if not give then
		return "NotProcessedYet"
	end
	if save.receipts[receipt.PurchaseId] then
		return "PurchaseGranted" -- came a second time
	end
	give(save)
	save.receipts[receipt.PurchaseId] = true
	-- here the save has to reach the data store before you answer
	return "PurchaseGranted"
end

print(process({ ProductId = 111, PurchaseId = "a1" }), save.gems)
print(process({ ProductId = 111, PurchaseId = "a1" }), save.gems)
print(process({ ProductId = 999, PurchaseId = "b2" }), save.gems)
```
In Studio this sits in `MarketplaceService.ProcessReceipt`, set **once** in one server Script, and answers with `Enum.ProductPurchaseDecision`. The newer `MarketplaceService:BindReceiptHandler` does the same with a handler that answers with `Enum.ReceiptDecision`.
Answer "granted" only when the save has really worked. Otherwise say "not yet", and Roblox asks again later. Nobody loses Robux that way.
If the player has left already, also say "not yet". It comes again when they join.
! `PromptProductPurchaseFinished` only says that the window was closed. Never give anything because of it. Cheaters can fire it.
? The item was given, but saving failed. What do you answer?
- Granted, they have it now
+ Not processed yet, and you take back what was only in memory
- Nothing
= If you say granted and the server closes, the purchase is gone for good. With "not yet" it is repeated.
> Finish `process(receipt, data, trySave)`: grant once per PurchaseId, return true only if `trySave()` gave true. If saving fails, `data` must be as it was before.
```start
local GEMS = { [111] = 100, [222] = 600 }

local function process(receipt, data, trySave)
	data.gems += GEMS[receipt.ProductId]
	return true
end

local data = { gems = 0, receipts = {} }
print(process({ ProductId = 111, PurchaseId = "a" }, data, function()
	return true
end), data.gems)
```
```check
local function yes()
	return true
end
local function no()
	return false
end
local d = { gems = 0, receipts = {} }
assert(process({ ProductId = 111, PurchaseId = "a" }, d, yes) == true and d.gems == 100, "The first purchase should give 100 gems.")
assert(process({ ProductId = 111, PurchaseId = "a" }, d, yes) == true and d.gems == 100, "The same PurchaseId must not give gems twice, but should still give true.")
assert(process({ ProductId = 222, PurchaseId = "b" }, d, no) == false and d.gems == 100, "If saving fails: false, and no gems.")
assert(process({ ProductId = 222, PurchaseId = "b" }, d, yes) == true and d.gems == 700, "When it is asked again and saving works, the 600 gems have to come.")
assert(process({ ProductId = 5, PurchaseId = "c" }, d, yes) == false, "An unknown product should give false, without an error.")
```
```answer
local GEMS = { [111] = 100, [222] = 600 }

local function process(receipt, data, trySave)
	local gems = GEMS[receipt.ProductId]
	if not gems then
		return false
	end
	local id = receipt.PurchaseId
	if data.receipts[id] then
		return true
	end
	data.gems += gems
	data.receipts[id] = true
	if trySave() then
		return true
	end
	data.gems -= gems
	data.receipts[id] = nil
	return false
end

local data = { gems = 0, receipts = {} }
print(process({ ProductId = 111, PurchaseId = "a" }, data, function()
	return true
end), data.gems)
```
~ Give and remember, then save. If the save fails, undo both.

## adv-structure | A game in modules | Services that start in the right order
Big games are not one script with 3000 lines, and not 200 scripts that wait for each other. One Script on the server and one LocalScript on the client start everything. The rest are modules with two steps: `Init` (get ready, nobody else may be used yet) and `Start` (go).
```lua
-- FILE: Coins (ModuleScript)
local Coins = { have = {} }
function Coins:Init()
	print("Coins: ready")
end
function Coins:Give(name, n)
	self.have[name] = (self.have[name] or 0) + n
	print(name, "has", self.have[name])
end
return Coins

-- FILE: Rounds (ModuleScript)
local Rounds = {}
function Rounds:Init(services)
	self.coins = services.Coins
end
function Rounds:Start()
	task.wait(0.3)
	self.coins:Give("Ace", 50)
end
return Rounds

-- FILE: Main (Script)
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local services = {}
for _, module in { ReplicatedStorage.Rounds, ReplicatedStorage.Coins } do
	services[module.Name] = require(module)
end
for _, service in services do
	if service.Init then
		service:Init(services)
	end
end
for name, service in services do
	if service.Start then
		task.spawn(service.Start, service)
	end
end
print("running")
```
All `Init` run before the first `Start`. So in `Start` you may use every other service, whatever order they were loaded in. That ends "attempt to index nil" at start-up.
Passing the services in, instead of requiring each other, also ends circular requires and makes each one easy to test with a fake.
| Folder | What goes there |
| ServerScriptService | The one Script, and all server modules |
| ReplicatedStorage | Shared modules, item tables, remotes, UI components |
| StarterPlayerScripts | The one LocalScript, and client modules |
| ServerStorage | Maps and models that clients may not see yet |
! Anything in ReplicatedStorage can be read by cheaters, including modules that no client uses. Loot chances and admin tools belong on the server.
? Why must `Init` not call functions of other services?
- It is too slow
+ They may not be ready yet: only after all Init have run is everyone
- Modules can't call each other
= Two steps mean one simple rule instead of a fragile order.
> Finish `boot(services)`: first all `Init`, then all `Start`, each group in the order of the list. A service that fails in `Init` is left out of the start, and the others still run.
```start
local function boot(services)
	for _, s in services do
		s:Init()
		s:Start()
	end
end
```
```check
local log = {}
local function make(name, broken)
	return {
		name = name,
		Init = function(self)
			assert(not broken, "broken on purpose")
			table.insert(log, "init " .. self.name)
		end,
		Start = function(self)
			table.insert(log, "start " .. self.name)
		end,
	}
end
boot({ make("A"), make("B"), make("C", true), { name = "Quiet" }, make("D") })
local got = table.concat(log, ", ")
assert(got == "init A, init B, init D, start A, start B, start D", "The order was: " .. got)
```
```answer
local function boot(services)
	local ready = {}
	for _, s in services do
		local ok, problem = true, nil
		if s.Init then
			ok, problem = pcall(s.Init, s)
		end
		if ok then
			table.insert(ready, s)
		else
			warn(problem)
		end
	end
	for _, s in ready do
		if s.Start then
			task.spawn(s.Start, s)
		end
	end
end
```
~ pcall(s.Init, s), and put those that worked into a second list. Some services may have no Init or no Start.
