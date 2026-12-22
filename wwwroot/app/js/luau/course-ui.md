# Screens | ScreenGui, sizes, text and buttons
## ui-screen | ScreenGui from code | Where UI lives and who owns it
UI you build in Studio sits in `StarterGui`. When a player's character first spawns, Roblox copies it into that player's `PlayerGui`, and the copy is what they see. A `LocalScript` changes the copy, never the original.
You can also build it straight into `PlayerGui`. Run this and look at the screen below.
```lua
local Players = game:GetService("Players")
local playerGui = Players.LocalPlayer:WaitForChild("PlayerGui")

local gui = Instance.new("ScreenGui")
gui.Name = "Hud"
gui.ResetOnSpawn = false

local coins = Instance.new("TextLabel")
coins.Name = "Coins"
coins.Size = UDim2.fromOffset(240, 64)
coins.Position = UDim2.fromOffset(24, 24)
coins.BackgroundColor3 = Color3.fromHex("1D2440")
coins.BorderSizePixel = 0
coins.TextColor3 = Color3.fromHex("FFD45E")
coins.TextSize = 32
coins.Font = Enum.Font.GothamBold
coins.Text = "1,250 coins"
coins.Parent = gui

gui.Parent = playerGui
```
`ResetOnSpawn` is true by default: the whole ScreenGui is thrown away and copied again at every respawn. Turn it off for a HUD, a shop or anything that remembers something.
Two ScreenGuis on top of each other are sorted by `DisplayOrder`. Inside one, children are drawn above their parents, and siblings are sorted by `ZIndex`.
! A server Script that edits `StarterGui` during the game changes nothing for players who are already in. Send a RemoteEvent and let their LocalScript change the screen.
? The coins label goes back to 0 each time the player dies. What is the likely reason?
- `ZIndex` is too low
+ `ResetOnSpawn` is true, so the label was copied fresh from StarterGui
- `PlayerGui` is emptied by the server
= The ScreenGui is replaced at respawn. Turn `ResetOnSpawn` off, or fill the label again.
> Make a ScreenGui called `Hud` that survives a respawn. Put a TextLabel called `Wave` with the text `Wave 1` into it, 200 by 50 pixels.
```start
local Players = game:GetService("Players")
local playerGui = Players.LocalPlayer:WaitForChild("PlayerGui")

local gui = Instance.new("ScreenGui")
gui.Name = "Hud"
gui.Parent = playerGui
```
```check
local hud = __gui():FindFirstChild("Hud")
assert(hud and hud:IsA("ScreenGui"), "There is no ScreenGui called Hud in PlayerGui.")
assert(not hud.ResetOnSpawn, "Hud still resets at every respawn.")
local wave = hud:FindFirstChild("Wave")
assert(wave and wave:IsA("TextLabel"), "Put a TextLabel called Wave into Hud.")
assert(wave.Text == "Wave 1", "The text should be: Wave 1")
assert(wave.AbsoluteSize == Vector2.new(200, 50), "Wave should be 200 by 50 pixels.")
```
```answer
local Players = game:GetService("Players")
local playerGui = Players.LocalPlayer:WaitForChild("PlayerGui")

local gui = Instance.new("ScreenGui")
gui.Name = "Hud"
gui.ResetOnSpawn = false

local wave = Instance.new("TextLabel")
wave.Name = "Wave"
wave.Size = UDim2.fromOffset(200, 50)
wave.Text = "Wave 1"
wave.Parent = gui

gui.Parent = playerGui
```
~ The property is called ResetOnSpawn. A size in pixels is UDim2.fromOffset(200, 50).

## ui-place | Scale, offset, AnchorPoint | Put things where they stay on every screen
A `UDim2` has two parts for each direction. **Scale** is a share of the parent, **offset** is pixels, and they are added: `UDim2.new(1, -24, 0, 24)` means the full width minus 24 pixels, and 24 pixels down.
`AnchorPoint` says which point of the thing itself is put there. `(0, 0)` is its top left corner, `(1, 0)` its top right, `(0.5, 0.5)` its middle.
Run it, then switch between Computer, Tablet and Phone above the screen.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local function box(name, color, anchor, position, size)
	local f = Instance.new("Frame")
	f.Name = name
	f.BackgroundColor3 = Color3.fromHex(color)
	f.BorderSizePixel = 0
	f.AnchorPoint = anchor
	f.Position = position
	f.Size = size
	f.Parent = gui
end

box("TopRight", "FF5F74", Vector2.new(1, 0), UDim2.new(1, -24, 0, 24), UDim2.fromOffset(160, 90))
box("Middle", "5EE0C8", Vector2.new(0.5, 0.5), UDim2.fromScale(0.5, 0.5), UDim2.fromScale(0.3, 0.3))
box("Bottom", "FFD45E", Vector2.new(0.5, 1), UDim2.new(0.5, 0, 1, -24), UDim2.new(0.6, 0, 0, 56))

gui.Parent = playerGui
```
A good habit: position with scale plus a small offset for the gap to the edge, and anchor to the same edge. Size with scale for big panels, and with offset for things a thumb has to hit.
! On phones the bottom left and right corners belong to the thumbstick and the jump button. Keep your own buttons and important numbers out of there.
? You want a button 20 pixels from the right edge, whatever the screen is. Which pair does it?
- Position `UDim2.new(1, 20, 0, 0)`, AnchorPoint `(0, 0)`
- Position `UDim2.fromScale(0.98, 0)`, AnchorPoint `(0, 0)`
+ Position `UDim2.new(1, -20, 0, 0)`, AnchorPoint `(1, 0)`
= The right edge is scale 1, minus 20 pixels, and the button hangs there by its own right side.
> Place `panel` in the exact middle of the screen, half as wide and half as high as the screen. It has to stay there on every device.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local panel = Instance.new("Frame")
panel.Name = "Panel"
panel.Size = UDim2.fromOffset(640, 360)
panel.Position = UDim2.fromOffset(320, 180)
panel.Parent = gui

gui.Parent = playerGui
```
```check
for _, s in { Vector2.new(1280, 720), Vector2.new(812, 375) } do
	__screen(s.X, s.Y)
	local size, at = panel.AbsoluteSize, panel.AbsolutePosition
	assert(math.abs(size.X - s.X / 2) < 1 and math.abs(size.Y - s.Y / 2) < 1, `On a screen of {s.X} by {s.Y} the panel is not half as big.`)
	assert(math.abs(at.X + size.X / 2 - s.X / 2) < 1 and math.abs(at.Y + size.Y / 2 - s.Y / 2) < 1, `On a screen of {s.X} by {s.Y} the panel is not in the middle.`)
end
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local panel = Instance.new("Frame")
panel.Name = "Panel"
panel.AnchorPoint = Vector2.new(0.5, 0.5)
panel.Size = UDim2.fromScale(0.5, 0.5)
panel.Position = UDim2.fromScale(0.5, 0.5)
panel.Parent = gui

gui.Parent = playerGui
```
~ Scale 0.5 for both, and hang it by its own middle with AnchorPoint.

## ui-look | Corners, strokes, text | Make a plain Frame look like your game
Looks come from small objects that you put inside: `UICorner` rounds, `UIStroke` draws an outline, `UIGradient` shades, `UIPadding` pushes the content in, `UIShadow` throws a shadow.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local card = Instance.new("TextLabel")
card.Name = "Card"
card.AnchorPoint = Vector2.new(0.5, 0.5)
card.Position = UDim2.fromScale(0.5, 0.5)
card.Size = UDim2.fromOffset(460, 150)
card.BackgroundColor3 = Color3.new(1, 1, 1)
card.TextColor3 = Color3.new(1, 1, 1)
card.Font = Enum.Font.GothamBold
card.TextSize = 40
card.RichText = true
card.Text = 'Quest done\n<font color="#FFD45E" size="28">+250 coins</font>'
card.Parent = gui

local corner = Instance.new("UICorner")
corner.CornerRadius = UDim.new(0, 20)
corner.Parent = card

local shade = Instance.new("UIGradient")
shade.Color = ColorSequence.new(Color3.fromHex("8D6BFF"), Color3.fromHex("3E2A9E"))
shade.Rotation = 90
shade.Parent = card

local line = Instance.new("UIStroke")
line.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
line.Color = Color3.fromHex("C9B8FF")
line.Thickness = 3
line.Parent = card

local shadow = Instance.new("UIShadow")
shadow.BlurRadius = UDim.new(0, 30)
shadow.Offset = UDim2.fromOffset(0, 12)
shadow.Transparency = 0.45
shadow.Parent = card

gui.Parent = playerGui
```
A gradient is **multiplied** with the background, so the background is white here. On a text object, a stroke goes around the letters unless `ApplyStrokeMode` is `Border`.
`UDim.new(0.5, 0)` as a corner radius is half of the shorter side: a pill, or a circle if the thing is square.
`TextScaled` makes text as big as the box allows. Give it a `UITextSizeConstraint`, or two buttons side by side end up with different letters.
! Text that a player wrote (a pet name, a sign) has to go through `TextService:FilterStringAsync` on the server before anyone else sees it.
? A Frame has a dark blue background and a UIGradient from red to yellow. It looks almost black. Why?
- Gradients need `BackgroundTransparency` 1
+ The gradient is multiplied with the dark blue
- `Rotation` is missing
= Colours of a UIGradient are multiplied with the background colour. White shows them as they are.
> Turn `button` into a pill: fully round ends, and a border (not around the letters) that is 4 thick.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local button = Instance.new("TextButton")
button.Size = UDim2.fromOffset(260, 72)
button.Position = UDim2.fromOffset(60, 60)
button.BackgroundColor3 = Color3.fromHex("2FB6A4")
button.TextColor3 = Color3.new(1, 1, 1)
button.TextSize = 32
button.Text = "Play"
button.Parent = gui

gui.Parent = playerGui
```
```check
local corner = button:FindFirstChildOfClass("UICorner")
assert(corner, "There is no UICorner in the button.")
local r = corner.CornerRadius
assert(r.Scale * 72 + r.Offset >= 36, "The ends are not fully round yet.")
local line = button:FindFirstChildOfClass("UIStroke")
assert(line, "There is no UIStroke in the button.")
assert(line.Thickness == 4, "The border should be 4 thick.")
assert(line.ApplyStrokeMode == Enum.ApplyStrokeMode.Border, "The stroke still goes around the letters.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local button = Instance.new("TextButton")
button.Size = UDim2.fromOffset(260, 72)
button.Position = UDim2.fromOffset(60, 60)
button.BackgroundColor3 = Color3.fromHex("2FB6A4")
button.TextColor3 = Color3.new(1, 1, 1)
button.TextSize = 32
button.Text = "Play"
button.Parent = gui

local corner = Instance.new("UICorner")
corner.CornerRadius = UDim.new(0.5, 0)
corner.Parent = button

local line = Instance.new("UIStroke")
line.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
line.Color = Color3.new(1, 1, 1)
line.Thickness = 4
line.Parent = button

gui.Parent = playerGui
```
~ A scale of 0.5 is half the shorter side. The stroke has a property called ApplyStrokeMode.

## ui-button | Buttons that work everywhere | Activated, and what belongs to the server
Use `Activated`. It fires for a mouse click, a tap and the A button of a controller. `MouseButton1Click` is the older one and says less about what you mean.
Click the button in the screen after you run this.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local buy = Instance.new("TextButton")
buy.AnchorPoint = Vector2.new(0.5, 0.5)
buy.Position = UDim2.fromScale(0.5, 0.5)
buy.Size = UDim2.fromOffset(320, 90)
buy.BackgroundColor3 = Color3.fromHex("2F9E5B")
buy.TextColor3 = Color3.new(1, 1, 1)
buy.TextSize = 36
buy.Font = Enum.Font.GothamBold
buy.Text = "Buy for 100"
buy.Parent = gui

local busy = false
buy.Activated:Connect(function()
	if busy then
		return
	end
	busy = true
	buy.Text = "Asking..."
	task.wait(0.8) -- here you would ask the server
	buy.Text = "Bought"
	print("The server said yes")
	task.wait(1)
	buy.Text = "Buy for 100"
	busy = false
end)

gui.Parent = playerGui
```
The button only **asks**. The price, the coins and the item are decided by a server Script behind a RemoteFunction or RemoteEvent, because a cheater can fire your remote without ever touching the button.
`busy` keeps one click from becoming five. Do the same on the server.
! Set `Interactable` to false, or show a different text, while you wait. A button that ignores clicks without saying so looks broken.
? A cheater changes the text of the Buy button to "Buy for 0" on their own screen. What should happen?
+ Nothing. The server knows the price and never reads the button
- The LocalScript checks the text before it sends
- The button should be kept in ServerStorage
= Everything on the client can be changed by the player. The server decides with its own numbers.
> Each press on `plus` should add 1 to the number in `label`, but it should never go above 5.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local label = Instance.new("TextLabel")
label.Size = UDim2.fromOffset(120, 80)
label.Position = UDim2.fromOffset(60, 60)
label.TextSize = 40
label.Text = "0"
label.Parent = gui

local plus = Instance.new("TextButton")
plus.Name = "Plus"
plus.Size = UDim2.fromOffset(80, 80)
plus.Position = UDim2.fromOffset(190, 60)
plus.TextSize = 40
plus.Text = "+"
plus.Parent = gui

gui.Parent = playerGui
```
```after
for _ = 1, 3 do
	__press(plus)
end
task.wait(0.1)
print("three", label.Text)
for _ = 1, 4 do
	__press(plus)
end
task.wait(0.1)
print("seven", label.Text)
```
```check
assert(string.find(OUT, "three 3", 1, true), "After three presses the label should say 3.")
assert(string.find(OUT, "seven 5", 1, true), "After seven presses it should still say 5.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local label = Instance.new("TextLabel")
label.Size = UDim2.fromOffset(120, 80)
label.Position = UDim2.fromOffset(60, 60)
label.TextSize = 40
label.Text = "0"
label.Parent = gui

local plus = Instance.new("TextButton")
plus.Name = "Plus"
plus.Size = UDim2.fromOffset(80, 80)
plus.Position = UDim2.fromOffset(190, 60)
plus.TextSize = 40
plus.Text = "+"
plus.Parent = gui

local count = 0
plus.Activated:Connect(function()
	count = math.min(count + 1, 5)
	label.Text = tostring(count)
end)

gui.Parent = playerGui
```
~ Keep the number in a variable, not in the label. math.min(count + 1, 5) stops at 5.

# Menus | Lists, grids, scrolling and phones
## ui-list | Lists that arrange themselves | UIListLayout, UIPadding, LayoutOrder
Never place the rows of a menu by hand. Put a `UIListLayout` into the parent, and every sibling gets its place, also the ones that come later.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local menu = Instance.new("Frame")
menu.Size = UDim2.fromOffset(320, 0)
menu.AutomaticSize = Enum.AutomaticSize.Y -- as high as its rows
menu.Position = UDim2.fromOffset(40, 40)
menu.BackgroundColor3 = Color3.fromHex("1D2440")
menu.Parent = gui

local pad = Instance.new("UIPadding")
pad.PaddingTop, pad.PaddingBottom = UDim.new(0, 16), UDim.new(0, 16)
pad.PaddingLeft, pad.PaddingRight = UDim.new(0, 16), UDim.new(0, 16)
pad.Parent = menu

local list = Instance.new("UIListLayout")
list.Padding = UDim.new(0, 10)
list.SortOrder = Enum.SortOrder.LayoutOrder
list.Parent = menu

for i, name in { "Play", "Shop", "Inventory", "Settings" } do
	local row = Instance.new("TextButton")
	row.Name = name
	row.LayoutOrder = i
	row.Size = UDim2.new(1, 0, 0, 56)
	row.BackgroundColor3 = Color3.fromHex("33406E")
	row.TextColor3 = Color3.new(1, 1, 1)
	row.TextSize = 26
	row.Text = name
	row.Parent = menu
end

gui.Parent = playerGui
```
`Padding` of the list is the gap **between** rows. `UIPadding` is the room around them. `AutomaticSize` lets the frame grow with what is inside.
Always set `SortOrder` to `LayoutOrder` yourself. Sorted by name, "Settings" lands before "Shop".
In a row of things, one can take whatever room is left: give it a `UIFlexItem` with `FlexMode` set to `Fill`.
! Under a layout, `Position` does nothing. If a row won't move, look for a UIListLayout next to it.
? What does a list layout do with an item whose `Visible` is false?
- Leaves an empty gap
+ Skips it, and the others move up
- Moves it to the end
= Hidden items take no room. That is how you filter a list without destroying anything.
> The three rows should stand under each other in the order Daily, Weekly, Season with 12 pixels between them.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local menu = Instance.new("Frame")
menu.Size = UDim2.fromOffset(300, 400)
menu.Parent = gui

for _, name in { "Weekly", "Season", "Daily" } do
	local row = Instance.new("TextLabel")
	row.Name = name
	row.Size = UDim2.new(1, 0, 0, 50)
	row.Text = name
	row.Parent = menu
end

gui.Parent = playerGui
```
```check
local list = menu:FindFirstChildOfClass("UIListLayout")
assert(list, "There is no UIListLayout in the menu.")
local function top(name)
	return menu[name].AbsolutePosition.Y
end
assert(top("Daily") < top("Weekly") and top("Weekly") < top("Season"), "The order is not Daily, Weekly, Season yet.")
assert(top("Weekly") - top("Daily") == 62, "There should be 12 pixels between the rows.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local menu = Instance.new("Frame")
menu.Size = UDim2.fromOffset(300, 400)
menu.Parent = gui

local list = Instance.new("UIListLayout")
list.Padding = UDim.new(0, 12)
list.SortOrder = Enum.SortOrder.LayoutOrder
list.Parent = menu

local ORDER = { Daily = 1, Weekly = 2, Season = 3 }
for _, name in { "Weekly", "Season", "Daily" } do
	local row = Instance.new("TextLabel")
	row.Name = name
	row.LayoutOrder = ORDER[name]
	row.Size = UDim2.new(1, 0, 0, 50)
	row.Text = name
	row.Parent = menu
end

gui.Parent = playerGui
```
~ Give each row a LayoutOrder, and tell the layout to sort by it.

## ui-grid | A scrolling inventory | ScrollingFrame, UIGridLayout, AutomaticCanvasSize
A `ScrollingFrame` is a window onto a bigger area, its canvas. Set `CanvasSize` to zero and `AutomaticCanvasSize` to `Y`, and the canvas is always as long as its content.
`UIGridLayout` gives every sibling the same cell. Scroll in the screen with the mouse wheel.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local bag = Instance.new("ScrollingFrame")
bag.AnchorPoint = Vector2.new(0.5, 0.5)
bag.Position = UDim2.fromScale(0.5, 0.5)
bag.Size = UDim2.fromOffset(560, 420)
bag.BackgroundColor3 = Color3.fromHex("1D2440")
bag.BorderSizePixel = 0
bag.ScrollBarThickness = 10
bag.ScrollBarImageColor3 = Color3.fromHex("8FB4FF")
bag.CanvasSize = UDim2.new()
bag.AutomaticCanvasSize = Enum.AutomaticSize.Y
bag.Parent = gui

local grid = Instance.new("UIGridLayout")
grid.CellSize = UDim2.fromOffset(120, 120)
grid.CellPadding = UDim2.fromOffset(12, 12)
grid.SortOrder = Enum.SortOrder.LayoutOrder
grid.Parent = bag

local PICTURES = { 1003, 1004, 1005, 1006 } -- practice pictures of this app
for i = 1, 26 do
	local slot = Instance.new("ImageButton")
	slot.Name = `Slot{i}`
	slot.LayoutOrder = i
	slot.BackgroundColor3 = Color3.fromHex("33406E")
	slot.BorderSizePixel = 0
	slot.Image = `rbxassetid://{PICTURES[i % #PICTURES + 1]}`
	slot.Activated:Connect(function()
		print("Picked", slot.Name)
	end)
	slot.Parent = bag
end

gui.Parent = playerGui
```
The asset ids 1001 to 1006 are pictures made for these classes. In your game you use the ids of your own uploads.
A bag with hundreds of items should reuse its slots instead of making one per item. You find that under Elite, in the lesson about pools.
! The scroll bar takes no room of its own unless you set `VerticalScrollBarInset`. Leave some padding on the right, or it covers the last column.
? You add items while the game runs, and the last row can't be reached. What is missing?
+ `AutomaticCanvasSize`, or a `CanvasSize` that grows with the items
- A higher `ZIndex` for the slots
- A second UIGridLayout
= A canvas with a fixed size ends where you said. AutomaticCanvasSize lets it follow the content.
> Make `bag` show 4 slots in each row: every slot 100 by 100 with 10 pixels between them. The canvas should grow by itself.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local bag = Instance.new("ScrollingFrame")
bag.Size = UDim2.fromOffset(440, 300)
bag.CanvasSize = UDim2.new()
bag.Parent = gui

for i = 1, 18 do
	local slot = Instance.new("Frame")
	slot.Name = `Slot{i}`
	slot.LayoutOrder = i
	slot.Parent = bag
end

gui.Parent = playerGui
```
```check
local grid = bag:FindFirstChildOfClass("UIGridLayout")
assert(grid, "There is no UIGridLayout in the bag.")
local a, b, e = bag.Slot1, bag.Slot4, bag.Slot5
assert(a.AbsoluteSize == Vector2.new(100, 100), "A slot should be 100 by 100.")
assert(b.AbsolutePosition.Y == a.AbsolutePosition.Y, "Slot4 should still be in the first row.")
assert(e.AbsolutePosition.Y - a.AbsolutePosition.Y == 110 and e.AbsolutePosition.X == a.AbsolutePosition.X, "Slot5 should begin the second row, 10 pixels below. Are the slots sorted by LayoutOrder?")
assert(bag.AbsoluteCanvasSize.Y >= 540, "The canvas does not grow with the slots.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local bag = Instance.new("ScrollingFrame")
bag.Size = UDim2.fromOffset(440, 300)
bag.CanvasSize = UDim2.new()
bag.AutomaticCanvasSize = Enum.AutomaticSize.Y
bag.Parent = gui

local grid = Instance.new("UIGridLayout")
grid.CellSize = UDim2.fromOffset(100, 100)
grid.CellPadding = UDim2.fromOffset(10, 10)
grid.SortOrder = Enum.SortOrder.LayoutOrder
grid.Parent = bag

for i = 1, 18 do
	local slot = Instance.new("Frame")
	slot.Name = `Slot{i}`
	slot.LayoutOrder = i
	slot.Parent = bag
end

gui.Parent = playerGui
```
~ CellSize, CellPadding, SortOrder on the grid, and AutomaticCanvasSize on the bag.

## ui-phones | One menu, every device | UIScale, aspect ratio, limits
Many of your players are on a phone. Three small objects do most of the work:
| Object | What it does | Use it for |
| `UIAspectRatioConstraint` | Keeps width and height in proportion | Panels and icons sized with scale |
| `UISizeConstraint` | A smallest and biggest size in pixels | Panels that get silly on a TV |
| `UIScale` | Makes a thing and everything in it bigger or smaller | A whole window built in pixels |
The easiest way to a window that looks the same everywhere: build it in pixels for one screen, then scale the whole thing with one `UIScale`. Switch the device while this runs.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local window = Instance.new("TextLabel")
window.AnchorPoint = Vector2.new(0.5, 0.5)
window.Position = UDim2.fromScale(0.5, 0.5)
window.Size = UDim2.fromOffset(700, 460)
window.BackgroundColor3 = Color3.fromHex("1D2440")
window.TextColor3 = Color3.new(1, 1, 1)
window.TextSize = 40
window.Parent = gui

local scale = Instance.new("UIScale")
scale.Parent = window

gui.Parent = playerGui

local DESIGN = Vector2.new(1280, 720)
local function fit()
	local screen = gui.AbsoluteSize
	scale.Scale = math.clamp(math.min(screen.X / DESIGN.X, screen.Y / DESIGN.Y), 0.5, 1.6)
	window.Text = `Scale {string.format("%.2f", scale.Scale)}`
end

while true do
	fit()
	task.wait(0.2)
end
```
In Studio you don't need the loop: connect `fit` to `gui:GetPropertyChangedSignal("AbsoluteSize")`.
To show the right button hints (E, a tap, or a controller button), read `UserInputService.PreferredInput` and listen to its changes. It says what the player really uses right now, which `TouchEnabled` does not.
! Test on a phone with the Device Simulator in Studio before you publish. Text under 14 pixels can't be read there.
? An icon has `Size = UDim2.fromScale(0.1, 0.1)`. On a wide screen it looks squashed. What fixes it?
- A `UICorner`
+ A `UIAspectRatioConstraint` with a ratio of 1
- `AutomaticSize`
= 10% of the width and 10% of the height are different lengths. The constraint keeps it square.
> Give `icon` the right constraint so it stays square, and never let it get bigger than 96 by 96.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local icon = Instance.new("ImageLabel")
icon.Size = UDim2.fromScale(0.2, 0.2)
icon.Image = "rbxassetid://1002"
icon.Parent = gui

gui.Parent = playerGui
```
```check
__screen(812, 375)
local small = icon.AbsoluteSize
assert(math.abs(small.X - small.Y) < 1, "On a phone the icon is not square.")
assert(math.abs(small.Y - 75) < 1, "On a phone it should be a fifth of the height.")
__screen(1920, 1080)
local big = icon.AbsoluteSize
assert(big.X <= 96 and big.Y <= 96, "On a big screen it gets bigger than 96.")
assert(math.abs(big.X - big.Y) < 1, "On a big screen the icon is not square.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local icon = Instance.new("ImageLabel")
icon.Size = UDim2.fromScale(0.2, 0.2)
icon.Image = "rbxassetid://1002"
icon.Parent = gui

local square = Instance.new("UIAspectRatioConstraint")
square.AspectRatio = 1
square.Parent = icon

local limit = Instance.new("UISizeConstraint")
limit.MaxSize = Vector2.new(96, 96)
limit.Parent = icon

gui.Parent = playerGui
```
~ Two objects: UIAspectRatioConstraint with AspectRatio 1, and UISizeConstraint with MaxSize.

## ui-tabs | Tabs, windows and search | One place that decides what is open
Menus break when every button switches things on and off by itself. Keep **one variable** for what is open, and one function that makes the screen match it.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")
local TABS = { "Swords", "Pets", "Boosts" }
local buttons, pages = {}, {}
local open = TABS[1]

local function draw()
	for _, name in TABS do
		pages[name].Visible = name == open
		buttons[name].BackgroundColor3 = Color3.fromHex(if name == open then "6B7DFF" else "33406E")
	end
end

for i, name in TABS do
	local b = Instance.new("TextButton")
	b.Size = UDim2.fromOffset(180, 60)
	b.Position = UDim2.fromOffset(40 + (i - 1) * 190, 40)
	b.TextColor3 = Color3.new(1, 1, 1)
	b.TextSize = 26
	b.Text = name
	b.Parent = gui
	buttons[name] = b

	local page = Instance.new("TextLabel")
	page.Size = UDim2.fromOffset(560, 300)
	page.Position = UDim2.fromOffset(40, 110)
	page.BackgroundColor3 = Color3.fromHex("1D2440")
	page.TextColor3 = Color3.new(1, 1, 1)
	page.TextSize = 34
	page.Text = `All {string.lower(name)}`
	page.Parent = gui
	pages[name] = page

	b.Activated:Connect(function()
		open = name
		draw()
	end)
end

draw()
gui.Parent = playerGui
```
A search box works the same way. Listen to the text, and set `Visible` on each row. The layout closes the gaps.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local box = Instance.new("TextBox")
box.Size = UDim2.fromOffset(400, 56)
box.Position = UDim2.fromOffset(40, 40)
box.PlaceholderText = "Type to search"
box.Text = ""
box.TextSize = 26
box.ClearTextOnFocus = false
box.Parent = gui

local rows = Instance.new("Frame")
rows.Size = UDim2.fromOffset(400, 500)
rows.Position = UDim2.fromOffset(40, 110)
rows.BackgroundTransparency = 1
rows.Parent = gui
local list = Instance.new("UIListLayout")
list.Padding = UDim.new(0, 6)
list.Parent = rows

for _, name in { "Fire sword", "Ice sword", "Fire staff", "Shield", "Bow" } do
	local row = Instance.new("TextLabel")
	row.Name = name
	row.Size = UDim2.new(1, 0, 0, 48)
	row.TextSize = 24
	row.Text = name
	row.Parent = rows
end

box:GetPropertyChangedSignal("Text"):Connect(function()
	local want = string.lower(box.Text)
	for _, row in rows:GetChildren() do
		if row:IsA("TextLabel") then
			row.Visible = string.find(string.lower(row.Name), want, 1, true) ~= nil
		end
	end
end)

gui.Parent = playerGui
```
! `string.find` reads signs such as `.` and `-` as a pattern. The `true` at the end turns that off, so players can type anything.
? Why is one variable for the open tab better than each button showing its own page?
- It uses less memory
+ Two pages can never be open at once, whatever the order of clicks is
- `Visible` only works in functions
= The screen is always worked out from one value, so it can't contradict itself.
> Write `show(name)`: it opens that window and closes all others. `show(nil)` closes everything.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")
local windows = {}

for i, name in { "Shop", "Bag", "Settings" } do
	local w = Instance.new("TextLabel")
	w.Name = name
	w.Size = UDim2.fromOffset(200, 200)
	w.Position = UDim2.fromOffset(i * 220 - 180, 60)
	w.Text = name
	w.TextSize = 30
	w.Visible = false
	w.Parent = gui
	windows[name] = w
end
gui.Parent = playerGui

local function show(name)
	windows[name].Visible = true
end

show("Shop")
```
```check
local function opened()
	local l = {}
	for name, w in windows do
		if w.Visible then
			table.insert(l, name)
		end
	end
	table.sort(l)
	return table.concat(l, " ")
end
show("Shop")
assert(opened() == "Shop", "show(\"Shop\") should open the shop.")
show("Bag")
assert(opened() == "Bag", "After show(\"Bag\") these are open: " .. opened())
show(nil)
assert(opened() == "", "show(nil) should close everything.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")
local windows = {}

for i, name in { "Shop", "Bag", "Settings" } do
	local w = Instance.new("TextLabel")
	w.Name = name
	w.Size = UDim2.fromOffset(200, 200)
	w.Position = UDim2.fromOffset(i * 220 - 180, 60)
	w.Text = name
	w.TextSize = 30
	w.Visible = false
	w.Parent = gui
	windows[name] = w
end
gui.Parent = playerGui

local function show(name)
	for key, w in windows do
		w.Visible = key == name
	end
end

show("Shop")
```
~ Go through all windows, and set Visible to whether the key is the name.

# Motion and parts | Tweens, bars, messages and components
## ui-tween | Motion with tweens | TweenService, easing, and stopping cleanly
A tween moves a property from where it is to where you want it. `TweenInfo` says how long and with which feeling. Press the button a few times, quickly too.
```lua
local TweenService = game:GetService("TweenService")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local SHOWN, HIDDEN = UDim2.fromScale(0.5, 0.5), UDim2.fromScale(0.5, 1.5)
local window = Instance.new("TextLabel")
window.AnchorPoint = Vector2.new(0.5, 0.5)
window.Position = HIDDEN
window.Size = UDim2.fromOffset(500, 300)
window.BackgroundColor3 = Color3.fromHex("33406E")
window.TextColor3 = Color3.new(1, 1, 1)
window.TextSize = 40
window.Text = "Shop"
window.Parent = gui

local button = Instance.new("TextButton")
button.Position = UDim2.fromOffset(24, 24)
button.Size = UDim2.fromOffset(200, 64)
button.TextSize = 26
button.Text = "Open or close"
button.Parent = gui
gui.Parent = playerGui

local IN = TweenInfo.new(0.35, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
local OUT_ = TweenInfo.new(0.2, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
local open = false
button.Activated:Connect(function()
	open = not open
	TweenService:Create(window, if open then IN else OUT_, { Position = if open then SHOWN else HIDDEN }):Play()
end)
```
A new tween on the same property takes over from the old one, and starts where the thing is right now. That is why quick clicks still look right.
Coming in: `Out`, a little slower. Going away: `In`, quicker. 0.15 to 0.35 seconds feels fast, half a second already feels slow in a menu you open often.
To fade a whole window, put it in a `CanvasGroup` and tween `GroupTransparency`. That fades everything inside together.
! Don't wait for `Completed` to change your game's state. A tween can be cancelled. Change the state first, then animate towards it.
? You want a window gone after it slid out. What is safest?
- `task.wait(0.2)` and then `Visible = false`
+ On `Completed`, set `Visible = false` only if the window is still meant to be closed
- Destroy it as soon as the tween starts
= The player may have opened it again in the meantime. Check the state, not the clock.
> Tween `bar` to a size of 400 by 40 pixels in 0.5 seconds, and print `done` when it has arrived.
```start
local TweenService = game:GetService("TweenService")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local bar = Instance.new("Frame")
bar.Size = UDim2.fromOffset(0, 40)
bar.Position = UDim2.fromOffset(40, 40)
bar.Parent = gui
gui.Parent = playerGui

local info = TweenInfo.new(0.5)
```
```after
task.wait(0.25)
print("half way", bar.AbsoluteSize.X > 20 and bar.AbsoluteSize.X < 390)
task.wait(1)
```
```check
assert(bar.AbsoluteSize == Vector2.new(400, 40), "The bar is not 400 by 40 at the end.")
assert(string.find(OUT, "half way true", 1, true), "It should be on its way after a quarter of a second, not there at once.")
assert(string.find(OUT, "done", 1, true), "Nobody printed done.")
```
```answer
local TweenService = game:GetService("TweenService")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local bar = Instance.new("Frame")
bar.Size = UDim2.fromOffset(0, 40)
bar.Position = UDim2.fromOffset(40, 40)
bar.Parent = gui
gui.Parent = playerGui

local info = TweenInfo.new(0.5)
local tween = TweenService:Create(bar, info, { Size = UDim2.fromOffset(400, 40) })
tween.Completed:Connect(function()
	print("done")
end)
tween:Play()
```
~ TweenService:Create(bar, info, { Size = ... }), then listen to Completed, then Play.

## ui-press | Buttons with a feel | Hover, press, and a UIScale that does the work
Good buttons answer in the same instant. Grow a little on hover, shrink on press, and do it with a `UIScale` inside the button: the size in your layout stays untouched.
Move over the buttons and press them.
```lua
local TweenService = game:GetService("TweenService")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")
local QUICK = TweenInfo.new(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)

local function alive(button)
	local scale = Instance.new("UIScale")
	scale.Parent = button
	local function to(n)
		TweenService:Create(scale, QUICK, { Scale = n }):Play()
	end
	button.MouseEnter:Connect(function() to(1.06) end)
	button.MouseLeave:Connect(function() to(1) end)
	button.MouseButton1Down:Connect(function() to(0.94) end)
	button.MouseButton1Up:Connect(function() to(1.06) end)
end

for i, look in { { "Play", "2F9E5B" }, { "Shop", "8D6BFF" }, { "Codes", "D9822B" } } do
	local b = Instance.new("TextButton")
	b.AnchorPoint = Vector2.new(0.5, 0.5)
	b.Position = UDim2.new(0.5, 0, 0, 100 + i * 120)
	b.Size = UDim2.fromOffset(340, 90)
	b.AutoButtonColor = false
	b.BackgroundColor3 = Color3.fromHex(look[2])
	b.TextColor3 = Color3.new(1, 1, 1)
	b.Font = Enum.Font.GothamBold
	b.TextSize = 36
	b.Text = look[1]
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 18)
	corner.Parent = b
	alive(b)
	b.Parent = gui
end

gui.Parent = playerGui
```
With `AnchorPoint` in the middle it grows from its middle. Hang it by a corner and it seems to slide.
! There is no hover on a phone. Hover may decorate, but must never be the only way to see a price or a name.
? Why put a UIScale into the button instead of tweening its `Size`?
- UIScale is the only thing that can be tweened
+ `Size` stays what you or the layout set, so the button always finds back to it
- `Size` can't be changed under a UIListLayout
= If you tween Size and a new tween starts half way, you have to remember the original. With a scale it is always 1.
> Write `alive(button)`: on hover the button's UIScale goes to 1.1, and back to 1 when the mouse leaves.
```start
local TweenService = game:GetService("TweenService")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local button = Instance.new("TextButton")
button.Position = UDim2.fromOffset(60, 60)
button.Size = UDim2.fromOffset(200, 60)
button.Text = "Hover me"
button.TextSize = 24
button.Parent = gui
gui.Parent = playerGui

local function alive(b)
	local scale = Instance.new("UIScale")
	scale.Parent = b
end

alive(button)
```
```after
local scale = button:FindFirstChildOfClass("UIScale")
__hover(button)
task.wait(0.8)
print(string.format("over %.2f", scale.Scale))
__hover(button, false)
task.wait(0.8)
print(string.format("away %.2f", scale.Scale))
```
```check
assert(string.find(OUT, "over 1.10", 1, true), "While the mouse is over it, the scale should reach 1.1.")
assert(string.find(OUT, "away 1.00", 1, true), "After the mouse left, it should be back at 1.")
```
```answer
local TweenService = game:GetService("TweenService")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local button = Instance.new("TextButton")
button.Position = UDim2.fromOffset(60, 60)
button.Size = UDim2.fromOffset(200, 60)
button.Text = "Hover me"
button.TextSize = 24
button.Parent = gui
gui.Parent = playerGui

local INFO = TweenInfo.new(0.12)
local function alive(b)
	local scale = Instance.new("UIScale")
	scale.Parent = b
	b.MouseEnter:Connect(function()
		TweenService:Create(scale, INFO, { Scale = 1.1 }):Play()
	end)
	b.MouseLeave:Connect(function()
		TweenService:Create(scale, INFO, { Scale = 1 }):Play()
	end)
end

alive(button)
```
~ Two events, MouseEnter and MouseLeave, and each one plays a tween on the scale.

## ui-bar | Health and progress bars | A fill in scale, a number that is true
A bar is a frame with a second frame in it. The inner one is as wide as the share: `UDim2.fromScale(health / max, 1)`. With scale you never have to know how wide the bar is.
```lua
local TweenService = game:GetService("TweenService")
local player = game:GetService("Players").LocalPlayer
local playerGui = player:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local back = Instance.new("Frame")
back.AnchorPoint = Vector2.new(0.5, 1)
back.Position = UDim2.new(0.5, 0, 1, -40)
back.Size = UDim2.fromOffset(600, 44)
back.BackgroundColor3 = Color3.fromHex("2A1420")
back.ClipsDescendants = true
back.Parent = gui

local fill = Instance.new("Frame")
fill.Size = UDim2.fromScale(1, 1)
fill.BackgroundColor3 = Color3.fromHex("FF5F74")
fill.BorderSizePixel = 0
fill.Parent = back

local text = Instance.new("TextLabel")
text.Size = UDim2.fromScale(1, 1)
text.BackgroundTransparency = 1
text.TextColor3 = Color3.new(1, 1, 1)
text.TextSize = 26
text.Parent = back
gui.Parent = playerGui

local function draw(health, max)
	local share = if max > 0 then math.clamp(health / max, 0, 1) else 0
	TweenService:Create(fill, TweenInfo.new(0.25), { Size = UDim2.fromScale(share, 1) }):Play()
	text.Text = `{math.ceil(health)} / {max}`
end

draw(100, 100)
for _, health in { 80, 45, 45.2, 12, 100 } do
	task.wait(0.8)
	draw(health, 100)
end
```
In a real game connect it to `humanoid.HealthChanged`, and do it again for every new character, because the old Humanoid dies with the old one.
Round health **up** in the text. Someone with 0.4 health is alive, and "0 / 100" would be a lie.
! Divide by zero gives `nan` or `inf`, and a size of nan makes the bar vanish. Check that max is above 0.
? Why is the size of the fill set with scale instead of pixels?
+ It stays right when the bar itself gets another size on another device
- Pixels can't be tweened
- Scale draws faster
= The fill is always a share of its parent, whatever the parent's size is.
> Write `draw(xp, need)`: `fill` shows how far the player is, never wider than the bar, and `text` says for example `30 / 120 XP`. With `need` at 0 the bar is empty.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local back = Instance.new("Frame")
back.Position = UDim2.fromOffset(40, 40)
back.Size = UDim2.fromOffset(500, 40)
back.Parent = gui

local fill = Instance.new("Frame")
fill.BackgroundColor3 = Color3.fromHex("6B7DFF")
fill.Size = UDim2.fromScale(0, 1)
fill.Parent = back

local text = Instance.new("TextLabel")
text.BackgroundTransparency = 1
text.Size = UDim2.fromScale(1, 1)
text.TextSize = 24
text.Parent = back
gui.Parent = playerGui

local function draw(xp, need)
	fill.Size = UDim2.fromOffset(xp, 40)
end

draw(30, 120)
```
```check
draw(30, 120)
assert(math.abs(fill.AbsoluteSize.X - 125) < 1, "30 of 120 is a quarter of the bar.")
assert(text.Text == "30 / 120 XP", "The text should say: 30 / 120 XP")
draw(300, 120)
assert(math.abs(fill.AbsoluteSize.X - 500) < 1, "With more XP than needed the fill must not leave the bar.")
draw(0, 0)
assert(fill.AbsoluteSize.X == 0, "With need at 0 the bar should be empty.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local back = Instance.new("Frame")
back.Position = UDim2.fromOffset(40, 40)
back.Size = UDim2.fromOffset(500, 40)
back.Parent = gui

local fill = Instance.new("Frame")
fill.BackgroundColor3 = Color3.fromHex("6B7DFF")
fill.Size = UDim2.fromScale(0, 1)
fill.Parent = back

local text = Instance.new("TextLabel")
text.BackgroundTransparency = 1
text.Size = UDim2.fromScale(1, 1)
text.TextSize = 24
text.Parent = back
gui.Parent = playerGui

local function draw(xp, need)
	local share = if need > 0 then math.clamp(xp / need, 0, 1) else 0
	fill.Size = UDim2.fromScale(share, 1)
	text.Text = `{xp} / {need} XP`
end

draw(30, 120)
```
~ share = xp / need, clamped between 0 and 1, and need checked first.

## ui-toast | Messages that queue | Notifications without a pile-up
"+50 coins", "Quest done", "Server restarts soon": messages come in bursts. Let a list hold them, limit how many are visible, and let each one clean up after itself.
```lua
local TweenService = game:GetService("TweenService")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local stack = Instance.new("Frame")
stack.AnchorPoint = Vector2.new(1, 0)
stack.Position = UDim2.new(1, -24, 0, 24)
stack.Size = UDim2.fromOffset(380, 400)
stack.BackgroundTransparency = 1
stack.Parent = gui
local list = Instance.new("UIListLayout")
list.Padding = UDim.new(0, 10)
list.SortOrder = Enum.SortOrder.LayoutOrder
list.Parent = stack
gui.Parent = playerGui

local MOST = 3
local waiting, shown, count = {}, 0, 0

local function nextOne()
	if shown >= MOST or #waiting == 0 then
		return
	end
	local message = table.remove(waiting, 1)
	shown += 1
	count += 1
	local label = Instance.new("TextLabel")
	label.LayoutOrder = count
	label.Size = UDim2.new(1, 0, 0, 64)
	label.BackgroundColor3 = Color3.fromHex("33406E")
	label.BackgroundTransparency, label.TextTransparency = 1, 1
	label.TextColor3 = Color3.new(1, 1, 1)
	label.TextSize = 26
	label.Text = message
	label.Parent = stack
	TweenService:Create(label, TweenInfo.new(0.2), { BackgroundTransparency = 0, TextTransparency = 0 }):Play()
	task.delay(1.6, function()
		label:Destroy()
		shown -= 1
		nextOne()
	end)
end

local function notify(message)
	table.insert(waiting, message)
	nextOne()
end

for i = 1, 7 do
	notify(`+{i * 10} coins`)
	task.wait(0.15)
end
```
The queue holds what does not fit yet. Each message that leaves makes room for the next.
Merge what belongs together: ten "+5 coins" in one second are better as one "+50 coins".
! Don't call `notify` from a remote without a limit on the server. Otherwise a bug in one place buries every player in messages.
? What happens to message number 4 while three are on screen?
- It replaces the oldest one at once
+ It waits in the table until one of the three has gone
- It is lost
= `nextOne` returns when it is full, and is called again whenever a message leaves.
> Write `add(amount)`: if the last message is still a coin message, add to its number instead of making a new one. `messages` is the list of shown texts, and `total` the number in the last one.
```start
local messages = {}
local total = 0

local function add(amount)
	table.insert(messages, `+{amount} coins`)
end

local function quest(name)
	table.insert(messages, `Quest done: {name}`)
end

add(5)
add(5)
quest("Fishing")
add(20)
print(table.concat(messages, ", "))
```
```check
assert(OUT == "+10 coins, Quest done: Fishing, +20 coins", "It should print: +10 coins, Quest done: Fishing, +20 coins. It printed: " .. OUT)
add(1)
assert(messages[#messages] == "+21 coins" and #messages == 3, "One more coin should turn +20 into +21.")
```
```answer
local messages = {}
local total = 0

local function add(amount)
	if total > 0 then
		total += amount
		messages[#messages] = `+{total} coins`
	else
		total = amount
		table.insert(messages, `+{amount} coins`)
	end
end

local function quest(name)
	total = 0
	table.insert(messages, `Quest done: {name}`)
end

add(5)
add(5)
quest("Fishing")
add(20)
print(table.concat(messages, ", "))
```
~ When total is above 0, the last message is about coins. A quest message sets total back to 0.

## ui-parts | Your own components | One function builds it, one table describes it
After the third shop card you copy code. Stop there: make a function that builds a thing from a table. This small helper is enough for a whole game's UI, and the code reads like the tree in the Explorer.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")

local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end

local function card(item)
	return make("Frame", {
		Name = item.name,
		Size = UDim2.fromOffset(220, 280),
		BackgroundColor3 = Color3.fromHex("1D2440"),
	}, {
		make("UICorner", { CornerRadius = UDim.new(0, 18) }),
		make("UIStroke", { Color = Color3.fromHex(item.color), Thickness = 3 }),
		make("ImageLabel", {
			Image = item.image, BackgroundTransparency = 1,
			AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 20), Size = UDim2.fromOffset(120, 120),
		}),
		make("TextLabel", {
			Text = item.name, TextSize = 28, Font = Enum.Font.GothamBold, TextColor3 = Color3.new(1, 1, 1), BackgroundTransparency = 1,
			Position = UDim2.fromOffset(0, 150), Size = UDim2.new(1, 0, 0, 36),
		}),
		make("TextButton", {
			Text = `{item.price}`, TextSize = 28, Font = Enum.Font.GothamBold, TextColor3 = Color3.new(1, 1, 1), BackgroundColor3 = Color3.fromHex(item.color),
			Position = UDim2.new(0, 20, 1, -70), Size = UDim2.new(1, -40, 0, 50),
		}, { make("UICorner", { CornerRadius = UDim.new(0, 12) }) }),
	})
end

make("ScreenGui", { Name = "Shop", Parent = playerGui }, {
	make("Frame", { BackgroundTransparency = 1, Size = UDim2.fromScale(1, 1) }, {
		make("UIListLayout", {
			FillDirection = Enum.FillDirection.Horizontal, Padding = UDim.new(0, 24),
			HorizontalAlignment = Enum.HorizontalAlignment.Center, VerticalAlignment = Enum.VerticalAlignment.Center,
		}),
		card({ name = "Sword", price = 100, color = "6B7DFF", image = "rbxassetid://1003" }),
		card({ name = "Shield", price = 80, color = "2FB6A4", image = "rbxassetid://1006" }),
		card({ name = "Heart", price = 45, color = "FF5F74", image = "rbxassetid://1005" }),
	}),
})
```
Put `make` and your cards into ModuleScripts, one per component. Colours, fonts and radii go into one `Theme` table that all of them use, so a new look is one edit.
When screens get many states, libraries such as React for Luau, Fusion or Vide do the updating for you. They are under Resources. What you learned here is what they do inside.
! `props` is read in no fixed order, so `Parent` may be set before the rest. For the root it matters little. For big trees set `Parent` last.
? What is the biggest gain of building cards with a function?
- The game runs faster
+ A change to the card is made in one place and shows everywhere
- Studio needs fewer LocalScripts
= One source for the look. Ten copied cards are ten places to forget.
> Finish `badge(text, color)`: it returns a TextLabel with that text, that background colour (given as hex) and a UICorner of 8 pixels.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")

local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end

local function badge(text, color)
	return make("TextLabel", { Size = UDim2.fromOffset(120, 40), TextSize = 22 })
end

make("ScreenGui", { Parent = playerGui }, { badge("NEW", "FF5F74") })
```
```check
local b = badge("SALE", "2F9E5B")
assert(b.Text == "SALE", "The badge does not show its text.")
assert(b.BackgroundColor3 == Color3.fromHex("2F9E5B"), "The badge does not have its colour.")
local corner = b:FindFirstChildOfClass("UICorner")
assert(corner and corner.CornerRadius == UDim.new(0, 8), "It needs a UICorner with 8 pixels.")
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")

local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end

local function badge(text, color)
	return make("TextLabel", {
		Size = UDim2.fromOffset(120, 40),
		TextSize = 22,
		Text = text,
		BackgroundColor3 = Color3.fromHex(color),
	}, {
		make("UICorner", { CornerRadius = UDim.new(0, 8) }),
	})
end

make("ScreenGui", { Parent = playerGui }, { badge("NEW", "FF5F74") })
```
~ Text and BackgroundColor3 go into the second value, the UICorner into the third.

# From Figma to Studio | The whole way: file, sizes, layout, looks, export, build
## fig-setup | Set up the file | Frames, names and styles that survive the move
Design in Figma, build in Studio. It goes smoothly if the Figma file is already made like a Roblox UI. Do this before you draw anything:
1. Make a frame of **1280 by 720** and call it `Hud`, `Shop` or whatever the ScreenGui will be called. That frame is your ScreenGui.
2. Next to it, make one of about **812 by 375** for a phone held sideways. Check every screen in both.
3. Block out the areas you can't use: the top bar with Roblox's own buttons, and on the phone the thumbstick bottom left and the jump button bottom right.
4. Name layers as the Instances will be called: `BuyButton`, not `Rectangle 47`. You will search for these names in scripts.
5. Save your colours as colour styles or variables, your fonts as text styles. They become the `Theme` table.
6. Turn what repeats (a shop card, a tab, a slot) into a component. In Studio it becomes one function, or one template that you `Clone`.
| In Figma | In Studio |
| Top frame | `ScreenGui` |
| Frame | `Frame` |
| Frame that clips and scrolls | `ScrollingFrame` |
| Text layer | `TextLabel` |
| Frame that is clicked | `TextButton` or `ImageButton` |
| Icon or painting | `ImageLabel` with an uploaded picture |
| Component | A function or a template you clone |
| Colour variable | An entry in your `Theme` module |
Here is a small HUD made that way. Pick its layers and see how the names, the tree and the values carry over.
```figma
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end
local WHITE, NAVY = Color3.new(1, 1, 1), Color3.fromHex("1D2440")
local BOLD = Enum.Font.GothamBold

make("ScreenGui", { Name = "Hud", Parent = playerGui }, {
	make("Frame", { Name = "CoinPill", Position = UDim2.fromOffset(24, 24), Size = UDim2.fromOffset(230, 64), BackgroundColor3 = NAVY }, {
		make("UICorner", { CornerRadius = UDim.new(0.5, 0) }),
		make("ImageLabel", { Name = "CoinIcon", Image = "rbxassetid://1002", BackgroundTransparency = 1, Position = UDim2.fromOffset(10, 8), Size = UDim2.fromOffset(48, 48) }),
		make("TextLabel", { Name = "Amount", Text = "1,250", TextSize = 34, Font = BOLD, TextColor3 = Color3.fromHex("FFD45E"), BackgroundTransparency = 1, TextXAlignment = Enum.TextXAlignment.Left, Position = UDim2.fromOffset(72, 0), Size = UDim2.new(1, -84, 1, 0) }),
	}),
	make("TextButton", { Name = "ShopButton", Text = "Shop", TextSize = 30, Font = BOLD, TextColor3 = WHITE, BackgroundColor3 = Color3.fromHex("8D6BFF"), AnchorPoint = Vector2.new(0, 0.5), Position = UDim2.new(0, 24, 0.5, 0), Size = UDim2.fromOffset(150, 84) }, {
		make("UICorner", { CornerRadius = UDim.new(0, 18) }),
	}),
	make("Frame", { Name = "HealthBar", AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -32), Size = UDim2.fromOffset(520, 40), BackgroundColor3 = Color3.fromHex("2A1420"), ClipsDescendants = true }, {
		make("UICorner", { CornerRadius = UDim.new(0, 12) }),
		make("Frame", { Name = "Fill", Size = UDim2.fromScale(0.7, 1), BackgroundColor3 = Color3.fromHex("FF5F74") }, { make("UICorner", { CornerRadius = UDim.new(0, 12) }) }),
	}),
})
```
! Don't design on a 1920 by 1080 frame full of tiny text. On a phone everything shrinks to about a third of that height.
? Your shop has 24 item cards. What should be in the Figma file?
- 24 cards, each drawn on its own
+ One component, used a few times to see the grid
- Only the finished picture of the whole shop
= In the game the cards come from a table of items. Figma only has to say what one card looks like and how they line up.
> Turn the names of Figma layers into names for Instances. `clean("buy button / big")` should give `BuyButtonBig`: every word with a capital letter, and nothing but letters and digits.
```start
local function clean(name)
	return name
end

print(clean("buy button / big"))
print(clean("icon 2"))
```
```check
assert(clean("buy button / big") == "BuyButtonBig", "clean(\"buy button / big\") gives " .. tostring(clean("buy button / big")))
assert(clean("icon 2") == "Icon2", "clean(\"icon 2\") should be Icon2.")
assert(clean("Rectangle") == "Rectangle", "A good name should stay as it is.")
assert(clean("coinPill") == "CoinPill", "Capitals inside a word should stay: CoinPill.")
```
```answer
local function clean(name)
	local out = {}
	for word in string.gmatch(name, "%w+") do
		table.insert(out, string.upper(string.sub(word, 1, 1)) .. string.sub(word, 2))
	end
	return table.concat(out)
end

print(clean("buy button / big"))
print(clean("icon 2"))
```
~ string.gmatch(name, "%w+") gives you one word after the other.

## fig-size | From X, Y, W, H to UDim2 | Constraints become AnchorPoint and scale
Figma tells you X, Y, W and H in pixels inside the parent frame. Copied as they are, they become offset, and the UI only fits one screen. The **constraints** of the layer, in the Position part of the right sidebar, tell you what to do instead:
| Constraint in Figma | AnchorPoint | Position | Size |
| Left | `0` | `(0, x)` | `(0, w)` |
| Right | `1` | `(1, -gap to the right edge)` | `(0, w)` |
| Center | `0.5` | `(0.5, distance from the middle)` | `(0, w)` |
| Left and right | `0` | `(0, x)` | `(1, -(x + gap to the right))` |
| Scale | `0` | `(x / parent width, 0)` | `(w / parent width, 0)` |
Up and down it is the same with Top, Bottom, Center, Top and bottom, Scale. So set constraints in Figma first, resize the frame there to see if they work, and then read them off.
This function does the arithmetic for one direction:
```lua
-- x and w of the layer, W of its parent, all in Figma's pixels. Gives anchor, position and size.
local function axis(kind, x, w, W)
	if kind == "Right" or kind == "Bottom" then
		return 1, UDim.new(1, -(W - x - w)), UDim.new(0, w)
	elseif kind == "Center" then
		return 0.5, UDim.new(0.5, x + w / 2 - W / 2), UDim.new(0, w)
	elseif kind == "Both" then
		return 0, UDim.new(0, x), UDim.new(1, w - W)
	elseif kind == "Scale" then
		return 0, UDim.new(x / W, 0), UDim.new(w / W, 0)
	end
	return 0, UDim.new(0, x), UDim.new(0, w)
end

-- A close button: 48 by 48 at X 632, Y 20 in a window of 700 by 460, constraints Right and Top
local ax, px, sx = axis("Right", 632, 48, 700)
local ay, py, sy = axis("Top", 20, 48, 460)
print("AnchorPoint", Vector2.new(ax, ay))
print("Position", UDim2.new(px, py))
print("Size", UDim2.new(sx, sy))
```
Look into this window. Every layer has its constraints, and you see what became of them.
```figma
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end
local WHITE, BOLD = Color3.new(1, 1, 1), Enum.Font.GothamBold

make("ScreenGui", { Name = "Settings", Parent = playerGui }, {
	make("Frame", { Name = "Window", AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(700, 460), BackgroundColor3 = Color3.fromHex("1D2440") }, {
		make("UICorner", { CornerRadius = UDim.new(0, 24) }),
		make("TextLabel", { Name = "Title", Text = "Settings", TextSize = 42, Font = BOLD, TextColor3 = WHITE, BackgroundTransparency = 1, TextXAlignment = Enum.TextXAlignment.Left, Position = UDim2.fromOffset(32, 20), Size = UDim2.new(1, -132, 0, 48) }),
		make("TextButton", { Name = "Close", Text = "X", TextSize = 28, Font = BOLD, TextColor3 = WHITE, BackgroundColor3 = Color3.fromHex("FF5F74"), AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -20, 0, 20), Size = UDim2.fromOffset(48, 48) }, { make("UICorner", { CornerRadius = UDim.new(0, 12) }) }),
		make("Frame", { Name = "Content", Position = UDim2.fromOffset(32, 92), Size = UDim2.new(1, -64, 1, -196), BackgroundColor3 = Color3.fromHex("33406E") }, { make("UICorner", { CornerRadius = UDim.new(0, 14) }) }),
		make("TextButton", { Name = "Save", Text = "Save", TextSize = 30, Font = BOLD, TextColor3 = WHITE, BackgroundColor3 = Color3.fromHex("2F9E5B"), AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -24), Size = UDim2.fromOffset(240, 60) }, { make("UICorner", { CornerRadius = UDim.new(0, 14) }) }),
	}),
})
```
Then decide once per window: either the whole window is in pixels with one `UIScale` on it (simple, looks the same everywhere), or panels use scale with a `UIAspectRatioConstraint`. Mixing both in one window is where UI falls apart.
! X and Y of a layer inside a **group** count from the frame around the group. Groups don't exist in Roblox, so use frames in Figma and the numbers are always the ones you need.
? A close button sits 20 pixels from the right edge of its window. Its constraint in Figma is Right. What is its Position in X?
- `UDim.new(0, 632)`
+ `UDim.new(1, -20)` with an AnchorPoint of 1
- `UDim.new(0.9, 0)`
= Right means: keep the distance to the right edge. So the position starts at scale 1.
> Write `toScale(x, y, w, h, W, H)`: it returns Position and Size, both as UDim2 in pure scale, for a layer in a parent of W by H.
```start
local function toScale(x, y, w, h, W, H)
	return UDim2.fromOffset(x, y), UDim2.fromOffset(w, h)
end

print(toScale(320, 180, 640, 360, 1280, 720))
```
```check
local p, s = toScale(320, 180, 640, 360, 1280, 720)
assert(p == UDim2.fromScale(0.25, 0.25), "The position should be a quarter in both directions.")
assert(s == UDim2.fromScale(0.5, 0.5), "The size should be half in both directions.")
local q = toScale(100, 100, 50, 50, 200, 400)
assert(q == UDim2.fromScale(0.5, 0.25), "Divide X by the width and Y by the height of the parent.")
```
```answer
local function toScale(x, y, w, h, W, H)
	return UDim2.fromScale(x / W, y / H), UDim2.fromScale(w / W, h / H)
end

print(toScale(320, 180, 640, 360, 1280, 720))
```
~ Scale is the share of the parent: x / W and y / H.

## fig-auto | Auto layout to UIListLayout | Gap, padding, hug and fill
Use auto layout in Figma for every row, column and grid (**Shift A** on the selected layers). It maps almost one to one:
| Auto layout in Figma | In Studio |
| Vertical or horizontal flow | `UIListLayout.FillDirection` |
| Grid flow | `UIGridLayout` |
| Gap | `UIListLayout.Padding` |
| Gap set to Auto | `HorizontalFlex` or `VerticalFlex` set to `SpaceBetween` |
| Padding | `UIPadding` |
| Alignment | `HorizontalAlignment`, `VerticalAlignment` |
| Hug contents | `AutomaticSize` |
| Fill container | `UIFlexItem` with `FlexMode` Fill, or scale 1 |
| Fixed width | An offset size |
| Wrap | `UIListLayout.Wraps` |
| Order of the layers | `LayoutOrder`, which you set yourself |
| Minimum and maximum width | `UISizeConstraint` |
A quest row: the icon and the button are fixed, the text in the middle fills what is left, the panel hugs its rows.
```figma
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end
local function pad(n)
	return make("UIPadding", { PaddingTop = UDim.new(0, n), PaddingBottom = UDim.new(0, n), PaddingLeft = UDim.new(0, n), PaddingRight = UDim.new(0, n) })
end
local WHITE, BOLD = Color3.new(1, 1, 1), Enum.Font.GothamBold
local ORDER = Enum.SortOrder.LayoutOrder

local function quest(i, name, image, done)
	return make("Frame", { Name = name, LayoutOrder = i, Size = UDim2.new(1, 0, 0, 88), BackgroundColor3 = Color3.fromHex("33406E") }, {
		make("UICorner", { CornerRadius = UDim.new(0, 14) }), pad(12),
		make("UIListLayout", { FillDirection = Enum.FillDirection.Horizontal, Padding = UDim.new(0, 16), VerticalAlignment = Enum.VerticalAlignment.Center, SortOrder = ORDER }),
		make("ImageLabel", { Name = "Icon", LayoutOrder = 1, Image = image, BackgroundTransparency = 1, Size = UDim2.fromOffset(60, 60) }),
		make("TextLabel", { Name = "Title", LayoutOrder = 2, Text = name, TextSize = 28, Font = BOLD, TextColor3 = WHITE, TextXAlignment = Enum.TextXAlignment.Left, BackgroundTransparency = 1, Size = UDim2.fromOffset(0, 60) }, { make("UIFlexItem", { FlexMode = Enum.UIFlexMode.Fill }) }),
		make("TextButton", { Name = "Claim", LayoutOrder = 3, Text = if done then "Claim" else "2 / 5", TextSize = 26, Font = BOLD, TextColor3 = WHITE, BackgroundColor3 = Color3.fromHex(if done then "2F9E5B" else "1D2440"), Size = UDim2.fromOffset(140, 56) }, { make("UICorner", { CornerRadius = UDim.new(0, 12) }) }),
	})
end

make("ScreenGui", { Name = "Quests", Parent = playerGui }, {
	make("Frame", { Name = "Panel", AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(720, 0), AutomaticSize = Enum.AutomaticSize.Y, BackgroundColor3 = Color3.fromHex("1D2440") }, {
		make("UICorner", { CornerRadius = UDim.new(0, 24) }), pad(24),
		make("UIListLayout", { Padding = UDim.new(0, 12), SortOrder = ORDER }),
		make("TextLabel", { Name = "Heading", LayoutOrder = 0, Text = "Daily quests", TextSize = 40, Font = BOLD, TextColor3 = WHITE, TextXAlignment = Enum.TextXAlignment.Left, BackgroundTransparency = 1, Size = UDim2.new(1, 0, 0, 52) }),
		quest(1, "Win three rounds", "rbxassetid://1003", true),
		quest(2, "Collect 50 gems", "rbxassetid://1004", false),
		quest(3, "Heal a friend", "rbxassetid://1005", true),
	}),
})
```
! Studio doesn't know the order from your design. Every new Instance has `LayoutOrder` 0, so number the rows yourself: 1, 2, 3 from top to bottom.
? A text should take all the room between an icon and a button. What is it in Figma, and in Studio?
- Hug contents, `AutomaticSize`
+ Fill container, a `UIFlexItem` set to Fill
- Fixed width, an offset size
= Fill takes what the others leave over. In a Roblox list layout the UIFlexItem does that.
> In Figma: vertical flow, gap 8, padding 16 on all sides, width fixed at 300, height hug. Make `panel` the same in Studio.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local panel = Instance.new("Frame")
panel.Size = UDim2.fromOffset(300, 100)
panel.Parent = gui

for i = 1, 3 do
	local row = Instance.new("TextLabel")
	row.Name = `Row{i}`
	row.LayoutOrder = i
	row.Size = UDim2.new(1, 0, 0, 40)
	row.Text = row.Name
	row.Parent = panel
end

gui.Parent = playerGui
```
```check
local a, b = panel.Row1, panel.Row2
assert(b.AbsolutePosition.Y - a.AbsolutePosition.Y == 48, "The gap between two rows should be 8.")
assert(a.AbsolutePosition - panel.AbsolutePosition == Vector2.new(16, 16), "The first row should be 16 pixels from the top and the left.")
assert(a.AbsoluteSize.X == 268, "There should be 16 pixels of padding on the right as well.")
assert(panel.AbsoluteSize == Vector2.new(300, 168), "The panel should hug its rows: 300 by 168. It is " .. tostring(panel.AbsoluteSize))
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local panel = Instance.new("Frame")
panel.Size = UDim2.fromOffset(300, 0)
panel.AutomaticSize = Enum.AutomaticSize.Y
panel.Parent = gui

local list = Instance.new("UIListLayout")
list.Padding = UDim.new(0, 8)
list.SortOrder = Enum.SortOrder.LayoutOrder
list.Parent = panel

local pad = Instance.new("UIPadding")
pad.PaddingTop, pad.PaddingBottom = UDim.new(0, 16), UDim.new(0, 16)
pad.PaddingLeft, pad.PaddingRight = UDim.new(0, 16), UDim.new(0, 16)
pad.Parent = panel

for i = 1, 3 do
	local row = Instance.new("TextLabel")
	row.Name = `Row{i}`
	row.LayoutOrder = i
	row.Size = UDim2.new(1, 0, 0, 40)
	row.Text = row.Name
	row.Parent = panel
end

gui.Parent = playerGui
```
~ UIListLayout for the gap, UIPadding for the room around, AutomaticSize Y with a height of 0 to hug.

## fig-look | Fills, strokes, shadows, text | Copy the look value by value
Click a layer in Figma and read the right sidebar from top to bottom. Every line has a place in Studio:
| In Figma | In Studio |
| Fill `8D6BFF`, 80% | `BackgroundColor3 = Color3.fromHex("8D6BFF")`, `BackgroundTransparency = 0.2` |
| No fill | `BackgroundTransparency = 1` |
| Linear gradient | White background and a `UIGradient` |
| Corner radius 18 | `UICorner.CornerRadius = UDim.new(0, 18)` |
| Stroke 3, outside | `UIStroke.Thickness = 3`, position by `BorderStrokePosition` |
| Drop shadow X 0, Y 12, blur 30, 40% | `UIShadow` with Offset, BlurRadius and `Transparency = 0.6` |
| Inner shadow | `UIShadow` with `Inset = true` |
| Opacity of a whole layer | `CanvasGroup.GroupTransparency` |
| Font size, line height | `TextSize`, `LineHeight` |
| Several styles in one text | `RichText = true` and tags such as `<b>` |
Opacity and transparency are opposites: 80% opacity is a transparency of 0.2. That is the mistake everybody makes once.
`TextSize` is about the height of a line, not Figma's font size, so the same number looks a bit smaller in Studio. Begin with Figma's size times 1.15 and compare by eye.
Pick fonts that exist on both sides before you design. Roblox has many families from Google Fonts, such as Montserrat, Fredoka One and Bangers. You see the list when you click `FontFace` in Studio.
```figma
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end
local WHITE, BOLD = Color3.new(1, 1, 1), Enum.Font.GothamBold

make("ScreenGui", { Name = "Reward", Parent = playerGui }, {
	make("Frame", { Name = "Card", AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(460, 520), BackgroundColor3 = WHITE }, {
		make("UICorner", { CornerRadius = UDim.new(0, 32) }),
		make("UIGradient", { Color = ColorSequence.new(Color3.fromHex("8D6BFF"), Color3.fromHex("35248C")), Rotation = 90 }),
		make("UIStroke", { Color = Color3.fromHex("C9B8FF"), Thickness = 4 }),
		make("UIShadow", { Offset = UDim2.fromOffset(0, 16), BlurRadius = UDim.new(0, 40), Transparency = 0.5 }),
		make("Frame", { Name = "Glow", AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 40), Size = UDim2.fromOffset(200, 200), BackgroundColor3 = WHITE, BackgroundTransparency = 0.85 }, { make("UICorner", { CornerRadius = UDim.new(0.5, 0) }) }),
		make("ImageLabel", { Name = "Gem", Image = "rbxassetid://1004", BackgroundTransparency = 1, AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 72), Size = UDim2.fromOffset(136, 136), Rotation = -8 }),
		make("TextLabel", { Name = "Title", Text = "Day 7 reward", TextSize = 44, Font = BOLD, TextColor3 = WHITE, BackgroundTransparency = 1, Position = UDim2.fromOffset(0, 262), Size = UDim2.new(1, 0, 0, 56) }),
		make("TextLabel", { Name = "Sub", Text = "Come back tomorrow for more", TextSize = 24, Font = Enum.Font.Gotham, TextColor3 = Color3.fromHex("D9CEFF"), BackgroundTransparency = 1, Position = UDim2.fromOffset(0, 320), Size = UDim2.new(1, 0, 0, 32) }),
		make("TextButton", { Name = "Claim", Text = "Claim", TextSize = 34, Font = BOLD, TextColor3 = Color3.fromHex("3B2A00"), BackgroundColor3 = Color3.fromHex("FFD45E"), AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -36), Size = UDim2.fromOffset(300, 76) }, { make("UICorner", { CornerRadius = UDim.new(0.5, 0) }) }),
	}),
})
```
! Layer blur, background blur and blend modes have no property in Roblox UI. Bake them into the picture you export, or leave them out.
? In Figma a panel has a black fill with 60% opacity. What do you write in Studio?
- `BackgroundTransparency = 0.6`
+ `BackgroundTransparency = 0.4`
- `BackgroundColor3 = Color3.new(0.6, 0.6, 0.6)`
= Transparency is 1 minus opacity.
> Write `fill(frame, hex, opacity)`: Figma's colour and opacity in percent go into the frame.
```start
local frame = Instance.new("Frame")

local function fill(target, hex, opacity)
	target.BackgroundTransparency = opacity
end

fill(frame, "8D6BFF", 80)
```
```check
fill(frame, "8D6BFF", 80)
assert(frame.BackgroundColor3 == Color3.fromHex("8D6BFF"), "The colour is not 8D6BFF.")
assert(math.abs(frame.BackgroundTransparency - 0.2) < 0.001, "80% opacity should be a transparency of 0.2.")
fill(frame, "000000", 0)
assert(frame.BackgroundTransparency == 1, "0% opacity should be a transparency of 1.")
```
```answer
local frame = Instance.new("Frame")

local function fill(target, hex, opacity)
	target.BackgroundColor3 = Color3.fromHex(hex)
	target.BackgroundTransparency = 1 - opacity / 100
end

fill(frame, "8D6BFF", 80)
```
~ 1 - opacity / 100, and Color3.fromHex for the colour.

## fig-export | Export and upload pictures | What to export, at which size, and how it gets an id
Export as **little** as possible. Panels, buttons, bars and text are better built in Studio: they stay sharp, change colour, can be translated and cost no download. Export icons, illustrations, textures and fancy frames.
1. Select the icon's frame (not only the shape in it), so that all icons have the same size and margin, for example 64 by 64.
2. In the right sidebar at the very bottom, press **+** next to Export. Choose **PNG** and **2x**. 2x is enough for sharp icons on phones with many pixels.
3. Leave "Ignore overlapping layers" on, so nothing behind the icon ends up in the picture.
4. Want to tint an icon in the game? Make it plain **white**. `ImageColor3` multiplies, so white can become any colour.
5. With all icons set up, press **Ctrl Shift E**. The window lists everything on the page that has an export setting. Export it into one folder.
6. In Studio open **Asset Manager** (Window menu or Home tab), press the import button and choose all files at once. For a group game, import into the group, or the pictures won't load there.
7. The pictures go through moderation first. Until they are approved, they stay empty for others.
8. Copy the asset ids into one module. Never write ids all over your scripts.
```lua
-- FILE: Icons (ModuleScript)
-- Every picture of the game in one place
return table.freeze({
	Coin = "rbxassetid://1002",
	Sword = "rbxassetid://1003",
	Gem = "rbxassetid://1004",
	Heart = "rbxassetid://1005",
})

-- FILE: Show (LocalScript)
local Icons = require(game:GetService("ReplicatedStorage").Icons)
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local x = 0
for name, id in Icons do
	local icon = Instance.new("ImageLabel")
	icon.Name = name
	icon.Image = id
	icon.BackgroundTransparency = 1
	icon.Size = UDim2.fromOffset(120, 120)
	icon.Position = UDim2.fromOffset(60 + x * 150, 60)
	icon.Parent = gui
	x += 1
end

gui.Parent = playerGui
```
| What | Size in the game | Export |
| Small icon | 32 to 64 | 2x, so 64 to 128 |
| Item picture on a card | 120 to 200 | 256 to 400 |
| Full background | whole screen | about 1920 wide, as few of them as you can |
| Picture that is stretched | any | Small, with 9-slice: next lesson |
Many small icons can share one picture, a sheet. `ImageRectOffset` and `ImageRectSize` choose the part. One download then brings all of them.
Pixel art: export at 1x and set `ResampleMode` to `Pixelated`.
! Dark edges around icons come from invisible pixels, which turn black on upload and bleed in when the picture is scaled. Export close to the size you show, or use a tool that fixes the edges of transparent PNGs.
? Which of these should you export as a picture?
- The Buy button with its text
- The dark panel with round corners
+ The painted treasure chest
= The button and the panel are a few properties in Studio. A drawing isn't.
> All icons are in one sheet with 4 columns of 128 pixels. Write `cell(i)`: it returns the `ImageRectOffset` (a Vector2) of icon number `i`, counting from 1, row by row.
```start
local SIZE, COLUMNS = 128, 4

local function cell(i)
	return Vector2.new(i * SIZE, 0)
end

print(cell(1), cell(6))
```
```check
assert(cell(1) == Vector2.new(0, 0), "Icon 1 is at 0, 0.")
assert(cell(4) == Vector2.new(384, 0), "Icon 4 is the last one of the first row.")
assert(cell(5) == Vector2.new(0, 128), "Icon 5 begins the second row.")
assert(cell(11) == Vector2.new(256, 256), "Icon 11 is the third one in the third row.")
```
```answer
local SIZE, COLUMNS = 128, 4

local function cell(i)
	local n = i - 1
	return Vector2.new(n % COLUMNS * SIZE, n // COLUMNS * SIZE)
end

print(cell(1), cell(6))
```
~ Count from 0 first: n = i - 1. The column is n % 4, the row is n // 4.

## fig-slice | Frames that stretch: 9-slice | One small picture for every panel size
A decorated frame with fancy corners gets ugly when it is stretched. With **9-slice** the picture is cut into nine parts: the four corners keep their size, the edges stretch in one direction, the middle in both.
On the left stretched, on the right sliced. Same picture, 64 by 64.
```lua
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local function panel(x, sliced)
	local p = Instance.new("ImageLabel")
	p.Name = if sliced then "Sliced" else "Stretched"
	p.Image = "rbxassetid://1001"
	p.BackgroundTransparency = 1
	p.Position = UDim2.fromOffset(x, 80)
	p.Size = UDim2.fromOffset(500, 260)
	if sliced then
		p.ScaleType = Enum.ScaleType.Slice
		p.SliceCenter = Rect.new(24, 24, 40, 40)
	end
	p.Parent = gui
end

panel(60, false)
panel(640, true)
gui.Parent = playerGui
```
How to make one in Figma:
1. Draw the frame as small as it can be: both corners plus a few pixels between them. 64 by 64 is often enough.
2. The part between the corners must be plain in the direction it stretches: no pattern, no diagonal gradient.
3. Export it at 2x, as PNG, and upload it.
4. In Studio set `ScaleType` to `Slice`. Click `SliceCenter`, then the three dots: the 9-Slice Editor opens, and you drag the red lines to the inner edge of the corners.
5. You exported at 2x? Set `SliceScale` to 0.5, and the corners are as big as in your design.
`SliceCenter` is the rectangle of the **middle** part, in pixels of the uploaded picture: left, top, right, bottom. With corners of 24 in a picture of 64 it is `Rect.new(24, 24, 40, 40)`.
! The numbers in the editor are distances from each edge, but `SliceCenter` counts everything from the top left. That is why the right side says 24 in one and 40 in the other.
? A picture is 128 by 128 and its corners are 48. What is SliceCenter?
- `Rect.new(48, 48, 48, 48)`
+ `Rect.new(48, 48, 80, 80)`
- `Rect.new(0, 0, 48, 48)`
= The middle begins at 48 and ends at 128 - 48 = 80.
> Write `slice(image, size, corner, scale)`: it sets ScaleType, SliceCenter and SliceScale for a square picture of `size` pixels with corners of `corner`.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local frame = Instance.new("ImageLabel")
frame.Image = "rbxassetid://1001"
frame.BackgroundTransparency = 1
frame.Position = UDim2.fromOffset(60, 60)
frame.Size = UDim2.fromOffset(600, 200)
frame.Parent = gui
gui.Parent = playerGui

local function slice(image, size, corner, scale)
	image.SliceScale = scale
end

slice(frame, 64, 24, 1)
```
```check
slice(frame, 128, 48, 0.5)
assert(frame.ScaleType == Enum.ScaleType.Slice, "ScaleType is not Slice.")
assert(frame.SliceCenter == Rect.new(48, 48, 80, 80), "For 128 and 48 the centre should be 48, 48, 80, 80. It is " .. tostring(frame.SliceCenter))
assert(frame.SliceScale == 0.5, "SliceScale should be 0.5.")
slice(frame, 64, 24, 1)
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local frame = Instance.new("ImageLabel")
frame.Image = "rbxassetid://1001"
frame.BackgroundTransparency = 1
frame.Position = UDim2.fromOffset(60, 60)
frame.Size = UDim2.fromOffset(600, 200)
frame.Parent = gui
gui.Parent = playerGui

local function slice(image, size, corner, scale)
	image.ScaleType = Enum.ScaleType.Slice
	image.SliceCenter = Rect.new(corner, corner, size - corner, size - corner)
	image.SliceScale = scale
end

slice(frame, 64, 24, 1)
```
~ The far edge of the centre is size - corner.

## fig-build | Build a whole shop | From the finished design to a working window
Everything together. This is the finished design. Look into its layers first, and only then at the script below: the script is nothing but these values, written down.
```figma
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end
local Theme = { Panel = Color3.fromHex("1D2440"), Card = Color3.fromHex("33406E"), Buy = Color3.fromHex("2F9E5B"), Gold = Color3.fromHex("FFD45E"), Text = Color3.new(1, 1, 1), Bold = Enum.Font.GothamBold }
local ITEMS = { { name = "Sword", price = 100, image = "rbxassetid://1003" }, { name = "Shield", price = 80, image = "rbxassetid://1006" }, { name = "Heart", price = 45, image = "rbxassetid://1005" }, { name = "Gem", price = 300, image = "rbxassetid://1004" } }

local cards = {
	make("UIGridLayout", { CellSize = UDim2.fromOffset(196, 252), CellPadding = UDim2.fromOffset(16, 16), SortOrder = Enum.SortOrder.LayoutOrder }),
}
for i, item in ITEMS do
	table.insert(cards, make("Frame", { Name = item.name, LayoutOrder = i, BackgroundColor3 = Theme.Card }, {
		make("UICorner", { CornerRadius = UDim.new(0, 18) }),
		make("ImageLabel", { Name = "Icon", Image = item.image, BackgroundTransparency = 1, AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 18), Size = UDim2.fromOffset(100, 100) }),
		make("TextLabel", { Name = "Title", Text = item.name, TextSize = 28, Font = Theme.Bold, TextColor3 = Theme.Text, BackgroundTransparency = 1, Position = UDim2.fromOffset(0, 130), Size = UDim2.new(1, 0, 0, 36) }),
		make("TextButton", { Name = "Buy", Text = tostring(item.price), TextSize = 28, Font = Theme.Bold, TextColor3 = Theme.Text, BackgroundColor3 = Theme.Buy, AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -16), Size = UDim2.new(1, -32, 0, 52) }, { make("UICorner", { CornerRadius = UDim.new(0, 12) }) }),
	}))
end

make("ScreenGui", { Name = "Shop", Parent = playerGui }, {
	make("Frame", { Name = "Window", AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(892, 420), BackgroundColor3 = Theme.Panel }, {
		make("UICorner", { CornerRadius = UDim.new(0, 28) }),
		make("UIStroke", { Color = Color3.fromHex("8FB4FF"), Thickness = 3 }),
		make("UIShadow", { Offset = UDim2.fromOffset(0, 14), BlurRadius = UDim.new(0, 40), Transparency = 0.5 }),
		make("TextLabel", { Name = "Title", Text = "Shop", TextSize = 48, Font = Theme.Bold, TextColor3 = Theme.Text, TextXAlignment = Enum.TextXAlignment.Left, BackgroundTransparency = 1, Position = UDim2.fromOffset(32, 26), Size = UDim2.fromOffset(300, 60) }),
		make("TextLabel", { Name = "Coins", Text = "250", TextSize = 36, Font = Theme.Bold, TextColor3 = Theme.Gold, TextXAlignment = Enum.TextXAlignment.Right, BackgroundTransparency = 1, AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -32, 0, 26), Size = UDim2.fromOffset(200, 60) }),
		make("Frame", { Name = "Cards", BackgroundTransparency = 1, Position = UDim2.fromOffset(30, 118), Size = UDim2.new(1, -60, 1, -148) }, cards),
	}),
})
```
Work in this order, and check on Computer and Phone after each step:
1. The tree: every frame with its name, position and size. No looks yet, only grey boxes.
2. Layouts and padding, so the boxes arrange themselves.
3. Looks: colours from the theme, corners, strokes, shadow, text.
4. Pictures, with the ids from your Icons module.
5. One `UIScale` for the whole window.
6. Behaviour: open and close, buttons, and the server that decides.
The finished shop, with a server that knows the prices. Buy something.
```lua
-- FILE: ShopServer (Script)
local Players = game:GetService("Players")
local PRICES = { Sword = 100, Shield = 80, Heart = 45, Gem = 300 }
local coins = {}
local buy = Instance.new("RemoteFunction")
buy.Name = "Buy"
buy.OnServerInvoke = function(player, name)
	local have = coins[player] or 250
	local price = typeof(name) == "string" and PRICES[name]
	if not price or have < price then
		return false, have
	end
	coins[player] = have - price
	return true, coins[player]
end
buy.Parent = game:GetService("ReplicatedStorage")
Players.PlayerRemoving:Connect(function(player)
	coins[player] = nil
end)

-- FILE: ShopScreen (LocalScript)
local buy = game:GetService("ReplicatedStorage"):WaitForChild("Buy")
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local function make(class, props, children)
	local x = Instance.new(class)
	for key, value in props do
		x[key] = value
	end
	for _, child in children or {} do
		child.Parent = x
	end
	return x
end
local Theme = { Panel = Color3.fromHex("1D2440"), Card = Color3.fromHex("33406E"), Buy = Color3.fromHex("2F9E5B"), No = Color3.fromHex("B23A48"), Gold = Color3.fromHex("FFD45E"), Text = Color3.new(1, 1, 1), Bold = Enum.Font.GothamBold }
local ITEMS = { { "Sword", 100, 1003 }, { "Shield", 80, 1006 }, { "Heart", 45, 1005 }, { "Gem", 300, 1004 } }

local coins = make("TextLabel", { Name = "Coins", Text = "250", TextSize = 36, Font = Theme.Bold, TextColor3 = Theme.Gold, TextXAlignment = Enum.TextXAlignment.Right, BackgroundTransparency = 1, AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -32, 0, 26), Size = UDim2.fromOffset(200, 60) })

local function card(order, name, price, picture)
	local button = make("TextButton", { Name = "Buy", Text = tostring(price), TextSize = 28, Font = Theme.Bold, TextColor3 = Theme.Text, BackgroundColor3 = Theme.Buy, AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -16), Size = UDim2.new(1, -32, 0, 52) }, { make("UICorner", { CornerRadius = UDim.new(0, 12) }) })
	local busy = false
	button.Activated:Connect(function()
		if busy then
			return
		end
		busy = true
		local ok, left = buy:InvokeServer(name)
		coins.Text = tostring(left)
		button.Text = if ok then "Bought" else "Too expensive"
		button.TextSize = if ok then 28 else 20
		button.BackgroundColor3 = if ok then Theme.Buy else Theme.No
		task.wait(0.9)
		button.Text, button.TextSize, button.BackgroundColor3 = tostring(price), 28, Theme.Buy
		busy = false
	end)
	return make("Frame", { Name = name, LayoutOrder = order, BackgroundColor3 = Theme.Card }, {
		make("UICorner", { CornerRadius = UDim.new(0, 18) }),
		make("ImageLabel", { Image = `rbxassetid://{picture}`, BackgroundTransparency = 1, AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 18), Size = UDim2.fromOffset(100, 100) }),
		make("TextLabel", { Text = name, TextSize = 28, Font = Theme.Bold, TextColor3 = Theme.Text, BackgroundTransparency = 1, Position = UDim2.fromOffset(0, 130), Size = UDim2.new(1, 0, 0, 36) }),
		button,
	})
end

local cards = { make("UIGridLayout", { CellSize = UDim2.fromOffset(196, 252), CellPadding = UDim2.fromOffset(16, 16), SortOrder = Enum.SortOrder.LayoutOrder }) }
for i, item in ITEMS do
	table.insert(cards, card(i, item[1], item[2], item[3]))
end

local scale = make("UIScale", {})
local gui = make("ScreenGui", { Name = "Shop", ResetOnSpawn = false, Parent = playerGui }, {
	make("Frame", { Name = "Window", AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5), Size = UDim2.fromOffset(892, 420), BackgroundColor3 = Theme.Panel }, {
		scale, coins,
		make("UICorner", { CornerRadius = UDim.new(0, 28) }),
		make("UIStroke", { Color = Color3.fromHex("8FB4FF"), Thickness = 3 }),
		make("UIShadow", { Offset = UDim2.fromOffset(0, 14), BlurRadius = UDim.new(0, 40), Transparency = 0.5 }),
		make("TextLabel", { Text = "Shop", TextSize = 48, Font = Theme.Bold, TextColor3 = Theme.Text, TextXAlignment = Enum.TextXAlignment.Left, BackgroundTransparency = 1, Position = UDim2.fromOffset(32, 26), Size = UDim2.fromOffset(300, 60) }),
		make("Frame", { Name = "Cards", BackgroundTransparency = 1, Position = UDim2.fromOffset(30, 118), Size = UDim2.new(1, -60, 1, -148) }, cards),
	}),
})

while true do
	scale.Scale = math.clamp(math.min(gui.AbsoluteSize.X / 1000, gui.AbsoluteSize.Y / 560), 0.5, 1.4)
	task.wait(0.2)
end
```
There are community plugins that bring a Figma frame into Studio as Instances. They are listed under Resources. They save typing, but you still have to check anchors, scale and layouts yourself, and that is what these lessons are for.
! Before you install any plugin, look at who made it, what permissions it asks for and what others say in its DevForum thread. A plugin can change every script in your place.
? You have the design. What do you build first?
- The colours and shadows
+ Grey boxes with the right names, sizes and layouts
- The buying script
= If the boxes hold on every screen, the looks are quick. Looks on a broken layout are made twice.
> Build the header of the shop in `window` (892 by 420). `Title`: X 32, Y 26, W 300, H 60, constraints Left and Top. `Coins`: X 660, Y 26, W 200, H 60, constraints Right and Top. Both are TextLabels.
```start
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local window = Instance.new("Frame")
window.AnchorPoint = Vector2.new(0.5, 0.5)
window.Position = UDim2.fromScale(0.5, 0.5)
window.Size = UDim2.fromOffset(892, 420)
window.Parent = gui
gui.Parent = playerGui

local title = Instance.new("TextLabel")
title.Name = "Title"
title.Text = "Shop"
title.Parent = window
```
```check
local t, c = window:FindFirstChild("Title"), window:FindFirstChild("Coins")
assert(t and c and c:IsA("TextLabel"), "Title and Coins should both be TextLabels in the window.")
local function at(x)
	return x.AbsolutePosition - window.AbsolutePosition
end
assert(at(t) == Vector2.new(32, 26) and t.AbsoluteSize == Vector2.new(300, 60), "Title is not at 32, 26 with a size of 300 by 60.")
assert(at(c) == Vector2.new(660, 26) and c.AbsoluteSize == Vector2.new(200, 60), "Coins is not at 660, 26 with a size of 200 by 60.")
window.Size = UDim2.fromOffset(1000, 420)
assert(at(c).X == 768, "When the window gets wider, Coins has to keep its distance to the right edge.")
assert(at(t).X == 32, "When the window gets wider, Title has to stay on the left.")
window.Size = UDim2.fromOffset(892, 420)
```
```answer
local playerGui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
local gui = Instance.new("ScreenGui")

local window = Instance.new("Frame")
window.AnchorPoint = Vector2.new(0.5, 0.5)
window.Position = UDim2.fromScale(0.5, 0.5)
window.Size = UDim2.fromOffset(892, 420)
window.Parent = gui
gui.Parent = playerGui

local title = Instance.new("TextLabel")
title.Name = "Title"
title.Text = "Shop"
title.Position = UDim2.fromOffset(32, 26)
title.Size = UDim2.fromOffset(300, 60)
title.Parent = window

local coins = Instance.new("TextLabel")
coins.Name = "Coins"
coins.Text = "250"
coins.AnchorPoint = Vector2.new(1, 0)
coins.Position = UDim2.new(1, -32, 0, 26)
coins.Size = UDim2.fromOffset(200, 60)
coins.Parent = window
```
~ 892 - 660 - 200 = 32: that is the distance of Coins to the right edge.
