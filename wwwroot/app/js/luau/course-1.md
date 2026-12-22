# First steps | From nothing to your first small programs

## hello | Say something | print, and how a script runs
A script is a list of instructions. Luau, the language of Roblox, reads it from the top to the bottom, one line after the other.
`print` writes something in the output. Text goes between quotes, so Luau knows it is text and not a command.
```lua
print("Hello!")
print("This is line two.")
print("Numbers need no quotes:", 7)
```
Press Run, then change the words and run it again. You can't break anything here.
! Capital letters count. `Print` is not `print`, and Luau does not know it.
? What does print("2 + 2") write?
- 4
+ 2 + 2
- Nothing
= Between quotes it is only text. Without the quotes, print(2 + 2) writes 4.
> Write two lines: first your name (any text), then the number 100.
```start
print("")
```
```check
local lines = OUT:split("\n")
assert(#lines == 2, "There should be exactly two lines in the output.")
assert(#lines[1] > 0, "The first line is empty. Put a name between the quotes.")
assert(lines[2] == "100", "The second line should be 100.")
```
```answer
print("Nova")
print(100)
```
~ You need a second print under the first one.

## comments | Notes to yourself | Comments and tidy code
Everything after two dashes is a comment. Luau skips it. It is there for people: for you in three weeks, and for whoever works with you.
```lua
-- This line does nothing.
print("Ready") -- a comment can stand behind code too

--[[
	A long comment
	over several lines.
]]
```
Good comments say why something is done. What is done, the code says by itself.
Comments also switch a line off while you look for a mistake.
```lua
print("one")
-- print("two")
print("three")
```
? Which line runs?
+ print("a") -- print("b")
- -- print("a")
- --[[ print("a") ]]
= Only what stands before the dashes runs, so the first one writes a.
> The game says something rude. Switch that line off with a comment. Don't delete it.
```start
print("Welcome!")
print("Go away!")
print("Have fun!")
```
```check
assert(not OUT:find("Go away"), "The rude line still runs.")
assert(OUT == "Welcome!\nHave fun!", "The other two lines should stay.")
assert(SRC:find("Go away"), "Keep the line, and only put -- in front of it.")
```
```answer
print("Welcome!")
-- print("Go away!")
print("Have fun!")
```
~ Put -- at the start of the line.

## variables | Variables | Give a value a name
A variable is a name for a value. You make it with `local`, and from then on you use the name.
```lua
local coins = 10
print(coins)

coins = 25 -- no "local" the second time: it exists already
print(coins)

coins = coins + 5 -- take the old value, add 5, store it again
print(coins)
```
Adding to a variable is so common that there is a short way: `coins += 5`. It works with `-=`, `*=` and `/=` too.
```lua
local health = 100
health -= 30
print("Health:", health)
```
! Without `local` the variable is visible to the whole script. That works, but two parts of your code can then change the same thing by accident. Always write `local`.
? After local x = 3 and x += 4, what is x?
- 34
- 4
+ 7
= += adds to what was there: 3 and 4 make 7.
> Make a variable called `score` that starts at 50. Add 25 to it, then print it.
```start
-- your code here
```
```check
assert(score ~= nil, "There is no variable called score yet.")
assert(score == 75, `score should end at 75, and it is {score}.`)
assert(OUT == "75", "Print score at the end.")
```
```answer
local score = 50
score += 25
print(score)
```
~ Three lines: make it, add to it, print it.

## numbers | Numbers | Calculate, round, and use chance
Luau calculates the way you know it from school: `*` and `/` before `+` and `-`, and brackets first.
```lua
print(2 + 3 * 4)     -- 14
print((2 + 3) * 4)   -- 20
print(10 / 4)        -- 2.5
print(10 // 4)       -- 2, only the whole part
print(10 % 4)        -- 2, what is left over
print(2 ^ 10)        -- 1024
```
The left-over sign `%` is more useful than it looks: `n % 2 == 0` is true for even numbers, and `level % 10 == 0` for every tenth level.
The `math` library has the rest.
```lua
print(math.floor(4.9))       -- down
print(math.round(4.5))       -- to the nearest
print(math.max(3, 9, 5))     -- the biggest
print(math.clamp(140, 0, 100)) -- never under 0 or over 100
print(math.random(1, 6))     -- a die, different every time
```
? What is 17 % 5?
- 3.4
- 3
+ 2
= 5 fits into 17 three times, which makes 15, and 2 is left over.
> A sword does 40 damage. A potion makes it 1.5 times as strong, and armour then takes 12 away. Put the result in `damage`.
```start
local base = 40
local damage = base
print(damage)
```
```check
assert(damage == 48, `damage should be 48, and it is {damage}.`)
```
```answer
local base = 40
local damage = base * 1.5 - 12
print(damage)
```
~ First times 1.5, then minus 12.

## text | Text | Strings, and putting values in them
Text is called a string. Two dots join strings.
```lua
local name = "Nova"
print("Hello, " .. name .. "!")
```
With many values that gets hard to read. Between backticks you can put a value straight into the text, in curly brackets.
```lua
local name, level = "Nova", 12
print(`{name} is level {level}`)
print(`Next level: {level + 1}`)
print(`Letters in the name: {#name}`)
```
`#` in front of a string counts its characters. `\n` inside a string starts a new line.
! The backtick is its own key, often left of the 1. It is not the same as a quote.
? What is "5" .. "5"?
+ 55
- 10
- An error
= Two dots join text. For 10 you would need numbers and a plus.
> Write one line that says exactly: `Sky has 250 coins`. Use both variables.
```start
local player = "Sky"
local coins = 250
```
```check
assert(OUT == "Sky has 250 coins", `The output is "{OUT}".`)
assert(not SRC:find("250 coins"), "Use the variable coins, and don't type 250 again.")
```
```answer
local player = "Sky"
local coins = 250
print(`{player} has {coins} coins`)
```
~ print(`{player} has ...`)

## booleans | True or false | Comparing things
Some questions have only two answers. In Luau they are `true` and `false`, and they are called booleans.
```lua
print(5 > 3)      -- true
print(5 < 3)      -- false
print(5 == 5)     -- is it the same?
print(5 ~= 5)     -- is it different?
print(5 >= 5)     -- bigger, or the same
```
Three small words connect them: `and` needs both, `or` needs one, `not` turns it round.
```lua
local coins, level = 120, 4
local canBuy = coins >= 100 and level >= 5
print("Can buy:", canBuy)
print("Too poor or too low:", coins < 100 or level < 5)
print("Not allowed:", not canBuy)
```
! One `=` stores a value. Two `==` ask a question. Mixing them up is the most common mistake there is.
? What is not (3 > 5)?
+ true
- false
- nil
= 3 > 5 is false, and not makes it true.
> Set `open` to true only when the player has a key and the door is not locked for the night.
```start
local hasKey = true
local isNight = false
local open = false
print(open)
```
```check
assert(open == true, "With a key and by day the door should be open.")
assert(SRC:find("hasKey", 20) and SRC:find("and"), "Work it out from hasKey and isNight, with and.")
```
```answer
local hasKey = true
local isNight = false
local open = hasKey and not isNight
print(open)
```
~ hasKey and not ...

## nil | Nothing at all | nil, and where it comes from
`nil` means \"nothing\". A variable without a value is nil, and so is a name that Luau has never heard of.
```lua
local pet
print(pet)

pet = "Dragon"
print(pet)

pet = nil -- gone again
print(pet)
```
Most errors you will ever see have nil in them. This one, for example. Run it and read what is written under the error.
```error
local coins
print(coins + 5)
```
With `or` you can give a value to use when there is nothing.
```lua
local saved = nil
local coins = saved or 0
print(coins + 5)
```
? What is a variable that was made but never got a value?
- 0
- false
+ nil
= Zero and false are values. Nil is the absence of one.
> The nickname may be missing. Set `shown` to the nickname, or to "Guest" when there is none.
```start
local nickname = nil
local shown = nickname
print(shown)
```
```check
assert(shown == "Guest", "shown should be Guest when there is no nickname.")
assert(SRC:find(" or "), "Use or, so that a real nickname would still be shown.")
```
```answer
local nickname = nil
local shown = nickname or "Guest"
print(shown)
```
~ value or "something else"

# Decide and repeat | Let the script choose, and do things many times

## if | If this, then that | Making a choice
`if` runs a block only when something is true. `else` is for all other cases, and `elseif` asks another question in between.
```lua
local health = 35

if health <= 0 then
	print("You are out")
elseif health < 50 then
	print("Careful!")
else
	print("All good")
end
```
Luau goes from the top down and takes the first answer that fits. The rest is skipped. So the order matters.
For a quick choice between two values there is a short form.
```lua
local coins = 80
local colour = if coins >= 100 then "green" else "red"
print(colour)
```
! Every `if` needs its `then` and its `end`. An indented block shows you at a glance where it stops.
? health is 0. What does the first example print?
+ You are out
- Careful!
- Both
= The first question is already true, so the others are not asked any more.
> Set `rank` to "Gold" from 1000 points, to "Silver" from 500, and to "Bronze" below that.
```start
local points = 720
local rank

print(rank)
```
```check
assert(rank == "Silver", `720 points should be Silver, and rank is {rank}.`)
assert(SRC:find("Gold") and SRC:find("Bronze"), "Write all three ranks.")
```
```answer
local points = 720
local rank

if points >= 1000 then
	rank = "Gold"
elseif points >= 500 then
	rank = "Silver"
else
	rank = "Bronze"
end

print(rank)
```
~ Ask for the highest rank first.

## while | While it is true | Loops that wait for something
`while` repeats a block for as long as its question is true.
```lua
local countdown = 5

while countdown > 0 do
	print(countdown)
	countdown -= 1
end

print("Go!")
```
`repeat ... until` asks at the end, so the block always runs at least once.
```lua
local roll
repeat
	roll = math.random(1, 6)
	print("Rolled", roll)
until roll == 6
```
In a game, loops often run the whole time. Then they have to wait in between. `task.wait(1)` waits one second and lets everything else go on.
```lua
for second = 3, 1, -1 do
	print(second)
	task.wait(1)
end
print("Start!")
```
! A loop that never ends and never waits freezes the game. Roblox stops it after a while with \"Script timeout\".
? What is missing in: while x > 0 do print(x) end?
- A then
+ Something that makes x smaller
- An until
= x never changes, so the question stays true for ever.
> You start with 3 coins, and every round doubles them. Count in `rounds` how many it takes to reach at least 100.
```start
local coins = 3
local rounds = 0

print(rounds)
```
```check
assert(rounds == 6, `It takes 6 rounds, and rounds is {rounds}.`)
assert(coins == 192, "coins should have been doubled in the loop.")
```
```answer
local coins = 3
local rounds = 0

while coins < 100 do
	coins *= 2
	rounds += 1
end

print(rounds)
```
~ while coins < 100 do ... end, with two lines inside.

## for | Count with for | Do it ten times
When you know how often, use `for`. It counts by itself.
```lua
for i = 1, 5 do
	print("Wave", i)
end
```
The numbers are: start, end, step. The step can be left out, and it can go down.
```lua
for i = 10, 0, -5 do
	print(i)
end

local total = 0
for level = 1, 100 do
	total += level
end
print("1 to 100 together:", total)
```
Loops can stand inside each other. The inner one runs completely, each time the outer one takes a step.
```lua
for row = 1, 3 do
	local line = ""
	for column = 1, 4 do
		line ..= "#"
	end
	print(line)
end
```
? How often does for i = 0, 4 do run?
- 4 times
+ 5 times
- 3 times
= 0, 1, 2, 3 and 4: that makes five.
> Print the numbers 2, 4, 6, 8 and 10, each on its own line, with one loop.
```start
for i = 1, 5 do
	print(i)
end
```
```check
assert(OUT == "2\n4\n6\n8\n10", "The output should be 2, 4, 6, 8, 10, one on each line.")
assert(SRC:find("for"), "Use a for loop.")
```
```answer
for i = 2, 10, 2 do
	print(i)
end
```
~ Start at 2 and take steps of 2.

## skip | Stop and skip | break and continue
`break` leaves a loop at once. `continue` skips the rest of this round and goes on with the next.
```lua
for i = 1, 10 do
	if i % 2 == 0 then
		continue -- even numbers are not interesting
	end
	if i > 7 then
		break -- enough
	end
	print(i)
end
```
They keep a loop flat. Instead of putting everything inside a big `if`, you say early on what you don't want.
```lua
for attempt = 1, 20 do
	local fish = math.random(1, 10)
	if fish < 9 then
		continue
	end
	print(`Caught a big one at attempt {attempt}`)
	break
end
```
? What does break end?
- The whole script
+ The loop it stands in
- The function
= Only the innermost loop. The code after the loop goes on.
> Go through the numbers 1 to 20 and stop at the first one that can be divided by both 3 and 4. Put it in `found`.
```start
local found

for i = 1, 20 do

end

print(found)
```
```check
assert(found == 12, `found should be 12, and it is {found}.`)
assert(SRC:find("break"), "Leave the loop with break when you have it.")
```
```answer
local found

for i = 1, 20 do
	if i % 3 == 0 and i % 4 == 0 then
		found = i
		break
	end
end

print(found)
```
~ i % 3 == 0 means that 3 fits exactly.

## fizz | Practice: FizzBuzz | The famous little test
Time to put it together. This task is asked in real job interviews, and you already know everything it needs.
Count from 1 to 15. For numbers that 3 fits into, say Fizz. For 5, say Buzz. For both, say FizzBuzz. Otherwise, say the number.
Here is a smaller one to warm up.
```lua
for i = 1, 6 do
	if i % 2 == 0 then
		print("Even")
	else
		print(i)
	end
end
```
Think about the order of the questions. If you ask \"does 3 fit?\" first, 15 never gets to be FizzBuzz.
? Which question has to come first?
- Does 3 fit?
- Does 5 fit?
+ Do both fit?
= The strictest question comes first, because the first match wins.
> Write FizzBuzz for 1 to 15.
```start
for i = 1, 15 do
	print(i)
end
```
```check
assert(OUT == "1\n2\nFizz\n4\nBuzz\nFizz\n7\n8\nFizz\nBuzz\n11\nFizz\n13\n14\nFizzBuzz", "Not quite. Compare the lines for 3, 5 and 15.")
```
```answer
for i = 1, 15 do
	if i % 15 == 0 then
		print("FizzBuzz")
	elseif i % 3 == 0 then
		print("Fizz")
	elseif i % 5 == 0 then
		print("Buzz")
	else
		print(i)
	end
end
```
~ 3 and 5 both fit exactly when 15 does.

# Functions | Give a piece of work a name, and use it everywhere

## functions | Your first function | Write once, use often
A function is a piece of code with a name. You write it once and call it whenever you need it. What it needs to know goes in the brackets.
```lua
local function greet(name)
	print(`Welcome, {name}!`)
end

greet("Nova")
greet("Mika")
```
`name` is a parameter: a variable that gets its value at the moment of the call. There can be several.
```lua
local function hit(who, damage)
	print(`{who} loses {damage} health`)
end

hit("Zombie", 25)
hit("Boss", 5)
```
Making a function does not run it. It runs when you write its name with brackets.
! A function has to stand above the line that calls it, because Luau reads from the top down.
? What does greet without brackets do?
- It runs the function
+ Nothing runs: it is only the function itself
- It prints nil
= The brackets are what calls it. Without them you only talk about the function.
> Write a function `cheer(name, times)` that prints the name that many times.
```start
local function cheer(name, times)

end

cheer("Sky", 3)
```
```check
assert(OUT == "Sky\nSky\nSky", "cheer(\"Sky\", 3) should print Sky three times.")
```
```answer
local function cheer(name, times)
	for i = 1, times do
		print(name)
	end
end

cheer("Sky", 3)
```
~ Put a for loop inside.

## return | Give something back | return
Many functions work something out. `return` hands the result to whoever called.
```lua
local function double(n)
	return n * 2
end

local x = double(21)
print(x)
print(double(double(1)))
```
`return` also ends the function at once. That is handy to get special cases out of the way first.
```lua
local function price(level)
	if level >= 10 then
		return nil, "Already at the top"
	end
	return 50 * level
end

print(price(3))
print(price(10))
```
As you see, a function can return several values. You catch them with several variables: `local cost, why = price(10)`.
! `print` shows something on the screen. `return` gives it to your code. A function that only prints can't be used in a calculation.
? What does a function return that has no return in it?
+ nil
- 0
- true
= Nothing was handed back, and nothing is nil.
> Write `area(width, height)` that returns the size of a rectangle. With a negative side it returns 0.
```start
local function area(width, height)

end

print(area(4, 5))
```
```check
assert(area(4, 5) == 20, "area(4, 5) should give back 20.")
assert(area(-1, 5) == 0 and area(3, -2) == 0, "With a negative side it should give back 0.")
assert(area(2.5, 2) == 5, "area(2.5, 2) should be 5.")
```
```answer
local function area(width, height)
	if width < 0 or height < 0 then
		return 0
	end
	return width * height
end

print(area(4, 5))
```
~ Deal with the negative case first, with its own return.

## scope | Who can see what | Scope
A `local` lives from its line to the end of the block it was made in. Outside of it, the name means nothing.
```lua
local outside = "I am seen everywhere below"

if true then
	local inside = "Only in here"
	print(outside)
	print(inside)
end

print(inside) -- nil
```
That is a good thing. You can use short names again and again, and one function can't break another.
A function remembers the variables around it, even after that code is done. This is how you make a counter that nobody else can touch.
```lua
local function counter()
	local n = 0
	return function()
		n += 1
		return n
	end
end

local clicks = counter()
print(clicks(), clicks(), clicks())

local other = counter()
print(other()) -- has its own n
```
! `local x = 5` inside an `if` makes a new x. To change the one outside, leave the `local` away.
? Why does the first example print nil at the end?
- Because if was false
+ Because inside ended with its block
- Because print can't show it
= inside only existed between then and end.
> The bonus gets lost. Repair the code so that `total` is 150 at the end.
```start
local total = 100
local bonus = true

if bonus then
	local total = total + 50
end

print(total)
```
```check
assert(total == 150, `total is still {total}.`)
assert(SRC:find("if bonus"), "Keep the if.")
```
```answer
local total = 100
local bonus = true

if bonus then
	total = total + 50
end

print(total)
```
~ One word is too many.

## callbacks | Functions as values | Hand a function to a function
A function is a value, like a number. You can store it, put it in a table, and give it to another function. The one you give away is called a callback: \"call this when the time comes\".
```lua
local function doTwice(action)
	action()
	action()
end

doTwice(function()
	print("Boing")
end)
```
Roblox works like this all the time. You say what should happen, and the engine decides when.
```lua
task.delay(1, function()
	print("One second later")
end)
print("Right now")
```
Sorting with your own rule is the same idea: you hand over a function that says who comes first.
```lua
local scores = { 40, 90, 10, 70 }
table.sort(scores, function(a, b)
	return a > b
end)
print(table.concat(scores, ", "))
```
! `doTwice(jump)` gives the function away. `doTwice(jump())` calls it now and gives away the result. That is nearly never what you want.
? In button.Activated:Connect(onClick), why are there no brackets after onClick?
+ Because it should be called later, not now
- Because it has no parameters
- They were forgotten
= With brackets it would run right away, and Connect would get its result.
> Write `apply(list, change)`. It returns a new list in which `change` was called for each value.
```start
local function apply(list, change)
	local out = {}
	for i, value in list do

	end
	return out
end

local doubled = apply({ 1, 2, 3 }, function(n)
	return n * 2
end)
print(table.concat(doubled, " "))
```
```check
assert(OUT == "2 4 6", "The output should be 2 4 6.")
assert(apply({ 5 }, function(n) return n + 1 end)[1] == 6, "It should work with any function.")
```
```answer
local function apply(list, change)
	local out = {}
	for i, value in list do
		out[i] = change(value)
	end
	return out
end

local doubled = apply({ 1, 2, 3 }, function(n)
	return n * 2
end)
print(table.concat(doubled, " "))
```
~ out[i] = change(value)

## recursion | A function that calls itself | Recursion
A function may call itself. That helps with things that contain smaller versions of themselves: folders in folders, or a tree with branches.
```lua
local function countdown(n)
	if n == 0 then
		print("Liftoff")
		return
	end
	print(n)
	countdown(n - 1)
end

countdown(3)
```
Two things have to be there: a case in which it stops, and a step that comes closer to it.
```lua
local function factorial(n)
	if n <= 1 then
		return 1
	end
	return n * factorial(n - 1)
end

print(factorial(5)) -- 5 * 4 * 3 * 2 * 1
```
This is what happens when the stop is missing.
```error
local function forever(n)
	return forever(n + 1) + 1
end
forever(1)
```
? What does every recursive function need?
- A loop
- A global variable
+ A case in which it does not call itself
= Otherwise it goes on until there is no room left: stack overflow.
> Write `sum(n)` that returns 1 + 2 + ... + n, without a loop. `sum(0)` is 0.
```start
local function sum(n)

end

print(sum(4))
```
```check
assert(sum(0) == 0, "sum(0) should be 0.")
assert(sum(4) == 10, "sum(4) should be 10.")
assert(sum(50) == 1275, "sum(50) should be 1275.")
assert(not SRC:find("for ") and not SRC:find("while"), "This time without a loop.")
```
```answer
local function sum(n)
	if n == 0 then
		return 0
	end
	return n + sum(n - 1)
end

print(sum(4))
```
~ sum(4) is 4 + sum(3).

# Tables | Lists, lookups, and all your game's data

## lists | Lists | Many values under one name
A table holds many values. The simplest kind is a list. You reach a value by its place, and counting starts at 1.
```lua
local fruits = { "Apple", "Mango", "Plum" }

print(fruits[1])
print(#fruits)     -- how many
fruits[2] = "Kiwi" -- change one
print(fruits)
```
`table.insert` puts something at the end, `table.remove` takes something out and gives it to you.
```lua
local bag = {}
table.insert(bag, "Sword")
table.insert(bag, "Potion")
table.insert(bag, 1, "Map") -- at the front

local last = table.remove(bag)
print("Took out:", last)
print("Still in the bag:", table.concat(bag, ", "))
```
! Other languages start at 0. Here `fruits[0]` is nil, and the last one is `fruits[#fruits]`.
? What is ({ "a", "b", "c" })[2]?
+ b
- c
- a
= Places start at 1, so the second one is b.
> Add "Shield" to the end of the list and take out the first item. Then print how many are left.
```start
local items = { "Rock", "Sword", "Bow" }

```
```check
assert(items[1] ~= "Rock", "The first item, Rock, should be gone.")
assert(items[#items] == "Shield", "Shield should be the last one.")
assert(#items == 3, `There should be 3 items, and there are {#items}.`)
assert(OUT == "3", "Print the number of items with #items.")
```
```answer
local items = { "Rock", "Sword", "Bow" }
table.insert(items, "Shield")
table.remove(items, 1)
print(#items)
```
~ table.remove(items, 1) takes out the first.

## dictionaries | Names instead of numbers | Dictionaries
A table can also use names. Then it is a lookup, often called a dictionary: you ask for a name and get what belongs to it.
```lua
local player = {
	name = "Nova",
	level = 7,
	alive = true,
}

print(player.name)
player.level += 1
player.pet = "Fox" -- a new one, just like that
print(player.level, player.pet)
```
`player.name` is short for `player["name"]`. You need the long form when the name is in a variable, or has a space in it.
```lua
local prices = { Sword = 100, Bow = 80, ["Magic Wand"] = 500 }

local wanted = "Bow"
print(prices[wanted])
print(prices["Magic Wand"])
print(prices.Axe) -- not there: nil
```
To remove an entry, set it to nil.
! `#` only counts lists. For a dictionary it says 0, whatever is in it.
? wanted is "Bow". What is prices.wanted?
- 80
+ nil
- "Bow"
= The dot looks for an entry that is really called wanted. With the variable it has to be prices[wanted].
> Write `cost(item)`. It returns the price, or 0 when there is no such item.
```start
local prices = { Sword = 100, Bow = 80 }

local function cost(item)

end

print(cost("Bow"), cost("Spoon"))
```
```check
assert(cost("Bow") == 80, "The bow costs 80.")
assert(cost("Sword") == 100, "The sword costs 100.")
assert(cost("Spoon") == 0, "Something unknown should cost 0, not nil.")
```
```answer
local prices = { Sword = 100, Bow = 80 }

local function cost(item)
	return prices[item] or 0
end

print(cost("Bow"), cost("Spoon"))
```
~ prices[item] or ...

## each | Go through a table | for ... in
This loop visits everything in a table. You get two things each time: the place (or name), and the value.
```lua
local party = { "Nova", "Mika", "Sky" }
for i, name in party do
	print(i, name)
end

local stock = { Apple = 3, Mango = 7 }
for fruit, amount in stock do
	print(`{fruit}: {amount}`)
end
```
In older code you will see `pairs(t)` and `ipairs(t)` around the table. They still work. Without them does the same.
When you don't need one of the two, call it `_`.
```lua
local total = 0
for _, amount in { 5, 10, 20 } do
	total += amount
end
print(total)
```
! A list keeps its order. A dictionary has none: the entries may come in any order. If the order matters, use a list.
? Which one always comes in the same order?
+ A list
- A dictionary
- Neither
= Lists go 1, 2, 3. Dictionaries promise nothing.
> Find the biggest number in the list, without math.max. Put it in `best`.
```start
local scores = { 12, 45, 7, 88, 23 }
local best = 0

print(best)
```
```check
assert(best == 88, `best should be 88, and it is {best}.`)
assert(SRC:find("for"), "Go through the list with a loop.")
assert(not SRC:find("math.max"), "This time without math.max.")
```
```answer
local scores = { 12, 45, 7, 88, 23 }
local best = 0

for _, score in scores do
	if score > best then
		best = score
	end
end

print(best)
```
~ Whenever a score is bigger than best, it becomes best.

## tabletools | The table library | Sort, find, copy
The most useful tools for lists are built in.
```lua
local names = { "Sky", "Ace", "Nova" }

table.sort(names)
print(table.concat(names, ", "))
print(table.find(names, "Nova")) -- its place, or nil
print(table.find(names, "Bob"))
```
To sort things by one of their values, hand over a rule. It answers one question: does `a` come before `b`?
```lua
local board = {
	{ name = "Sky", points = 40 },
	{ name = "Ace", points = 95 },
	{ name = "Nova", points = 70 },
}

table.sort(board, function(a, b)
	return a.points > b.points
end)

for place, entry in board do
	print(`{place}. {entry.name} ({entry.points})`)
end
```
`table.clone` makes a copy, `table.clear` empties a table, and `table.freeze` locks it so that nobody can change it.
! Never remove things from a list while you walk through it forwards: you skip the next one. Walk backwards, from `#list` to 1.
? What does table.find give back when it finds nothing?
- 0
- false
+ nil
= So you can write: if table.find(list, x) then.
> Remove every "Rock" from the list.
```start
local bag = { "Rock", "Gem", "Rock", "Rock", "Coin" }

print(table.concat(bag, ", "))
```
```check
assert(OUT == "Gem, Coin", `The output is "{OUT}".`)
assert(#bag == 2, "Change the list itself.")
```
```answer
local bag = { "Rock", "Gem", "Rock", "Rock", "Coin" }

for i = #bag, 1, -1 do
	if bag[i] == "Rock" then
		table.remove(bag, i)
	end
end

print(table.concat(bag, ", "))
```
~ for i = #bag, 1, -1 do

## nested | Tables in tables | Real game data
Tables can hold tables. This is how nearly every game keeps its data: a list of items, each with its own details.
```lua
local ITEMS = {
	Sword = { price = 100, damage = 20, tags = { "melee", "steel" } },
	Bow = { price = 80, damage = 14, tags = { "ranged" } },
}

print(ITEMS.Sword.price)
print(ITEMS.Sword.tags[1])

for name, item in ITEMS do
	print(`{name} does {item.damage} damage`)
end
```
Data like this belongs in one place. When a price changes, you change one number, and the shop, the tooltip and the server all use the new one.
When something in the middle may be missing, check it first, or you get the famous \"attempt to index nil\".
```lua
local ITEMS = { Sword = { price = 100 } }

local item = ITEMS.Axe
if item then
	print(item.price)
else
	print("No such item")
end
```
? How do you reach the 5 in { a = { b = { 4, 5 } } }, stored in t?
- t.a.b.2
+ t.a.b[2]
- t[a][b][2]
= Names go with a dot, places in a list with square brackets.
> Add up the price of everything in the cart. Put it in `total`.
```start
local PRICES = { Apple = 5, Cake = 20 }
local cart = {
	{ item = "Apple", count = 4 },
	{ item = "Cake", count = 2 },
}
local total = 0

print(total)
```
```check
assert(total == 60, `total should be 60, and it is {total}.`)
```
```answer
local PRICES = { Apple = 5, Cake = 20 }
local cart = {
	{ item = "Apple", count = 4 },
	{ item = "Cake", count = 2 },
}
local total = 0

for _, line in cart do
	total += PRICES[line.item] * line.count
end

print(total)
```
~ PRICES[line.item] * line.count

## references | One table, two names | References and copies
Here is a surprise that costs everyone an evening once. A variable does not hold a table. It holds the way to it.
```lua
local a = { coins = 10 }
local b = a       -- the same table, a second name
b.coins = 99
print(a.coins)    -- 99!
```
Numbers, text and booleans are copied. Tables are shared. The same happens when you give a table to a function: the function can change yours.
For a real copy, use `table.clone`. It copies one level. Tables inside stay shared, unless you copy them too.
```lua
local DEFAULT = { coins = 0, items = {} }

local function newData()
	local data = table.clone(DEFAULT)
	data.items = table.clone(DEFAULT.items)
	return data
end

local first, second = newData(), newData()
table.insert(first.items, "Sword")
print(#first.items, #second.items)
```
Two tables with the same content are still not the same table.
```lua
print({ 1 } == { 1 })
```
! If all your players suddenly have the same inventory, this is why: they share one table.
? local x = {1, 2}; local y = x; table.insert(y, 3). What is #x?
- 2
+ 3
- nil
= x and y are the same table.
> Write `withBonus(stats)`. It returns a copy with 10 more `power`. The original must not change.
```start
local function withBonus(stats)
	stats.power += 10
	return stats
end

local hero = { name = "Nova", power = 5 }
local strong = withBonus(hero)
print(hero.power, strong.power)
```
```check
assert(strong.power == 15, "The copy should have 15 power.")
assert(hero.power == 5, "The original was changed too.")
assert(strong.name == "Nova", "The copy should keep the name.")
```
```answer
local function withBonus(stats)
	local copy = table.clone(stats)
	copy.power += 10
	return copy
end

local hero = { name = "Nova", power = 5 }
local strong = withBonus(hero)
print(hero.power, strong.power)
```
~ Clone first, then change the clone.

# Working with text | Names, numbers and chat commands

## strings | Cut and search text | The string library
Every string brings its tools along. You call them with a colon.
```lua
local s = "Dragon Slayer"
print(s:upper(), s:lower())
print(s:sub(1, 6))   -- from the 1st to the 6th character
print(s:sub(-6))     -- the last six
print(s:find("Slay")) -- where it starts and ends
print(s:rep(2, " / "))
```
`split` cuts a text into a list. That is all you need for a chat command.
```lua
local message = "/give Nova 50"
local words = message:split(" ")

if words[1] == "/give" then
	local who = words[2]
	local amount = tonumber(words[3])
	print(`Giving {amount} to {who}`)
end
```
`tonumber` makes a number out of text, or nil if it isn't one. What a player types is always text.
! Strings never change. `s:upper()` gives you a new one, and `s` stays as it was. Store the result.
? What is ("Roblox"):sub(2, 3)?
- Rob
+ ob
- bl
= From the 2nd to the 3rd character: o and b.
> Write `initials(name)` that turns "nova star" into "NS".
```start
local function initials(name)

end

print(initials("nova star"))
```
```check
assert(initials("nova star") == "NS", "\"nova star\" should become NS.")
assert(initials("big red fox") == "BRF", "It should work with three words too.")
```
```answer
local function initials(name)
	local out = ""
	for _, word in name:split(" ") do
		out ..= word:sub(1, 1):upper()
	end
	return out
end

print(initials("nova star"))
```
~ Split at the spaces, then take the first letter of each word.

## format | Show numbers nicely | string.format
Players should not read 3.3333333333. `string.format` puts values into a text and decides how they look.
```lua
print(string.format("%.2f", 10 / 3))        -- two places after the point
print(string.format("%03d", 7))             -- three digits, filled with zeros
print(string.format("%d%%", 85))            -- a percent sign is written twice
print(string.format("%s has %d gems", "Sky", 12))
```
A clock is the classic example.
```lua
local function clock(seconds)
	return string.format("%d:%02d", seconds // 60, seconds % 60)
end

print(clock(125))
print(clock(9))
```
And big numbers, the way simulators show them:
```lua
local UNITS = { "", "K", "M", "B", "T" }

local function short(n)
	local i = 1
	while n >= 1000 and i < #UNITS do
		n /= 1000
		i += 1
	end
	return (string.format("%.1f", n):gsub("%.0$", "")) .. UNITS[i]
end

print(short(950), short(1500), short(2000000))
```
? What does string.format("%.1f", 2.25 * 2) give?
+ 4.5
- 4.50
- 5
= .1 means one place after the point.
> Write `bar(value, max)` that returns a text such as "75%". Whole numbers only.
```start
local function bar(value, max)

end

print(bar(30, 40))
```
```check
assert(bar(30, 40) == "75%", `bar(30, 40) gives {bar(30, 40)}.`)
assert(bar(1, 3) == "33%", "bar(1, 3) should be 33%.")
```
```answer
local function bar(value, max)
	return string.format("%d%%", math.floor(value / max * 100))
end

print(bar(30, 40))
```
~ value / max * 100, rounded down, and %% for the sign.

## patterns | Find by shape | String patterns
Sometimes you don't look for a word but for a shape: a number, a name, everything between brackets. That is what patterns are for.
```lua
print(("Level 42 reached"):match("%d+"))        -- the digits
print(("coins = 350"):match("(%w+) = (%d+)"))   -- two parts at once
print(("  too much space  "):match("^%s*(.-)%s*$") .. "|")
```
The building blocks: `%d` a digit, `%a` a letter, `%w` a letter or digit, `%s` a space, `.` anything. `+` means one or more, `*` none or more. Round brackets hand the part back to you.
`gmatch` gives you every match, `gsub` replaces them.
```lua
for word in ("red green blue"):gmatch("%a+") do
	print(word)
end

print((("h3ll0"):gsub("%d", "*")))
```
! Patterns are not the regular expressions of other languages. There is no | and no {3}. For a real dot or bracket, put % in front: `%.`
! Never build your own swear filter with this. Text that other players see has to go through Roblox's TextService.
? What does ("a1b22"):match("%d+") give?
+ 1
- 22
- 122
= match stops at the first place that fits.
> Write `count(text)` that returns how many words are in a text.
```start
local function count(text)

end

print(count("the quick brown fox"))
```
```check
assert(count("the quick brown fox") == 4, "There are 4 words.")
assert(count("  spaces   everywhere ") == 2, "More spaces should not make more words.")
assert(count("") == 0, "An empty text has 0 words.")
```
```answer
local function count(text)
	local n = 0
	for _ in text:gmatch("%S+") do
		n += 1
	end
	return n
end

print(count("the quick brown fox"))
```
~ %S+ is a run of anything that is not a space.
