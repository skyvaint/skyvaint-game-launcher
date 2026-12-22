# Abstraction | Hide the difficult part behind something simple

## abstraction | What abstraction is | Buttons on the outside, wires on the inside
You drive a car with a wheel and two pedals. What the engine does meanwhile, you don't need to know. That is abstraction: a simple outside for a complicated inside.
In code you have done it already. `table.sort(list)` is one line, and you never saw how it sorts.
Here is code without it. What does it do? You have to read all of it.
```lua
local coins, price = 120, 100
if coins >= price then
	coins -= price
	print(`Bought. {coins} left`)
else
	print(`{price - coins} short`)
end
```
And with it. The last lines read like a sentence, and the rule about money stands in one single place.
```lua
local wallet = { coins = 120 }

local function pay(price)
	if wallet.coins < price then
		return false
	end
	wallet.coins -= price
	return true
end

if pay(100) then
	print("Here is your sword")
end
if not pay(100) then
	print("Come back with more coins")
end
```
Three signs that something wants to become a function: you copied it, you have to explain it with a comment, or you can name it in two words.
! Don't overdo it. A function that is used once and has only one line often hides more than it helps.
? What is the point of an abstraction?
- The code gets faster
+ You can use something without knowing how it works inside
- There are fewer files
= Fewer things to keep in your head at once. That is all, and it is a lot.
> The same healing code stands here twice. Put it in a function `heal(who, amount)`. Nobody may get more than 100 health.
```start
local nova = { health = 60 }
local sky = { health = 95 }

nova.health = nova.health + 20
if nova.health > 100 then nova.health = 100 end

sky.health = sky.health + 20
if sky.health > 100 then sky.health = 100 end

print(nova.health, sky.health)
```
```check
assert(heal ~= nil, "Make a function called heal.")
assert(nova.health == 80 and sky.health == 100, "Nova should have 80 and Sky 100.")
local t = { health = 10 }
heal(t, 5)
assert(t.health == 15, "heal should work for anyone with health.")
heal(t, 500)
assert(t.health == 100, "Never more than 100.")
```
```answer
local nova = { health = 60 }
local sky = { health = 95 }

local function heal(who, amount)
	who.health = math.min(100, who.health + amount)
end

heal(nova, 20)
heal(sky, 20)

print(nova.health, sky.health)
```
~ math.min(100, ...) keeps it at 100.

## modules | ModuleScripts | Share code between scripts
A function in one script can't be seen by another. A ModuleScript solves that: it is a script that gives something back, nearly always a table of functions. Others ask for it with `require`.
The runner here can hold several scripts. A line with `-- FILE:` starts a new one.
```lua
-- FILE: Money (ModuleScript)
local Money = {}

function Money.format(n)
	return `${n}`
end

return Money

-- FILE: Main (Script)
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Money = require(ReplicatedStorage.Money)

print(Money.format(250))
```
What is `local` in the module stays private. What you put in the table is its outside. This is abstraction with a door: others only see what you show them.
```lua
-- FILE: Bank (ModuleScript)
local Bank = {}
local balance = 0 -- nobody outside can touch this

function Bank.add(amount)
	if amount > 0 then
		balance += amount
	end
end

function Bank.read()
	return balance
end

return Bank

-- FILE: Main (Script)
local Bank = require(game:GetService("ReplicatedStorage").Bank)
Bank.add(50)
Bank.add(-9999) -- ignored
print(Bank.read(), Bank.balance)
```
! A module runs once, and everyone gets the same table. But the server and each player's own computer have their own copy: a change on one side is not seen on the other.
! Never put secrets in ReplicatedStorage. Players can read everything in there. The server's own modules belong in ServerScriptService or ServerStorage.
? What must stand at the end of a ModuleScript?
- end
+ return, with one value
- require
= Without it, require fails: \"Module code did not return exactly one value\".
> Finish the module: `Maths.average(list)` returns the average of the numbers, and 0 for an empty list.
```start
-- FILE: Maths (ModuleScript)
local Maths = {}

function Maths.average(list)

end

return Maths

-- FILE: Main (Script)
local Maths = require(game:GetService("ReplicatedStorage").Maths)
print(Maths.average({ 2, 4, 9 }))
```
```check
assert(OUT == "5", "The average of 2, 4 and 9 is 5.")
assert(Maths.average({}) == 0, "An empty list should give 0.")
```
```answer
-- FILE: Maths (ModuleScript)
local Maths = {}

function Maths.average(list)
	if #list == 0 then
		return 0
	end
	local sum = 0
	for _, n in list do
		sum += n
	end
	return sum / #list
end

return Maths

-- FILE: Main (Script)
local Maths = require(game:GetService("ReplicatedStorage").Maths)
print(Maths.average({ 2, 4, 9 }))
```
~ Add everything up, then divide by #list.

## metatables | Metatables | Teach a table new tricks
A metatable is a second table that says how the first one behaves. You attach it with `setmetatable`.
The most important entry is `__index`: where to look when something is missing.
```lua
local defaults = { speed = 16, health = 100 }
local fast = setmetatable({ speed = 30 }, { __index = defaults })

print(fast.speed)  -- its own
print(fast.health) -- not there, so it comes from defaults
```
Other entries let your tables use the signs of the language.
```lua
local Coins = {}
Coins.__add = function(a, b)
	return setmetatable({ n = a.n + b.n }, Coins)
end
Coins.__tostring = function(self)
	return `{self.n} coins`
end

local a = setmetatable({ n = 5 }, Coins)
local b = setmetatable({ n = 7 }, Coins)
print(tostring(a + b))
```
You will not write this every day. But it is what classes are made of, and those come next.
! `__index` is only asked when the entry is nil. If the table has its own value, that one wins, even when it is false.
? fast.health is nil in the table itself. Where does 100 come from?
+ From the table in __index
- Luau guesses it
- From setmetatable
= Not found here, so Luau asks the place that __index names.
> Make `config` give 0 for every name that isn't in it. `__index` may also be a function.
```start
local config = { volume = 5 }

print(config.volume, config.brightness)
```
```check
assert(OUT == "5 0", "It should print 5 and 0.")
assert(config.anything == 0, "Every missing name should give 0.")
assert(rawget(config, "brightness") == nil, "Don't add brightness itself. Use __index.")
```
```answer
local config = setmetatable({ volume = 5 }, {
	__index = function()
		return 0
	end,
})

print(config.volume, config.brightness)
```
~ setmetatable({ ... }, { __index = function() return 0 end })

## classes | Classes | One plan, many things
A game has many zombies. Each has its own health, and all of them can do the same things. A class is the plan, and each zombie made from it is an object.
```lua
local Zombie = {}
Zombie.__index = Zombie

function Zombie.new(name)
	local self = setmetatable({}, Zombie)
	self.name = name
	self.health = 100
	return self
end

function Zombie:hit(damage)
	self.health = math.max(0, self.health - damage)
	print(`{self.name} has {self.health} left`)
end

local bob = Zombie.new("Bob")
local ann = Zombie.new("Ann")
bob:hit(30)
bob:hit(30)
ann:hit(5)
```
Line by line: `Zombie` holds the functions. `Zombie.new` makes an empty table and tells it to look for missing things in `Zombie`. So `bob.hit` is found there, while `bob.health` is his own.
The colon is a shortcut. `bob:hit(30)` means `bob.hit(bob, 30)`, and inside the function that first value is called `self`.
! Dot or colon? Use the colon for everything an object does, both when you write it and when you call it. With `bob.hit(30)`, self would be 30.
! Tables belong into `new`, never into the class itself. Otherwise all objects share one.
? What is self in ann:hit(5)?
- Zombie
+ ann
- 5
= What stands before the colon becomes self.
> Write a class `Chest` with `Chest.new(gold)` and `chest:open()`. The first opening returns the gold, every later one returns 0.
```start
local Chest = {}
Chest.__index = Chest

function Chest.new(gold)

end

function Chest:open()

end

local chest = Chest.new(50)
print(chest:open(), chest:open())
```
```check
assert(OUT == "50 0", "First 50, then 0.")
local a, b = Chest.new(1), Chest.new(2)
a:open()
assert(b:open() == 2, "Opening one chest should not empty another.")
```
```answer
local Chest = {}
Chest.__index = Chest

function Chest.new(gold)
	local self = setmetatable({}, Chest)
	self.gold = gold
	return self
end

function Chest:open()
	local gold = self.gold
	self.gold = 0
	return gold
end

local chest = Chest.new(50)
print(chest:open(), chest:open())
```
~ Remember the gold in a local, set self.gold to 0, then return what you remembered.

## composition | Build from parts | Composition, and why not a family tree
Your boss is a zombie that can also shoot. Your turret shoots, but is no zombie. If you copy the shooting, you have it twice.
The easy way out: make small parts, and give each thing the parts it needs. That is called composition.
```lua
local function withHealth(object, max)
	object.health = max
	function object:hit(n)
		self.health = math.max(0, self.health - n)
		return self.health == 0
	end
end

local function withGun(object, damage)
	function object:shoot(target)
		print(`{self.name} shoots {target.name}`)
		return target:hit(damage)
	end
end

local boss = { name = "Boss" }
withHealth(boss, 200)
withGun(boss, 40)

local turret = { name = "Turret" }
withGun(turret, 100)

print("Down?", turret:shoot(boss))
print("Down?", turret:shoot(boss))
```
There is also inheritance: a class that builds on another one. It is fine for one step. With four steps nobody knows any more where something comes from.
```lua
local Animal = {}
Animal.__index = Animal
function Animal.new(name)
	return setmetatable({ name = name }, Animal)
end
function Animal:speak()
	print(self.name, "makes a sound")
end

local Dog = setmetatable({}, { __index = Animal })
Dog.__index = Dog
function Dog.new(name)
	return setmetatable(Animal.new(name), Dog)
end
function Dog:fetch()
	print(self.name, "brings it back")
end

local rex = Dog.new("Rex")
rex:speak() -- found in Animal
rex:fetch() -- found in Dog
```
! Ask: \"is it one, or does it have one?\" A dog is an animal. A turret has a gun. For \"has\", use parts.
? Which sentence speaks for composition?
- A cat is an animal
+ A car has an engine
- A square is a shape
= Has means part. The engine can also sit in a boat.
> Write the part `withName(object, name)`. It stores the name and adds `object:hello()`, which returns "I am " and the name.
```start
local function withName(object, name)

end

local robot = {}
withName(robot, "R2")
print(robot:hello())
```
```check
assert(OUT == "I am R2", "It should print: I am R2")
local o = { x = 1 }
withName(o, "Box")
assert(o:hello() == "I am Box" and o.x == 1, "It should work with any table and leave the rest alone.")
```
```answer
local function withName(object, name)
	object.name = name
	function object:hello()
		return "I am " .. self.name
	end
end

local robot = {}
withName(robot, "R2")
print(robot:hello())
```
~ function object:hello() ... end works inside another function.

## types | Types | Let Studio find your mistakes
You can write down what kind of value belongs where. Studio then underlines mistakes before you ever press Play, and it suggests the right names while you type.
```lua
local function damage(base: number, critical: boolean): number
	return if critical then base * 2 else base
end

print(damage(10, true))
```
You can give your own kinds of data a name. The question mark means \"or nil\".
```lua
type Item = {
	name: string,
	price: number,
	rarity: string?,
}

local function label(item: Item): string
	return `{item.name} ({item.rarity or "Common"})`
end

print(label({ name = "Sword", price = 100 }))
print(label({ name = "Crown", price = 9000, rarity = "Legendary" }))
```
With `--!strict` in the first line of a script, Studio checks everything in it. With `--!nonstrict` it only complains when it is sure.
! Types are a help while you write. When the game runs they do nothing. What comes from a player must still be checked by hand, with `typeof`.
! This runner reads types but does not check them. Studio does.
? What does name: string? mean?
- The name is a question
+ A string, or nil
- Any value
= The question mark says it may be missing.
> Write a safe function: `add(a, b)` returns the sum, but `nil` when one of them is not a number. Check it with `typeof`.
```start
local function add(a: any, b: any): number?

end

print(add(2, 3), add(2, "3"))
```
```check
assert(add(2, 3) == 5, "2 and 3 make 5.")
assert(add(2, "3") == nil, "Text is not a number, so the answer should be nil.")
assert(add(nil, 1) == nil, "Nil is not a number either.")
```
```answer
local function add(a: any, b: any): number?
	if typeof(a) ~= "number" or typeof(b) ~= "number" then
		return nil
	end
	return a + b
end

print(add(2, 3), add(2, "3"))
```
~ typeof(a) gives the text "number".

## errors | When it goes wrong | error and pcall
An error stops the script it happens in. Some things can fail without anybody making a mistake: saving, loading, asking the internet. For those there is `pcall`: a call with a safety net.
```lua
local function load()
	error("Roblox is not answering")
end

local ok, result = pcall(load)
print(ok, result)
print("The script goes on")
```
`pcall` first tells you whether it worked. After that comes either what the function returned, or the error.
```lua
local function half(n)
	return n / 2
end

local ok, value = pcall(half, 10)
print(ok, value)
```
Trying a few times is often enough. Wait a little longer after each failure.
```lua
local tries = 0
local function flaky()
	tries += 1
	if tries < 3 then
		error("not yet")
	end
	return "data"
end

for attempt = 1, 5 do
	local ok, result = pcall(flaky)
	if ok then
		print(`Got {result} at attempt {attempt}`)
		break
	end
	warn(`Attempt {attempt} failed`)
	task.wait(attempt)
end
```
With `error` and `assert` you raise the alarm yourself, when something can't be right.
! Don't wrap everything in pcall. It would hide real mistakes. Use it where the failure comes from outside.
? pcall gives back false and a text. What is the text?
+ The error message
- The result of the function
- The name of the function
= First the yes or no, then the result or the reason.
> Write `try(fn)`: it returns what `fn` returns, or "failed" when it breaks.
```start
local function try(fn)

end

print(try(function() return 7 end))
print(try(function() error("oh no") end))
```
```check
assert(OUT == "7\nfailed", "It should print 7, then failed.")
assert(try(function() return "x" end) == "x", "The result should come through.")
```
```answer
local function try(fn)
	local ok, result = pcall(fn)
	if ok then
		return result
	end
	return "failed"
end

print(try(function() return 7 end))
print(try(function() error("oh no") end))
```
~ local ok, result = pcall(fn)

## tasks | Several things at once | task and coroutines
`task.wait` stops only the function it stands in. With `task.spawn` you start something that runs beside the rest.
```lua
task.spawn(function()
	for i = 1, 3 do
		print("Music, beat", i)
		task.wait(0.5)
	end
end)

print("The game goes on meanwhile")
task.wait(0.7)
print("Still going")
```
The four you need: `task.wait` waits, `task.spawn` starts now, `task.defer` starts in a moment, `task.delay` starts after some seconds. `task.cancel` stops one again.
```lua
local bomb = task.delay(2, function()
	print("BOOM")
end)

task.wait(1)
task.cancel(bomb)
print("Defused")
```
Underneath are coroutines: functions that can pause and hand something out on the way.
```lua
local nextId = coroutine.wrap(function()
	local id = 0
	while true do
		id += 1
		coroutine.yield(id)
	end
end)

print(nextId(), nextId(), nextId())
```
! Things don't really happen at the same moment. They take turns, and whoever has the turn keeps it until it waits.
! In old code you will find wait(), spawn() and delay() without the task. in front. They are slower and less exact. Use the new ones.
? What is printed first: task.spawn(function() print("A") end) print("B")
+ A
- B
- It changes
= spawn starts right away, and goes back when the function waits or ends.
> Start two timers beside each other: one prints "fast" after 1 second, the other "slow" after 2 seconds. Print "ready" right away.
```start
print("ready")
```
```check
assert(OUT == "ready\nfast\nslow", `The order is: {OUT:gsub("\n", ", ")}`)
assert(SRC:find("task%."), "Use the task library.")
```
```answer
task.delay(1, function()
	print("fast")
end)
task.delay(2, function()
	print("slow")
end)
print("ready")
```
~ task.delay(seconds, function() ... end)

# Roblox | Parts, players and events

## tree | The game is a tree | Instances and services
Everything in a Roblox game is an instance: a part, a sound, a player, even a script. They hang in one big tree, and `game` is the root.
Under it are the services. Workspace is the 3D world, Players has everyone who is in the server. Ask for them with `GetService`.
```lua
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

print(workspace.ClassName, Players.Name)
print(workspace.Parent)
```
Each instance has a parent and children. This is how you find your way.
```lua
local map = Instance.new("Folder")
map.Name = "Map"
map.Parent = workspace

for i = 1, 3 do
	local tree = Instance.new("Part")
	tree.Name = "Tree" .. i
	tree.Parent = map
end

for _, child in map:GetChildren() do
	print(child:GetFullName())
end

print(map:FindFirstChild("Tree2"))
print(map:FindFirstChild("Castle")) -- nil, and no error
```
! `map.Castle` stops the script when there is no Castle. `FindFirstChild` gives nil instead. In code on the player's side, use `WaitForChild`, because things may still be on their way.
? Which one is safe when the child may be missing?
- workspace.Door
+ workspace:FindFirstChild("Door")
- workspace["Door"]
= The other two raise an error when there is no Door.
> Count in `parts` how many Parts are in the folder. Something in there is not a part: `IsA("BasePart")` tells you.
```start
local folder = Instance.new("Folder")
Instance.new("Part").Parent = folder
Instance.new("Sound").Parent = folder
Instance.new("Part").Parent = folder

local parts = 0

print(parts)
```
```check
assert(parts == 2, `There are 2 parts, and you counted {parts}.`)
assert(SRC:find("GetChildren") or SRC:find("GetDescendants"), "Go through the children.")
```
```answer
local folder = Instance.new("Folder")
Instance.new("Part").Parent = folder
Instance.new("Sound").Parent = folder
Instance.new("Part").Parent = folder

local parts = 0
for _, child in folder:GetChildren() do
	if child:IsA("BasePart") then
		parts += 1
	end
end

print(parts)
```
~ for _, child in folder:GetChildren() do

## parts | Make a part | Properties, Vector3 and Color3
`Instance.new` makes something new. Then you set its properties. Put the parent last: only then does it appear in the world, finished.
```lua
local part = Instance.new("Part")
part.Name = "Platform"
part.Size = Vector3.new(12, 1, 12)
part.Position = Vector3.new(0, 10, 0)
part.Color = Color3.fromRGB(40, 200, 255)
part.Material = Enum.Material.Neon
part.Anchored = true
part.Parent = workspace

print(part.Size.X, part.Position)
```
Under the output you see what is now in the pretend game.
A place or a size is a `Vector3`: X, Y (up) and Z. You can calculate with it.
```lua
local a = Vector3.new(0, 0, 0)
local b = Vector3.new(3, 0, 4)
print((b - a).Magnitude) -- how far apart
print(a + Vector3.new(0, 5, 0))
```
A loop builds faster than you can click.
```lua
for i = 1, 5 do
	local step = Instance.new("Part")
	step.Name = "Step" .. i
	step.Size = Vector3.new(6, 1, 3)
	step.Position = Vector3.new(0, i, i * 3)
	step.Anchored = true
	step.Parent = workspace
end
```
! Without `Anchored = true` a part falls down as soon as the game starts.
? What do you set last?
- Name
- Size
+ Parent
= So nobody ever sees it half finished, and the engine has less work.
> Build a row of 4 parts named "Post", 10 studs apart along X: at 0, 10, 20 and 30. All anchored, in workspace.
```start
for i = 0, 3 do

end
```
```check
local seen = {}
for _, p in workspace:GetChildren() do
	if p.Name == "Post" then
		assert(p.Anchored, "The posts should be anchored.")
		seen[p.Position.X] = true
	end
end
assert(seen[0] and seen[10] and seen[20] and seen[30], "There should be posts at X = 0, 10, 20 and 30.")
```
```answer
for i = 0, 3 do
	local post = Instance.new("Part")
	post.Name = "Post"
	post.Position = Vector3.new(i * 10, 5, 0)
	post.Anchored = true
	post.Parent = workspace
end
```
~ Position = Vector3.new(i * 10, 5, 0)

## events | Events | When something happens
A game is mostly waiting: until someone joins, touches something, presses a button. For that there are events. You connect a function, and Roblox calls it each time.
```lua
local Players = game:GetService("Players")

Players.PlayerAdded:Connect(function(player)
	print(`Welcome, {player.Name}!`)
end)

Players.PlayerRemoving:Connect(function(player)
	print(`{player.Name} is gone`)
end)
```
The runner sends a pretend player called Ace, so you see it happen. The grey lines tell what Ace does.
`Connect` gives you a connection. With `Disconnect` you stop listening. `Once` listens a single time.
```lua
local button = Instance.new("Part")
button.Name = "Button"
button.Parent = workspace

local prompt = Instance.new("ProximityPrompt")
prompt.ActionText = "Press"
prompt.Parent = button

prompt.Triggered:Connect(function(player)
	print(`{player.Name} pressed the button`)
end)
```
! Everything you connect stays connected until you stop it or the instance is destroyed. A connection inside something that runs often piles up: after ten times, everything happens ten times.
? When does the function inside Connect run?
- Right away, once
+ Each time the event happens
- At the end of the script
= Connect only signs up for it.
> When a player joins, print `Hello Ace` with their real name. After that, the word "bye" when they leave.
```start
local Players = game:GetService("Players")

```
```check
assert(OUT == "Hello Ace\nbye", "First Hello and the name, then bye.")
assert(SRC:find("%.Name"), "Take the name from the player. Another one may join tomorrow.")
```
```answer
local Players = game:GetService("Players")

Players.PlayerAdded:Connect(function(player)
	print("Hello " .. player.Name)
end)

Players.PlayerRemoving:Connect(function()
	print("bye")
end)
```
~ Two events: PlayerAdded and PlayerRemoving.

## touch | Touched, and debounce | A brick that hurts
`Touched` fires when something touches a part. It hands you what touched it: a leg, an arm, a ball. So first find out whether it belongs to a player.
```lua
local Players = game:GetService("Players")

local lava = Instance.new("Part")
lava.Name = "Lava"
lava.Anchored = true
lava.Parent = workspace

lava.Touched:Connect(function(hit)
	local character = hit.Parent
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid:TakeDamage(25)
		print(character.Name, humanoid.Health)
	end
end)
```
Someone standing on a part touches it many times a second. To count only once in a while, remember who is resting. That is called a debounce.
```lua
local coin = Instance.new("Part")
coin.Name = "Coin"
coin.Parent = workspace

local resting = {}

local function onTouched(hit)
	local who = hit.Parent.Name
	if resting[who] then
		return
	end
	resting[who] = true
	print(`{who} gets a coin`)
	task.wait(1)
	resting[who] = nil
end

coin.Touched:Connect(onTouched)
```
! One single `local busy = false` for everyone would block all players while one is resting. Keep it for each player.
? Why check for a Humanoid?
+ Because a ball or a falling part can touch it too
- Because Touched only works for players
- To make it faster
= Touched tells you about everything that comes near.
> A healing pad: whoever touches it gets their `Health` set to their `MaxHealth`. Other parts must not cause an error.
```start
local pad = Instance.new("Part")
pad.Name = "Pad"
pad.Parent = workspace

pad.Touched:Connect(function(hit)

end)
```
```after
local rock = Instance.new("Part")
rock.Name = "Rock"
rock.Parent = workspace
__join("Ace")
task.wait(0.1)
workspace.Ace.Humanoid.Health = 20
__say("Ace is hurt: 20 health")
pad.Touched:Connect(function() end)
__touch(pad, "Ace")
```
```check
assert(workspace.Ace.Humanoid.Health == 100, `Ace has {workspace.Ace.Humanoid.Health} health.`)
assert(SRC:find("FindFirstChild") or SRC:find("FindFirstAncestor"), "Look for the Humanoid with FindFirstChildOfClass, so that a rock causes no error.")
```
```answer
local pad = Instance.new("Part")
pad.Name = "Pad"
pad.Parent = workspace

pad.Touched:Connect(function(hit)
	local humanoid = hit.Parent:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid.Health = humanoid.MaxHealth
	end
end)
```
~ hit.Parent is the character. Look for its Humanoid.

## leaderstats | Points for everyone to see | leaderstats
Roblox shows a list of players at the top right. If a player has a folder called exactly `leaderstats`, the values in it appear there.
```lua
local Players = game:GetService("Players")

Players.PlayerAdded:Connect(function(player)
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"

	local coins = Instance.new("IntValue")
	coins.Name = "Coins"
	coins.Value = 100
	coins.Parent = stats

	stats.Parent = player
	print(`{player.Name} starts with {coins.Value} coins`)
end)
```
A value object has a `Changed` event. So one part of your game changes the number, and another reacts, without knowing each other.
```lua
local coins = Instance.new("IntValue")

coins.Changed:Connect(function(new)
	print("Show on screen:", new)
end)

for i = 1, 3 do
	coins.Value += 10
	task.wait(0.1)
end
```
! The name must be `leaderstats`, all small letters. With a capital L nothing appears, and there is no error either.
! Change these values only on the server. What a player's own computer changes there is not real for anyone else.
? What do you change to give someone coins?
- coins += 10
+ coins.Value += 10
- coins.Name += 10
= coins is the object. The number is in its Value.
> Give every player who joins a leaderstats folder with an IntValue "Wins" that starts at 1.
```start
local Players = game:GetService("Players")

Players.PlayerAdded:Connect(function(player)

end)
```
```check
local p = game:GetService("Players"):FindFirstChild("Ace") or __join("Zed")
task.wait()
local stats = p:FindFirstChild("leaderstats")
assert(stats, "The player has no folder called leaderstats. Did you set its Parent?")
local wins = stats:FindFirstChild("Wins")
assert(wins and wins:IsA("IntValue"), "There should be an IntValue called Wins in it.")
assert(wins.Value == 1, "Wins should start at 1.")
```
```answer
local Players = game:GetService("Players")

Players.PlayerAdded:Connect(function(player)
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"

	local wins = Instance.new("IntValue")
	wins.Name = "Wins"
	wins.Value = 1
	wins.Parent = stats

	stats.Parent = player
end)
```
~ Folder in the player, IntValue in the folder.

## attributes | Labels on things | Attributes and tags
With attributes you store small values right on an instance. You can see and change them in Studio, which makes them perfect for settings of a single door or coin.
```lua
local door = Instance.new("Part")
door.Name = "Door"
door:SetAttribute("Price", 50)
door:SetAttribute("Open", false)
door.Parent = workspace

print(door:GetAttribute("Price"))

door:GetAttributeChangedSignal("Open"):Connect(function()
	print("The door is now", door:GetAttribute("Open"))
end)
door:SetAttribute("Open", true)
```
Tags put things in a group, wherever they are in the tree. One script then takes care of all of them.
```lua
local CollectionService = game:GetService("CollectionService")

for i = 1, 3 do
	local brick = Instance.new("Part")
	brick.Name = "Brick" .. i
	brick:AddTag("Lava")
	brick.Parent = workspace
end

for _, brick in CollectionService:GetTagged("Lava") do
	brick.Color = Color3.fromRGB(255, 80, 0)
	print(brick.Name, "is hot")
end
```
This beats a copy of the same script in 200 bricks. When you find a mistake, you repair it once.
! For things that are added later there is `GetInstanceAddedSignal("Lava")`. Handle both: the ones that are there, and the ones that come.
? What does GetAttribute give for a name that was never set?
+ nil
- 0
- An error
= So write door:GetAttribute("Price") or 0.
> Every part tagged "Coin" has an attribute "Worth". Add them all up in `total`.
```start
local CollectionService = game:GetService("CollectionService")

for _, worth in { 5, 10, 25 } do
	local coin = Instance.new("Part")
	coin:SetAttribute("Worth", worth)
	coin:AddTag("Coin")
	coin.Parent = workspace
end

local total = 0

print(total)
```
```check
assert(total == 40, `total should be 40, and it is {total}.`)
assert(SRC:find("GetTagged"), "Find the coins by their tag.")
```
```answer
local CollectionService = game:GetService("CollectionService")

for _, worth in { 5, 10, 25 } do
	local coin = Instance.new("Part")
	coin:SetAttribute("Worth", worth)
	coin:AddTag("Coin")
	coin.Parent = workspace
end

local total = 0
for _, coin in CollectionService:GetTagged("Coin") do
	total += coin:GetAttribute("Worth")
end

print(total)
```
~ Go through GetTagged("Coin") and read GetAttribute("Worth").

## sides | Server and client | Who runs what
Every Roblox game runs in several places at once. The server is one computer at Roblox. Each player's own device is a client.
A `Script` runs on the server. It decides what is true: coins, damage, who won. A `LocalScript` runs on one player's device. It takes care of what only that player sees: buttons, camera, sounds.
```lua
-- FILE: Rules (Script)
local RunService = game:GetService("RunService")
print("Rules is on the server:", RunService:IsServer())

-- FILE: Screen (LocalScript)
local Players = game:GetService("Players")
print("Screen belongs to:", Players.LocalPlayer.Name)
```
`Players.LocalPlayer` is the player who sits at this device. On the server it is nil, because the server has no player of its own.
What the server changes in the world, everyone sees. What a client changes, normally only that client sees.
! Cheaters have full control over their own device. They can read and change every LocalScript. So a client may ask for something, but never decide it.
? Where do you check whether someone has enough coins?
+ On the server
- In a LocalScript
- Anywhere, it makes no difference
= On the player's device, the check could simply be removed.
> This LocalScript should greet its own player with `Hi You`. It uses the wrong way to find the player. Repair it.
```start
-- FILE: Screen (LocalScript)
local Players = game:GetService("Players")
local player = Players:FindFirstChild("Ace")

print("Hi " .. player.Name)
```
```check
assert(OUT == "Hi You", "It should print Hi You.")
assert(SRC:find("LocalPlayer"), "Use Players.LocalPlayer. The name is different for everybody.")
```
```answer
-- FILE: Screen (LocalScript)
local Players = game:GetService("Players")
local player = Players.LocalPlayer

print("Hi " .. player.Name)
```
~ A LocalScript knows its own player.

## remotes | RemoteEvents | How both sides talk, safely
Server and client talk through a RemoteEvent. The client calls `FireServer`, and the server listens to `OnServerEvent`. The first value it gets is always the player who sent it. Roblox adds that one itself, so it can't be faked.
```lua
-- FILE: Shop (Script)
local remote = Instance.new("RemoteEvent")
remote.Name = "Buy"
remote.Parent = game:GetService("ReplicatedStorage")

remote.OnServerEvent:Connect(function(player, item)
	print(`{player.Name} wants a {item}`)
	remote:FireClient(player, `Here is your {item}`)
end)

-- FILE: Button (LocalScript)
local remote = game:GetService("ReplicatedStorage"):WaitForChild("Buy")

remote.OnClientEvent:Connect(function(message)
	print("The server says:", message)
end)

remote:FireServer("Sword")
```
Everything after the player comes from the client, and a cheater can send whatever they like. So the server looks up the price itself and checks each value.
```lua
-- FILE: Shop (Script)
local PRICES = { Sword = 100, Bow = 80 }
local coins = 150

local remote = Instance.new("RemoteEvent")
remote.Name = "Buy"
remote.Parent = game:GetService("ReplicatedStorage")

remote.OnServerEvent:Connect(function(player, item)
	local price = typeof(item) == "string" and PRICES[item]
	if not price then
		warn("No such item:", item)
		return
	end
	if coins < price then
		print("Not enough coins")
		return
	end
	coins -= price
	print(`{item} sold, {coins} coins left`)
end)

-- FILE: Cheater (LocalScript)
local remote = game:GetService("ReplicatedStorage"):WaitForChild("Buy")
remote:FireServer("Sword")
remote:FireServer("Bow")
remote:FireServer("FreeRobux")
remote:FireServer(-9999)
```
! Never let the client send the price, the damage or the number of coins. Let it send what it wants, and let the server work out the rest.
? Which of these should a client send?
- FireServer("Sword", 0) with the price
+ FireServer("Sword")
- FireServer("coins", 99999)
= The name of the item is enough. The server knows the price.
> Players can send any amount here, also negative ones. Allow only numbers from 1 to 10, and ignore the rest.
```start
local remote = Instance.new("RemoteEvent")
remote.Name = "Collect"
remote.Parent = game:GetService("ReplicatedStorage")

local coins = 0

remote.OnServerEvent:Connect(function(player, amount)
	coins += amount
	print(coins)
end)
```
```after
__join("Ace")
for _, v in { 5, -100, 9999, "lots", 10 } do
	__fire(remote, v)
	task.wait(0.2)
end
```
```check
assert(coins == 15, `Only 5 and 10 are allowed, which makes 15. coins is {coins}.`)
```
```answer
local remote = Instance.new("RemoteEvent")
remote.Name = "Collect"
remote.Parent = game:GetService("ReplicatedStorage")

local coins = 0

remote.OnServerEvent:Connect(function(player, amount)
	if typeof(amount) ~= "number" then
		return
	end
	if amount < 1 or amount > 10 then
		return
	end
	coins += amount
	print(coins)
end)
```
~ First typeof(amount) ~= "number", then the limits.

## saving | Saving | DataStores without tears
When a player leaves, everything about them is gone, unless you save it. For that there is the DataStoreService. It works only on the server.
```lua
local DataStoreService = game:GetService("DataStoreService")
local store = DataStoreService:GetDataStore("Coins")

local key = "Player_1001" -- always the UserId, never the name
local ok, err = pcall(function()
	store:SetAsync(key, 250)
end)
print("Saved:", ok)

local loaded, coins = pcall(function()
	return store:GetAsync(key)
end)
print("Loaded:", loaded, coins)
```
Three rules keep you out of trouble. Use the UserId in the key, because names change. Put every call in a `pcall`, because the internet fails sometimes. And use `UpdateAsync` to change something, because it looks at the newest value first.
```lua
local store = game:GetService("DataStoreService"):GetDataStore("Wins")

for i = 1, 3 do
	local ok, wins = pcall(function()
		return store:UpdateAsync("Player_1001", function(old)
			return (old or 0) + 1
		end)
	end)
	print(ok, wins)
end
```
A whole table can be saved under one key, up to 4,194,304 characters. Instances and functions can't be saved, only numbers, text, booleans and tables of them.
! If loading fails, don't let the player go on with 0 coins and save that later. You would delete their progress. Remember that loading failed, and don't save.
! In Studio, saving only works after you publish the game and allow it in the game settings, under Security. For a real game, many people use a finished module that also locks the data to one server.
? Why is player.Name a bad key?
+ Players can change their name
- It is too long
- It has capital letters
= The UserId stays the same for ever.
> Write `load(userId)`. It returns the saved coins, 0 for a new player, and `nil` when loading fails.
```start
local store = game:GetService("DataStoreService"):GetDataStore("Coins")

local function load(userId)

end

print(load(1))
```
```check
assert(load(1) == 0, "A new player should start with 0.")
store:SetAsync("Player_7", 70)
store:SetAsync("7", 70)
store:SetAsync(7, 70)
assert(load(7) == 70, "load(7) should find the saved 70.")
_G.x = 1
local was = store.GetAsync
__fail = true
local ok, v = pcall(load, 7)
__fail = nil
assert(ok, "When Roblox does not answer, load should not break. Use pcall.")
assert(v == nil, "When loading fails, return nil, and not 0.")
```
```answer
local store = game:GetService("DataStoreService"):GetDataStore("Coins")

local function load(userId)
	local ok, coins = pcall(function()
		return store:GetAsync("Player_" .. userId)
	end)
	if not ok then
		return nil
	end
	return coins or 0
end

print(load(1))
```
~ pcall gives two values. Look at the first one before you use the second.

# Small projects | Put everything together

## shop | A coin shop | Data, rules and a clean outside
Now you build things that could be in a real game. First a shop. The data stands at the top, the rules in one function, and that function says why something did not work.
```lua
local ITEMS = {
	Sword = { price = 100 },
	Shield = { price = 60 },
}

local function buy(player, name)
	local item = ITEMS[name]
	if not item then
		return false, "That isn't for sale"
	end
	if player.owned[name] then
		return false, "You have it already"
	end
	if player.coins < item.price then
		return false, `You need {item.price - player.coins} more coins`
	end
	player.coins -= item.price
	player.owned[name] = true
	return true, `Bought {name}`
end

local nova = { coins = 130, owned = {} }
for _, wish in { "Sword", "Sword", "Shield", "Car" } do
	local ok, message = buy(nova, wish)
	print(ok, message)
end
```
Look at the shape: first everything that can go wrong, each with its own return. What is left at the end is the good case. These are called guard clauses, and they keep code flat.
? Why take the coins and give the item in the same function?
- It is shorter
+ So one can never happen without the other
- Luau demands it
= If they were apart, a mistake in between would cost the player coins or give items for free.
> Write `sell(player, name)`. It takes the item away and gives back half the price. It returns true, or false when the player doesn't own it.
```start
local ITEMS = { Sword = { price = 100 }, Shield = { price = 60 } }
local nova = { coins = 10, owned = { Sword = true } }

local function sell(player, name)

end

print(sell(nova, "Sword"), nova.coins)
print(sell(nova, "Sword"), nova.coins)
```
```check
assert(OUT == "true 60\nfalse 60", "The first sale works and gives 50. The second one can't.")
local p = { coins = 0, owned = { Shield = true } }
assert(sell(p, "Shield") == true and p.coins == 30 and not p.owned.Shield, "The shield should be gone, for 30 coins.")
```
```answer
local ITEMS = { Sword = { price = 100 }, Shield = { price = 60 } }
local nova = { coins = 10, owned = { Sword = true } }

local function sell(player, name)
	if not player.owned[name] then
		return false
	end
	player.owned[name] = nil
	player.coins += ITEMS[name].price / 2
	return true
end

print(sell(nova, "Sword"), nova.coins)
print(sell(nova, "Sword"), nova.coins)
```
~ The guard first: if they don't own it, return false.

## loot | Lucky drops | Chances that are fair
\"Common 70%, Rare 25%, Legendary 5%\". How does code roll that? Give each one a weight, roll a number up to the sum of all weights, and walk through the list until you have passed it.
```lua
local LOOT = {
	{ name = "Common", weight = 70 },
	{ name = "Rare", weight = 25 },
	{ name = "Legendary", weight = 5 },
}

local function roll(random)
	local total = 0
	for _, entry in LOOT do
		total += entry.weight
	end

	local at = random:NextNumber() * total
	for _, entry in LOOT do
		at -= entry.weight
		if at < 0 then
			return entry.name
		end
	end
	return LOOT[#LOOT].name
end

local random = Random.new()
local count = {}
for i = 1, 10000 do
	local name = roll(random)
	count[name] = (count[name] or 0) + 1
end
for _, entry in LOOT do
	print(entry.name, count[entry.name])
end
```
Run it a few times. The numbers move, but they stay close to 7000, 2500 and 500. Testing with many rolls is how you find out whether your chances are right.
! Roll on the server only. And if players can pay for a random item, even in a roundabout way, Roblox has rules: show the real chances, and check with PolicyService who may buy it.
? The weights are 1, 1 and 2. How likely is the third?
- 33%
+ 50%
- 2%
= 2 of 4 in all. Weights don't have to add up to 100.
> Write `chance(list, name)`. It returns how many percent an entry has.
```start
local LOOT = {
	{ name = "Common", weight = 6 },
	{ name = "Rare", weight = 2 },
}

local function chance(list, name)

end

print(chance(LOOT, "Rare"))
```
```check
assert(chance(LOOT, "Rare") == 25, "Rare is 2 of 8, which is 25 percent.")
assert(chance(LOOT, "Common") == 75, "Common is 6 of 8, which is 75 percent.")
```
```answer
local LOOT = {
	{ name = "Common", weight = 6 },
	{ name = "Rare", weight = 2 },
}

local function chance(list, name)
	local total, mine = 0, 0
	for _, entry in list do
		total += entry.weight
		if entry.name == name then
			mine = entry.weight
		end
	end
	return mine / total * 100
end

print(chance(LOOT, "Rare"))
```
~ Add up all weights, and remember the one you look for.

## rounds | A round timer | Waiting, playing, starting again
Many games go round in a circle: wait for players, play, show who won, start again. Written down, it is a loop with a few phases.
```lua
local PHASES = {
	{ name = "Waiting", seconds = 2 },
	{ name = "Playing", seconds = 3 },
	{ name = "Results", seconds = 1 },
}

for round = 1, 2 do
	print(`--- Round {round} ---`)
	for _, phase in PHASES do
		for left = phase.seconds, 1, -1 do
			print(phase.name, left)
			task.wait(0.2) -- in a real game: 1
		end
	end
end
print("Done")
```
In a real game the outer loop would be `while true do`, and the text would go to all screens. An attribute on workspace is an easy way: the server sets it, and each player's screen listens for the change.
A round can also end early. Give the waiting function a question it asks each second.
```lua
local alive = 4

local function play(seconds, isOver)
	for left = seconds, 1, -1 do
		if isOver() then
			return "early", left
		end
		task.wait(0.1)
		alive -= 1
	end
	return "time is up", 0
end

print(play(10, function()
	return alive <= 1
end))
```
? Why put the phases in a table?
+ To change times and add phases without touching the loop
- Loops need tables
- To save memory
= Data on one side, code on the other. You will do this again and again.
> Write `countdown(n)`. It prints n, n-1, ... 1 with a second in between, and at the end "Go!".
```start
local function countdown(n)

end

countdown(3)
```
```check
assert(OUT == "3\n2\n1\nGo!", "It should print 3, 2, 1, Go!")
assert(SRC:find("task%.wait"), "Wait with task.wait(1) in between.")
```
```answer
local function countdown(n)
	for i = n, 1, -1 do
		print(i)
		task.wait(1)
	end
	print("Go!")
end

countdown(3)
```
~ for i = n, 1, -1 do

## inventory | An inventory class | The final piece
The last one brings it all together: a class, tables, guards, and a clean outside. An inventory with a limited number of slots.
```lua
local Inventory = {}
Inventory.__index = Inventory

function Inventory.new(slots)
	return setmetatable({ slots = slots, items = {}, used = 0 }, Inventory)
end

function Inventory:add(name, amount)
	if not self.items[name] then
		if self.used >= self.slots then
			return false, "No room left"
		end
		self.used += 1
	end
	self.items[name] = (self.items[name] or 0) + amount
	return true
end

function Inventory:count(name)
	return self.items[name] or 0
end

local bag = Inventory.new(2)
print(bag:add("Wood", 5))
print(bag:add("Stone", 2))
print(bag:add("Wood", 3))
print(bag:add("Gold", 1))
print(bag:count("Wood"), bag:count("Gold"))
```
Nobody outside needs to know how it is stored. If you change that one day, for stacks of at most 99 for example, only this class changes. That is abstraction doing its work.
In a real game the server holds one inventory for each player, saves `items`, and tells the player's screen what changed.
? Why does count return self.items[name] or 0?
- To make it faster
+ So that whoever asks never has to deal with nil
- Because items is a list
= Inside you know about nil. Outside there is always a number.
> Add `Inventory:remove(name, amount)`. It returns false when there isn't enough. When nothing is left of it, the slot is free again.
```start
local Inventory = {}
Inventory.__index = Inventory

function Inventory.new(slots)
	return setmetatable({ slots = slots, items = {}, used = 0 }, Inventory)
end

function Inventory:add(name, amount)
	if not self.items[name] then
		if self.used >= self.slots then
			return false
		end
		self.used += 1
	end
	self.items[name] = (self.items[name] or 0) + amount
	return true
end

function Inventory:remove(name, amount)

end

local bag = Inventory.new(1)
bag:add("Wood", 5)
print(bag:remove("Wood", 9))
print(bag:remove("Wood", 5))
print(bag:add("Gold", 1))
```
```check
assert(OUT == "false\ntrue\ntrue", "It should print false, true, true.")
local b = Inventory.new(3)
b:add("A", 5)
assert(b:remove("A", 2) == true and b.items.A == 3 and b.used == 1, "After taking 2 of 5 there should be 3 left, still in one slot.")
assert(b:remove("B", 1) == false, "What isn't there can't be taken out.")
b:remove("A", 3)
assert(b.items.A == nil and b.used == 0, "When nothing is left, the slot should be free.")
```
```answer
local Inventory = {}
Inventory.__index = Inventory

function Inventory.new(slots)
	return setmetatable({ slots = slots, items = {}, used = 0 }, Inventory)
end

function Inventory:add(name, amount)
	if not self.items[name] then
		if self.used >= self.slots then
			return false
		end
		self.used += 1
	end
	self.items[name] = (self.items[name] or 0) + amount
	return true
end

function Inventory:remove(name, amount)
	local have = self.items[name] or 0
	if have < amount then
		return false
	end
	if have == amount then
		self.items[name] = nil
		self.used -= 1
	else
		self.items[name] = have - amount
	end
	return true
end

local bag = Inventory.new(1)
bag:add("Wood", 5)
print(bag:remove("Wood", 9))
print(bag:remove("Wood", 5))
print(bag:add("Gold", 1))
```
~ Three cases: not enough, exactly all of it, or some of it.
