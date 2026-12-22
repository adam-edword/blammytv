# BlammyTV: Changelog

What's new in the BlammyTV desktop app, newest first.

## 1.2.25: Stream, Discover and Go To fixes

- **A title with no name no longer blanks the app.** One bad entry from an
  addon could do it on every launch.
- **Rows stay when an addon has a bad minute.** A row that fails to load keeps
  its last titles, and the app asks again a minute later instead of thirty.
- **Discover stops hammering a source that's down.** It waits five seconds and
  asks again when you scroll.
- **A search that fails says so** instead of "no results", and isn't
  remembered.
- **Go To opens saved Jellyfin and playlist titles** from the right place.
- **Finishing something in the pop-out marks it watched.**
- Two addon catalogs with the same name inside (one for movies, one for
  shows) are two rows on Home.
- Going back from a film you started playing returns to where you were on the
  page.

## 1.2.24: Sports fixes

- **Sports shows every game on your day, wherever you are.** Outside US
  Eastern time, evening and early morning games were going missing.
- **A game that runs past midnight stays on the board** and finishes as
  Final.
- **Next games for your favorite teams are back.** ESPN stopped answering the
  way the app asked.
- **Darts results show again**, and a day that was still being typed in
  updates when the rest arrives.
- A golf tournament stays up on its last day once it's over.
- **Classic: you can add a league to Favorites** with the star on its row.
- Fluent game cards say "Usually found on" when the channel is a guess, as the
  other themes do.
- A Stalker channel that won't open from a game tells you.

## 1.2.23: Trakt and sync fixes

- **Trakt shows all your history again.** Trakt now sends 100 titles at a
  time and leaves the episodes out unless asked, so checkmarks past the first
  100 went missing and episodes lost theirs. The first sync after this update
  reads everything once.
- **A big Trakt Watchlist syncs whole**, not just its first 100 titles.
- **Importing a settings file no longer touches your Trakt Watchlist.** An
  older file could remove titles from Trakt itself.
- **Your place is kept when a service goes down mid-film.** AIOStreams,
  Jellyfin or Trakt could move you back to the last spot they heard.
- **A card you clear from Continue Watching stays cleared**, and comes back
  if you watch more of it on another device.
- Signing in to a different Trakt account no longer sends it the last
  account's history.
- Signing out of MyAnimeList during a sync no longer brings its checkmarks
  back.

## 1.2.22: Recording fixes

- **A channel that goes off air no longer fills your drive.** Some providers
  mark a stream as finished, and the app recorded it again from the start,
  over and over.
- **A recording recovers from a stall on a one-stream line.** The app held
  on to the dead connection, so your provider refused the new one.
- **Scheduled recordings keep trying for two minutes** if the provider
  refuses or doesn't answer at the start. Back-to-back programmes on a
  one-stream line need this.
- Finishing one recording no longer takes the last of the drive from another
  that is still running.
- A stream that drops in its first few seconds gets the full two minutes to
  come back.

## 1.2.21: Live TV fixes

- **A playlist that stops working says so.** After opening from saved
  channels, an expired account or a provider that was down looked fine, and
  "Guide Still Downloading" could stay up.
- **Adult channels stay hidden** when a provider sends a broken category
  list. The app keeps the last good channels and says why.
- **A Stalker channel that won't open tells you**, and clicking it again
  tries again.
- **Big playlists get two minutes to download** instead of 30 seconds.
- A Stalker portal that fails partway through loading is left alone instead
  of being asked for everything else.
- A channel that is in two folders no longer breaks the mini-guide or
  Multi-View search.

## 1.2.20: Player fixes

- **Retry works on a dead live channel.** When a stream had ended or never
  opened, Retry and the automatic reconnect did nothing until you left the
  channel and came back.
- **Jellyfin subtitles no longer freeze the player** while your server is
  slow to send them.
- **Recording what's on screen keeps working after a long session.** It
  stopped after about a hundred channel changes until a restart.
- **A dead link stays inside the app.** If yt-dlp was installed on your PC,
  a link that didn't open was handed to it, login included.

## 1.2.19: The buffering icon goes away once playback is back

- **The buffering icon no longer stays over a film or show that has
  started playing again.** Once the picture is moving, it goes.

## 1.2.18: Fixes from a code review

- **Open in VLC is safer.** VLC no longer plays a list of files a stream
  link hands back, which a bad link could use to get your Windows sign-in
  sent to someone else's server. VLC also stops keeping your provider's
  links, which carry your login, in its Recent list.
- **A finished Jellyfin episode stays finished** if your server was
  restarting at the moment it ended. The app tells it again at the next
  sync.
- **A cleared Continue Watching card stays cleared** when AIOStreams,
  Jellyfin or Trakt didn't answer at the time.
- **A playlist that answers with no channels keeps its last ones**, so a
  bad minute on your provider no longer empties your Multi-View.
- **Stalker recordings get a fresh link** when they reconnect, so a long
  recording doesn't stop when the first link expires.
- **Huge guides no longer freeze the app** for about a second on every
  refresh and launch. Stalker portals that load a page at a time load
  faster and no longer drop channels past the 2,800th in a category.
- **Sports dates are in English** like the rest of the app, whatever your
  Windows language.

## 1.2.17: Darts in Sports

- **Follow PDC darts in Sports.** Search Darts or PDC in the Leagues list.
  Each day of a tournament is one card, and opening it lists the day's
  matches with their session times and, once played, the score in each set.
- Scores come in after a match finishes, not during it. The day shows In
  Session while a session is on.
- Surnames like "van Duijvenbode" and "de Minaur" stay whole on match cards,
  in tennis too.

## 1.2.16: Bubbles with depth

- **Frutiger Aero's bubbles sit at three distances.** The far ones are
  small, faint and out of focus and rise slowly. The near ones are big and
  sharp and rise faster, so they drift past each other.

## 1.2.15: Themes in groups

- **Settings → Appearance → Theme** sorts its cards into three groups:
  Colors, Colors and Effects and Redesigns. A redesign changes the app's
  shapes and layout too, as Fluent and Classic do.

## 1.2.14: A calmer night sky in Frutiger Aero

- **Frutiger Aero, Dark:** the thin lines across the sky are gone. They cut
  through the Guide's rows.

## 1.2.13: Frutiger Aero

- **A new theme: Frutiger Aero**, in Settings → Appearance → Theme. Glass
  you can see through, glossy buttons, a sky behind everything and bubbles
  drifting up it. Light is a blue sky over green hills and Dark is an
  aurora over the sea.
- It's loud on purpose. Some small print is harder to read than in the
  other themes.

## 1.2.12: Small print that reads a little easier

- **Fluent:** programme times in the Guide and the quality badge on a
  source are a step stronger. In Light, the beaten team's code on a final
  score is darker.
- **Every theme:** the mini-guide's "22 min left" line is brighter again.

## 1.2.11: Continue Watching moves on when you finish elsewhere

- **Finish an episode on another device and its Continue Watching card
  moves to the next one.** When AIOStreams or your Jellyfin says the
  episode you stopped part way through here is watched, the card becomes
  the next episode from its start. With nothing next, or for a film, the
  card leaves. An episode you're still part way through there stays put.
- **Fluent:** the Guide's Record button has its padding and fill back. The
  word sat against the button's right edge.

## 1.2.10: Fluent in Light, and both Windows themes easier to read

- **Fluent has a Light face.** Set Appearance to Light or Match Windows and
  Fluent follows, with Windows 11's light Mica behind the window. Dark and
  Light each keep their own accent colour.
- **Onboarding, What's New and the startup screen are the same in every
  theme.** Classic and Fluent repainted parts of them, down to a grey button
  with white words on Classic's "Follow What You Watch" step.
- **The player's controls stay light on dark** in Classic and in Fluent
  Light, where some were dark on video: the theater, the mini player, the
  mini-guide and Multi-View's tiles.
- **Classic:** Settings opens under the toolbar and its tabs are the dialog's
  own small type; the theme cards show their previews; Add to Library is a
  button with a menu of your lists; a button waiting for "Click Again to
  Confirm" is bold with a dotted box; the Guide's star is an icon, not a
  button; the game theater's channels are a Windows list; a poster with no
  art shows its letter dark enough to read.
- **Fluent:** in a narrow window the Guide's folders fold away behind a
  Folders button; a button that deletes looks like any other until it's
  armed, then turns red; counts, times and key hints are a step brighter in
  Dark and darker in Light; Cached reads on its green.
- **Every theme:** the mini-guide's "22 min left" line is a little brighter,
  and in Light the team codes on a game card are darker.

## 1.2.9: Classic's theater fits, Fluent's buttons look like Windows'

- **Classic:** in a wide window, the theater player no longer runs over the
  toolbar and past its own controls. It's the largest picture that fits.
- **Fluent:** buttons have Windows 11's faint edges and are at least 120px
  wide, and text boxes have Windows 11's underline.

## 1.2.8: Accent colours show again

- In Classic and Fluent, Settings → Appearance's accent swatches showed no
  colour, and in Fluent the theme cards lost their previews. Both are back.

## 1.2.7: Classic and Fluent, consistent everywhere

- **The BlammyTV logo** is the real one in every theme. Classic and Fluent
  drew a square in its place.
- **Classic:** the toolbar shows which page you're on; the player's text
  reads on video; Multi-View's bar sits under the toolbar; the Go To box's
  close button works; the address names the open film or Settings page.
  Settings holds one size on every tab, with group boxes, a scrollbar and
  Windows 2000 buttons, fields and combo boxes. In the Guide and Sports
  trees, clicking a folder selects it and the +/− box opens it. Every
  dialog has the same title bar.
- **Fluent:** every Settings page uses the same cards, buttons and
  headings; Multi-View has Windows 11 controls; the pane folds to icons in
  a narrow window; page titles line up on every page; menus are Windows 11
  menus.

## 1.2.6: Classic, and Fluent as a real Windows 11 app

- **Classic**, a new theme in Settings → Appearance: BlammyTV as a Windows
  2000 app. A toolbar of icon buttons, an address bar and a status bar;
  grey bevels and Tahoma; the Guide as a folders tree beside the grid,
  Sports with LED scoreboards, films and series as Details lists, Discover
  as Thumbnails, Ctrl+K as a Go To box and Settings as Display Properties.
- **Fluent** now looks like a Windows 11 app: a title bar with the search
  (it's Ctrl+K), a navigation pane that folds to a rail, Settings laid out
  like Windows Settings, and Live TV and Sports with a folders or leagues
  column beside the page.
- Switching themes on the Guide no longer blanks the screen.

## 1.2.5: Away team first

- **Sports cards list the visiting team first** in football, basketball,
  baseball and hockey, so a card reads "Miami at Notre Dame" top to bottom.
  Soccer and the rest keep the home side first, as they're listed.

## 1.2.4: More room for the mini-guide

- **Opening the mini-guide folds Live TV's sidebar**, and closing it opens
  the sidebar again. A sidebar you folded yourself stays folded.

## 1.2.3: The mini-guide

- **Change channel without leaving the player.** On live TV in theater or
  full screen, G (or the new Mini-Guide button) opens the Guide's channels
  as a strip along the bottom or a list down the left, with what's on now
  and next. The arrows browse, Enter watches, Esc closes.
- **Page Up and Page Down** change channel straight away and show the strip
  for a moment. ↑ and ↓ stay volume.

## 1.2.2: Fluent, and Velvet and Lagoon in full

- **Fluent**, a new theme in Settings → Appearance: Windows 11's Mica behind
  the app, Segoe UI Variable and Fluent's focus ring. On Windows 10 it's a
  solid dark grey.
- **Velvet** gets Bodoni headings, Figtree text, film grain, darkened picture
  corners and a footlight under the Stream hero.
- **Lagoon** gets see-through menus, dialogs and header, and Stream's hero
  art lights the page.
- No theme changes a corner or a shape.

## 1.2.1: Ctrl+K in onboarding

- **Onboarding** has a step for Ctrl+K before Done: two keycaps that press
  when you do, and three examples (a channel, a film and a setting).

## 1.2.0: Home and recording (2026-10-30)

This one runs the installer. There's no 1.1: Home and recording would each
have been one, and they land together.

### Home

- **Click the logo for Home**: one page of Continue Watching, Up Next, your
  catalogs, On Now, Recent Channels, Today's Games, Recordings, Saved lists
  and Trakt's Trending and Popular.
- **Settings → Home** puts the rows in your order, renames them and switches
  them off, with a picture of each. **Import Layout** takes a layout exported
  from Strand.
- **Today's Games** has a sport menu beside its title.
- **Startup Tab** can open the app on Home.

### Record Live TV

- **Record what you're watching** or right-click a programme in the Guide to
  record it later. Cancel it the same way.
- **Pause and rewind live TV** for hours. LIVE jumps back to now.
- **Recordings play from Library and Live TV** and can be saved smaller.
  Pick where they go in Settings → Playback → Recordings Folder.

### Also New

- **Pop out films and shows in VLC** from Settings → Playback. Your place
  still syncs to Continue Watching and Trakt.
- **Themes**: Prism, Velvet and Lagoon in Settings → Appearance → Theme.
- **Genres in Discover open as rows**: what's popular, then the mixes your
  catalogs hold.
- **Ctrl+K finds films and shows** and can send a search to Discover.
- **What's New** shows after an update like this one, and Settings → App
  opens it any time.

### Fixes

- Alt no longer freezes the app or mutes it.
- Go Live after a stalled channel reloads once, then jumps to live.
- The nav centres its rows with or without a TV playlist.

The 1.0.1 to 1.0.49 entries below are the builds that became 1.2.0.

## 1.0.49: Prism's now-line shows its colours (unreleased)

- **The Guide's now-line in Prism** shows the whole rainbow down the
  window instead of only red. The colours stay put as you scroll the list.

## 1.0.48: Pick a sport on Today's Games (unreleased)

- **Today's Games has a sport menu beside its title** on Home: All Sports,
  or a sport you follow that has games today, with how many. Your pick
  stays. On a day your sport has no games the row shows everything.
- **This replaces 1.0.47's row per sport.** Add Row → Sports offers Today's
  Games again.

## 1.0.47: One games row per sport, and Home fixes (unreleased)

- **Add Row → Sports** offers a row for each sport you follow, like
  Basketball Today, beside Today's Games.
- **Startup Tab can open on Home** with only a TV playlist.
- **Settings → Home lists a new source's rows** right away, and dragging a
  row keeps the others in their places.
- **Removing or adding a row** keeps your place for the keyboard.
- **Recordings can be added back** with no playlist.
- **Importing a Strand layout twice** no longer doubles its watchlist.
- **A Trakt row picks up a new Titles per Row** on your next visit.

## 1.0.46: What's New, and the docs for 1.2 (unreleased)

- **The first launch after an update shows What's New.** The boot plays,
  then the logo rises to the top and the new release's highlights fill in
  below. Click or press any key to skip straight to it.
- **See Full Changelog** lists every release. **Settings → App → What's
  New** opens it any time.
- **Ctrl+K** finds What's New by "changelog" or "release notes".
- The docs have new Home and Recording pages, and Appearance, Stream and
  Live TV cover themes, pop-out, genre rows and Ctrl+K.

## 1.0.45: Fixes from the 1.2 review (unreleased)

- **A programme can't be recorded twice.** Right-clicking one that's
  scheduled or already recording offers Cancel Recording or shows
  Recording, even in the minute before it starts or after the guide moves
  its time.
- **Recordings play from Live TV with no playlist**, or while the channels
  are still loading.
- **The VLC note doesn't come back** when you play the same title again.
- **Switching genres in Discover** stops the old genre's searches.
- **Replaying onboarding** saves your accent to the theme you're using, and
  Prism doesn't get one.
- **Velvet and Lagoon's focus ring and selection** follow the accent you
  pick.
- **Settings → Appearance notices** when Match Windows switches to Light.

## 1.0.44: Ctrl+K search fixes (unreleased)

- **A search that can't reach your sources says so** instead of "Nothing
  matches that."
- **Reopening Ctrl+K** no longer flashes the last search's answer.
- **Titles in your lists** show their saved mark in the search results too.

## 1.0.43: Find films and shows from Ctrl+K (unreleased)

- **Type a title into Ctrl+K** and it searches the way Discover does. Up to
  five results show under More Films and Series, below anything else that
  matched.
- **"Searching…"** shows while the search runs.
- **The last line is always Search Discover for what you typed.**

## 1.0.42: Both nav rows centred, with or without TV (unreleased)

- **Discover's search row centres under the tabs** when you have a TV
  playlist, instead of sitting at the left. The logo stays in the middle.

## 1.0.41: The tabs centre over Discover's search (unreleased)

- **With no TV playlist**, the tabs now sit centred over Discover's search
  row, instead of at its left with a gap on the right.

## 1.0.40: A picture of each Home row (unreleased)

- **Settings → Home shows a small picture of each row** beside its name:
  wide cards for Continue Watching, posters for a catalog, channel tiles
  for On Now, and so on. A row that's switched off shows its picture
  dimmed.

## 1.0.39: Saved's list menu, and MPV (unreleased)

- **Add Row → Saved** shows its list of Library lists in full, instead of
  cut off at the menu's edge.
- **Pop Out Films and Shows In** offers MPV and VLC. MPV is the app's own
  player, as before.

## 1.0.38: Saved and Trakt rows on Home, and Strand import (unreleased)

- **Settings → Home → Add Row** now offers Saved (any Library list) and
  Trakt's Trending and Popular movies and shows.
- **Import Layout** takes a layout exported from Strand: paste it, and its
  rows join yours in Strand's order. A row Home can't fill yet shows as
  Needs a Source.
- **A playlist-only Home** shows the playlist's Movies and Shows folders,
  as Stream does, instead of "Nothing on Home".
- **Renaming Up Next** no longer gives both Next Up rows the same name:
  Jellyfin's adds "on Jellyfin".
- **Back from a title found with Ctrl+K on Home** returns to Home.
- **Home with only live rows** says it's loading until they answer.

## 1.0.37: Themes (unreleased)

- **Settings → Appearance → Theme:** Default, Prism, Velvet and Lagoon.
- **Prism** makes the app look like onboarding: true black, white type,
  faint dots behind everything, and a soft light that follows your mouse
  between the cards. The rainbow shows in the Guide's now-line, the
  player's progress bar and the shelf's glow.
- **Velvet** (oxblood and brass) and **Lagoon** (deep teal and aqua) each
  keep their own accent colour, and remember your pick.
- **Themes are dark only.** In Light, the app keeps its own look.

## 1.0.36: Fixes for VLC and Home's live rows (unreleased)

- **Starting another episode while VLC plays** no longer has VLC's spot
  written over it in Continue Watching.
- **Popping out to VLC past 80%** no longer tells Trakt about the same
  watch twice.
- **Switching on a Home live row** shows your current channels, not the
  ones from before a playlist change.
- **The Recordings row works with no playlist**, since recordings are
  files on your PC.

## 1.0.35: Live TV on Home (unreleased)

- **Four new Home rows:** On Now (your starred channels with what's on and
  a progress bar), Recent Channels, Today's Games (for the leagues and
  teams you follow) and Recordings.
- **Settings → Home → Add Row** adds them, and the x takes one off.
- **On Now and Today's Games show up once on their own** when you have a
  playlist. Take one off and it stays off.
- **A click on a channel** opens it in the Guide's player, a game opens in
  the Sports theater, and a recording plays.

## 1.0.34: Fixes from the code review (unreleased)

- **Go Live after a stalled channel reloads once, then seeks** like it
  should, instead of reloading on every press.
- **Record on a programme that's on can't start it twice** if you click it
  again while the first is starting. The menu reads Recording meanwhile.
- **Flipping tabs while a genre loads** no longer brings you back to an
  empty genre page.
- **A genre's later titles rank by the same rule as its first.**
- **See All moves keyboard focus** to the page's Back button, and Back
  returns it to See All.
- **VLC gets 45 seconds to start**, not 20, so a slow first launch is still
  followed.
- **Cancelling a scheduled recording that can't be saved** says so and keeps
  it, instead of quietly coming back at the next launch.

## 1.0.33: Pop out films and shows in VLC (unreleased)

- **Settings → Playback → Pop Out Films and Shows In** picks BlammyTV or
  VLC. With VLC, Pop Out closes the player and VLC carries on from your
  position.
- **VLC's position comes back** to Continue Watching, Trakt, AIOStreams and
  Jellyfin, and a title counts as watched at the same 90% line.
- **No VLC on the PC:** the player keeps playing, and a note offers
  Download VLC. Live TV always pops out in BlammyTV.

## 1.0.32: Genre rows tuned on a real library (unreleased)

- **A title that leads with the genre ranks first.** Forrest Gump and Ted
  Lasso now sit above Pulp Fiction on Comedy.
- **Each title is in one mix row**, so anime stays in Anime Comedy instead
  of filling every row, and Romantic Comedy holds romcoms.
- **Format tags like Reality or Talk Show don't make rows.**

## 1.0.31: Genres as rows (unreleased)

- **Picking a genre in Discover opens rows**: Popular (from TMDB, when the
  app has its key), Just the genre, its Series, then the mixes your
  catalogs hold, like Romantic Comedy or Action Comedy.
- **Titles that aren't the genre are left out**, and the rest are ranked by
  how much of the title is the genre, then by how popular it looks.
- **See All** on a row opens it as a grid; See All at the foot opens the
  whole genre.

## 1.0.30: Start On keeps Stream for a new Xtream playlist (unreleased)

- **Picking Stream with only an Xtream playlist opens on Stream again**, not
  Live TV. Start On treated a playlist whose movies hadn't been read yet as
  having none (1.0.28).

## 1.0.29: A look inside Discover's genre grids (unreleased)

- **Nothing changes on screen.** For the genre rows to come (plan 034),
  `copy(btvGenreGrid())` in the console copies what the Discover grid on
  screen is made of: each card's catalog and place in it, its genres and
  rating.

## 1.0.28: Home first in Settings; Start On only where you have a source (unreleased)

- **Home is the first page in Settings.**
- **Start On offers only places you can use**: Live TV once you have a
  playlist, and Home, Stream and Discover once you have something to stream.
  Onboarding skips the question when there's only one place to go.
- **The logo is always in the nav.** Without a playlist it sits at the left
  end, so Home is always a click away.

## 1.0.27: Alt no longer freezes the app (unreleased)

- **Pressing Alt on its own no longer freezes the page.** Windows put the
  window into its keyboard menu mode, which held the mouse until you
  clicked or pressed Alt again, and cut the sound while it lasted. Alt+F4
  and Alt+Space work as before.

## 1.0.26: Home, behind the logo (unreleased)

- **Click the logo in the middle of the nav for Home**: the carousel,
  Continue Watching, Up Next and your catalog rows, in the order you set.
  The logo glows softly while you're there, and no tab is lit.
- **Settings → Home** (a new page): drag rows into order, rename them, or
  switch them off. Home changes behind Settings as you go.
- **Start On can be Home.** Live TV stays the default.
- **Stream's own page is unchanged.**

## 1.0.25: The shelf a touch smaller (unreleased)

- **The shelf carousel is 5% smaller than in 1.0.23**: the focused card is
  1050 x 591 on a wide window.

## 1.0.24: Fixes from a review of everything since 1.0 (unreleased)

- **A finished Smaller Files shrink is kept** when the recording is open
  somewhere, and swapped in later, not encoded all over again.
- **Quitting BlammyTV stops** a recording that's still being finished or
  shrunk; it picks up again at the next launch.
- **Closing a Guide pop-out no longer starts the channel over a recording**
  you had opened in the meantime.
- **Importing settings with no playlists clears** what the old playlists
  left on disk, logins included.
- **Two programmes back to back on a one-stream line** can both be
  scheduled; the first stops at its programme's end so the second can start.

## 1.0.23: A bigger shelf (unreleased)

- **The shelf carousel is 15% bigger.** The focused card is 1104 x 621 on a
  wide window, and the posters beside it grow with it.
- **The focused card leans a touch less**, so the bigger card still stays
  clear of the posters beside it.

## 1.0.22: Record a programme from the Guide (unreleased)

- **Right-click a programme in the Guide → Record.** It records from a
  minute before it starts to a minute after it ends. One that's on now
  starts straight away.
- **Scheduled recordings survive a restart.** One whose start went by while
  BlammyTV was closed shows as Missed; it isn't started late.
- **Too many at once is said when you schedule it**, not when it fails:
  "1 other recording overlaps this one, and your line allows 1 stream at
  once."
- **Cancel Recording** in the same menu, or on the row in Recordings. A
  scheduled programme has a ring in the Guide.

## 1.0.21: Pause and rewind live TV for hours (unreleased)

- **Live TV keeps hours behind you.** A live channel buffers to disk, so you
  can pause it or rewind it for about two hours or more, not a few minutes.
- **LIVE jumps straight back** to the live edge without reloading the
  channel, when the stream has kept up. If it stalled, LIVE reloads it as
  before.
- **The buffer stops growing** at 12 GB or when the drive gets under 2 GB
  free, and is deleted when you change channel.

## 1.0.20: VLC, the native half (unreleased)

- **Nothing to see yet.** The app can now find VLC, start it on a film or an
  episode, and read back how far you've got. The setting and the button
  come with the next part.

## 1.0.19: The episode without the pipe (unreleased)

- **Continue Watching reads "Dr. STONE S3 E8"**, the episode in grey.

## 1.0.18: Ratings with a star; the episode beside the title (unreleased)

- **Ratings on cards have a star**, "★ 8.1", so they can't be read as
  something else.
- **Continue Watching puts a series' episode beside its title**,
  "Dr. STONE | S3 E8", and the line under it is the details and time left.

## 1.0.17: Smaller Files, and recordings that say what they're doing (unreleased)

- **Settings → Playback → Recording Quality**: Original Quality, or
  Smaller Files, which compresses each recording after it finishes.
- **A recording's row says what's happening to it**: Waiting to Finish,
  Finishing 40%, Waiting to Shrink, Shrinking 70%, then how much it saved.
- **Install and Restart wait** while a recording is being finished or
  shrunk, as they wait for one that's recording.

## 1.0.16: Continue Watching says which episode (unreleased)

- **A series on Continue Watching shows its episode**, "S1 · E4 · 42m
  Left".
- **Continue Watching cards no longer lift** when you point at them; they
  lean like the rest.

## 1.0.15: Stream's rows, tidier (unreleased)

- **Smaller posters on Stream's rows**, so more fit across. Library and
  Discover are unchanged.
- **A poster's rating, year and length show when you point at it** (or
  Tab to it); the title always shows. Next Up's episode line stays.
- **The page takes the shelf's colour**: the focused title's picture,
  blurred to colour, behind the top of Stream, and it changes with the
  shelf. Dark theme only for now.

## 1.0.14: Recordings saved as .mkv, and smaller if you like (unreleased)

- **A finished recording is repackaged into an .mkv**, losslessly. It seeks
  better in other players and is a little smaller. The .ts it was recorded
  to is replaced only once the .mkv plays through to the end at the same
  length; if it doesn't, the .ts stays.
- **Smaller Files** (the setting arrives with the next version): a finished
  recording can be re-encoded to HEVC, about half the size, on your GPU when
  you have one. Interlaced channels are deinterlaced on the way.
- Work goes one recording at a time, never while one is recording, and picks
  up where it left off after a restart.

## 1.0.13: Watch Now with the keyboard (unreleased)

- **Enter on the Large carousel's Watch Now** just plays, instead of also
  opening the title's page.

## 1.0.12: Pick the carousel's style (unreleased)

- **Settings → Appearance → Stream → Carousel Style**: Shelf (the new
  one) or Large (the original, with Watch Now and More Info on the card).

## 1.0.11: The shelf loads further ahead (unreleased)

- **A fast drag along Stream's shelf** no longer reaches posters that are
  still loading: the shelf now has three screens of posters ready.

## 1.0.10: A gentler lean on the shelf's big card (unreleased)

- **The focused card on Stream's shelf leans gently** and no longer
  swings over the cards beside it. Posters keep the rows' lean.

## 1.0.9: The shelf's pictures fade in (unreleased)

- **A growing card's wide picture fades in** instead of snapping on, and
  the poster over it fades out just behind it.
- **The shelf's cards sit closer together**, 16px apart like the rows.

## 1.0.8: The shelf's cards tilt (unreleased)

- **Every card on Stream's shelf leans under the pointer**, posters and
  the focused card alike, with the same gentle lean, lift and sheen as the
  rows. Only the card leans, not its glow, and nothing leans while the
  shelf slides or you drag it.

## 1.0.7: A smoother Stream shelf (unreleased)

- **Jumping several titles along works.** Clicking a poster further down,
  or dragging past a few, no longer drops the old title mid-shrink or
  slides in empty cards.
- **The poster melts into its picture** in the first moments of the grow,
  instead of sitting beside it.
- **The shelf eases in and settles**, instead of leaving at full speed.

## 1.0.6: Record live TV (unreleased)

This one needs the new build.

- **Record what you're watching.** Press Record in the player. It keeps
  recording when you change channel, go live or close the player, until
  you press Stop Recording. A dot in the Guide marks the channel.
- **Recordings** is a fourth list in the Live TV sidebar, and a section in
  Library: play one, show it in its folder, or delete it.
- **Pick where they go** in Settings → Playback → Recordings Folder.
  `Videos\BlammyTV` until you do.
- **Record says it uses a connection**, and names how many your line
  allows. On a line of one, recording the channel you're watching records
  from the picture itself, and says what that means first. Don't Show
  Again on either; Settings → Playback brings them back.
- **A recording counts against your line** in Multi-View, and the app
  won't install an update while one runs.

## 1.0.5: A new Stream hero (unreleased)

- **Stream opens on a shelf.** One title in focus at 16:9 with its logo,
  the next few as posters beside it, and its details underneath. A poster
  grows into its picture as it slides into focus. Click one, drag the
  shelf, or use the arrow keys; clicking the title in focus opens it.
- **It's smaller than the old hero**, so Continue Watching shows on the
  first screen on most windows, and the rows line up with the title in
  focus.
- **The glow behind it is tighter and brighter**, and lights every card
  near the one in focus.

## 1.0.4: Playlist links starred out (unreleased)

- **Settings → Sources stars out an M3U playlist's link**, so its user name
  and password stay off your screen.

## 1.0.2: Safer playlist reads (unreleased)

- **An M3U link that opens a web page says so.** It used to show no
  channels and no reason. A playlist that loaded before keeps its channels.
- **An Xtream account that lapses keeps its movies and shows in Stream**,
  instead of emptying your rows until the next read 12 hours later. Stream
  tries again every few minutes.
- **The guide kept on this PC is removed with the playlist it came from.**
  Switching a playlist off keeps it.

## 1.0.1: Fixes from the 1.0 review (unreleased)

- **Watch RedZone goes away as soon as you switch its playlist off** in
  Settings, instead of a moment later.
- **The movie and show lists kept on this PC no longer hold your
  password**, and a playlist you removed, or replaced with a settings
  import, has its lists cleared at the next launch.
- **Discover's search is faster** with a big provider library.

## 1.0.0: Your provider's movies and shows, and NFL RedZone (2026-10-21)

This one runs the installer, like 0.12.0.

### Your provider's movies and shows

- **An Xtream playlist's movies and shows can be rows in Stream.** Nothing
  shows until you pick the folders you want. With no other movie source,
  Stream opens on Choose Folders; with AIOStreams or Jellyfin too, it's the
  Add Rows from Your Playlist button at the bottom of Stream.
- **Settings → Sources → Live TV → Movies and Shows** changes them later:
  drag Your Rows into the order you want, add from More Folders, then Save.
  The Show in Stream and Discover switch turns a playlist's movies and shows
  off without touching its live TV.
- **Discover** gets each playlist's movies and shows, newest first, and its
  search looks through every folder, picked or not.
- **A title lists each copy your panel has**, 4K and HD, best first, and a
  show its seasons and episodes. They play straight from your provider, and
  Continue Watching keeps your place.
- The lists are kept on this PC for up to 12 hours so Stream opens fast, and
  Clear All Login Info removes them.

### Sports and Multi-View

- **Watch RedZone.** When two or more NFL games are on at once and one of
  your channels is RedZone, Sports' Today's Games has a Watch RedZone button
  and Multi-View's live scores an Add RedZone. If it picks the wrong
  channel, right-click the right one in the Guide → Use for RedZone.

### Signed

- **The installer and the app are code-signed**, so Windows names the
  publisher instead of Unknown Publisher. SmartScreen can still warn for a
  while: it learns a new publisher as people install.

### Fixes

- A tall channel logo, like the NFL's shield, shows whole in its box instead
  of losing its top and bottom.
- A title written out on the Stream hero, where there's no logo art, is
  sized to fit and sits right above its synopsis.

## 0.12.0: Sign in to AIOStreams, a day of guide, and Settings rebuilt (2026-10-15)

This one runs the installer, like 0.11.12.

### AIOStreams

- **Sign in instead of pasting a manifest.** Settings → Sources → Stream,
  and onboarding, take your AIOStreams address and a Quick Connect code you
  approve on its configure page. The sign-in is kept in Windows Credential
  Manager, and a manifest URL you'd stored is deleted. "Use a Manifest URL
  Instead" is still there.
- **Any app signed in to your AIOStreams picks up where you left off.**
  What you play, how far in and what you finish go to your AIOStreams; its
  resume points come back into Continue Watching, with Next Up and Upcoming
  rows under it. Sync Now is in Settings.
- Skip Intro uses AIOStreams' own markers where AniSkip has none.
- Next Up no longer lists an episode you're part way through: that one is
  in Continue Watching.

### Jellyfin

- **Your own Jellyfin server is a source.** Settings → Sources → Stream →
  Jellyfin signs in by user name and password or by Quick Connect. The
  sign-in is kept in Windows Credential Manager, never in a settings file,
  and Disconnect and Clear All Login Info sign this device out on the server
  too. Built against Jellyfin 12.2.
- **Its libraries are rows.** Each movie and show library is a row on the
  Stream home and a catalog in Discover, with search and genres. A title in
  both your Jellyfin and AIOStreams is two cards, and the one you click is
  where it plays.
- **A title opens with the files your server has for it,** and plays them
  direct. A subtitle file beside the video shows in the subtitle menu with
  its name and language.
- **Any app signed in to your server picks up where you left off.** Plays
  are reported to the server, its resume points join Continue Watching, what
  it says you watched ticks in the episode grid, and a Next Up row sits
  under Continue Watching.
  Clearing a card clears the server's position too. Skip Intro, Recap and
  Credits use the server's own markers.
- Watched marks from your server never go to Trakt or MyAnimeList. What you
  play from it does, like any source.

### Stream and the player

- **5.1 and 7.1 play in surround.** Every 5.1 film used to be
  squeezed to stereo. Settings → Playback → Speaker Setup picks Automatic,
  Stereo, 5.1 or 7.1, and the stats overlay (i) shows what reached your
  device.
- **New in Settings → Playback:** Autoplay Next Episode (off, 5, 10 or 20
  seconds), when the Up Next card shows, Intro, Recap, Credits and Preview
  each skipped by a button, automatically or not at all, Subtitle Size,
  and the Pop-Out Window's size and corner.
- **Subtitle delay.** z and x nudge subtitles a tenth of a second, and the
  Subtitles menu has a Delay line with Reset.
- **A dead link fails in about a second, and says why** ("The link
  answered 403 (Forbidden). Debrid links expire; try another source."),
  instead of after 40. With Switch Sources When One Fails on, the next
  source starts then.
- **The next episode starts sooner**: its sources are found while the
  credits roll.
- **Resume goes back to the file you were watching**, when it's still
  cached.
- **Episodes that haven't aired** show dim with their date, and Up Next
  never lands on one.
- An empty source list says why, when AIOStreams said.
- **A PC with no Vulkan loader can play** (some VMs and basic display
  drivers couldn't start the player at all), and a player that can't start
  says so instead of blaming the stream.

### Live TV

- **The guide scrolls a whole day ahead**, with Earlier, Now and Later in
  its corner.
- **The guide stops downloading again every time you open the app.** Each
  playlist reuses its guide for 12 hours, while its channels still refresh
  every launch. Settings → Sources says when guides last refreshed, with
  Refresh Now.
- **Fix a channel's guide by hand:** right-click a channel → Fix Guide…,
  and pick its listings.
- **A playlist can have an extra guide and its own User-Agent**, under
  Settings → Sources → the playlist → Advanced. The extra guide fills in
  the channels the provider's left empty.
- The folded sidebar is a rail of icons, and channel logos sit on a plate
  that matches the theme instead of a white square.

### Multi-View

- **Sound on PCs where 0.11.12 had none.** A tile plays its own sound until
  the app's copy has some, and takes it again if it goes quiet.

### Settings

- **Five pages**: Sources, Playback, Appearance, Accounts and App, in a rail
  down the left of a wider card in the middle of the window.
- **Ctrl+K finds any setting.** Type "subtitle" and Settings opens on that
  row.
- **Settings → App** lists every keyboard shortcut, shows what's new in a
  waiting update, and says which mpv, FFmpeg and Vulkan your install runs.
- **The app keeps a log**, and Copy Diagnostics puts the versions and its
  last lines on your clipboard for a bug report. Web addresses are cut to
  the site's name, and passwords and tokens stay out.
- **Export and Import Settings.** Your playlists and passwords go in only if
  you tick the box that says so, and your favorites, recents, guide fixes
  and Multi-View grid go with them, since they point at your playlists'
  channels. A file without playlists leaves yours as they are.
- Escape on a language picker closes Settings.

### Around the app

- Pressing the tab you're already on takes it home: Stream, Discover and
  Library.
- Settings → App → About says mpv and FFmpeg are free software under the
  GNU GPL, and links their licenses and source. The installer carries the
  same notice and the license text.
- Continue Watching cards tilt and catch the light like the other cards.
- Windows' sound settings list the player as "BlammyTV Player".
- Every label in the app is Title Case now, and Settings' notes are
  rewritten to be read aloud. Eight settings were renamed, and their old
  names still find them in Ctrl+K: Auto Source Failover is Switch Sources
  When One Fails, Audio Channels is Speaker Setup, Pop-out is Pop-Out
  Window, Accent is Accent Color, Hero Slider Sources is Carousel Catalogs,
  Player Overlay is Info While Playing, Catalog Row Size is Titles per Row
  and Replay Onboarding is Replay Setup.

## 0.11.12: Multi-view on Discord, and a round of fixes (2026-10-03)

Multi-view's sound reaches a Discord stream, and the fixes from a fresh
look over all of 0.11.0. A full update, like 0.11.0: parts of it are in
the app itself, so it installs.

### Multi-view

- **Its sound reaches Discord.** Share the BlammyTV window with sound and
  your viewers hear Multi-view, as they already heard Live TV, Stream and
  Sports. It now plays from the app itself; in Windows' volume mixer it
  sits under BlammyTV, not Microsoft Edge WebView2.
- **Two lines, each with its own room.** When one line is full, a channel
  from it asks which of that line's tiles to replace (the others can't be
  picked), and the picker marks it "Replaces a tile". The other line's
  channels just add. An M3U beside a one-stream line no longer hides Add.
- **Fill with live games** skips a game that's already on through another
  feed.
- **A tile from a playlist you deleted or switched off** goes once the
  channels load, instead of holding a place.
- **`.m3u8` tiles keep playing** past a few hours, and more of them play
  at all.
- Holding M, G, S or F toggles once, and one league's failed score update
  keeps its last scores.

### Stream

- **Retry never starts an uncached source by itself.** With nothing
  cached, it opens the Sources list over the player and plays what you
  pick, from where you were. Picking the source that died tries it again.
- **Continue Watching on a finished episode plays the next one**, across a
  season too.
- **Eight more of Settings' languages find their audio and subtitle
  tracks**: Polish, Turkish, Swedish, Indonesian, Czech, Greek, Dutch and
  Romanian (which used to pick Russian).
- **Long series keep all their checkmarks**, past 600 episodes.
- Leaving a rewatch in its first seconds no longer tells Trakt you watched
  it again, and a watch Trakt refuses for a moment stays queued.
- Kitsu anime get exact Skip Intro times, a MyAnimeList tick survives the
  mapping data not loading, and a Ctrl+K pick while a title loads opens
  what you picked.

### Live TV

- **A playlist that fails on a refresh keeps its channels**, and still says
  it failed.
- **Hiding a folder keeps the guide** instead of blanking it until the
  guide downloads again.
- A playlist change made on Sports or Multi-view takes effect there.
- Stalker's Unhide list shows the folders' names, not numbers.

### Sports

- **Another league's team channel never leads a game.** A hidden "NFL
  Teams: FOX Cardinals" station could lead a Cardinals baseball game, and
  autoplay tuned it.
- Finished games and two-hour doubleheaders no longer split a network's
  chance.
- **"Usually found on" plays in the theater too**, where it used to say no
  broadcast was listed.

### Around the app

- **One copy of the app.** Opening it again brings the open window forward,
  so a second copy can't sign Trakt out or roll back an update.
- Going fullscreen fixes itself if the picture stays at the window's old
  size.
- **Light mode:** film and series pages read properly, and so do
  Multi-view's channel names, the highlighted row in menus, and the
  theater's corners.
- The player's keys leave the stream alone while Settings is open.
- Onboarding no longer adds the same playlist twice.
- Restart and Install wait for a popped-out live channel too.
- Pop out keeps your audio track and speed.
- The header search shows a focus ring, and a new AIOStreams setup no
  longer empties the Stream hero.

### Safer

- The player only opens web links. A network path handed to it could have
  sent your Windows login to another machine.
- Clear All Login Info can't be undone by a save that was already on its
  way.
- Login details never reach the app's log, and a download is capped at
  512 MB.
- An update that was rolled back isn't downloaded again on every launch.

## 0.11.0: Trakt, MyAnimeList, and the player (2026-10-02)

Connect Trakt and MyAnimeList, a new look for the player, and a long round
of fixes. This one is a full update, like 0.10.0: parts of it are in the
app itself, not only its screens, so it installs rather than arriving in
the background.

### Trakt

- **Connect in Settings → General → Accounts.** The app shows a code; Open
  Trakt takes you to the page to enter it. Nothing talks to Trakt until
  you do.
- **What you watch here goes to Trakt.** Playing, paused and finished,
  films and episodes. Past 80% it counts as watched, on Trakt and here.
  Close the app at the credits and the watch still counts.
- **What you watched elsewhere comes in.** Episodes you watched on another
  app tick here, and where you paused something elsewhere joins Continue
  Watching.
- **Your Trakt Watchlist is a list in your Library**, kept in step both
  ways within seconds.
- **A film's page says when you watched it**, "Watched Sep 12".
- Clearing a Continue Watching card clears it on Trakt too. Disconnect
  signs you out on Trakt, and Clear All Login Info includes it.

### MyAnimeList

- **Connect under Trakt**, in your browser.
- **An anime episode you finish here moves your MAL count up to it**:
  watching, or completed at the last episode. An anime film you finish
  marks it completed. It never lowers a count you set on MAL.
- **Your MAL counts tick episodes here.**
- Offline, or MAL busy? It waits and sends at the next sync. Disconnect
  forgets the counts here; your list on MAL isn't touched.

### The player

- **A new look.** The controls sit in two capsules, like the nav bar, with
  Play as the white circle.
- **A tooltip on every button**, and every tooltip in the app is the app's
  own now, not the browser's.
- **Loading a film or episode shows its art**, blurred, with its logo and
  a bar that moves as it finds a source, opens the stream and buffers.
- **Live channels open with subtitles off**, in Live TV and the Sports
  theater. The player's subtitle menu still turns them on, and a popped-out
  channel keeps whatever you had. Films and shows are unchanged.
- A show's logo on its page lines up with the title under it.

### Sports

- **A channel's number is the chance it's showing the game.** A network
  with several games at once (four CBS games at noon) splits that chance,
  so its channel folds under "Less likely" instead of claiming all four. A
  team's own station and a game's own feed don't split.
- **The theater's channels are quieter.** A channel that's surely the
  game shows no score, and the guesses fold under a "Less likely" line
  with their number.
- **A game's channel list folds to its heading** in the theater, so
  the other games' scores below it come up; the channel playing stays in
  view, and the list stays folded until you open it.
- **Sports finds the right channel more often:** CBS Sports Network and
  FOX Sports 1 under the names ESPN uses, no college town mistaken for a
  team's channel, and MLB Network no longer offered beside a game's own
  feeds. A team's own station comes first, even from a folder you hid in
  the Guide.

### Around the app

- **Search, Settings and the clock sit on the nav bar's line**, and with
  no Live TV source the nav bar sits in the middle.
- **Ctrl+K is simpler to read**, one line per result, and Multi-view's
  picker matches it, live games included.
- **A title's sources are easier to scan**: bigger text, the quality and
  the play arrow centred on each row, and half stars drawn properly.
- **UI Scale is gone** from Settings → Customize. If you'd set it, the app
  opens at its normal size.
- **Light mode is back**, in Settings → Customize → Appearance: Dark,
  Light, or Match Windows, which follows Windows as it changes. Its page is
  a light grey with white cards on it. Dark stays the default, and if you
  picked light in 0.9, it's back on.
- **Menus, Ctrl+K and tooltips are glass again**, and Settings is a
  thicker glass that stays easy to read over bright art. Turn off
  Transparency effects in Windows and they all go solid.
- **Every time on screen follows your 12h or 24h setting**, the player's
  and Sports' included.
- **Multi-view:** drag the live scores row with the mouse, channels with
  MP3 audio play, and the bar fits the smallest window.
- **Multi-view plays `.m3u8` channels through the app's own connection**,
  as it has `.ts` since 0.9, so a provider that redirects them or leaves
  out the browser's permission header no longer stops them.

### Fixed

- **The Guide going black on some folders.** A provider that lists a
  channel in two categories could crash it.
- **Clear All Login Info clears everything.** A playlist and its password
  could come back, and the guide's saved copy stayed.
- **Escape closes Settings after tabbing through it.** It used to miss
  every time; now it's rare, when a key lands in the few milliseconds
  after a tooltip closes.
- **Golf dates and episode air dates** no longer show a day early west of
  US Eastern.
- **A failed guide refresh keeps the guide you had**, `.xml.gz` guides
  load, and odd programme times are read instead of dropped.
- **Sports:** a game's card opens once the game is near, "Show more"
  can't add another filter's days, and the board can't get stuck loading.
- **Onboarding** opens on the tab you picked, and Enter during a check no
  longer skips a step.
- **Multi-view:** holding Delete closes one tile, not the grid; a tile
  from a playlist that failed to load plays from the saved one or says
  why.
- **Editing a Stalker playlist's portal or MAC** takes effect at once.
- **An update never restarts the app over something playing**, Multi-view
  included, and a full update shows ahead of a smaller waiting one.
- **The Guide scrolls lighter**: a third of the layout work each time the
  rows move, and opening from the saved guide skips a pass over every
  programme.
- **Discover, Stream's rows and Sports open faster**: a card waits until
  you point at it to measure itself for its tilt.
- Smaller: Ctrl+K's channel search keeps working past half an hour, the
  mini player's Retry stays mini, Continue Watching keeps its wide art,
  dragging the accent colour saves once, and the Guide only takes back a
  pop-out it opened.

### Safer updates

- A version that has started fine before gets a second chance if one
  launch fails (a power cut, closing it in the first second), instead of
  being rolled back.
- Updates only move forward, to exactly the files they're signed for.

## 0.10.14: Multi-view's look everywhere, and live scores (2026-09-26)

An update to the app's screens, like 0.10.3: it downloads by itself and
applies the next time you open BlammyTV.

### Multi-view's look, on every tab

- **One set of controls.** Settings' tabs, the Guide's and Sports' mode
  switches, a show's seasons and a tournament's draws are one control now,
  Multi-view's, with a pill that slides to the one you pick. Buttons, key
  hints and the LIVE mark are drawn one way everywhere too.
- **Search everything with Ctrl+K.** From any tab: your channels and
  what's on later, films and series, and places in the app, like
  Settings → Customize. The round button beside Settings opens it too.
  Ctrl+K used to jump to Discover's search; `/` and Ctrl+F still do.
- **A title's sources, grouped.** Cached first, then Other sources, then
  Not cached, each with its count. One list on a film's page and in the
  player's Sources panel: ↑ and ↓ move, Enter plays.
- **Continue Watching and episodes are tiles.** Every picture 16:9 with
  its progress under it, and the episode up next ringed.
- **Empty and error screens say it one way:** what happened, why, and a
  way on.
- **One focus ring.** Tab shows Multi-view's ring on every button, row
  and tile.
- **The header steps back over a theater.** In the Guide's and Sports'
  theaters it dims after two seconds at rest, as Multi-view's does, and
  comes back with the pointer, a key or the wheel.
- **A long show's seasons scroll.** The season bar keeps its height and
  scrolls sideways, with the mouse wheel too.
- **Fixed:** Ctrl+K no longer pauses what's playing, and the Library's
  history no longer stacks cards over each other.

### Live scores, and the rest

- **Live scores in Multi-view.** Press S, or the new button on the bar,
  for a row of live scores under your channels, the same cards as the
  Sports theater's. Click a game one of your channels carries and pick its
  feed; a game already on the grid is ringed. The filter at the start of
  the row picks which sports and leagues it shows. Off until you turn it
  on, and remembered.
- **No more freeze while the guide loads.** A big guide (100MB and up)
  froze the whole app for a few seconds while it was read, every time it
  refreshed: after opening the app, and on whatever tab you were on. It's
  read in the background now.
- **A single bad character no longer empties the guide.** A stray `&` in
  one programme's title used to throw the whole guide away.
- **Settings is back on Multi-view**, in the top right like every other
  tab.
- **Check for updates says when one is waiting.** Settings → General could
  say "You're up to date" over an update that had already downloaded.
- Smaller Multi-view fixes: resizing Focus no longer draws a line across
  the picture, and in a narrow window the bar fits between the nav and
  Settings.

## 0.10.3: Pick the feed (2026-09-26)

Three fixes to 0.10.0. They arrive as an update to the app's screens, so
there's no installer: it downloads by itself and applies the next time you
open BlammyTV.

- **A live game in Multi-view asks which feed.** Adding a game took its
  best-guess channel, with no way to pick another, and the guess was
  sometimes wrong. Choosing a game now lists every channel of yours that
  carries it, the best match first, and you pick. To change a game's feed
  once it's playing, press R on its tile, choose the game, and pick
  another. Fill with live games still takes each game's best match.
- **Multi-view's volume matches the main player's.** A tile played far
  louder than the main player at the same setting, too loud even at the
  bottom of the slider. It follows the main player's curve now, so the
  same position sounds the same in both. Your saved Multi-view volume will
  sound quieter the first time: turn it up once.
- **REC is in Discover.** Type a few words, "space horror" or "heist",
  and it picks one title for you from your own sources. It needed a TMDB
  key that the app gave you no way to set, so 0.10.0 hid it. The app
  brings its own now.

## 0.10.0: Multi-view (2026-09-26)

Up to four live channels at once, on a tab of their own. The whole app has a
new look too, and there's a round of fixes under both.

Coming from 0.9.0, a few things moved or went, themes among them: see
"Changed, or gone" below.

### What Multi-view is

A tab between Guide and Sports that plays up to four live channels side by
side. It's built for a day of games: three tiles, four hours, and the sound
on whichever one matters right now.

- **Up to four channels, one screen.** Press A, or the add button, and
  search for a channel. The grid follows what you add, two to four tiles,
  every picture 16:9, and it's there again the next time you open the tab.
- **Grid or Focus.** Grid gives every tile the same size. Focus makes the
  tile with the sound the big one, with the rest beside it. Drag the seam
  between them to size it (`[` and `]` nudge it, `\` or a double-click puts
  it back), and it's remembered for each number of tiles. G switches.
- **The sound goes where you click.** One tile plays sound at a time.
  Click a tile to move it there, or press 1 to 4, or ← and →. The bar has
  volume and mute, and so do M, ↑ and ↓, and the wheel over that tile.
- **Fill with live games.** One row in the picker fills the free tiles with
  what's on now, your teams first. A game's tile carries its score and
  clock, and goes back to plain channel once the game is long over.
- **It knows your line's limit.** Most providers cap how many streams you
  can have open at once, and every tile is one. The meter shows how much
  of your line is in use, the picker won't take you past it, and adding to
  a full line asks which tile to replace.
- **Tiles look after themselves.** A tile that loses its stream reconnects
  on its own, waiting for a free slot on your line first. One that can't
  play says why and lets go of its connection. A playlist refresh that
  fails no longer costs you the grid.
- **HEVC channels play.** The app's web player can't decode HEVC without a
  Windows Store add-on, so the app converts those channels to H.264 as they
  play, with a copy of ffmpeg it now ships with, on your graphics card
  where it can. HDR channels keep the colours the Guide gives them. That's
  why this installer is bigger. They take a moment longer to start, and
  some audio formats can come up silent in a tile.
- **Ways in and out.** Right-click a channel in the Guide, or press Watch
  in multi-view in the player or the Sports theater, and it joins the grid
  you left, with the sound. Enter fills the window with one tile, F is
  full screen, and Watch in player hands a tile back to the main player
  with all its controls.
- **By keyboard, and to a screen reader.** The tab works from the
  keyboard, focus comes back to where you were when the picker closes,
  and a screen reader hears what the meter and each button are. With
  reduced motion on, nothing zooms, here or anywhere else in the app.

### A new look

- **One nav, in a glass capsule.** Guide, Multi-view and Sports on the
  left of the mark; Stream, Discover and Library on the right. "Home" is
  Stream now. Switching tabs fades the new screen in instead of cutting.
- **The whole app is restyled.** A new typeface (Geist), a neutral palette
  with your accent on top, tighter corners, and labels in sentence case
  rather than capitals. Controls you reach by keyboard show a focus ring,
  text fields included, and the ones that only showed on hover (the
  Guide's star, a row's arrows) show on keyboard focus too.
- **Settings has its own round button** in the header.

### Changed, or gone

- **Themes are gone for now.** The theme packs and the Themes panel are
  out while themes are rebuilt with new looks. If you picked one in 0.9.0,
  you're back on the default.
- **Your accent is in Settings → Customize → Interface → Accent**, with
  presets, a custom colour and an eyedropper. The default is now neutral
  rather than red (red is still a preset), and a colour picked in 0.9.0
  needs picking again. Onboarding's "Make it yours" step has the same
  picker.
- **Dark only, for now.** Light mode is coming back with a proper pass;
  several of its screens had broken. Your choice is kept for when it does.
- **Corner Style and the Profile button are gone.**
- **Search lives in Discover.** It's in Discover's own row, with Any,
  Movies and Series beside it. `/`, Ctrl+K or Ctrl+F jumps there from any
  tab when nothing is playing.
- **Sports' "Coming up" section is gone.** Its games sit under their own
  day.

### Sports

- **The theater's side column is the width you drag it to.** Grab the
  grip on its edge, or use ← and → on it. Double-click puts it back.
- **More of your channels get found**, each fix checked against real
  channel names:
  - ABC's East and West feeds count as ABC.
  - A club's own network counts for that club's games: "Texas Rangers
    Sports Network" for a Rangers game.
  - "MSG2" finds "MSG 2".
  - Channels that are only placeholders ("Netflix Premiere info", a radio
    station) are no longer offered as guesses.
  - A listing that just says "Sportsnet" no longer offers other sports
    networks, CBS Sports Network among them, as guesses.
- **A wrong channel can be marked.** Right-click a row in the theater's
  channel list and mark it wrong for that game. It's how the next round of
  pairing fixes gets its evidence.
- **The board opens on five days** and "Show more days" pages forward.
  "Show earlier days" at the top goes back a day at a time, up to three.
  Every card says which day it's on.
- **"Hide finished"** on the Today's Games row, off by default.
- **College has a Confs tab** in the sidebar, with a Ranked filter, when
  college is on your board.
- **The theater has a Back button**, and its channel column folds to a
  strip.

### Discover

- **Search finds more.** It also asks Cinemeta, so it finds titles that
  aren't in your lists yet, and it ignores case, spacing, punctuation and
  accents.
- **Back from a title in one of your Library lists goes back to that
  list**, not to Library's front page.
- **Long episode titles wrap** instead of being cut off.
- **Add to Library's menu** takes arrow keys and typing, and follows its
  button when you scroll.

### Stream

- **The hero opens finished.** It could open on a catalog preview: a
  stretched poster under the title in plain type. It now waits (four
  seconds at most) for the picks' full art and shows only those that have
  it. The art and the posters fade in as they load, and a logo that fails
  shows the title instead of a broken image.

### Settings

- **Language pickers are searchable**: typing "es" finds Spanish.
- **Hero Slider Sources is one field** you type into.
- **Your mouse's Back button closes Settings**, and Escape in a popover
  closes only the popover.

### Fixed

- **Sports stopped tuning after half an hour.** Once your channel list was
  30 minutes old, clicking a channel in the theater, a game's autoplay and
  failover all did nothing.
- **Channel names with accents match in Sports**: "TUDN México" used to
  become "tudn m xico" and find nothing.
- **Back in the sports player left a black screen** with no controls. It
  leaves the theater now, and an invisible layer that swallowed clicks is
  gone.
- **"Play now" on the next episode did nothing for about four seconds.**
  It stops the old episode straight away.
- **Your audio and subtitle languages stick on the next episode.** The
  player could quietly refuse the track, and the app took the asking as
  done.
- **Cancel on the "finding sources" screen really cancels**, where a slow
  addon could start playing half a minute later.
- **A password with `)` or `'` in it could show up in an error message.**
  Errors are scrubbed properly now.
- **Switching to the Guide no longer freezes** for a moment.
- **Guide data matches channels whose ids differ only in case or
  spacing.**
- **Stopping a channel no longer leaves an empty layer over the Guide.**
- **The player's controls no longer squash into a narrow column** while a
  film is still opening.

## 0.9.0: Sports (2026-08-23)

Sports is finished. It first appeared in 0.8.163 while the last of it was
still being built, and this is the version that says it is done.

If you are coming from 0.8.202 you already have the hub, and the two fixes
at the bottom are what is new for you. If you are coming from further back,
here is the whole thing.

### What Sports is

A hub whose objects are **games**, not channels. It knows that Chiefs vs
Bills is a thing that exists, works out which of your own channels is
showing it, and gets you watching in one click. Finding a game used to mean
knowing which network had it, then hunting that network yourself among
~1,900 channels named things like `US| ESPN2 HD`.

- **The board.** What is on right now across the top, then a grid per day.
  Live first, because the question the screen answers is "what can I watch".
  A followed league with nothing on in the next three days shows its next
  event on its real date rather than leaving a hole, and a racing league
  shows its whole remaining season.

- **Your channels, on every card.** A game says where you can actually watch
  it, and clicking one plays it in a theater built on the same player as the
  rest of the app. Several channels is normal and good: three chances at one
  that is not buffering. In the theater they become a rail you can fail over
  down when a feed dies.

- **151 leagues.** Favourites as tiles up top, everything else in one
  searchable column grouped by sport. Search matches the sport as well as
  the league, so "hockey" finds all four hockey leagues. Follow clubs too,
  and the sidebar narrows the board to them.

- **Every sport gets the card it needs.** Two sides and a score for most;
  a race weekend's schedule folded into one card on race day; a tennis
  tournament that opens into its full day's draw with per-set scores and
  courts; a golf leaderboard with the field, the flags and the score to par.
  Formula 1 sits in the defaults and its sessions land on their real days.

- **It only claims what it knows.** A game it cannot connect to one of your
  channels says exactly that, rather than claiming it is not on. Where it
  knows a league's usual home but the schedule is silent, most of tennis and
  a lot of non-US football, it offers that and words it as the guess it is.
  A listing that names a streaming service rather than a channel says so
  instead of pretending it is something you can tune.

- **It behaves like a guest.** The schedule source is free and not ours, so
  the board caches, backs off when a request fails, and eases to a
  five-minute check while you are actually watching a game.

### Fixed

- **Popping a sports game out no longer jumps.** Send a live game to the
  floating window and it opened black, or minutes behind whatever you were
  watching. It opens where you were. Live TV and films got this in 0.8.202;
  the Sports theater was the one screen still doing it.

- **Back from an episode's sources goes to the episode list.** Resume a
  series from Continue Watching, open the source list, press Back, and you
  landed on the home rows with no way to the rest of the series. Back now
  goes to that series' episodes, whether you drilled in or dropped straight
  into the episode.

## 0.8.202: The player release (2026-08-11)

Two weeks of work on playback, most of it measured against a real stream
rather than guessed at. The short version: channels tune faster, live TV has
a proper rewind bar, and a handful of things that quietly lied have stopped.

### Improved

- **Channels switch about four tenths of a second faster.** Two delays sat in
  front of every tune and neither was doing anything for you: the app checked
  for the first frame only twice a second, so up to half a second of the black
  you saw was just waiting to notice, and a debounce meant to stop fast
  channel-flipping was charging its full delay even when you had not flipped.
- **Live TV has a real rewind bar.** The strip under a live channel used to be
  a rough guess at how close to live you were, drawn from what you had asked
  for rather than what happened. It is now the actual rewind window your
  provider is holding: drag it to go back, and it knows where the beginning
  is, so it can no longer walk somewhere the stream cannot go.
- **Rewinding on a big file no longer re-downloads.** The player kept about
  six seconds of recent video on a 4K remux, so Back 10 seconds fetched it all
  again. It now keeps enough that stepping back is instant.
- **Back 10 seconds moves exactly 10 seconds.** It used to jump to the nearest
  convenient point in the video, which on some files is nowhere near where the
  button said.
- **Resuming a film starts at your position.** It used to load the opening,
  show it, stall, and only then jump to where you were.
- **The clock ticks evenly.** The seconds digit advanced in an uneven
  stutter because the display and the underlying check ran on different
  rhythms.
- **Buffering is visible.** Skipping ahead to a part that has not downloaded
  yet froze the picture with no explanation. It says what it is doing now.
- **Holding an arrow key is much cheaper.** Every repeat used to be a separate
  round trip and a full redraw of the player controls.
- **The player is built once, not on every channel.** It used to be torn
  down and rebuilt for each stream, and the teardown blocked until the old
  stream's network threads unwound. Now it stays up and is handed the next
  stream, which is where most of the switching time went.
- **Resuming a film asks for everything at once.** The two requests a resume
  needs ran one after the other, and on a slow addon each cost one to two
  seconds. They run together now.

### Fixed

- **Switching channels no longer flashes the desktop.** For a moment between
  streams the window showed straight through to whatever was behind it.
- **A dead channel on a portal playlist now offers you Retry.** It used to
  reload itself every ten seconds forever, never showing the "isn't
  responding" card and never trying the next source.
- **Popping out keeps your volume and mute.** A muted player came back at full
  volume in the floating window.
- **Popping out a live channel opens at live**, rather than black or minutes
  behind.
- **The progress bar no longer jumps backwards after you seek.** Releasing the
  scrubber could snap it to where you came from for a moment.
- **The live indicator no longer sticks after rewinding past the buffer.** It
  would show you as behind, and stay that way until you jumped back to live.
- **Picking an audio or subtitle track shows what actually happened.** If the
  player refused the track, the tick stayed next to it anyway, and on a series
  that refusal was remembered and repeated on every later episode.
- **A source that cannot be seeked says so** instead of offering a scrubber
  that does nothing.

## 0.8.187: The player chrome stops thrashing the main thread (2026-08-09)

### Improved

- **Moving the mouse over the player costs about a sixth of what it did.**
  Tracking the pointer forced the browser to recompute layout on every single
  frame, which measured around 6% of a CPU core just for moving the mouse,
  before any video decoding. It now reads nothing at all: the answer it needed
  was already attached to the mouse event. Most noticeable on a busy machine
  or during 4K playback, where that work was competing with the picture.

## 0.8.185: The rest of the audit (2026-08-09)

### Fixed

- **Jump to live no longer leaves the play button lying.** Pausing a live
  channel and then jumping to the live edge restarted the stream but left the
  button showing Play over playing video, and the next click did nothing
  visible. The channel-recovery retry had the same problem.
- **The "none of these are on your channels" line stops appearing above a
  board where a finished game IS on your channels.**

### Security

- **The licence server's rate limit can no longer be bypassed.** It trusted
  the whole forwarded-address chain, so anyone could claim a new address per
  request and get an unlimited allowance. Nothing could be forged this way,
  but it let a stranger burn memory and CPU on the server.

## 0.8.184: Audit fixes (2026-08-09)

### Fixed

- **Clearing the Preferred Language picker now actually clears it.** Setting a
  language and then playing anything wrote that language into the player's
  older remembered-choices store, so putting the picker back to "No
  preference" changed nothing and every stream stayed forced to it. It also
  wiped whatever the player had learned from your own track picks. Both fixed;
  the setting and the learned answer are kept apart now.
- **The Sports board stops claiming a league has published nothing when it
  simply couldn't ask.** A single failed request made the empty board assert
  that a league had no fixtures at all, with no retry, for a competition with
  a full calendar still to come. It now says the schedule source didn't answer.
- **Following a single club works during its league's off-week.** The board
  skipped looking up an idle club whenever its league was also being looked
  up, which is exactly when it mattered, so the club's next fixture never
  appeared.
- **Unfollowing and re-following a club no longer blanks the board twice.**
- **One failing sport no longer discards another's results** when the board
  reaches past its window for several things at once.

## 0.8.183: Sports eases off while you watch (2026-08-09)

### Improved

- **Opening a game in the Sports theater slows the board's background
  refresh** from every 90 seconds to every 5 minutes, which is about 70% less
  work during the one thing already competing for your connection. It doesn't
  stop entirely on purpose: the theater's header reads the live board to know
  when a game goes from upcoming to live to final, and freezing it would
  leave a finished game saying "live". Closing the theater reads the board
  again straight away.

## 0.8.182: Sports says when none of it is on your channels (2026-08-09)

### New

- **The Sports board tells you once when nothing on it is on a channel you
  have.** The cards each said "Couldn't link", which is right for one game
  and unhelpful when it is true of all of them. A line above the board now
  says which problem it is: no playlist added yet, or a playlist that doesn't
  carry the networks showing today's games. The board stays put either way,
  because knowing a game is on is worth something even when you can't watch
  it here.

### Fixed

- **Reduced motion now covers the golf card, the wide race card and the
  theater's channel rail.** They were still getting the tilt library's hover
  animation. Their own border and shadow easing is kept, since the setting
  asks for less movement rather than none.

## 0.8.181: Sports asks for less (2026-08-09)

### Improved

- **The Sports board stops re-asking for schedules it just fetched**, and
  stops retrying a source that has just failed. A league that goes down now
  backs off instead of being hit every ninety seconds, and it backs off on
  its own: one struggling league no longer affects the rest of your board.
  Live scores still refresh at the same rate.

## 0.8.180: The Sports sidebar drops an unfinished tab (2026-08-09)

### Changed

- **The Sports sidebar no longer has a Channels tab.** It existed only to say
  "Not built yet", which is not something a tab should say. Leagues and Teams
  are unaffected, and nothing you follow changes. It will come back when it
  has something to list.

## 0.8.179: Favourites open faster (2026-08-09)

### Improved

- **Switching to Favorites or Recents in Live TV is quicker on a big
  playlist.** Both lists looked up every stored channel by scanning the whole
  catalog, so the cost grew with your playlist rather than with the list you
  were opening. On a 20,000-channel setup with 500 favourites that measured
  around nine times slower than it needed to be. Same channels, same order,
  less waiting.

## 0.8.178: A followed club stops disappearing (2026-08-09)

### Fixed

- **Following one club no longer shows an empty Sports board that blames the
  club.** If you followed, say, Arsenal and they were not playing for a few
  days, the board went empty and said they had "no fixtures published, not
  even further out". That was simply untrue: their league was mid-season, so
  nothing had ever gone looking for Arsenal's own next game. The board now
  reaches forward for an idle club the way it already did for a whole league,
  and their next fixture appears with its real date.
- **The empty board stopped overstating what it checked.** A followed league
  is asked an open-ended "when are you next on", so an empty one really has
  published nothing. A club is asked about the coming fortnight. The message
  now says which of those it means instead of claiming the stronger one for
  both.

## 0.8.177: Pick your language once (2026-08-09)

### New

- **A preferred language for movies and shows.** Settings → Customize → Stream
  now has **Preferred Language**, with separate pickers for audio and
  subtitles. Every stream tries to load them, so a fresh install can be set to
  Japanese audio and English subs without touching a track menu.

  The player already remembered languages, but only by watching what you
  picked, which meant it did nothing until you had already picked something,
  and one click on one show quietly changed the default for every other show.
  What you set here is not overwritten that way.

  A track you choose by hand on a particular show still wins for that show,
  and anything a stream doesn't carry is left alone rather than forced.

## 0.8.175: The player stops rebuilding itself (2026-08-08)

### Improved

- **Changing channel is faster.** The video player used to be torn down and
  rebuilt from scratch every single time you switched, and the teardown
  blocked the app while it waited for the old stream's network threads to
  finish. Now one player is built when the app starts and simply told what to
  play next.
- Switching no longer flashes the desktop for a moment between channels.
- The connection count in the sidebar updates when a stream actually stops,
  instead of showing a stale number for up to a minute.

### Fixed

- Resuming something from Continue Watching asks for the artwork and the
  sources at the same time rather than one after the other, which removes a
  wait of a second or more when the title is not already on screen.
- Playback speed, audio track, subtitle track and the Settings glass effect
  no longer carry over from the last thing you watched.

## 0.8.167: The disappearing app (2026-08-08)

Some of you had BlammyTV vanish off your PC this week, mid-use. That was
Windows Defender, and it was our fault in a fixable way.

Defender's machine-learning scanner flagged the app and removed it. The
detection was a false positive, but two things about how we shipped invited
it: the program file was called `app.exe`, a generic name sitting in a
folder where unwanted software usually hides, and our installer carries no
code-signing certificate. This release renames the program to
`BlammyTV.exe`. The certificate is being sorted out separately.

**If your copy disappeared:** open Windows Security, go to Protection
history, find the BlammyTV entry, choose Actions, and pick Restore. Then
install this version over the top.

### Fixed

- The app is now `BlammyTV.exe` instead of `app.exe`, which is a large part
  of why Defender took an interest in it.
- **Sources** on a Continue Watching card takes you to the source list. On
  the Stream tab it did nothing at all for anything not in the currently
  loaded rows — which is most of what you have been watching. On the Library
  tab it quietly did the same thing as clicking the card. Both now open the
  sources.
- Dragging the playback scrubber is smoother. It was re-measuring the bar on
  every single mouse movement, which is roughly a third of the work it was
  doing.

### New

- Clicking a Continue Watching card's **title** opens its source list too.
  The artwork plays it, the words tell you where it is coming from.

## 0.8.163: Sports (2026-08-05)

A whole new half of Live TV. Sports is a hub whose objects are **games**,
not channels — it knows that Chiefs vs Bills is a thing that exists, works
out which of your own channels is showing it, and gets you watching in one
click.

That was the gap this app had. Finding a game used to mean knowing which
network had it, then hunting that network yourself among ~1,900 channels
named things like `US| ESPN2 HD`.

### New

- **A Sports tab in Live TV.** What is on right now across the top, then a
  grid per day for the next three days. Live first, because the question
  the screen answers is "what can I watch".

- **Your channels, on the card.** Every game says where you can actually
  watch it — "Live on 3 channels" — and clicking one plays it in a theater
  built on the same player the rest of the app uses. Several channels is
  normal and good: three chances at one that is not buffering.

- **151 leagues.** A picker with your favourites as tiles up top and
  everything else in one searchable column, grouped by sport. Search
  matches the sport as well as the league, so "hockey" finds all four
  hockey leagues.

- **Every sport gets the card it needs.** Two sides and a score for most of
  them; a race weekend's schedule; a tennis tournament that opens into its
  full day's draw with per-set scores and courts; and a golf leaderboard
  with the field, the flags and the score to par.

- **Racing is a league like any other.** Formula 1 sits in the defaults,
  sessions land on their real days, and a race weekend three weeks out
  shows as one schedule card rather than five loose sessions.

- **The board reaches past its own window.** Follow only F1 in August and
  the board used to be empty for eighteen days. Now a followed league with
  nothing in the next three days shows its next event on its real date, and
  a racing league shows its whole remaining season.

### Improved

- **Light mode.** The sports cards are themed rather than dark cards on a
  white page, and a pass over the whole feature lifted the small text that
  the theme change had left too faint to read.

- **The app says only what it knows.** A game we cannot connect to one of
  your channels says so plainly rather than claiming it is not on. Where we
  know a league's usual home but the schedule says nothing — most of
  tennis, and a lot of non-US football — the card offers that instead, and
  words it as the guess it is.

### Fixed

- A credential leak, a content-security policy, two Windows-only defects
  and a handful of races found by a fresh-eyes review.
- The first launch no longer waits on the guide before showing the catalog.
- Mouse back and Escape work on the sports screens, and Escape no longer
  closes the screen behind an open Settings.
- **Hovering a row stops working after you alt-tab away mid-click.** Every
  row in the app had this: Stream home, Continue Watching, Discover's genre
  rail. Releasing the mouse outside the window left the row believing a drag
  was still in progress, which switched off hovering until some later drag
  ended cleanly.
- **The floating player window has working keys.** It shipped with none at
  all, mpv's own included. 9 and 0 move the volume, m mutes, space pauses,
  arrows seek.
- **The app stops sending you to a Settings tab that does not exist.** Ten
  places said "Settings → AIOStreams" or "Settings → Playlists"; both live
  under General → Sources. One of them was the first sentence a new user
  reads, so the first instruction the app gave was one nobody could follow.
- **Hiding a folder is no longer permanent on M3U and Stalker playlists.**
  The toast promised you could unhide it in Settings and there was no unhide
  anywhere, so missing the five-second undo meant deleting and re-adding the
  playlist.
- **Small text you could not read.** Most of the minor text on the race and
  weekend cards sat under the contrast a body line needs, measured rather
  than eyeballed. Rows are also one tab stop each now instead of one per
  item, which was 42 stops on a single row.
- **The app stops re-downloading things it already has.** Leaving the Sports
  tab and coming back re-fetched a 3.5MB season calendar every time, and
  resizing the window woke every card on screen separately instead of once
  for the page.

## 0.8.0: Library (2026-07-26)

Your saved titles grow up. "My List" was one flat pile; now you can keep as
many lists as you like, and everything you have ever started has a home of
its own.

### New

- **Multiple lists.** Make a list for anything: Anime, Comfort Shows,
  Watch With Mum. The My List tab is now **Library**, laid out like
  Discover: Continue Watching along the top, your lists as poster cards
  below. Give a list its own cover image, or let it use the newest thing
  you put in it.

- **A home for your watch history.** The built-in **Library** card opens
  everything you have started, uncapped. Continue Watching on the Stream
  tab only shows a handful by design, so anything that scrolled off the end
  used to be effectively lost even though the app still remembered it.
  There is a Clear history action when you want it gone.

- **Save to any list from a title page.** The old "+ My List" button is now
  **Add to Library**: one click saves to your default list, and the chevron
  opens a picker with every list plus New list. The button tells you where
  a title already is ("In Anime", "In 2 lists").

- **Settings, rebuilt.** Two tabs instead of three, and everything filed by
  what you are actually asking:
  - **General**: where your content comes from (playlists and AIOStreams,
    now behind one Live TV / Stream switch), plus updates and onboarding.
  - **Customize**: how the app looks. Themes, interface, and per-side
    settings behind the same Live TV / Stream switch.

  Danger Zone is always the last thing in a tab now, instead of sitting
  halfway up the page next to ordinary settings.

### Improved

- **Back actually goes back.** Every screen now has real back/forward, and
  the mouse side buttons work everywhere, including the Library. Backing
  out of a title you opened from Discover returns you to Discover instead
  of dumping you on the Stream home page.

- **You keep your place.** Back restores the scroll position you left,
  Discover remembers what you were browsing when you flip away and back,
  and the Stream tab holds its position across tab switches. Going deeper
  into something still starts you at the top, as it should.

- **Per-show playback settings.** Subtitles, audio track and speed are
  remembered per show, so an anime and a Western drama stop fighting over
  one global preference. Volume stays global, because that is a property of
  your speakers, not your show.

- Settings scrolls to the edges of its card and fades under the header
  instead of being cut off mid-row.

- More Like This posters lean and glare like every other poster in the app.

- The settings glass no longer gives up for the rest of the session if you
  open Settings while a channel is still tuning.

### Under the hood

- **Groundwork for smaller updates.** Most releases change nothing native,
  yet every one costs a 35MB installer. The app can now accept a small,
  signed frontend-only update that applies on the next launch, with a
  signature check, a strict match against the version of the app it was
  built for, and an automatic rollback if a bundle fails to start. Nothing
  changes for you yet: this release is the first one that can carry it.

---

**Updating:** installs on 0.2.0 or newer update themselves on next launch.
On something older? Grab the installer from the release below once, and you
are on the auto-update track from there.

## 0.5.2: Themes (2026-07-13)

The first release since **0.4.43**, and it's all about making BlammyTV *yours*: a real theming system, a redesigned Customize panel, and the groundwork for premium theme packs.

### New

- **Theme packs: pick a whole look, not just light or dark.** Four packs ship free:
  - **Classic**: the original BlammyTV look, pure black.
  - **Void**: OLED true black with crushed, inky surfaces.
  - **Slate**: cool graphite with a blue-tinted edge.
  - **Paper**: warm cream by day, warm charcoal by night.

  Packs sit on top of everything else you already control: light/dark, accent color, corner style, and UI scale all still work, so you can mix and match freely.

- **Redesigned Customize panel.** Settings → Customize is now organized behind a clean pill rail (**General · Theme · Display**) with a visual pack picker (each card shows a live swatch preview) and a one-tap **Reset Appearance**.

### Coming soon

- **Premium theme packs.** The app now has a home for premium packs (first up: **Nebula**), unlocked with a license key and working offline once activated. The store isn't open yet. Every pack above is free and live today.

### Unchanged

Everything from 0.4.43 (onboarding, the boot flow, the player, Live TV, and Discover) carries forward untouched.

---

**Updating:** installs on 0.4.43 or any 0.2.0+ build update themselves on next launch. On something older? Grab the installer from the release below once, and you're on the auto-update track from here on.
